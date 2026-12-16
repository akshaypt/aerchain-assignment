import { todayIST } from "./dates";
import { parseCondition, ruleValid } from "./scoring";
import { usesKnockouts, usesScore, type QuestionnaireMode } from "./types";
export type DraftLine = { line_no: number; description: string; item_type: string; ply: number | null; L_mm: number | null; W_mm: number | null; H_mm: number | null; board_gsm: string | null; annual_qty: number | null; uom: string };
export type DraftQ = { q_no: number; text: string; type: "yes_no" | "yes_no_doc" | "number" | "text"; knockout: boolean; weight: number; rule?: string | null };
export type Draft = {
  /** the RFQ's own reference, when an uploaded document states one */
  ref?: string;
  title: string; category: string; plant: string; due_on: string; currency: string;
  price_basis: string; delivery_terms: string; freight: string; payment_terms: string; validity: string; quote_unit: string; other_terms: string[];
  lines: DraftLine[]; questionnaire: DraftQ[];
  pass_mark?: number;
  /** how the questionnaire's answers are used; chosen by the buyer, never assumed */
  q_mode?: QuestionnaireMode;
  qty_basis?: "annual" | "period" | "total"; // what the quantities mean (default: estimated annual, rate contract)
  qty_variation_pct?: number; // for estimated quantities: how far actual orders may vary // minimum score out of 100 to qualify, after every knockout question is met
};
export const EMPTY_DRAFT: Draft = { title: "", category: "", plant: "", due_on: "", currency: "", price_basis: "", delivery_terms: "", freight: "", payment_terms: "", validity: "", quote_unit: "", other_terms: [], lines: [], questionnaire: [] };

/** Publishing needs every check to pass: an RFQ with open gaps invites quotes that cannot be compared. */
export const draftComplete = (d: Draft) => d.lines.length > 0 && lintDraft(d).every((l) => l.ok);

export type Lint = { key: string; ok: boolean; label: string; why: string; fix: string };

/** Deterministic checks for the things that make quotes incomparable later. */
export function lintDraft(d: Draft): Lint[] {
  const L: Lint[] = [];
  const add = (key: string, ok: boolean, label: string, why: string, fix: string) => L.push({ key, ok, label, why, fix });
  add("title", !!d.title.trim(), "Event title set", "Suppliers and approvers identify the RFQ by its title.", "Give the RFQ a title.");
  add("plant", !!d.plant.trim(), "Delivery location stated", "Freight and lead times depend on where the goods are delivered.", "State the plant or address to deliver to.");
  add("price_basis", /gst|tax/i.test(d.price_basis), "Tax basis stated", "Suppliers may quote prices inclusive of GST.", "State that prices must be quoted exclusive of GST.");
  add("delivery", /deliver|dap|ddp|ex.?works|fob|cif/i.test(d.delivery_terms), "Delivery basis stated", "Mixed ex-works, delivered and CIF quotes require freight and duty assumptions.", "Ask for delivered prices to our plant (DAP), freight included.");
  add("freight", !!d.freight.trim(), "Freight treatment stated", "Quotes with freight extra and no rate require an estimate.", "Ask suppliers to include freight in the unit price, or quote it per kg to the plant.");
  add("unit", /piece|pc|set|per unit/i.test(d.quote_unit), "Quote unit fixed", "Per-kg or per-100 quotes require weights and conversions.", "Require prices per piece (per set for partitions), and actual box weight as a separate column.");
  add("payment", !!d.payment_terms.trim(), "Payment terms stated", "Credit days change the real cost of a quote.", "State the payment terms, for example 60 days from receipt of goods.");
  add("validity", !!d.validity.trim(), "Quote validity stated", "Prices must stay valid until the award and through the contract.", "State how long quotes must stay valid.");
  add("currency", !!d.currency, "Currency fixed", "Foreign-currency quotes require exchange-rate assumptions.", "Ask for INR prices; if a supplier must quote in USD, require the Incoterm.");
  const specGaps = d.lines.filter((l) => !l.ply || !l.board_gsm || (/box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description) && (!l.L_mm || !l.W_mm || !l.H_mm)));
  add("spec", d.lines.length > 0 && specGaps.length === 0, d.lines.length ? `Line items fully specified (${d.lines.length - specGaps.length} of ${d.lines.length})` : "Line items specified", "Incomplete specifications lead to quotes on different constructions.", `Complete ply, board GSM and L×W×H for lines ${specGaps.map((l) => l.line_no).slice(0, 12).join(", ") || "(none yet)"}.`);
  const dups = duplicateLines(d.lines);
  if (dups.length) add("duplicates", false, `Identical line items (${dups.map((g) => (g.length > 3 ? `lines ${g[0]} to ${g[g.length - 1]}, ${g.length} lines` : `lines ${g.join(", ")}`)).join("; ")})`, "Suppliers quote identical lines once, so the quote cannot be matched to a line and comparison fails.", "Merge identical lines into one with the total quantity, or tell them apart (size, board, print).");
  const qGaps = d.lines.filter((l) => !l.annual_qty);
  add("qty_basis", !!d.qty_basis && (d.qty_basis === "total" || d.qty_variation_pct != null), "Quantity basis chosen", "Suppliers price differently for estimated usage and for a firm order.", "Choose whether quantities are estimated annual usage, an estimate for the contract period, or a firm total, and for estimates how far actual orders may vary.");
  add("qty", d.lines.length > 0 && qGaps.length === 0, d.qty_basis === "total" ? "Total quantities given" : d.qty_basis === "period" ? "Quantities for the contract period given" : "Annual quantities given", "Quantities determine price breaks and volume discounts.", "Add an annual quantity for every line.");
  // the questionnaire: whether there is one, and how its answers are used, is the buyer's choice
  const qm = d.q_mode;
  if (!qm || (qm === "none" && d.questionnaire.length)) add("q_mode", false, d.questionnaire.length ? "Questionnaire use not chosen" : "Supplier questionnaire not decided", d.questionnaire.length ? "Answers can be for information only, decide who qualifies (pass/fail), be scored against a pass mark, or both. Suppliers should know which." : "Decide whether suppliers answer a questionnaire, and how the answers will be used.", d.questionnaire.length ? "Choose how the questionnaire answers are used." : "Add a supplier questionnaire, or choose to go without one.");
  else if (qm !== "none" && !d.questionnaire.length) add("q_mode", false, "Questionnaire has no questions", "A questionnaire was chosen but has no questions yet.", "Add the questions, or choose to go without a questionnaire.");
  if (qm && usesKnockouts(qm) && d.questionnaire.length) add("questionnaire", d.questionnaire.some((q) => q.knockout), "Questionnaire has knockout questions", "Pass/fail was chosen, so at least one question must decide who qualifies.", "Mark which questions are pass/fail.");
  const noCond = qm && usesKnockouts(qm) ? d.questionnaire.filter((q) => q.knockout && q.type === "number" && !parseCondition(q.rule)) : [];
  if (noCond.length) add("knockout_cond", false, `Pass condition missing for ${noCond.length} knockout question${noCond.length > 1 ? "s" : ""}`, "A number answer can only pass or fail against a stated condition, such as at least 30.", `Set what answer passes for ${noCond.map((q) => `Q${q.q_no}`).join(", ")}, for example "at least 30".`);
  const scored = d.questionnaire.filter((q) => !q.knockout);
  const pts = scored.reduce((t, q) => t + (Number(q.weight) || 0), 0);
  const noRule = scored.filter((q) => q.type === "number" && !ruleValid(q.rule, Number(q.weight) || 0));
  const pm = d.pass_mark;
  if (qm && usesScore(qm) && d.questionnaire.length) add("scoring", scored.length > 0 && pts === 100 && !noRule.length && pm != null && pm > 0 && pm <= 100, scored.length && pts !== 100 ? `Questionnaire points total ${pts}, not 100` : noRule.length ? `Scoring rule missing or unclear for ${noRule.length} numeric question${noRule.length > 1 ? "s" : ""}` : pm == null ? "Pass mark not set" : "Questionnaire scoring set", "Points and scoring rules must be fixed before suppliers respond, so the evaluation is defensible.", `Give the scored questions points that total 100 and a scoring rule for each numeric question${noRule.length ? ` (Q${noRule.map((q) => q.q_no).join(", Q")})` : ""}, for example "<=10 full, 11-15 half, >15 zero", and set the pass mark out of 100.`);
  const pastDue = !!d.due_on && d.due_on <= todayIST();
  add("due", !!d.due_on && !pastDue, pastDue ? "Response deadline is in the past" : "Response deadline set", pastDue ? `The deadline ${d.due_on} has already passed. Suppliers need time to quote.` : "", "Set the response deadline to a date at least a week from today.");
  return L;
}

/** Groups of line numbers that describe the same item (same type, ply, size and board; a trailing "Item 3" or number does not count as a difference). */
export function duplicateLines(lines: DraftLine[]): number[][] {
  const key = (l: DraftLine) => [l.item_type, l.ply, l.L_mm, l.W_mm, l.H_mm, l.board_gsm, (l.description || "").toLowerCase().replace(/\b(item|line|no\.?|sku)\s*#?\s*\d+\b/g, "").replace(/[\s\-–,]*\d+\s*$/, "").replace(/\s+/g, " ").trim()].join("|");
  const groups = new Map<string, number[]>();
  for (const l of lines) if (l.L_mm || l.description) groups.set(key(l), [...(groups.get(key(l)) || []), l.line_no]);
  return [...groups.values()].filter((g) => g.length > 1);
}
