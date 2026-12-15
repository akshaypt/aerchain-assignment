import { NextResponse } from "next/server";
import { db, loadComparison, publicUrl } from "@/lib/db";
import { provider, modelFor } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const { inp, cmp } = await loadComparison(id);
    const exMeta = inp.extractions.map((e) => ({ id: e.id, message_id: e.message_id, created_at: e.created_at }));
    const ex = await db().from("extractions").select("id, message_id, provider, model, duration_ms, usage, created_at").eq("rfx_id", id).order("created_at");
    const auditLog = await db().from("audit_log").select("*").eq("rfx_id", id).order("ts", { ascending: false }).limit(60);
    const messages = inp.messages.map((m) => ({ ...m, attachments: (m.attachments || []).map((a) => ({ ...a, url: a.path ? publicUrl(a.path) : null })) }));
    return NextResponse.json({ cmp, messages, extractions: ex.data || exMeta, audit: auditLog.data || [], overrides: inp.overrides, ai: { provider: provider(), extract: modelFor("extract"), agent: modelFor("agent") } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
