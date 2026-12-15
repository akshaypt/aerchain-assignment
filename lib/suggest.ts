import type { Comparison } from "./types";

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
  const name = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;

  if (many && resp.some((v) => v.questionnaire.submitted)) out.push("Split the award by lowest price per line, using only suppliers that passed the questionnaire.");
  out.push(many ? "Which supplier is cheapest overall on a like-for-like basis, and how reliable is that comparison?" : `What is ${resp[0].vendor.short}'s total annual value, and how reliable are its prices?`);

  // the most heavily converted price is the most useful one to explain
  const PRIORITY = ["WEIGHT_ESTIMATED", "UNCLEAR_READ", "FREIGHT_ESTIMATED", "HAND_CORRECTED"];
  const converted = cmp.cells
    .filter((c) => c.normalized != null && resp.some((v) => v.vendor.id === c.vendor_id) && c.flags.some((f) => PRIORITY.includes(f.code)))
    .sort((a, b) => b.steps.length - a.steps.length || a.line_no - b.line_no);
  const pick = converted[Math.floor(converted.length / 2)] || cmp.cells.filter((c) => c.normalized != null).sort((a, b) => b.steps.length - a.steps.length)[0];
  if (pick) out.push(`Explain how ${name(pick.vendor_id)}'s price for line ${pick.line_no} was calculated.`);

  if (resp.length >= 3) out.push("What is the best split if we limit the award to two suppliers?");
  if (many) out.push("Which lines have only one credible bid or a large price gap?");

  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const fxVendor = resp.find((v) => cmp.cells.some((c) => c.vendor_id === v.vendor.id && /USD|\$/.test(c.quoted || "")));
  if (usd && fxVendor && many) out.push(`If USD/INR moves to ${Math.round(usd.rate + 3.6)}, which lines would ${fxVendor.vendor.short} still win?`);

  if (many && resp.some((v) => v.kyb.status === "pending")) out.push("How does the award change if we only allow KYB-verified suppliers?");
  if (many) out.push("Chart the annual cost by supplier for each product type.");
  out.push(many ? "Export the qualified-supplier award to Excel." : "Export the received prices to Excel.");
  return out.slice(0, 8);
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
