import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";
import { generateJSON } from "@/lib/llm";
import { friendlyError } from "@/lib/errors";
import { logUsage } from "@/lib/cost";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** action "draft": AI writes one clarification email from the selected open questions. action "send": records it (channel stubbed). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  const v = (await db().from("vendors").select("*").eq("id", b.vendor_id).single()).data;
  const rfx = (await db().from("rfx").select("ref, buyer").eq("id", id).single()).data;
  if (b.action === "draft") {
    const asks: string[] = b.asks || [];
    try {
      const r = await generateJSON<{ subject: string; body: string }>({
        task: "agent",
        system: "You write short, polite, specific clarification emails from a procurement buyer in India to a supplier. Number each question. Keep the supplier's effort low: say exactly what to send back. No marketing language, no apologies, under 180 words. Format the body as plain text with real line breaks: greeting line, a blank line, one short intro sentence, a blank line, each numbered question on its own line, a blank line, then the sign-off on separate lines. Sign off as Priya Kulkarni, Category Manager - Packaging, Vardhan Appliances.",
        parts: [{ type: "text", text: `Supplier: ${v.name} (contact ${v.contact}). RFx ${rfx?.ref}.\nQuestions to ask:\n${asks.map((a, i) => `${i + 1}. ${a}`).join("\n")}` }],
        schemaName: "email",
        effort: "low",
        maxTokens: 4000,
        schema: { type: "object", additionalProperties: false, required: ["subject", "body"], properties: { subject: { type: "string" }, body: { type: "string" } } },
      });
      await logUsage(id, "clarification_email", r.model, r.usage);
      return NextResponse.json({ ...r.data, model: r.model });
    } catch (e) {
      const body = `Dear ${v.contact},\n\nThank you for your quotation against ${rfx?.ref}. To complete our evaluation, please help with the following:\n\n${asks.map((a, i) => `${i + 1}. ${a}`).join("\n")}\n\nA reply to this email is enough.\n\nRegards,\nPriya Kulkarni\nCategory Manager - Packaging, Vardhan Appliances`;
      return NextResponse.json({ subject: `Clarification required - ${rfx?.ref}`, body, model: null, note: `${friendlyError(e)} A standard template was used instead.` });
    }
  }
  if (b.action === "send") {
    const ins = await db().from("messages").insert({ rfx_id: id, vendor_id: b.vendor_id, direction: "out", kind: "clarification_request", from_addr: "Priya Kulkarni", to_addr: `${v.contact} <${v.email}>`, subject: b.subject, body: b.body, status: "sent", sent_at: new Date().toISOString(), meta: { issue_keys: b.issue_keys || [] } }).select("id").single();
    if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 });
    if (b.issue_keys?.length) await db().from("issue_state").upsert((b.issue_keys as string[]).map((k) => ({ rfx_id: id, issue_key: k, status: "asked", note: `Asked on ${new Date().toISOString().slice(0, 10)}`, updated_at: new Date().toISOString() })));
    await audit(id, "clarification_sent", { vendor_id: b.vendor_id, issues: b.issue_keys });
    return NextResponse.json({ ok: true, message_id: ins.data.id });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
