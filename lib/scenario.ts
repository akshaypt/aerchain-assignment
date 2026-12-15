/**
 * Award scenario engine (deterministic). The analyst agent calls this; it never does arithmetic itself.
 */
import { priceBasis } from "./basis";
import type { Cell, Comparison } from "./types";

export type ScenarioParams = {
  strategy: "lowest_per_line" | "single_vendor" | "best_k_vendors";
  k?: number;
  vendor_id?: string;
  require_questionnaire_pass?: boolean;
  accept_borderline_questionnaire?: boolean;
  exclude_trust_blocked?: boolean;
  require_kyb_verified?: boolean; // award only to suppliers whose KYB is complete
  exclude_vendors?: string[];
  include_only_vendors?: string[];
  min_confidence?: "low" | "medium" | "high";
  lines?: number[];
  apply_conditional_discounts?: boolean;
  max_share_pct?: number; // no supplier above this share of the awarded value
  max_lead_time_days?: number; // suppliers quoting a longer lead time are not eligible
  min_payment_days?: number; // suppliers asking shorter credit (or any advance) are not eligible
  what_if?: Record<string, number> | null; // hypothetical market changes: the result is for exploration, not an award
};

export type Award = {
  line_no: number; description: string; qty: number; vendor_id: string; vendor: string; unit_price: number; value: number;
  confidence: Cell["confidence"]; basis?: string; caveats: string[]; runner_up: { vendor: string; unit_price: number; gap_pct: number } | null;
};
export type ScenarioResult = {
  params: ScenarioParams;
  rules: string[];
  hypothetical: string | null;
  eligible_vendors: string[];
  excluded_vendors: { vendor: string; reasons: string[] }[];
  awards: Award[];
  uncovered_lines: { line_no: number; description: string; reason: string }[];
  by_vendor: { vendor: string; lines: number; value: number; share_pct: number }[];
  total_value: number;
  conditional_discounts_applied: { vendor: string; percent: number; condition: string; saving: number }[];
  comparisons: { label: string; value: number | null; note: string; scenario_vs_this_pct: number | null; compared_value?: number | null }[];
  awarded_vendor_notes: { vendor: string; kyb: string; trust: string; questionnaire: string; terms: string }[];
  caveats: string[];
};

const rank = { low: 0, medium: 1, high: 2 } as const;
const r0 = (n: number) => Math.round(n);

export function runScenario(cmp: Comparison, p: ScenarioParams): ScenarioResult {
  // Low-confidence prices (unclear reads, disagreeing double reads, outliers) do not win lines unless the buyer asks.
  const params: ScenarioParams = { require_questionnaire_pass: false, exclude_trust_blocked: true, min_confidence: "medium", apply_conditional_discounts: true, ...p };
  const name = (id: string) => cmp.vendors.find((v) => v.vendor.id === id)?.vendor.short || id;
  const resolve = (s: string) => {
    const t = s.toLowerCase();
    return cmp.vendors.find((v) => v.vendor.id === s || v.vendor.short.toLowerCase() === t || v.vendor.name.toLowerCase().includes(t) || v.vendor.short.toLowerCase().includes(t))?.vendor.id || s;
  };
  const excl = new Set((params.exclude_vendors || []).map(resolve));
  const only = params.include_only_vendors?.length ? new Set(params.include_only_vendors.map(resolve)) : null;

  const excluded: ScenarioResult["excluded_vendors"] = [];
  const eligible: string[] = [];
  for (const v of cmp.vendors) {
    const reasons: string[] = [];
    if (!v.responded) reasons.push("no response");
    if (excl.has(v.vendor.id)) reasons.push("excluded by request");
    if (only && !only.has(v.vendor.id)) reasons.push("not in requested vendor set");
    if (params.exclude_trust_blocked && v.trust.level === "blocked") { const bc = v.trust.checks.find((c) => c.severity === "blocker"); reasons.push(`trust blocker: ${bc ? `${bc.label}. ${bc.detail}` : "see risk checks"}`); }
    if (v.kyb.status === "blocked" && !(params.exclude_trust_blocked && v.trust.level === "blocked")) reasons.push(`KYB blocked: ${v.kyb.detail}`);
    if (params.require_kyb_verified && v.kyb.status === "pending") reasons.push(`KYB pending: ${v.kyb.pending.join(", ").toLowerCase() || "awaiting approval"}`);
    if (params.max_lead_time_days != null) {
      const lt = v.terms.lead_time_days;
      if (lt != null && lt > params.max_lead_time_days) reasons.push(`lead time ${lt} days exceeds ${params.max_lead_time_days}`);
    }
    if (params.min_payment_days != null) {
      const pd = v.terms.payment_days, adv = v.terms.advance_percent;
      if (adv) reasons.push(`asks ${adv}% advance; rule requires at least ${params.min_payment_days} days' credit`);
      else if (pd != null && pd < params.min_payment_days) reasons.push(`payment terms ${pd} days, below ${params.min_payment_days}`);
    }
    if (params.require_questionnaire_pass && !v.questionnaire.passed && !(params.accept_borderline_questionnaire && v.questionnaire.borderline))
      reasons.push(`questionnaire not cleared: ${v.questionnaire.reasons.join("; ")}`);
    if (reasons.length) excluded.push({ vendor: v.vendor.short, reasons });
    else eligible.push(v.vendor.id);
  }

  const lines = cmp.lines.filter((l) => !params.lines?.length || params.lines.includes(l.line_no));
  const usable = (c: Cell) => c.normalized != null && (c.status === "quoted" || c.status === "inferred") && rank[c.confidence] >= rank[params.min_confidence || "low"];
  const cell = (v: string, line: number) => cmp.cells.find((c) => c.vendor_id === v && c.line_no === line)!;

  // Equal prices: higher confidence, then KYB-verified, then the supplier already holding the item.
  const base = (n: number) => cmp.baseline?.find((b) => b.line_no === n);
  const vs = (id: string) => cmp.vendors.find((v) => v.vendor.id === id)!;
  const tieKey = (c: Cell) => [-rank[c.confidence], vs(c.vendor_id).kyb.status === "verified" ? 0 : 1, base(c.line_no)?.contracts.some((k) => k.vendor_id === c.vendor_id) ? 0 : 1];
  const cmpCells = (a: Cell, b: Cell) => {
    const d = a.normalized! - b.normalized!;
    if (Math.abs(d) >= 0.005) return d;
    const ka = tieKey(a), kb = tieKey(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  };
  const bestIn = (set: string[], line: number) => set.map((v) => cell(v, line)).filter(usable).sort(cmpCells);
  const evalSet = (set: string[]) => {
    let total = 0, covered = 0;
    for (const l of lines) {
      const o = bestIn(set, l.line_no);
      if (o.length) { covered++; total += o[0].normalized! * l.annual_qty; }
    }
    return { total, covered };
  };

  let chosenSet = eligible;
  if (params.strategy === "single_vendor") {
    if (params.vendor_id) chosenSet = [resolve(params.vendor_id)].filter((v) => eligible.includes(v));
    else {
      const scored = eligible.map((v) => ({ v, ...evalSet([v]) })).sort((a, b) => b.covered - a.covered || a.total - b.total);
      chosenSet = scored.length ? [scored[0].v] : [];
    }
  } else if (params.strategy === "best_k_vendors") {
    const k = Math.max(1, params.k || 2);
    let best: { set: string[]; total: number; covered: number } | null = null;
    const n = eligible.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const set = eligible.filter((_, i) => mask & (1 << i));
      if (set.length > k) continue;
      const e = evalSet(set);
      if (!best || e.covered > best.covered || (e.covered === best.covered && e.total < best.total - 0.5)) best = { set, ...e };
    }
    chosenSet = best?.set || [];
  }

  const awards: Award[] = [];
  const uncovered: ScenarioResult["uncovered_lines"] = [];
  for (const l of lines) {
    const o = bestIn(chosenSet, l.line_no);
    const unsure = chosenSet.map((v) => cell(v, l.line_no)).filter((c) => c.normalized != null && (c.status === "quoted" || c.status === "inferred") && rank[c.confidence] < rank[params.min_confidence || "low"]);
    if (!o.length) {
      const anyone = bestIn(cmp.vendors.map((v) => v.vendor.id), l.line_no);
      uncovered.push({ line_no: l.line_no, description: l.description, reason: unsure.length ? `only prices that could not be read reliably (${unsure.map((c) => name(c.vendor_id)).join(", ")}): confirm or correct them to award this line` : anyone.length ? `only quoted by excluded vendors (${anyone.map((c) => name(c.vendor_id)).join(", ")})` : "no usable quote from any vendor" });
      continue;
    }
    const w = o[0], ru = o[1];
    const caveats = [...w.flags.filter((f) => f.severity !== "info" || f.code === "INFERRED_HISTORY").map((f) => f.message)];
    for (const c of unsure.filter((c) => c.normalized! < w.normalized!)) caveats.push(`A lower price from ${name(c.vendor_id)} (${c.normalized!.toFixed(2)}) was set aside because it could not be read reliably. Confirm or correct it to consider it.`);
    const tie = o.find((c, i) => i > 0 && Math.abs(c.normalized! - w.normalized!) < 0.005);
    if (tie) caveats.push(`Tied with ${name(tie.vendor_id)} on price; decided by confidence, KYB status, then current supplier.`);
    if (w.confidence !== "high") caveats.unshift(`${w.confidence} confidence: ${w.reasons.slice(0, 2).join("; ")}`);
    awards.push({
      line_no: l.line_no, description: l.description, qty: l.annual_qty, vendor_id: w.vendor_id, vendor: name(w.vendor_id), unit_price: w.normalized!,
      value: w.normalized! * l.annual_qty, confidence: w.confidence, basis: priceBasis(w), caveats,
      runner_up: ru ? { vendor: name(ru.vendor_id), unit_price: ru.normalized!, gap_pct: Math.round(((ru.normalized! - w.normalized!) / w.normalized!) * 1000) / 10 } : null,
    });
  }

  // share cap: move the cheapest-to-move lines off any supplier above the cap
  const capNotes: string[] = [];
  if (params.max_share_pct && params.strategy !== "single_vendor" && awards.length) {
    const cap = params.max_share_pct / 100;
    for (let guard = 0; guard < 400; guard++) {
      const total0 = awards.reduce((s, a) => s + a.value, 0);
      const share = new Map<string, number>();
      for (const a of awards) share.set(a.vendor_id, (share.get(a.vendor_id) || 0) + a.value);
      const over = [...share.entries()].filter(([, v]) => v / total0 > cap + 1e-9).sort((a, b) => b[1] - a[1])[0];
      if (!over) break;
      let best: { a: Award; to: Cell; per: number } | null = null;
      for (const a of awards.filter((x) => x.vendor_id === over[0])) {
        for (const alt of bestIn(chosenSet, a.line_no).filter((c) => c.vendor_id !== over[0])) {
          const newVal = alt.normalized! * a.qty;
          if (((share.get(alt.vendor_id) || 0) + newVal) / total0 > cap) continue;
          const per = (newVal - a.value) / a.value;
          if (!best || per < best.per) best = { a, to: alt, per };
          break;
        }
      }
      if (!best) { capNotes.push(`${name(over[0])} stays above the ${params.max_share_pct}% cap (${Math.round((over[1] / total0) * 100)}%): no other eligible supplier can take more of its lines.`); break; }
      const prev = best.a.vendor;
      Object.assign(best.a, { vendor_id: best.to.vendor_id, vendor: name(best.to.vendor_id), unit_price: best.to.normalized!, value: best.to.normalized! * best.a.qty, confidence: best.to.confidence, runner_up: null });
      best.a.caveats.push(`Moved from ${prev} to respect the ${params.max_share_pct}% share cap (+${(best.per * 100).toFixed(1)}% on this line).`);
    }
  }

  // conditional discounts that depend on the award itself
  const applied: ScenarioResult["conditional_discounts_applied"] = [];
  if (params.apply_conditional_discounts) {
    for (const vid of new Set(awards.map((a) => a.vendor_id))) {
      const vc = cmp.cells.filter((c) => c.vendor_id === vid);
      const conds = vc.flatMap((c) => c.conditional).filter((d, i, a) => a.findIndex((x) => x.condition === d.condition) === i);
      for (const d of conds) {
        if (d.condition_type !== "award_value_threshold" || d.threshold_value == null) continue;
        const val = awards.filter((a) => a.vendor_id === vid).reduce((s, a) => s + a.value, 0);
        if (val > d.threshold_value) {
          const saving = val * (d.percent / 100);
          for (const a of awards.filter((a) => a.vendor_id === vid)) {
            a.unit_price = Math.round(a.unit_price * (1 - d.percent / 100) * 100) / 100;
            a.value = a.unit_price * a.qty;
            a.caveats.push(`Includes ${d.percent}% rebate (awarded value crosses ₹${(d.threshold_value / 1e5).toFixed(0)} lakh)`);
          }
          applied.push({ vendor: name(vid), percent: d.percent, condition: d.condition, saving: r0(saving) });
        }
      }
    }
  }

  const total = awards.reduce((s, a) => s + a.value, 0);
  const byV = new Map<string, { lines: number; value: number }>();
  for (const a of awards) {
    const x = byV.get(a.vendor) || { lines: 0, value: 0 };
    x.lines++; x.value += a.value;
    byV.set(a.vendor, x);
  }
  const by_vendor = [...byV.entries()].map(([vendor, x]) => ({ vendor, lines: x.lines, value: r0(x.value), share_pct: Math.round((x.value / total) * 1000) / 10 })).sort((a, b) => b.value - a.value);

  // baseline: what the same awarded items would cost at today's contract prices, at the awarded quantities
  const matched = awards.filter((a) => base(a.line_no)?.status === "matched");
  const baseValue = matched.reduce((s, a) => s + base(a.line_no)!.price! * a.qty, 0);
  const awardedOnMatched = matched.reduce((s, a) => s + a.value, 0);
  const specChanged = awards.filter((a) => base(a.line_no)?.status === "spec_changed").length;
  const pct = (v: number | null) => (v ? Math.round(((total - v) / v) * 1000) / 10 : null);
  const comparisons: ScenarioResult["comparisons"] = [
    {
      label: "Current contract prices (same items, awarded quantities)", value: matched.length ? r0(baseValue) : null, compared_value: matched.length ? r0(awardedOnMatched) : null,
      note: matched.length ? `${matched.length} of ${awards.length} awarded lines have a current price${specChanged ? `; ${specChanged} changed specification` : ""}. Negative % = cheaper than today.` : "No awarded line has a current contract price for the same item and specification.",
      scenario_vs_this_pct: matched.length ? Math.round(((awardedOnMatched - baseValue) / baseValue) * 1000) / 10 : null,
    },
  ];
  if (params.strategy !== "single_vendor") {
    const singles = eligible.map((v) => ({ v, ...evalSet([v]) })).filter((x) => x.covered === lines.length).sort((a, b) => a.total - b.total);
    if (singles[0]) comparisons.push({ label: `Best single eligible vendor covering all lines (${name(singles[0].v)})`, value: r0(singles[0].total), note: "before award-dependent rebates", scenario_vs_this_pct: pct(singles[0].total) });
  }

  const caveats: string[] = [];
  const low = awards.filter((a) => a.confidence === "low");
  const med = awards.filter((a) => a.confidence === "medium");
  if (low.length) caveats.push(`${low.length} awarded line(s) rest on low-confidence prices: ${low.map((a) => `L${a.line_no} (${a.vendor})`).join(", ")}. Confirm before issuing POs.`);
  if (med.length) {
    const why = new Map<string, { vendor: string; basis: string; n: number }>();
    for (const a of med) {
      const basis = a.basis || priceBasis(cell(a.vendor_id, a.line_no));
      const k = `${a.vendor}|${basis}`;
      why.set(k, { vendor: a.vendor, basis, n: (why.get(k)?.n || 0) + 1 });
    }
    const parts = [...why.values()].sort((x, y) => y.n - x.n).map((w) => `${w.vendor}, ${w.n} line${w.n === 1 ? "" : "s"} (${w.basis[0].toLowerCase() + w.basis.slice(1)})`);
    caveats.push(`${med.length} awarded line${med.length === 1 ? "" : "s"} rely on a conversion or assumption: ${parts.join("; ")}. Each line's basis is under the line awards.`);
  }
  if (uncovered.length) caveats.push(`${uncovered.length} line(s) cannot be awarded under these rules.`);
  caveats.push(...capNotes);
  const setAside = awards.filter((a) => a.caveats.some((c) => c.startsWith("A lower price from")));
  if (setAside.length) caveats.push(`${setAside.length} line(s) went to a higher, reliable price because a lower one could not be read reliably: ${setAside.map((a) => `L${a.line_no}`).join(", ")}. Confirm those prices to reconsider.`);
  if (by_vendor.length > 3) caveats.push(`Split across ${by_vendor.length} vendors: more POs, quality audits and logistics to manage.`);
  const tiny = by_vendor.filter((b) => b.share_pct < 5);
  if (tiny.length) caveats.push(`${tiny.map((t) => t.vendor).join(", ")} would get under 5% of the value: consider consolidating.`);

  for (const b of by_vendor) {
    const v = cmp.vendors.find((x) => x.vendor.short === b.vendor);
    if (v?.kyb.status === "pending") caveats.push(`${b.vendor} (${b.lines} lines, ₹${(b.value / 1e5).toFixed(1)} lakh) has KYB pending (${v.kyb.pending.join(", ").toLowerCase()}). Award is conditional: do not issue a PO until KYB is complete.`);
  }

  const awarded_vendor_notes = [...new Set(awards.map((a) => a.vendor_id))].map((vid) => {
    const v = cmp.vendors.find((x) => x.vendor.id === vid)!;
    return {
      vendor: v.vendor.short,
      kyb: `${v.kyb.label}: ${v.kyb.detail}`,
      trust: `${v.trust.level}: ${v.trust.checks.filter((c) => c.severity === "warning" || c.severity === "blocker").map((c) => `${c.label}: ${c.detail}`).join(" | ") || "no adverse findings"}`,
      questionnaire: v.questionnaire.passed ? `passed (${v.questionnaire.score}/100)` : `${v.questionnaire.borderline ? "borderline" : "not cleared"}: ${v.questionnaire.reasons.join("; ")}`,
      terms: `lead time ${v.terms.lead_time_days ?? "?"} days; payment ${v.terms.payment_terms ?? "?"}; ${v.terms.incoterm ?? ""}`,
    };
  });
  return {
    params, rules: describeRules(params, cmp), hypothetical: params.what_if && Object.keys(params.what_if).length ? Object.entries(params.what_if).map(([k, v]) => `${({ usd_inr: "USD/INR", freight_inr_per_kg_default: "default freight (INR/kg)", import_duty_rate: "import duty" } as Record<string, string>)[k] || k} ${k === "import_duty_rate" ? `${Math.round(v * 100)}%` : v}`).join(", ") : null,
    eligible_vendors: eligible.map(name), excluded_vendors: excluded, awarded_vendor_notes,
    awards: awards.map((a) => ({ ...a, value: r0(a.value) })), uncovered_lines: uncovered, by_vendor, total_value: r0(total),
    conditional_discounts_applied: applied, comparisons, caveats,
  };
}

/** The rules in force, in plain words, for the memo, exports and the decision record. */
export function describeRules(p: ScenarioParams, cmp?: Comparison): string[] {
  const nm = (id: string) => cmp?.vendors.find((v) => v.vendor.id === id)?.vendor.short || id;
  const out = [({ lowest_per_line: "Lowest price per line", best_k_vendors: `Lowest total with at most ${p.k ?? 2} suppliers`, single_vendor: `Single supplier${p.vendor_id ? ` (${nm(p.vendor_id)})` : ""}` } as Record<string, string>)[p.strategy]];
  out.push(p.require_questionnaire_pass ? (p.accept_borderline_questionnaire ? "Qualified suppliers, including conditionally qualified" : "Qualified suppliers only") : "Questionnaire not required");
  out.push(p.exclude_trust_blocked !== false ? "High-risk suppliers excluded" : "High-risk suppliers allowed");
  out.push(p.require_kyb_verified ? "KYB-verified suppliers only" : "KYB-pending suppliers allowed (award conditional)");
  out.push((p.min_confidence ?? "medium") === "low" ? "Low-confidence prices allowed" : p.min_confidence === "high" ? "Only high-confidence prices" : "Low-confidence prices set aside");
  if (p.max_share_pct) out.push(`No supplier above ${p.max_share_pct}% of value`);
  if (p.max_lead_time_days != null) out.push(`Lead time at most ${p.max_lead_time_days} days`);
  if (p.min_payment_days != null) out.push(`Payment terms at least ${p.min_payment_days} days, no advance`);
  if (p.exclude_vendors?.length) out.push(`Excluded on request: ${p.exclude_vendors.map(nm).join(", ")}`);
  if (p.include_only_vendors?.length) out.push(`Only: ${p.include_only_vendors.map(nm).join(", ")}`);
  if (p.lines?.length) out.push(`Lines ${p.lines.join(", ")} only`);
  if (p.apply_conditional_discounts === false) out.push("Award-dependent rebates ignored");
  return out;
}
