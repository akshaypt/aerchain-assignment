import { duplicateLines, lintDraft, type Draft, type DraftQ } from "./draft";
import { todayIST } from "./dates";
import { normalizeRule, parseCondition, ruleValid } from "./scoring";
import type { QuestionnaireMode } from "./types";

/**
 * Guided completion of an RFQ draft: one question per open comparability check, with answer options the buyer can click.
 * A clicked option is applied exactly as labelled, in code; nothing is filled in that the buyer did not choose.
 * Questions without sensible options (sizes, quantities) take a typed answer, which goes to the assistant.
 */
export type QOption = { id: string; label: string; recommended?: boolean };
export type DraftQuestion = { key: string; question: string; why?: string; options: QOption[]; typeHint?: string };

const STD_GSM: Record<number, string> = { 3: "150/120/150", 5: "180/120/150/120/180", 7: "200/140/180/140/180/140/200" };

const STANDARD_RAW: DraftQ[] = [
  { q_no: 1, text: "Do you hold a valid ISO 9001 certificate? Attach a copy.", type: "yes_no_doc", knockout: true, weight: 0 },
  { q_no: 2, text: "Do you have an in-house lab for box compression (BCT), edge crush (ECT) and burst strength testing?", type: "yes_no", knockout: true, weight: 0 },
  { q_no: 3, text: "Are you registered for GST and filing returns regularly?", type: "yes_no", knockout: true, weight: 0 },
  { q_no: 4, text: "Monthly converting capacity (tonnes per month)", type: "number", knockout: false, weight: 20, rule: ">=200 full, 100-199 half, <100 zero" },
  { q_no: 5, text: "Standard lead time from PO to delivery at our plant (days)", type: "number", knockout: false, weight: 20, rule: "<=10 full, 11-15 half, >15 zero" },
  { q_no: 6, text: "Customer complaint or defect rate over the last 12 months (PPM)", type: "number", knockout: false, weight: 20, rule: "<=1500 full, 1501-3000 half, >3000 zero" },
  { q_no: 7, text: "Do you have a backup plant or a documented business continuity plan?", type: "yes_no", knockout: false, weight: 15 },
  { q_no: 8, text: "Maximum flexo printing colours", type: "number", knockout: false, weight: 15, rule: ">=2 full, =1 half, <1 zero" },
  { q_no: 9, text: "Recycled fibre content (%) or FSC certification", type: "text", knockout: false, weight: 10 },
];
export const STANDARD_QUESTIONNAIRE: DraftQ[] = STANDARD_RAW.map((q) => (q.rule ? { ...q, rule: normalizeRule(q.rule, q.weight) } : q));

/** Standard bands for common numeric questions, offered (never applied) when a rule is missing. */
const STD_RULES: { re: RegExp; rule: string; label: string }[] = [
  { re: /lead\s*time|days/i, rule: "<=10 full, 11-15 half, >15 zero", label: "10 days or less full, 11-15 half, over 15 zero" },
  { re: /capacity|tonne/i, rule: ">=200 full, 100-199 half, <100 zero", label: "200 tonnes or more full, 100-199 half, under 100 zero" },
  { re: /ppm|defect|complaint|rejection/i, rule: "<=1500 full, 1501-3000 half, >3000 zero", label: "1,500 PPM or less full, 1,501-3,000 half, over 3,000 zero" },
  { re: /colou?r|printing/i, rule: ">=2 full, =1 half, <1 zero", label: "2 colours or more full, 1 half, none zero" },
];
/** Standard points by topic (they total 100 for the standard questionnaire) and, for number questions, standard bands. */
const STD_TOPICS: { re: RegExp; weight: number; rule?: string }[] = [
  { re: /capacity|tonne/i, weight: 20, rule: ">=200 full, 100-199 half, <100 zero" },
  { re: /lead\s*time/i, weight: 20, rule: "<=10 full, 11-15 half, >15 zero" },
  { re: /ppm|defect|complaint|rejection/i, weight: 20, rule: "<=1500 full, 1501-3000 half, >3000 zero" },
  { re: /backup|continuity/i, weight: 15 },
  { re: /colou?r|printing/i, weight: 15, rule: ">=2 full, =1 half, <1 zero" },
  { re: /recycl|fsc/i, weight: 10 },
];
/**
 * Applies standard scoring to the scored questions, in code: standard points for known topics, 10 for any other,
 * scaled so they total exactly 100, and standard bands (in points) for known number questions. Knockouts are untouched.
 */
export function standardScoring(d: Draft): Draft {
  const scored = d.questionnaire.filter((q) => !q.knockout);
  if (!scored.length) return d;
  const base = new Map(scored.map((q) => [q.q_no, STD_TOPICS.find((t) => t.re.test(q.text))?.weight ?? 10]));
  const tot = [...base.values()].reduce((a, b) => a + b, 0);
  const w = new Map([...base].map(([k, v]) => [k, Math.round((v * 100) / tot)]));
  const diff = 100 - [...w.values()].reduce((a, b) => a + b, 0);
  const top = [...w.entries()].sort((a, b) => b[1] - a[1])[0]; w.set(top[0], top[1] + diff);
  return { ...d, questionnaire: d.questionnaire.map((q) => {
    if (q.knockout) return q;
    const weight = w.get(q.q_no)!; const t = STD_TOPICS.find((x) => x.re.test(q.text));
    const rule = q.type !== "number" ? q.rule ?? null : t?.rule ? normalizeRule(t.rule, weight) : ruleValid(q.rule, weight) ? q.rule ?? null : null;
    return { ...q, weight, rule };
  }) };
}

const short = (t: string) => (t.length > 60 ? `${t.slice(0, 57).trimEnd()}...` : t);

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
    case "q_mode": {
      if (!d.questionnaire.length) return { question: "Should suppliers answer a questionnaire?", why: "A questionnaire can decide who qualifies, or just collect information.", typeHint: "Or describe your own questions",
        options: [
          { id: "std", label: "Add the standard questionnaire (pass/fail and scored)", apply: (x) => ({ ...x, questionnaire: STANDARD_QUESTIONNAIRE.map((q) => ({ ...q })), q_mode: "both" }) },
          { id: "none", label: "No questionnaire", apply: (x) => ({ ...x, q_mode: "none" }) }] };
      // recommend only what the buyer's own questionnaire already implies
      const hasK = d.questionnaire.some((q) => q.knockout), hasW = d.questionnaire.some((q) => !q.knockout && (Number(q.weight) || 0) > 0);
      const implied = hasK && hasW ? "both" : hasK ? "knockout" : hasW ? "scored" : null;
      const opt = (id: QuestionnaireMode, label: string) => ({ id, label, recommended: implied === id, apply: (x: Draft) => ({ ...x, q_mode: id }) });
      return { question: "How should the questionnaire answers be used?", why: "Suppliers should know whether answers are for information, decide who qualifies, or are scored.",
        options: [opt("info", "For information only"), opt("knockout", "Pass/fail on some questions"), opt("scored", "Scored, with a pass mark"), opt("both", "Pass/fail and scored")] };
    }
    case "questionnaire": {
      // pass/fail was chosen but no question is marked: let the buyer pick from their own questions
      const mark = (n: number) => (x: Draft): Draft => ({ ...x, questionnaire: x.questionnaire.map((q) => (q.q_no === n ? { ...q, knockout: true, weight: 0, rule: q.type === "number" ? null : q.rule } : q)) });
      const fallback = d.q_mode === "both" ? { id: "toscored", label: "None of them: scored only", apply: (x: Draft) => ({ ...x, q_mode: "scored" as const }) } : { id: "toinfo", label: "None of them: for information only", apply: (x: Draft) => ({ ...x, q_mode: "info" as const }) };
      return { question: "Which question must a supplier meet to qualify?", why: "Pass/fail questions decide who qualifies. Mark one here; you can mark more in the questionnaire table.",
        options: [...d.questionnaire.slice(0, 6).map((q) => ({ id: `k${q.q_no}`, label: `Q${q.q_no} ${short(q.text)}`, apply: mark(q.q_no) })), fallback] };
    }
    case "scoring": {
      if (d.pass_mark == null) return { question: "What score out of 100 should a supplier need to qualify?", why: "The pass mark applies after every knockout question is met.", options: [50, 60, 70].map((n) => ({ id: `m${n}`, label: String(n), recommended: n === 60, apply: (x: Draft) => ({ ...x, pass_mark: n }) })) };
      const scored = d.questionnaire.filter((q) => !q.knockout);
      const pts = scored.reduce((t, q) => t + (Number(q.weight) || 0), 0);
      if (scored.length && pts !== 100) {
        const even = Math.floor(100 / scored.length);
        const scale = (x: Draft): Draft => {
          const sc = x.questionnaire.filter((q) => !q.knockout); const tot = sc.reduce((t, q) => t + (Number(q.weight) || 0), 0);
          const w = new Map(sc.map((q) => [q.q_no, tot > 0 ? Math.round(((Number(q.weight) || 0) * 100) / tot) : even]));
          const diff = 100 - [...w.values()].reduce((a, b) => a + b, 0); const top = [...w.entries()].sort((a, b) => b[1] - a[1])[0];
          if (top) w.set(top[0], top[1] + diff);
          return { ...x, questionnaire: x.questionnaire.map((q) => (q.knockout ? q : { ...q, weight: w.get(q.q_no) ?? 0 })) };
        };
        const spread = (x: Draft): Draft => { let k = 0; const n = x.questionnaire.filter((q) => !q.knockout).length; return { ...x, questionnaire: x.questionnaire.map((q) => (q.knockout ? q : { ...q, weight: even + (k++ < 100 - even * n ? 1 : 0) })) }; };
        return { question: `The scored questions carry ${pts} points instead of 100. How should they be fixed?`, why: "Points must total 100 so every supplier is scored out of the same total.", typeHint: "Or type the points you want", options: [
          { id: "stdsc", label: "Use standard points and rules", recommended: pts === 0, apply: standardScoring },
          ...(pts > 0 ? [{ id: "scale", label: "Scale to 100, keeping their proportions", recommended: true, apply: scale }] : []),
          { id: "even", label: `Share 100 evenly (about ${even} each)`, recommended: pts === 0, apply: spread }] };
      }
      const q = scored.find((x) => x.type === "number" && !ruleValid(x.rule, Number(x.weight) || 0));
      if (q) {
        const std = STD_RULES.find((r) => r.re.test(q.text));
        const set = (patch: Partial<DraftQ>) => (x: Draft): Draft => ({ ...x, questionnaire: x.questionnaire.map((y) => (y.q_no === q.q_no ? { ...y, ...patch } : y)) });
        return { question: `Q${q.q_no} "${short(q.text)}" has no clear scoring rule. How should answers be scored?`, why: "Each number needs bands, so suppliers know in advance how they are scored.", typeHint: "Or type bands, e.g. <=10 full, 11-15 half, >15 zero", options: [
          ...(std ? [{ id: "std", label: normalizeRule(std.rule, Number(q.weight) || 0) || std.label, recommended: true, apply: set({ rule: normalizeRule(std.rule, Number(q.weight) || 0) }) }] : []),
          { id: "any", label: "Full points for any answer", apply: set({ type: "text", rule: null }) },
          { id: "stdsc", label: "Use standard points and rules for all questions", apply: standardScoring }] };
      }
      return null;
    }
    case "duplicates": {
      const groups = duplicateLines(d.lines);
      if (!groups.length) return null;
      const merge = (x: Draft): Draft => {
        const drop = new Set<number>(); const qty = new Map<number, number>();
        for (const g of duplicateLines(x.lines)) { const [keep, ...rest] = g; qty.set(keep, g.reduce((t, n) => t + (x.lines.find((l) => l.line_no === n)?.annual_qty || 0), 0)); rest.forEach((n) => drop.add(n)); }
        const kept = x.lines.filter((l) => !drop.has(l.line_no)).map((l) => (qty.has(l.line_no) ? { ...l, annual_qty: qty.get(l.line_no) || l.annual_qty, description: l.description.replace(/\s*[-–]?\s*\b(item|line|no\.?)\s*#?\s*\d+\b/i, "").trim() } : l));
        return { ...x, lines: kept.map((l, i) => ({ ...l, line_no: i + 1 })) };
      };
      const n = groups.reduce((t, g) => t + g.length, 0);
      return { question: `${n} lines describe the same item (${groups.map((g) => `lines ${g[0]}-${g[g.length - 1]}`).join("; ")}). How should they be handled?`, why: "A supplier quotes an item once; identical lines cannot be told apart when quotes are compared.", typeHint: "Or tell me what makes them different (size, board, print)",
        options: [{ id: "merge", label: `Merge them into ${groups.length} line${groups.length > 1 ? "s" : ""} with the total quantity`, recommended: true, apply: merge }] };
    }
    case "knockout_cond": {
      const q = d.questionnaire.find((x) => x.knockout && x.type === "number" && !parseCondition(x.rule));
      if (!q) return null;
      const set = (rule: string) => (x: Draft): Draft => ({ ...x, questionnaire: x.questionnaire.map((y) => (y.q_no === q.q_no ? { ...y, rule } : y)) });
      const validity = /valid/i.test(q.text);
      return { question: `Q${q.q_no} "${short(q.text)}" is a knockout. What answer passes?`, why: "A number answer can only pass or fail against a stated condition.", typeHint: 'Type the condition, e.g. "at least 30"',
        options: validity ? [30, 60, 90].map((n) => ({ id: `c${n}`, label: `At least ${n} days`, apply: set(`>=${n}`) })) : [] };
    }
    case "due": {
      const t = todayIST();
      return { question: "When are responses due?", why: `Suppliers need time to cost ${d.lines.length > 1 ? `${d.lines.length} items` : "the requirement"} properly.`, typeHint: "Or type a date", options: [7, 14, 21].map((n) => { const iso = addDays(t, n); return { id: `d${n}`, label: `${fmt(iso)} (${n / 7} week${n > 7 ? "s" : ""})`, recommended: n === 14, apply: (x: Draft) => ({ ...x, due_on: iso }) }; }) };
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
