import type { Cell, Comparison, VendorSummary } from "./types";

/** Qualification under the RFQ's published rules. */
export function qualificationOf(v: VendorSummary): { status: "qualified" | "conditional" | "not qualified"; reason: string } {
  if (v.questionnaire.mode === "none" || v.questionnaire.mode === "info") return { status: "qualified", reason: v.questionnaire.mode === "none" ? "no questionnaire in this RFQ" : "questionnaire is for information only" };
  if (v.questionnaire.passed) return { status: "qualified", reason: "" };
  if (v.questionnaire.borderline) return { status: "conditional", reason: v.questionnaire.reasons[0] || "" };
  return { status: "not qualified", reason: v.questionnaire.submitted ? v.questionnaire.reasons[0] || "" : "questionnaire not submitted" };
}

/** Can this supplier win lines under the RFQ's default rules (qualified or conditional, not high risk)? */
export const awardable = (v: VendorSummary) => v.responded && v.trust.level !== "blocked" && v.kyb.status !== "blocked" && qualificationOf(v).status !== "not qualified";

export type Sensitivity = {
  cases: { label: string; low: number; high: number }[];
  low: number; high: number;
  /** Rank among awardable suppliers on the line (1 = lowest), now and at each end of the range. */
  rank_now: number | null; rank_low: number | null; rank_high: number | null; competitors: number;
  verdict: string;
};

/**
 * How far an assumption-based price could move, and whether that changes its place on the line.
 * Only the assumptions the normalizer actually made are varied: estimated weight (±5%), unstated GST basis
 * (if GST was in fact included) and currency conversion (±2%, a typical monthly USD/INR move).
 */
export function sensitivity(cmp: Comparison, c: Cell): Sensitivity | null {
  if (c.normalized == null) return null;
  const has = (code: string) => c.flags.some((f) => f.code === code);
  const p = c.normalized;
  const cases: Sensitivity["cases"] = [];
  const unclear = c.flags.find((f) => f.code === "UNCLEAR_READ");
  const alt = unclear?.message.match(/possibly be (?:₹\s*)?([\d.]+)/i)?.[1];
  const q = Number((c.quoted || "").replace(/[^\d.]/g, ""));
  if (alt && q > 0 && Number(alt) !== q) {
    const other = p * (Number(alt) / q);
    cases.push({ label: `Unclear figure: read as ${q}, could be ${Number(alt)}`, low: Math.min(p, other), high: Math.max(p, other) });
  }
  if (has("WEIGHT_ESTIMATED")) cases.push({ label: "Box weight ±5% (estimated from the spec)", low: p * 0.95, high: p * 1.05 });
  if (has("TAX_BASIS_UNKNOWN")) {
    const pre = c.normalized_before_freight ?? p;
    cases.push({ label: "If the price already included 18% GST", low: pre / 1.18 + (p - pre), high: p });
  }
  if (c.reasons.some((r) => /Converted from USD/i.test(r))) cases.push({ label: "USD/INR ±2%", low: p * 0.98, high: p * 1.02 });
  if (has("FREIGHT_ESTIMATED") && c.normalized_before_freight != null) {
    const fr = p - c.normalized_before_freight;
    cases.push({ label: "Estimated freight ±₹1/kg", low: p - fr / 3, high: p + fr / 3 });
  }
  if (!cases.length) return null;
  // combine the independent assumptions: worst and best case together
  const low = p + cases.reduce((x, k) => x + (k.low - p), 0), high = p + cases.reduce((x, k) => x + (k.high - p), 0);
  const others = cmp.vendors.filter((v) => awardable(v) && v.vendor.id !== c.vendor_id)
    .map((v) => cmp.cells.find((x) => x.vendor_id === v.vendor.id && x.line_no === c.line_no))
    .filter((x): x is Cell => !!x && x.normalized != null && x.confidence !== "low").map((x) => x.normalized!);
  const self = cmp.vendors.find((v) => v.vendor.id === c.vendor_id)!;
  const rankOf = (price: number) => (awardable(self) ? 1 + others.filter((o) => o < price - 0.005).length : null);
  const rank_now = rankOf(p), rank_low = rankOf(low), rank_high = rankOf(high);
  const verdict = rank_now == null
    ? "This supplier cannot be awarded under the RFQ's rules, so the range does not change the award."
    : rank_low === rank_high
      ? `Across the whole range it stays ${ord(rank_now)} of ${others.length + 1} on this line: the assumptions do not change the ranking.`
      : `The ranking depends on the assumptions: at the low end it would be ${rank_low === 1 ? "the lowest awardable price" : `${ord(rank_low!)} of ${others.length + 1}`} on this line, at the high end ${rank_high === 1 ? "the lowest" : `${ord(rank_high!)} of ${others.length + 1}`}. Confirm with the supplier before awarding.`;
  return { cases: cases.map((k) => ({ ...k, low: r2(k.low), high: r2(k.high) })), low: r2(low), high: r2(high), rank_now, rank_low, rank_high, competitors: others.length + 1, verdict };
}
const r2 = (n: number) => Math.round(n * 100) / 100;
const ord = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
