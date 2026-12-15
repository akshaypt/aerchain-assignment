import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { keys, status, note } = await req.json();
  const rows = (keys as string[]).map((k) => ({ rfx_id: id, issue_key: k, status, note: note || null, updated_at: new Date().toISOString() }));
  const r = await db().from("issue_state").upsert(rows);
  if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });
  await audit(id, `issue_${status}`, { keys, note });
  return NextResponse.json({ ok: true });
}
