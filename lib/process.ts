import { db, audit } from "./db";
import { friendlyError } from "./errors";
import { logUsage } from "./cost";
import { extractMessage, loadDocs } from "./extract";
import type { Message, Question, RfxLine, Vendor } from "./types";

/** Runs real AI extraction on one inbound message and stores the result. */
export async function processMessage(rfxId: string, messageId: string, onStage?: (s: string) => void) {
  const d = db();
  const msg = (await d.from("messages").select("*").eq("id", messageId).single()).data as Message;
  if (!msg) throw new Error("Message not found");
  await d.from("messages").update({ status: "processing" }).eq("id", messageId);
  const t0 = Date.now();
  onStage?.("open");
  try {
    const [rfx, lines, qs, vendor] = await Promise.all([
      d.from("rfx").select("ref").eq("id", rfxId).single(),
      d.from("rfx_lines").select("*").eq("rfx_id", rfxId).order("line_no"),
      d.from("questionnaire").select("*").eq("rfx_id", rfxId).order("q_no"),
      d.from("vendors").select("*").eq("id", msg.vendor_id).single(),
    ]);
    const files = await Promise.all(
      (msg.attachments || []).filter((a) => a.path).map(async (a) => {
        const f = await d.storage.from("files").download(a.path);
        if (f.error) throw new Error(`download ${a.name}: ${f.error.message}`);
        return { name: a.name, mime: a.mime, data: Buffer.from(await f.data.arrayBuffer()) };
      }),
    );
    const docs = await loadDocs(msg, files);
    let context: string | undefined;
    if (msg.kind === "clarification_reply") {
      const req = await d.from("messages").select("body").eq("rfx_id", rfxId).eq("vendor_id", msg.vendor_id).eq("kind", "clarification_request").order("sent_at", { ascending: false }).limit(1);
      context = req.data?.[0]?.body;
    }
    const r = await extractMessage({
      rfxRef: rfx.data!.ref, lines: (lines.data as RfxLine[]).map((l) => ({ ...l, annual_qty: Number(l.annual_qty) })), questions: qs.data as Question[],
      vendorName: (vendor.data as Vendor).name, docs, context, onStage,
    });
    onStage?.("save");
    const ms = Date.now() - t0;
    await d.from("extractions").insert({ rfx_id: rfxId, vendor_id: msg.vendor_id, message_id: messageId, provider: r.provider, model: r.model, status: "done", result: { ...r.extraction, checks: r.checks }, duration_ms: ms, usage: r.usage });
    await d.from("messages").update({ status: "processed" }).eq("id", messageId);
    await logUsage(rfxId, "read_response", r.model, r.usage);
    await audit(rfxId, "extracted", { message_id: messageId, vendor_id: msg.vendor_id, model: r.model, items: r.extraction.items.length, ms }, "AI extraction");
    return { ok: true, items: r.extraction.items.length, ms, model: r.model };
  } catch (e) {
    // keep the previous result if there is one; a failed re-run must not hide good data
    const prior = await d.from("extractions").select("id").eq("message_id", messageId).eq("status", "done").limit(1);
    const hasPrior = !!prior.data?.length;
    await d.from("messages").update({ status: hasPrior ? "processed" : "failed", meta: { ...(msg.meta || {}), last_error: friendlyError(e, "AI reader"), last_error_at: new Date().toISOString() } }).eq("id", messageId);
    await audit(rfxId, "extraction_failed", { message_id: messageId }, "AI extraction");
    throw new Error(friendlyError(e, "AI reader"));
  }
}
