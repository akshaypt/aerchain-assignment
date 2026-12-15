/**
 * Award scenario engine (deterministic). The analyst agent calls this; it never does arithmetic itself.
 */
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
};

export type Award = {
  line_no: number; description: string; qty: number; vendor_id: string; vendor: string; unit_price: number; value: number;
  confidence: Cell["confidence"]; caveats: string[]; runner_up: { vendor: string; unit_price: number; gap_pct: number } | null;
};
export type ScenarioResult = {
  params: ScenarioParams;
  eligible_vendors: string[];
  excluded_vendors: { vendor: string; reasons: string[] }[];
  awards: Award[];
  uncovered_lines: { line_no: number; description: string; reason: string }[];
  by_vendor: { vendor: string; lines: number; value: number; share_pct: number }[];
  total_value: number;
  conditional_discounts_applied: { vendor: string; percent: number; condition: string; saving: number }[];
  comparisons: { label: string; value: number | null; note: string; scenario_vs_this_pct: number | null }[];
  awarded_vendor_notes: { vendor: string; kyb: string; trust: string; questionnaire: string; terms: string }[];
  caveats: string[];
};

const rank = { low: 0, medium: 1, high: 2 } as const;
const r0 = (n: number) => Math.round(n);

export function runScenario(cmp: Comparison, p: ScenarioParams): ScenarioResult {
  const params: ScenarioParams = { require_questionnaire_pass: false, exclude_trust_blocked: true, min_confidence: "low", apply_conditional_discounts: true, ...p };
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
    if (params.exclude_trust_blocked && v.trust.level === "blocked") reasons.push(`trust blocker: ${v.trust.checks.find((c) => c.severity === "blocker")?.detail}`);
    if (v.kyb.status === "blocked" && !(params.exclude_trust_blocked && v.trust.level === "blocked")) reasons.push(`KYB blocked: ${v.kyb.detail}`);
    if (params.require_kyb_verified && v.kyb.status === "pending") reasons.push(`KYB pending: ${v.kyb.pending.join(", ").toLowerCase() || "awaiting approval"}`);
    if (params.require_questionnaire_pass && !v.questionnaire.passed && !(params.accept_borderline_questionnaire && v.questionnaire.borderline))
      reasons.push(`questionnaire not cleared: ${v.questionnaire.reasons.join("; ")}`);
    if (reasons.length) excluded.push({ vendor: v.vendor.short, reasons });
    else eligible.push(v.vendor.id);
  }

  const lines = cmp.lines.filter((l) => !params.lines?.length || params.lines.includes(l.line_no));
  const usable = (c: Cell) => c.normalized != null && (c.status === "quoted" || c.status === "inferred") && rank[c.confidence] >= rank[params.min_confidence || "low"];
  const cell = (v: string, line: number) => cmp.cells.find((c) => c.vendor_id === v && c.line_no === line)!;

  const bestIn = (set: string[], line: number) => {
    const opts = set.map((v) => cell(v, line)).filter(usable).sort((a, b) => a.normalized! - b.normalized!);
    return opts;
  };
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
    if (!o.length) {
      const anyone = bestIn(cmp.vendors.map((v) => v.vendor.id), l.line_no);
      uncovered.push({ line_no: l.line_no, description: l.description, reason: anyone.length ? `only quoted by excluded vendors (${anyone.map((c) => name(c.vendor_id)).join(", ")})` : "no usable quote from any vendor" });
      continue;
    }
    const w = o[0], ru = o[1];
    const caveats = [...w.flags.filter((f) => f.severity !== "info" || f.code === "INFERRED_HISTORY").map((f) => f.message)];
    if (w.confidence !== "high") caveats.unshift(`${w.confidence} confidence: ${w.reasons.slice(0, 2).join("; ")}`);
    awards.push({
      line_no: l.line_no, description: l.description, qty: l.annual_qty, vendor_id: w.vendor_id, vendor: name(w.vendor_id), unit_price: w.normalized!,
      value: w.normalized! * l.annual_qty, confidence: w.confidence, caveats,
      runner_up: ru ? { vendor: name(ru.vendor_id), unit_price: ru.normalized!, gap_pct: Math.round(((ru.normalized! - w.normalized!) / w.normalized!) * 1000) / 10 } : null,
    });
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

  // reference points on the same awarded lines
  const awardedLines = awards.map((a) => a.line_no);
  const lastYear = awardedLines.reduce((s, n) => {
    const h = cmp.history.filter((x) => x.line_no === n).sort((a, b) => a.unit_price_inr - b.unit_price_inr)[0];
    const l = cmp.lines.find((x) => x.line_no === n)!;
    return h ? s + h.unit_price_inr * l.annual_qty : s;
  }, 0);
  const lyCovered = awardedLines.filter((n) => cmp.history.some((x) => x.line_no === n)).length;
  const pct = (v: number | null) => (v ? Math.round(((total - v) / v) * 1000) / 10 : null);
  const comparisons: ScenarioResult["comparisons"] = [
    { label: "Last year's contract prices (same lines, this year's volumes)", value: lyCovered ? r0(lastYear) : null, note: `${lyCovered}/${awardedLines.length} lines have history; negative % = this scenario is cheaper`, scenario_vs_this_pct: lyCovered ? pct(lastYear) : null },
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
    const why = new Map<string, number>();
    for (const a of med) {
      const c = cell(a.vendor_id, a.line_no);
      for (const r of c.reasons.filter((r) => !/agrees|found in source/i.test(r))) why.set(`${a.vendor}: ${r}`, (why.get(`${a.vendor}: ${r}`) || 0) + 1);
    }
    caveats.push(`${med.length} awarded line(s) at medium confidence. Reasons: ${[...why.entries()].map(([k, n]) => `${k} (${n} lines)`).join("; ")}.`);
  }
  if (uncovered.length) caveats.push(`${uncovered.length} line(s) cannot be awarded under these rules.`);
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
    params, eligible_vendors: eligible.map(name), excluded_vendors: excluded, awarded_vendor_notes,
    awards: awards.map((a) => ({ ...a, value: r0(a.value) })), uncovered_lines: uncovered, by_vendor, total_value: r0(total),
    conditional_discounts_applied: applied, comparisons, caveats,
  };
}
