export type DraftLine = { line_no: number; description: string; item_type: string; ply: number | null; L_mm: number | null; W_mm: number | null; H_mm: number | null; board_gsm: string | null; annual_qty: number | null; uom: string };
export type DraftQ = { q_no: number; text: string; type: "yes_no" | "yes_no_doc" | "number" | "text"; knockout: boolean; weight: number };
export type Draft = {
  title: string; category: string; plant: string; due_on: string; currency: string;
  price_basis: string; delivery_terms: string; freight: string; payment_terms: string; validity: string; quote_unit: string; other_terms: string[];
  lines: DraftLine[]; questionnaire: DraftQ[];
};
export const EMPTY_DRAFT: Draft = { title: "", category: "", plant: "", due_on: "", currency: "INR", price_basis: "", delivery_terms: "", freight: "", payment_terms: "", validity: "", quote_unit: "", other_terms: [], lines: [], questionnaire: [] };

export type Lint = { key: string; ok: boolean; label: string; why: string; fix: string };

/** Deterministic checks for the things that make quotes incomparable later. */
export function lintDraft(d: Draft): Lint[] {
  const L: Lint[] = [];
  const add = (key: string, ok: boolean, label: string, why: string, fix: string) => L.push({ key, ok, label, why, fix });
  add("price_basis", /gst|tax/i.test(d.price_basis), "Tax basis stated", "Without it, some vendors quote GST-inclusive and look 18% dearer.", "State that prices must be quoted exclusive of GST.");
  add("delivery", /deliver|dap|ddp|ex.?works|fob|cif/i.test(d.delivery_terms), "Delivery basis stated", "Mixed ex-works, delivered and CIF quotes need freight and duty assumptions to compare.", "Ask for delivered prices to our plant (DAP), freight included.");
  add("freight", !!d.freight.trim(), "Freight treatment stated", "'Freight extra' with no rate forces an estimate.", "Ask vendors to include freight in the unit price, or quote it per kg to the plant.");
  add("unit", /piece|pc|set|per unit/i.test(d.quote_unit), "Quote unit fixed", "Per-kg or per-100 quotes need weights and conversions.", "Require prices per piece (per set for partitions), and actual box weight as a separate column.");
  add("currency", !!d.currency, "Currency fixed", "Foreign-currency quotes add FX exposure and conversion assumptions.", "Ask for INR prices; if a vendor must quote in USD, require the Incoterm.");
  const specGaps = d.lines.filter((l) => !l.ply || !l.board_gsm || (/box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description) && (!l.L_mm || !l.W_mm || !l.H_mm)));
  add("spec", d.lines.length > 0 && specGaps.length === 0, d.lines.length ? `Every line fully specified (${d.lines.length - specGaps.length}/${d.lines.length})` : "Line items", "Missing ply, board GSM or dimensions invites vendors to quote their own construction.", `Complete ply, board GSM and L×W×H for lines ${specGaps.map((l) => l.line_no).slice(0, 12).join(", ") || "(none yet)"}.`);
  const qGaps = d.lines.filter((l) => !l.annual_qty);
  add("qty", d.lines.length > 0 && qGaps.length === 0, "Annual quantities given", "Volume drives price breaks and conditional discounts.", "Add an annual quantity for every line.");
  add("questionnaire", d.questionnaire.some((q) => q.knockout), "Questionnaire has knockout questions", "Without knockouts, 'qualified vendor' has no defined meaning at award time.", "Mark ISO 9001 (with certificate) and in-house testing as knockout questions.");
  add("due", !!d.due_on, "Response deadline set", "", "Set a due date.");
  return L;
}

