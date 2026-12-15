import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Simulates an inbound vendor email: a body plus any attachments. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const form = await req.formData();
  const vendor_id = String(form.get("vendor_id") || "");
  const body = String(form.get("body") || "");
  const subject = String(form.get("subject") || "Quotation");
  if (!vendor_id) return NextResponse.json({ error: "Pick the vendor this response is from" }, { status: 400 });
  const v = (await db().from("vendors").select("*").eq("id", vendor_id).single()).data;
  const atts = [];
  for (const f of form.getAll("files")) {
    if (!(f instanceof File) || !f.size) continue;
    const path = `rfx/${id}/${vendor_id}/upload-${Date.now()}/${f.name.replace(/[^\w.\-]+/g, "_")}`;
    const up = await db().storage.from("files").upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type || "application/octet-stream", upsert: true });
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
    atts.push({ name: f.name, path, mime: f.type, size: f.size });
  }
  if (!body.trim() && !atts.length) return NextResponse.json({ error: "Add an email body or at least one file" }, { status: 400 });
  const ins = await db().from("messages").insert({
    rfx_id: id, vendor_id, direction: "in", kind: String(form.get("kind") || "response"), from_addr: `${v?.contact} <${v?.email}>`,
    to_addr: "Priya Kulkarni", subject, body, attachments: atts, status: "received", sent_at: new Date().toISOString(),
  }).select("id").single();
  if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 });
  await audit(id, "response_received", { vendor_id, files: atts.map((a) => a.name) });
  return NextResponse.json({ message_id: ins.data.id });
}
