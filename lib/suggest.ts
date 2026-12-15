import type { Comparison } from "./types";
import { awardable } from "./sensitivity";

/**
 * Suggested questions for the AI analyst, built from this event's data (no AI call).
 * Each one only appears when the data can answer it, so suggestions never point at
 * suppliers, lines or currencies the event does not have.
 */
export function suggestQuestions(cmp: Comparison): string[] {
  const resp = cmp.vendors.filter((v) => v.responded);
  if (!resp.length) return [];
  const out: string[] = [];
  const many = resp.length >= 2;
  const ok = resp.filter(awardable);
  const name = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;

  // 1. the decision itself, under the RFQ's own rules
  if (many && ok.length) out.push("What is the lowest-cost award under the RFQ's rules, and what should I watch out for?");
  // 2. like-for-like totals (suppliers rarely price the same lines)
  out.push(many ? "Which supplier is cheapest overall on a like-for-like basis, and how reliable is that comparison?" : `What is ${resp[0].vendor.short}'s total annual value, and how reliable are its prices?`);
  // 3. money left on the table by fixable exclusions
  if (many && resp.some((v) => !awardable(v) && v.trust.level !== "blocked")) out.push("Who is excluded, and what would each one save us if they qualified?");
  // 4. the most assumption-heavy price among suppliers that can actually win
  const PRIORITY = ["WEIGHT_ESTIMATED", "UNCLEAR_READ", "FREIGHT_ESTIMATED", "HAND_CORRECTED", "TAX_BASIS_UNKNOWN"];
  const pool = (ids: string[]) => cmp.cells
    .filter((c) => c.normalized != null && ids.includes(c.vendor_id) && c.flags.some((f) => PRIORITY.includes(f.code)))
    .sort((a, b) => b.steps.length - a.steps.length || a.line_no - b.line_no);
  const cand = pool(ok.map((v) => v.vendor.id)).length ? pool(ok.map((v) => v.vendor.id)) : pool(resp.map((v) => v.vendor.id));
  const pick = cand[Math.floor(cand.length / 2)];
  if (pick) out.push(`Explain how ${name(pick.vendor_id)}'s price for line ${pick.line_no} was calculated, and could it change the winner?`);
  // 5. against what we pay today
  if (cmp.baseline?.some((b) => b.status === "matched")) out.push("How does the award compare with what we pay today, and which lines go up the most?");
  // 6. concentration and splits
  if (ok.length >= 3) out.push("What is the best split if we limit the award to two suppliers?");
  else if (ok.length === 2) out.push("What does it cost to keep any one supplier at or below 60% of the value?");
  // 7. currency exposure, only when a supplier that can win quotes in USD
  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const fxVendor = ok.find((v) => cmp.cells.some((c) => c.vendor_id === v.vendor.id && /USD|\$/.test(c.quoted || "")));
  if (usd && fxVendor) out.push(`If USD/INR moves to ${Math.round(usd.rate + 3.6)}, what changes in the award?`);
  // 8. onboarding
  if (ok.some((v) => v.kyb.status === "pending")) out.push("How does the award change if we only allow KYB-verified suppliers?");
  if (many) out.push("Where should I negotiate before awarding?");
  out.push("Draft a short award recommendation for my approver.");
  return out.slice(0, 9);
}

const TABLES: Record<string, string> = {
  quotes: "quoted prices", vendors: "supplier details", lines: "line items", questionnaire_answers: "questionnaire answers",
  trust_checks: "risk checks", issues: "open issues", current_prices: "current contract prices", contract_prices: "current contracts",
};

type StepLike = { name: string; input: unknown; output?: unknown };

/** One plain-language sentence for a finished analyst step, for buyers rather than developers. */
export function describeStep(s: StepLike, vendorName: (id: string) => string): string {
  const i = (s.input || {}) as Record<string, unknown>;
  const o = (s.output || {}) as Record<string, unknown>;
  switch (s.name) {
    case "query_data": {
      const sql = String(i.sql || "");
      const tables = [...new Set([...sql.matchAll(/\b(?:from|join)\s+([a-z_]+)/gi)].map((m) => TABLES[m[1].toLowerCase()]).filter(Boolean))];
      const n = Array.isArray(o.rows) ? o.rows.length : null;
      const what = tables.length ? tables.join(" and ") : "the bid data";
      if (o.error) return `Tried to look up ${what}, but the query failed`;
      return `Looked up ${what}${n == null ? "" : n === 0 ? ": nothing found" : ` (${n} row${n === 1 ? "" : "s"})`}`;
    }
    case "explain_price": {
      const v = vendorName(String(i.vendor_id || ""));
      if (o.error) return `Looked for ${v}'s price on line ${i.line_no}: no quotation found`;
      return `Traced how ${v}'s line ${i.line_no} price was derived${typeof o.normalized === "number" ? ` (₹${o.normalized.toFixed(2)} per unit)` : ""}`;
    }
    case "run_award_scenario":
      return `Ran the award scenario "${String(i.title || "Scenario")}"${o.total_fmt ? `: ${o.total_fmt}` : ""}`;
    case "make_table": return `Built the table "${String(i.title || "Table")}"`;
    case "make_chart": return `Drew the chart "${String(i.title || "Chart")}"`;
    case "export_excel": return `Created the Excel file${o.name ? ` ${String(o.name)}` : ""}`;
    default: return s.name;
  }
}
