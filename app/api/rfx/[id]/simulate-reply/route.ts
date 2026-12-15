import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Demo control: delivers the vendor's prepared reply into the inbox (stands in for a real mailbox). Extraction is NOT faked: the client then runs /process on it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { vendor_id } = await req.json();
  const s = db().storage.from("files");
  const list = await s.list(`demo-replies/${vendor_id}`);
  if (!list.data?.length) return NextResponse.json({ error: "This vendor has no prepared reply in the demo dataset" }, { status: 404 });
  const em = JSON.parse(await (await s.download(`demo-replies/${vendor_id}/email.json`)).data!.text());
  const atts = [];
  for (const n of em.attachments as string[]) {
    const dst = `rfx/${id}/${vendor_id}/reply-${Date.now()}/${n}`;
    await s.copy(`demo-replies/${vendor_id}/${n}`, dst);
    atts.push({ name: n, path: dst, mime: n.endsWith(".pdf") ? "application/pdf" : "application/octet-stream", size: 0 });
  }
  const ins = await db().from("messages").insert({ rfx_id: id, vendor_id, direction: "in", kind: "clarification_reply", from_addr: em.from, to_addr: em.to, subject: em.subject, body: em.body, attachments: atts, status: "received", sent_at: new Date().toISOString() }).select("id").single();
  if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 });
  await audit(id, "reply_received", { vendor_id }, "Vendor");
  return NextResponse.json({ message_id: ins.data.id });
}
