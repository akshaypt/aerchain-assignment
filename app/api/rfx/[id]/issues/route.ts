import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Findings that only change when the data changes: they can be accepted with a reason, never marked resolved.
const DATA_DRIVEN = new Set(["TRUST", "QUESTIONNAIRE_CONTRADICTION", "QUESTIONNAIRE", "UNCLEAR", "OUTLIER", "BELOW_COST", "HAND_CORRECTED", "NO_RESPONSE", "MISSING_LINES", "TOTALS", "ROWS_SWAPPED", "UNMATCHED_ITEMS", "OTHER_RFQ"]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { keys, status, note } = (await req.json()) as { keys: string[]; status: string; note?: string };
  if (!Array.isArray(keys) || !keys.length || !["open", "asked", "resolved", "dismissed"].includes(status)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const text = String(note || "").trim();
  if ((status === "resolved" || status === "dismissed") && text.length < 5) return NextResponse.json({ error: status === "resolved" ? "Add a short note on how it was resolved." : "Add a reason for accepting it as is." }, { status: 400 });
  if (status === "resolved" && text !== "Reviewed" && keys.some((k) => DATA_DRIVEN.has(k.split(":")[1]))) return NextResponse.json({ error: "This finding clears when the data changes. Accept it with a reason instead." }, { status: 400 });
  const rows = keys.map((k) => ({ rfx_id: id, issue_key: k, status, note: text || null, updated_at: new Date().toISOString() }));
  const r = await db().from("issue_state").upsert(rows);
  if (r.error) return NextResponse.json({ error: "The change could not be saved. Please try again." }, { status: 500 });
  await audit(id, `issue_${status}`, { keys, note: text || null }, "Priya Kulkarni");
  return NextResponse.json({ ok: true });
}
