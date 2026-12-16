import { NextResponse } from "next/server";
import { audit, db, loadComparison } from "@/lib/db";
import { runScenario, type ScenarioParams, type ScenarioResult } from "@/lib/scenario";
import type { Decision } from "@/lib/decision";

export const dynamic = "force-dynamic";
const BUYER = "Priya Kulkarni";


/** Lines whose winner or price differs between the recorded award and the same rules run on today's data. */
function drift(then: ScenarioResult, now: ScenarioResult) {
  const key = (r: ScenarioResult) => new Map(r.awards.map((a) => [a.line_no, a]));
  const a = key(then), b = key(now);
  const lines = new Set([...a.keys(), ...b.keys()]);
  const changed: { line_no: number; then: string; now: string }[] = [];
  for (const n of [...lines].sort((x, y) => x - y)) {
    const x = a.get(n), y = b.get(n);
    const fx = x ? `${x.vendor} at ${x.unit_price.toFixed(2)}` : "not awarded";
    const fy = y ? `${y.vendor} at ${y.unit_price.toFixed(2)}` : "not awarded";
    if (fx !== fy) changed.push({ line_no: n, then: fx, now: fy });
  }
  return { changed, total_then: then.total_value, total_now: now.total_value };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const rows = ((await db().from("award_decisions").select("*").eq("rfx_id", id).order("version", { ascending: false })).data || []) as Decision[];
  const current = rows.find((r) => r.status !== "superseded") || null;
  let changes = null;
  if (current) {
    const { cmp } = await loadComparison(id);
    changes = drift(current.snapshot, runScenario(cmp, current.params));
  }
  return NextResponse.json({ decisions: rows, current, changes });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  const d = db();

  if (b.action === "decide") {
    // award decisions are worked out and changed with the AI analyst only
    if (b.source !== "analyst") return NextResponse.json({ error: "Award decisions are made with the AI analyst. Ask it for the option you want, then choose Make this the award decision." }, { status: 400 });
    const params = (b.params || {}) as ScenarioParams;
    if (params.what_if && Object.keys(params.what_if).length) return NextResponse.json({ error: "A what-if scenario is hypothetical and cannot be recorded as the award decision." }, { status: 400 });
    const rationale = String(b.rationale || "").trim();
    if (rationale.length < 10) return NextResponse.json({ error: "Explain why this option was chosen. Approvers read it on the memo." }, { status: 400 });
    // recompute on the server from current data: the record never trusts numbers sent by the browser
    const { cmp } = await loadComparison(id);
    const snapshot = runScenario(cmp, params);
    if (!snapshot.awards.length) return NextResponse.json({ error: "This option awards no lines, so it cannot be recorded." }, { status: 400 });
    if (snapshot.reference_only) return NextResponse.json({ error: `This option cannot be recorded: ${snapshot.reference_only}. Ask the supplier to fix it, then evaluate again.` }, { status: 400 });
    const prev = ((await d.from("award_decisions").select("id, version, status").eq("rfx_id", id).order("version", { ascending: false })).data || []) as { id: number; version: number; status: string }[];
    const version = (prev[0]?.version || 0) + 1;
    const live = prev.filter((p) => p.status !== "superseded");
    if (live.length) await d.from("award_decisions").update({ status: "superseded", status_changed_at: new Date().toISOString(), status_note: `Replaced by version ${version}` }).in("id", live.map((p) => p.id));
    const ins = await d.from("award_decisions").insert({ rfx_id: id, version, status: "draft", title: String(b.title || "Award decision").slice(0, 120), source: "analyst", params, snapshot, rationale, decided_by: BUYER }).select("*").single();
    if (ins.error) return NextResponse.json({ error: "The decision could not be saved. Please try again." }, { status: 500 });
    await audit(id, "award_decided", { version, title: ins.data.title, total: snapshot.total_value, rules: snapshot.rules, rationale, source: ins.data.source }, BUYER);
    return NextResponse.json({ decision: ins.data });
  }

  if (b.action === "submit" || b.action === "approve") {
    const cur = (await d.from("award_decisions").select("*").eq("rfx_id", id).neq("status", "superseded").order("version", { ascending: false }).limit(1)).data?.[0] as Decision | undefined;
    if (!cur) return NextResponse.json({ error: "There is no award decision to update." }, { status: 404 });
    if (b.action === "submit" && cur.status !== "draft") return NextResponse.json({ error: "This decision has already been submitted." }, { status: 400 });
    if (b.action === "approve" && cur.status !== "submitted") return NextResponse.json({ error: "Submit the decision for approval first." }, { status: 400 });
    const status = b.action === "submit" ? "submitted" : "approved";
    const note = b.action === "submit" ? "Submitted to Rajesh Menon, VP Procurement" : "Approved by Rajesh Menon, VP Procurement (simulated)";
    await d.from("award_decisions").update({ status, status_changed_at: new Date().toISOString(), status_note: note }).eq("id", cur.id);
    await audit(id, b.action === "submit" ? "award_submitted" : "award_approved", { version: cur.version }, b.action === "submit" ? BUYER : "Rajesh Menon (simulated)");
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
