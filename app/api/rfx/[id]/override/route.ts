import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  if (!b.reason?.trim()) return NextResponse.json({ error: "A reason is required for every override" }, { status: 400 });
  const r = await db().from("overrides").insert({ rfx_id: id, vendor_id: b.vendor_id ?? null, line_no: b.line_no ?? null, field: b.field, value: b.value, reason: b.reason });
  if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });
  await audit(id, "override", b);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  let q = db().from("overrides").delete().eq("rfx_id", id).eq("field", b.field);
  if (b.vendor_id) q = q.eq("vendor_id", b.vendor_id);
  if (b.line_no) q = q.eq("line_no", b.line_no);
  await q;
  await audit(id, "override_removed", b);
  return NextResponse.json({ ok: true });
}
