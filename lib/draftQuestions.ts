import { lintDraft, type Draft, type DraftQ } from "./draft";
import { todayIST } from "./dates";

/**
 * Guided completion of an RFQ draft: one question per open comparability check, with answer options the buyer can click.
 * A clicked option is applied exactly as labelled, in code; nothing is filled in that the buyer did not choose.
 * Questions without sensible options (sizes, quantities) take a typed answer, which goes to the assistant.
 */
export type QOption = { id: string; label: string; recommended?: boolean };
export type DraftQuestion = { key: string; question: string; why?: string; options: QOption[]; typeHint?: string };

const STD_GSM: Record<number, string> = { 3: "150/120/150", 5: "180/120/150/120/180", 7: "200/140/180/140/180/140/200" };

export const STANDARD_QUESTIONNAIRE: DraftQ[] = [
  { q_no: 1, text: "Do you hold a valid ISO 9001 certificate? Attach a copy.", type: "yes_no_doc", knockout: true, weight: 0 },
  { q_no: 2, text: "Do you have an in-house lab for box compression (BCT), edge crush (ECT) and burst strength testing?", type: "yes_no", knockout: true, weight: 0 },
  { q_no: 3, text: "Are you registered for GST and filing returns regularly?", type: "yes_no", knockout: true, weight: 0 },
  { q_no: 4, text: "Monthly converting capacity (tonnes per month)", type: "number", knockout: false, weight: 20, rule: ">=200 full, 100-199 half, <100 zero" },
  { q_no: 5, text: "Standard lead time from PO to delivery at our plant (days)", type: "number", knockout: false, weight: 20, rule: "<=10 full, 11-15 half, >15 zero" },
  { q_no: 6, text: "Customer complaint or defect rate over the last 12 months (PPM)", type: "number", knockout: false, weight: 20, rule: "<=1500 full, 1501-3000 half, >3000 zero" },
  { q_no: 7, text: "Do you have a backup plant or a documented business continuity plan?", type: "yes_no", knockout: false, weight: 15 },
  { q_no: 8, text: "Maximum flexo printing colours", type: "number", knockout: false, weight: 15, rule: ">=2 full, 1 half, 0 zero" },
  { q_no: 9, text: "Recycled fibre content (%) or FSC certification", type: "text", knockout: false, weight: 10 },
];

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type Spec = { question: string; why?: string; typeHint?: string; options: (QOption & { apply: (d: Draft) => Draft })[] };

function spec(key: string, d: Draft): Spec | null {
  switch (key) {
    case "title": {
      const kinds = [...new Set(d.lines.map((l) => (l.item_type || "").toLowerCase()).filter(Boolean))];
      const t = d.lines.length ? `${kinds.some((k) => /box|rsc|mailer|pad|partition|sleeve/.test(k)) ? "Corrugated packaging" : d.category || "Supplies"} rate contract${d.plant ? `, ${d.plant}` : ""}` : "";
      return { question: "What should this RFQ be called?", why: "Suppliers and approvers find the event by its title.", typeHint: "Type a title", options: t ? [{ id: "t", label: t, apply: (x) => ({ ...x, title: t }) }] : [] };
    }
    case "plant":
      return { question: "Where should the goods be delivered?", why: "Freight and lead times depend on the delivery address.", typeHint: "Type the plant or address", options: [{ id: "chakan", label: "Chakan plant, Pune", apply: (x) => ({ ...x, plant: "Chakan plant, Pune" }) }] };
    case "price_basis":
      return { question: "Should prices include GST?", why: "Mixing GST-inclusive and exclusive prices overstates some quotes by 18%.", options: [
        { id: "ex", label: "Excluding GST", recommended: true, apply: (x) => ({ ...x, price_basis: "Excluding GST" }) },
        { id: "inc", label: "Including GST", apply: (x) => ({ ...x, price_basis: "Including GST" }) }] };
    case "delivery":
      return { question: "On what delivery basis should suppliers quote?", why: "Ex-works and delivered prices cannot be compared without freight estimates.", options: [
        { id: "dap", label: "Delivered to our plant (DAP)", recommended: true, apply: (x) => ({ ...x, delivery_terms: "Delivered to our plant (DAP)" }) },
        { id: "exw", label: "Ex-works, we arrange transport", apply: (x) => ({ ...x, delivery_terms: "Ex-works" }) }] };
    case "freight":
      return { question: "How should freight be handled?", why: "Freight quoted separately without a rate forces an estimate.", options: [
        { id: "inc", label: "Included in the unit price", recommended: true, apply: (x) => ({ ...x, freight: "Included in the unit price" }) },
        { id: "sep", label: "Quoted separately, per kg to the plant", apply: (x) => ({ ...x, freight: "Quoted separately, per kg to the plant" }) }] };
    case "unit":
      return { question: "In what unit should prices be quoted?", why: "Per-kg or per-100 prices need weights and conversions before they compare.", options: [
        { id: "pc", label: "Per piece (per set for partitions)", recommended: true, apply: (x) => ({ ...x, quote_unit: "Per piece; per set for partitions" }) },
        { id: "k", label: "Per 1,000 pieces", apply: (x) => ({ ...x, quote_unit: "Per 1,000 pieces" }) }] };
    case "currency":
      return { question: "Which currency should suppliers quote in?", why: "Foreign-currency quotes add exchange-rate assumptions.", options: [
        { id: "inr", label: "INR", recommended: true, apply: (x) => ({ ...x, currency: "INR" }) },
        { id: "usd", label: "USD", apply: (x) => ({ ...x, currency: "USD" }) }] };
    case "payment":
      return { question: "What payment terms should suppliers price in?", why: "Credit days change the real cost of a quote. MSME suppliers must be paid within 45 days under the MSMED Act.", typeHint: "Or type other terms", options: [30, 45, 60, 90].map((n) => ({ id: `p${n}`, label: `${n} days from receipt of goods`, recommended: n === 45, apply: (x: Draft) => ({ ...x, payment_terms: `${n} days from receipt of goods` }) })) };
    case "validity":
      return { question: "How long must quotes stay valid?", why: "Prices must hold through evaluation and approval.", options: [60, 90, 120].map((n) => ({ id: `v${n}`, label: `${n} days`, recommended: n === 90, apply: (x: Draft) => ({ ...x, validity: `${n} days` }) })) };
    case "spec": {
      const fixable = d.lines.filter((l) => !l.board_gsm && l.ply && STD_GSM[l.ply]);
      const other = d.lines.filter((l) => !l.ply || ((/box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description)) && (!l.L_mm || !l.W_mm || !l.H_mm)));
      const opts = fixable.length ? [{ id: "gsm", label: `Standard board GSM by ply for ${fixable.length} line${fixable.length > 1 ? "s" : ""}`, recommended: true, apply: (x: Draft) => ({ ...x, lines: x.lines.map((l) => (!l.board_gsm && l.ply && STD_GSM[l.ply] ? { ...l, board_gsm: STD_GSM[l.ply] } : l)) }) }] : [];
      return { question: other.length ? `Lines ${other.map((l) => l.line_no).slice(0, 8).join(", ")} are missing a ply or size. What are they?` : "Which board GSM should the lines use?", why: fixable.length ? "Standard is 150/120/150 for 3-ply, 180/120/150/120/180 for 5-ply and 200/140/180/140/180/140/200 for 7-ply." : "Suppliers quote different constructions when the specification is incomplete.", typeHint: "Type the missing details", options: opts };
    }
    case "qty_basis":
      if (!d.qty_basis) return { question: "What do the quantities mean?", why: "Suppliers price estimated usage and a firm order differently.", options: [
        { id: "annual", label: "Estimated annual usage (rate contract)", recommended: true, apply: (x) => ({ ...x, qty_basis: "annual" }) },
        { id: "period", label: "Estimate for the contract period", apply: (x) => ({ ...x, qty_basis: "period" }) },
        { id: "total", label: "Firm total, one-time buy", apply: (x) => ({ ...x, qty_basis: "total" }) }] };
      return { question: "How far may actual orders vary from the estimate?", why: "Suppliers need the range to hold prices across volumes.", options: [10, 25, 50].map((n) => ({ id: `q${n}`, label: `±${n}%`, recommended: n === 25, apply: (x: Draft) => ({ ...x, qty_variation_pct: n }) })) };
    case "qty":
      return { question: `Lines ${d.lines.filter((l) => !l.annual_qty).map((l) => l.line_no).slice(0, 8).join(", ")} have no quantity. How many of each?`, why: "Quantities decide price breaks and volume discounts.", typeHint: "Type the quantities", options: [] };
    case "questionnaire":
      return { question: "Should suppliers answer a qualification questionnaire?", why: "Knockout questions decide who qualifies; the rest are scored.", typeHint: "Or describe your own questions", options: [{ id: "std", label: "Add the standard questionnaire (3 knockout, 6 scored)", recommended: true, apply: (x) => ({ ...x, questionnaire: STANDARD_QUESTIONNAIRE.map((q) => ({ ...q })) }) }] };
    case "scoring":
      if (d.pass_mark == null) return { question: "What score out of 100 should a supplier need to qualify?", why: "The pass mark applies after every knockout question is met.", options: [50, 60, 70].map((n) => ({ id: `m${n}`, label: String(n), recommended: n === 60, apply: (x: Draft) => ({ ...x, pass_mark: n }) })) };
      return { question: "The questionnaire points or scoring rules are incomplete. How should they be scored?", why: "Points must total 100 and every number question needs a rule. You can also edit them in the questionnaire table.", typeHint: "Describe the scoring", options: [] };
    case "due": {
      const t = todayIST();
      return { question: "When are responses due?", why: "Suppliers need time to cost 30 items properly.", typeHint: "Or type a date", options: [7, 14, 21].map((n) => { const iso = addDays(t, n); return { id: `d${n}`, label: `${fmt(iso)} (${n / 7} week${n > 7 ? "s" : ""})`, recommended: n === 14, apply: (x: Draft) => ({ ...x, due_on: iso }) }; }) };
    }
  }
  return null;
}

export function questionFor(key: string, d: Draft): DraftQuestion | null {
  const s = spec(key, d);
  return s && { key, question: s.question, why: s.why, typeHint: s.typeHint, options: s.options.map(({ id, label, recommended }) => ({ id, label, recommended })) };
}

export function applyOption(key: string, id: string, d: Draft): Draft {
  const o = spec(key, d)?.options.find((x) => x.id === id);
  return o ? o.apply(d) : d;
}

/** The first open check that has a question, after the given key's position. */
export function nextQuestion(d: Draft): DraftQuestion | null {
  for (const l of lintDraft(d)) if (!l.ok) { const q = questionFor(l.key, d); if (q) return q; }
  return null;
}
