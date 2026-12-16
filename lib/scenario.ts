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
  /** internal: treat these suppliers as qualified and KYB-complete (used to show what a fixable exclusion is worth) */
  assume_qualified?: string[];
  /** internal: a nested run for a comparison; skips comparisons and opportunities */
  _inner?: boolean;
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
  /** Set when a supplier that did not qualify under the RFQ's published rules wins lines: the result is for reference and cannot be recorded. */
  reference_only: string | null;
  /** Money the buyer may be leaving on the table: each needs a supplier's confirmation before it can count. */
  opportunities: { kind: "conditional_free" | "unapplied_discount" | "fixable_exclusion"; vendor: string; text: string; value: number | null }[];
  /** For what-if scenarios: what changes against the same rules at today's assumptions. */
  what_if_changes?: { total_today: number; total_what_if: number; change_pct: number; lines: { line_no: number; today: string; what_if: string }[] } | null;
  comparisons: { label: string; value: number | null; note: string; scenario_vs_this_pct: number | null; compared_value?: number | null; difference?: number | null }[];
  awarded_vendor_notes: { vendor: string; kyb: string; trust: string; questionnaire: string; terms: string }[];
  caveats: string[];
};

const rank = { low: 0, medium: 1, high: 2 } as const;
const r0 = (n: number) => Math.round(n);

export function runScenario(cmp: Comparison, p: ScenarioParams): ScenarioResult {
  // Low-confidence prices (unclear reads, disagreeing double reads, outliers) do not win lines unless the buyer asks.
  // Defaults follow the RFQ's published rules: a supplier must clear the questionnaire (a partly met knockout is
  // conditionally qualified), high-risk suppliers are out, and low-confidence prices do not win lines unless the buyer asks.
  const params: ScenarioParams = { require_questionnaire_pass: true, accept_borderline_questionnaire: true, exclude_trust_blocked: true, min_confidence: "medium", apply_conditional_discounts: true, ...p };
  const assumeQ = new Set(params.assume_qualified || []);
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
    if (params.require_kyb_verified && v.kyb.status === "pending" && !assumeQ.has(v.vendor.id)) reasons.push(`KYB pending: ${v.kyb.pending.join(", ").toLowerCase() || "awaiting approval"}`);
    if (params.max_lead_time_days != null) {
      const lt = v.terms.lead_time_days;
      if (lt != null && lt > params.max_lead_time_days) reasons.push(`lead time ${lt} days exceeds ${params.max_lead_time_days}`);
    }
    if (params.min_payment_days != null) {
      const pd = v.terms.payment_days, adv = v.terms.advance_percent;
      if (adv) reasons.push(`asks ${adv}% advance; rule requires at least ${params.min_payment_days} days' credit`);
      else if (pd != null && pd < params.min_payment_days) reasons.push(`payment terms ${pd} days, below ${params.min_payment_days}`);
    }
    if (params.require_questionnaire_pass && !assumeQ.has(v.vendor.id) && !v.questionnaire.passed && !(params.accept_borderline_questionnaire && v.questionnaire.borderline))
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

  // Award-dependent rebates (e.g. 2% once a supplier's awarded value crosses ₹50 lakh) change which allocation is cheapest
  // overall, so when they count, lines move to a supplier whenever its rebate makes the whole award cheaper.
  const rebateOf = (vid: string) => {
    if (!params.apply_conditional_discounts) return null;
    const d = cmp.cells.filter((c) => c.vendor_id === vid).flatMap((c) => c.conditional).find((x) => x.condition_type === "award_value_threshold" && x.threshold_value != null);
    return d ? { pct: d.percent / 100, threshold: d.threshold_value!, percent: d.percent, condition: d.condition } : null;
  };
  const netTotal = () => {
    const by = new Map<string, number>();
    for (const a of awards) by.set(a.vendor_id, (by.get(a.vendor_id) || 0) + a.value);
    let t = 0;
    for (const [vid, v] of by) { const r = rebateOf(vid); t += r && v > r.threshold ? v * (1 - r.pct) : v; }
    return t;
  };
  if (params.strategy !== "single_vendor" && chosenSet.some((v) => rebateOf(v))) {
    for (let guard = 0; guard < 200; guard++) {
      const now = netTotal();
      let best: { a: Award; to: Cell; total: number } | null = null;
      for (const a of awards) {
        for (const alt of bestIn(chosenSet, a.line_no)) {
          if (alt.vendor_id === a.vendor_id) continue;
          const keep = { vendor_id: a.vendor_id, value: a.value };
          a.vendor_id = alt.vendor_id; a.value = alt.normalized! * a.qty;
          const t = netTotal();
          a.vendor_id = keep.vendor_id; a.value = keep.value;
          if (t < now - 1 && (!best || t < best.total)) best = { a, to: alt, total: t };
        }
      }
      if (!best) break;
      const from = best.a.vendor, fromPrice = best.a.unit_price, r = rebateOf(best.to.vendor_id);
      Object.assign(best.a, { vendor_id: best.to.vendor_id, vendor: name(best.to.vendor_id), unit_price: best.to.normalized!, value: best.to.normalized! * best.a.qty, confidence: best.to.confidence, basis: priceBasis(best.to) });
      best.a.runner_up = { vendor: from, unit_price: fromPrice, gap_pct: Math.round(((fromPrice - best.a.unit_price) / best.a.unit_price) * 1000) / 10 };
      best.a.caveats = best.a.caveats.filter((c) => !c.startsWith("Awarded to ")).concat(r && best.to.normalized! > fromPrice
        ? [`Awarded to ${best.a.vendor} although ${from} quotes ${(((best.to.normalized! - fromPrice) / best.to.normalized!) * 100).toFixed(1)}% lower: ${best.a.vendor}'s ${r.percent}% rebate (${r.condition}) makes the whole award cheaper.`]
        : []);
    }
  }

  // share cap: move the cheapest-to-move lines off any supplier above the cap
  const capNotes: string[] = [];
  if (params.max_share_pct && params.strategy !== "single_vendor" && awards.length) {
    const cap = params.max_share_pct / 100;
    for (let guard = 0; guard < 400; guard++) {
      // shares on the values the buyer will actually pay, i.e. after any award-dependent rebate
      const gross = new Map<string, number>();
      for (const a of awards) gross.set(a.vendor_id, (gross.get(a.vendor_id) || 0) + a.value);
      const share = new Map<string, number>();
      for (const [vid, v] of gross) { const r = rebateOf(vid); share.set(vid, r && v > r.threshold ? v * (1 - r.pct) : v); }
      const total0 = [...share.values()].reduce((s, v) => s + v, 0);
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
      if (!best) {
        const n = chosenSet.length, pctNow = Math.round((over[1] / total0) * 100);
        capNotes.push(n * params.max_share_pct < 100
          ? `A ${params.max_share_pct}% cap cannot be met with ${n} eligible supplier${n === 1 ? "" : "s"} (${chosenSet.map(name).join(", ")}): ${name(over[0])} stays at ${pctNow}%. It needs at least ${Math.ceil(100 / params.max_share_pct)} suppliers.`
          : `${name(over[0])} stays at ${pctNow}%, just above the ${params.max_share_pct}% cap: lines are awarded whole, and moving any other line would push another supplier over the cap. This is the closest split.`);
        break;
      }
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
            if (a.runner_up) a.runner_up.gap_pct = Math.round(((a.runner_up.unit_price - a.unit_price) / a.unit_price) * 1000) / 10;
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
      difference: matched.length ? r0(awardedOnMatched - baseValue) : null,
    },
  ];
  // what this option costs against the RFQ's default rules (lowest cost, qualified and conditional suppliers)
  const isDefault = params.strategy === "lowest_per_line" && params.require_questionnaire_pass !== false && params.accept_borderline_questionnaire !== false && params.exclude_trust_blocked !== false
    && !params.require_kyb_verified && (params.min_confidence ?? "medium") === "medium" && !params.max_share_pct && params.max_lead_time_days == null && params.min_payment_days == null
    && !params.exclude_vendors?.length && !params.include_only_vendors?.length && !params.lines?.length && params.apply_conditional_discounts !== false && !params.assume_qualified?.length;
  if (!params._inner && !isDefault && !params.what_if) {
    const d = runScenario(cmp, { strategy: "lowest_per_line", lines: params.lines, _inner: true });
    if (d.awards.length && Math.abs(total - d.total_value) >= 1) comparisons.push({ label: "Lowest cost under the RFQ's rules (qualified and conditional suppliers)", value: d.total_value, note: d.by_vendor.map((b) => `${b.vendor} ${b.share_pct}%`).join(", "), scenario_vs_this_pct: pct(d.total_value), difference: r0(total - d.total_value) });
  }
  {
    const withRebate = (vid: string, t: number) => { const r = rebateOf(vid); return r && t > r.threshold ? t * (1 - r.pct) : t; };
    const singles = eligible.map((v) => ({ v, ...evalSet([v]) })).filter((x) => x.covered === lines.length).map((x) => ({ ...x, net: withRebate(x.v, x.total) })).sort((a, b) => a.net - b.net);
    const same = by_vendor.length === 1 && singles[0] && by_vendor[0].vendor === name(singles[0].v);
    if (singles[0] && !same && !params._inner) comparisons.push({ label: `Best single eligible supplier covering all lines (${name(singles[0].v)})`, value: r0(singles[0].net), note: rebateOf(singles[0].v) && singles[0].net < singles[0].total ? "including its award-dependent rebate" : "", scenario_vs_this_pct: pct(singles[0].net), difference: r0(total - singles[0].net) });
  }

  const caveats: string[] = [];
  const low = awards.filter((a) => a.confidence === "low");
  const med = awards.filter((a) => a.confidence === "medium");
  if (low.length) caveats.push(`${low.length} awarded line${low.length === 1 ? " rests" : "s rest"} on low-confidence prices: ${low.map((a) => `L${a.line_no} (${a.vendor})`).join(", ")}. Confirm before issuing POs.`);
  if (med.length) {
    const why = new Map<string, { vendor: string; basis: string; n: number }>();
    for (const a of med) {
      const basis = a.basis || priceBasis(cell(a.vendor_id, a.line_no));
      const k = `${a.vendor}|${basis}`;
      why.set(k, { vendor: a.vendor, basis, n: (why.get(k)?.n || 0) + 1 });
    }
    const parts = [...why.values()].sort((x, y) => y.n - x.n).map((w) => `${w.vendor}, ${w.n} line${w.n === 1 ? "" : "s"} (${w.basis[0].toLowerCase() + w.basis.slice(1)})`);
    caveats.push(`${med.length} awarded line${med.length === 1 ? " relies" : "s rely"} on a conversion or assumption: ${parts.join("; ")}. Each line's basis is under the line awards.`);
  }
  if (uncovered.length) caveats.push(`${uncovered.length} line${uncovered.length === 1 ? "" : "s"} cannot be awarded under these rules.`);
  caveats.push(...capNotes);
  const setAside = awards.filter((a) => a.caveats.some((c) => c.startsWith("A lower price from")));
  if (setAside.length) caveats.push(`${setAside.length} line${setAside.length === 1 ? "" : "s"} went to a higher, reliable price because a lower one could not be read reliably: ${setAside.map((a) => `L${a.line_no}`).join(", ")}. Confirm those prices to reconsider.`);
  if (by_vendor.length > 3) caveats.push(`Split across ${by_vendor.length} vendors: more POs, quality audits and logistics to manage.`);
  const tiny = by_vendor.filter((b) => b.share_pct < 5);
  if (tiny.length) caveats.push(`${tiny.map((t) => t.vendor).join(", ")} would get under 5% of the value: consider consolidating.`);

  // Concentration: a majority share from a supplier that told us it has no backup plant is a single point of failure.
  const bq = cmp.questions?.find((q) => /backup plant|continuity/i.test(q.text));
  for (const b of by_vendor.filter((x) => x.share_pct > 50 && !params.max_share_pct)) {
    const v = cmp.vendors.find((x) => x.vendor.short === b.vendor);
    const ans = bq && v?.questionnaire.answers.find((a) => a.q_no === bq.q_no);
    if (ans && (ans.verified === "no" || (ans.max > 0 && ans.points === 0)))
      caveats.push(`${b.vendor} would supply ${Math.round(b.share_pct)}% of the value and has no backup plant (Q${bq!.q_no}: "${ans.answer}"). A disruption there stops most of the supply: consider a share cap.`);
  }

  for (const b of by_vendor) {
    const v = cmp.vendors.find((x) => x.vendor.short === b.vendor);
    if (v?.kyb.status === "pending") caveats.push(`${b.vendor} (${b.lines} lines, ₹${(b.value / 1e5).toFixed(1)} lakh) has KYB pending (${v.kyb.pending.join(", ").toLowerCase()}). Award is conditional: do not issue a PO until KYB is complete.`);
  }

  for (const vid of new Set(awards.map((a) => a.vendor_id))) {
    const v = vs(vid), t = v.terms, nm = v.vendor.short;
    const clause = t.price_variation_clause || "";
    if (clause && !/\d\s*%/.test(clause)) caveats.push(`${nm}'s prices are not firm: "${clause.replace(/\.$/, "")}", with no index or limit. Ask for fixed prices for the contract period, or an index-linked clause with a threshold.`);
    const missing = [t.payment_terms ? null : "payment terms", t.lead_time_days != null ? null : "lead time", t.validity ? null : "price validity", t.tax ? (/not stated/i.test(t.tax) ? "GST basis" : null) : "GST basis"].filter(Boolean);
    if (missing.length >= 2) caveats.push(`${nm} did not state ${missing.join(", ")}. Confirm these before issuing a PO.`);
  }

  // Possible savings the buyer should chase: each needs the supplier's confirmation before it can count.
  const opportunities: ScenarioResult["opportunities"] = [];
  const awardedIds = new Set(awards.map((a) => a.vendor_id));
  for (const vid of awardedIds) {
    for (const c of cmp.cells.filter((x) => x.vendor_id === vid && x.status === "included_free")) {
      const a = awards.find((x) => x.line_no === c.line_no);
      if (!a || a.vendor_id === vid) continue;
      const cond = c.flags.find((f) => f.code === "CONDITIONAL_FREE")?.message.match(/\((?:Footnote states:\s*)?(.*)\)/)?.[1]?.replace(/^\*\s*/, "").replace(/\.$/, "");
      opportunities.push({ kind: "conditional_free", vendor: name(vid), value: r0(a.value), text: `${name(vid)} offered line ${c.line_no} free${cond ? ` ("${cond}")` : ""}. This option awards ${name(vid)} ${awards.filter((x) => x.vendor_id === vid).length} lines, so line ${c.line_no} (₹${(a.value / 1e5).toFixed(2)} lakh to ${a.vendor}) may cost nothing. Ask ${name(vid)} to confirm.` });
    }
    const seen = new Set<string>();
    for (const d of cmp.cells.filter((x) => x.vendor_id === vid).flatMap((x) => x.conditional)) {
      if (d.condition_type === "award_value_threshold" || seen.has(d.condition)) continue;
      seen.add(d.condition);
      const hit = awards.filter((a) => a.vendor_id === vid && (d.threshold_value == null || a.qty >= d.threshold_value));
      if (!hit.length) continue;
      const v = hit.reduce((s, a) => s + a.value, 0) * (d.percent / 100);
      opportunities.push({ kind: "unapplied_discount", vendor: name(vid), value: r0(v), text: `${name(vid)} offers ${d.percent}% "${d.condition}". Not counted because the condition is unclear (per order or per year?). On ${hit.length} awarded line${hit.length === 1 ? "" : "s"} it could be worth up to ₹${(v / 1e5).toFixed(2)} lakh. Ask ${name(vid)} to confirm.` });
    }
  }
  if (!params.assume_qualified && !params._inner) {
    for (const e of excluded) {
      const v = cmp.vendors.find((x) => x.vendor.short === e.vendor);
      if (!v || !e.reasons.every((r) => r.startsWith("questionnaire not cleared") || r.startsWith("KYB pending"))) continue;
      const alt = runScenario(cmp, { ...p, assume_qualified: [v.vendor.id], _inner: true });
      const got = alt.by_vendor.find((b) => b.vendor === e.vendor);
      if (!got || alt.total_value >= total - 1) continue;
      const onQ = e.reasons.some((r) => r.startsWith("questionnaire not cleared")), onK = e.reasons.some((r) => r.startsWith("KYB pending"));
      const qWhy = v.questionnaire.submitted ? v.questionnaire.reasons[0] : "questionnaire not submitted", kWhy = `KYB pending: ${v.kyb.pending.join(", ").toLowerCase()}`;
      const why = [onQ ? qWhy : null, onK ? kWhy : null].filter(Boolean).join("; ");
      const area = onQ && onK ? "on the questionnaire and onboarding" : onK ? "because of onboarding" : "on the questionnaire";
      const fix = onQ && onK ? "qualified and completed KYB" : onK ? "completed KYB" : "qualified";
      const won = alt.awards.filter((a) => a.vendor === e.vendor);
      const assumed = won.filter((a) => a.confidence !== "high");
      const basisNote = assumed.length > won.length / 2 ? ` Its prices on those lines rest on assumptions (${[...new Set(assumed.map((a) => (a.basis ? a.basis[0].toLowerCase() + a.basis.slice(1) : "")))].filter(Boolean).join(", ")}), so the saving is an estimate.` : "";
      opportunities.push({ kind: "fixable_exclusion", vendor: e.vendor, value: r0(total - alt.total_value), text: `${e.vendor} is out only ${area}: ${why.replace(/\.$/, "")}. If it ${fix}, it would win ${got.lines} line${got.lines === 1 ? "" : "s"} and this option would cost ₹${((total - alt.total_value) / 1e5).toFixed(2)} lakh less.${basisNote} Worth following up before awarding.` });
    }
  }
  opportunities.sort((a, b) => (b.value || 0) - (a.value || 0));
  if (params._inner) opportunities.length = 0;

  // Suppliers that did not qualify under the RFQ's published rules cannot be awarded (non-responsive), only shown for reference.
  const unqualified = [...awardedIds].map(vs).filter((v) => !assumeQ.has(v.vendor.id) && !v.questionnaire.passed && !v.questionnaire.borderline);
  const reference_only = unqualified.length ? `${unqualified.map((v) => v.vendor.short).join(", ")} did not qualify under the RFQ's rules (${unqualified.map((v) => v.questionnaire.submitted ? v.questionnaire.reasons[0] : "questionnaire not submitted").join("; ")})` : null;

  const awarded_vendor_notes = [...new Set(awards.map((a) => a.vendor_id))].map((vid) => {
    const v = cmp.vendors.find((x) => x.vendor.id === vid)!;
    return {
      vendor: v.vendor.short,
      kyb: `${v.kyb.label}: ${v.kyb.detail}`,
      trust: `${v.trust.level}: ${v.trust.checks.filter((c) => c.severity === "warning" || c.severity === "blocker").map((c) => `${c.label}: ${c.detail}`).join(" | ") || "no adverse findings"}`,
      questionnaire: v.questionnaire.mode === "none" ? "no questionnaire in this RFQ" : v.questionnaire.mode === "info" ? "for information only (does not decide qualification)"
        : v.questionnaire.passed ? (v.questionnaire.mode === "knockout" ? "pass/fail questions met" : `passed (${v.questionnaire.score}/100)`) : `${v.questionnaire.borderline ? "borderline" : "not cleared"}: ${v.questionnaire.reasons.join("; ")}`,
      terms: [`lead time ${v.terms.lead_time_days != null ? `${v.terms.lead_time_days} days` : "not stated"}`, `payment ${v.terms.payment_terms ? v.terms.payment_terms.replace(/^payment\s*/i, "").replace(/\.$/, "") : "not stated"}`, v.terms.incoterm || "delivery basis not stated", `price validity ${v.terms.validity || "not stated"}`, `price variation ${v.terms.price_variation_clause || "none stated (firm)"}`].join("; "),
    };
  });
  return {
    params, rules: describeRules(params, cmp), hypothetical: params.what_if && Object.keys(params.what_if).length ? Object.entries(params.what_if).map(([k, v]) => `${({ usd_inr: "USD/INR", freight_inr_per_kg_default: "default freight (INR/kg)", import_duty_rate: "import duty" } as Record<string, string>)[k] || k} ${k === "import_duty_rate" ? `${Math.round(v * 100)}%` : v}`).join(", ") : null,
    eligible_vendors: eligible.map(name), excluded_vendors: excluded, awarded_vendor_notes,
    awards: awards.map((a) => ({ ...a, value: r0(a.value) })), uncovered_lines: uncovered, by_vendor, total_value: r0(total),
    conditional_discounts_applied: applied, comparisons, caveats, reference_only, opportunities,
  };
}

/** The rules in force, in plain words, for the memo, exports and the decision record. */
export function describeRules(p: ScenarioParams, cmp?: Comparison): string[] {
  const nm = (id: string) => cmp?.vendors.find((v) => v.vendor.id === id)?.vendor.short || id;
  const out = [({ lowest_per_line: "Lowest price per line", best_k_vendors: `Lowest total with at most ${p.k ?? 2} suppliers`, single_vendor: `Single supplier${p.vendor_id ? ` (${nm(p.vendor_id)})` : ""}` } as Record<string, string>)[p.strategy]];
  out.push(p.require_questionnaire_pass === false ? "Questionnaire not required (for reference only)" : p.accept_borderline_questionnaire === false ? "Qualified suppliers only" : "Qualified suppliers, including conditionally qualified");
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
