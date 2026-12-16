import type { Cell, Comparison, RfxLine, VendorSummary } from "./types";
import type { ScenarioResult } from "./scenario";
import type { Cellv, SheetSpec } from "./sheets";
import { labelsFor as ql } from "./qty";

export const LINE_GROUPS: { key: string; label: string; test: (l: RfxLine) => boolean }[] = [
  { key: "3", label: "3-ply boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 3 },
  { key: "5", label: "5-ply boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 5 },
  { key: "7", label: "7-ply boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 7 },
  { key: "x", label: "Mailers, partitions, pads and sleeves", test: (l) => l.spec.type !== "RSC" },
];

const RISK = { blocked: "High", caution: "Medium", clear: "Low", unknown: "Not assessed" } as const;
export const qualLabel = (q: VendorSummary["questionnaire"]) => (q.mode === "none" ? "No questionnaire (no qualification step)" : q.mode === "info" ? "Not required (questionnaire for information)" : q.passed ? "Qualified" : q.borderline ? "Conditionally qualified" : !q.submitted ? "No questionnaire" : "Not qualified");
const statusText = (c: Cell) => ({ no_response: "No response", regret: "Declined", not_quoted: "Not quoted", included_free: "Free, conditional" } as Record<string, string>)[c.status];
const desc = (l: RfxLine) => l.description.replace("Corrugated box ", "").replace(/ \(for line \d+\)/, "");
const current = (cmp: Comparison, n: number): Cellv => { const b = cmp.baseline.find((x) => x.line_no === n); return !b || b.status === "none" ? null : b.status === "spec_changed" ? "Spec changed" : b.price; };
const cellOf = (cmp: Comparison, vid: string, n: number) => cmp.cells.find((c) => c.vendor_id === vid && c.line_no === n)!;
const stamp = (cmp: Comparison) => `${cmp.rfx.ref}. Generated ${new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} IST.`;
export const BASIS = "Unit prices in INR per piece or set, excluding GST, delivered to Chakan, after unconditional discounts.";

/** The Bid analysis grid exactly as shown: same suppliers, price view and last-year column. */
export function analysisSheet(cmp: Comparison, o: { mode: "normalized" | "quoted"; hideRisk: boolean; showLy: boolean }): SheetSpec {
  const vs = cmp.vendors.filter((v) => !(o.hideRisk && v.trust.level === "blocked"));
  const columns: SheetSpec["columns"] = [{ header: "Line", width: 6, fmt: "int" }, { header: "Item", width: 42 }, { header: ql(cmp).qty, fmt: "int", width: 12 }];
  if (o.showLy) columns.push({ header: "Current price", fmt: "inr", width: 13 });
  for (const v of vs) columns.push({ header: v.vendor.short, fmt: o.mode === "normalized" ? "inr" : "text", width: 18 });
  const rows: Cellv[][] = [], tones: SheetSpec["tones"] = [], groupRows: number[] = [];
  const off = columns.length - vs.length;
  for (const g of LINE_GROUPS) {
    const lines = cmp.lines.filter(g.test);
    if (!lines.length) continue;
    groupRows.push(rows.length);
    rows.push([null, g.label, null, ...(o.showLy ? [null] : []), ...vs.map(() => null)]);
    for (const l of lines) {
      const cells = vs.map((v) => cellOf(cmp, v.vendor.id, l.line_no));
      const ok = cells.map((c, i) => (vs[i].trust.level !== "blocked" && c.normalized != null ? c.normalized : null));
      const nums = ok.filter((x): x is number => x != null);
      const lo = Math.min(...nums), hi = Math.max(...nums);
      cells.forEach((c, i) => {
        if (ok[i] == null || hi <= lo) return;
        if (Math.abs(ok[i]! - lo) < 0.005) tones.push({ r: rows.length, c: off + i, tone: "good" });
        else if (Math.abs(ok[i]! - hi) < 0.005) tones.push({ r: rows.length, c: off + i, tone: "bad" });
      });
      rows.push([l.line_no, desc(l), l.annual_qty, ...(o.showLy ? [current(cmp, l.line_no)] : []), ...cells.map((c) => statusText(c) ?? (o.mode === "normalized" ? c.normalized : c.quoted))]);
    }
  }
  return {
    name: "Bid analysis", title: cmp.rfx.title,
    notes: [stamp(cmp), o.mode === "normalized" ? BASIS : "Prices as each supplier wrote them, before any conversion.", `Green: lowest, red: highest among suppliers that can be awarded.${o.hideRisk ? " High-risk suppliers hidden." : ""}`, ...(o.showLy ? ["Current price: what we pay today for the same item and specification, volume-weighted across current contracts."] : [])],
    columns, rows, tones, groupRows,
    totalRow: o.mode === "normalized" ? ["", `${ql(cmp).value} of priced lines`, null, ...(o.showLy ? [null] : []), ...vs.map((v) => Math.round(v.total_normalized_quoted_lines))] : undefined,
  };
}

/** Everything about the event, for the record: summary, prices, confidence, questionnaire, risk and KYB, assumptions. */
export function comparisonPack(cmp: Comparison): SheetSpec[] {
  const vs = cmp.vendors;
  const A = (cmp.rfx.assumptions || {}) as Record<string, number>;
  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const summary: SheetSpec = {
    name: "Summary", title: `${cmp.rfx.title}: supplier summary`, notes: [stamp(cmp), BASIS],
    columns: [{ header: "Supplier", width: 30 }, { header: "Responded" }, { header: "Lines priced", fmt: "int" }, { header: `${ql(cmp).value} of priced lines`, fmt: "inr0", width: 18 }, { header: "Qualification", width: 22 }, { header: "Questionnaire score (only if knockouts met)", fmt: "int", width: 16 }, { header: "KYB", width: 12 }, { header: "Risk" }, { header: "Payment terms", width: 22 }, { header: "Lead time (days)", fmt: "int" }, { header: "Freight", width: 26 }, { header: "GST", width: 18 }],
    rows: vs.map((v) => [v.vendor.name, v.responded ? "Yes" : "No", v.lines_quoted, Math.round(v.total_normalized_quoted_lines), qualLabel(v.questionnaire), v.questionnaire.submitted && v.questionnaire.knockouts_ok ? v.questionnaire.score : v.questionnaire.borderline ? v.questionnaire.score : null, v.kyb.label, RISK[v.trust.level], v.terms.payment_terms, v.terms.lead_time_days, v.terms.freight, v.terms.tax]),
    tones: vs.flatMap((v, r) => [
      ...(v.trust.level === "blocked" ? [{ r, c: 7, tone: "bad" as const }] : []),
      ...(v.kyb.status === "blocked" ? [{ r, c: 6, tone: "bad" as const }] : v.kyb.status === "pending" ? [{ r, c: 6, tone: "warn" as const }] : []),
    ]),
  };
  const grid = (name: string, val: (c: Cell) => Cellv, fmt: "inr" | "text"): SheetSpec => ({
    name, notes: [stamp(cmp)],
    columns: [{ header: "Line", width: 6, fmt: "int" }, { header: "Item", width: 42 }, { header: ql(cmp).qty, fmt: "int" }, ...vs.map((v) => ({ header: v.vendor.short, fmt, width: fmt === "text" ? 34 : 16 }))],
    rows: cmp.lines.map((l) => [l.line_no, desc(l), l.annual_qty, ...vs.map((v) => val(cellOf(cmp, v.vendor.id, l.line_no)))]),
  });
  const qs: SheetSpec = {
    name: "Questionnaire", notes: [stamp(cmp)],
    columns: [{ header: "Supplier", width: 26 }, { header: "Q", fmt: "int", width: 5 }, { header: "Answer", width: 48 }, { header: "Verified", width: 14 }, { header: "Points", fmt: "int" }, { header: "Out of", fmt: "int" }, { header: "Note", width: 40 }],
    rows: vs.flatMap((v) => (v.questionnaire.submitted ? v.questionnaire.answers.map((a) => [v.vendor.short, a.q_no, a.answer, a.verified, a.points, a.max || null, a.note]) : [[v.vendor.short, null, "Not submitted", null, null, null, null]])),
  };
  const risk: SheetSpec = {
    name: "Risk and KYB", notes: [stamp(cmp), "GST, MCA, court, Udyam and bank checks use simulated registry data in this prototype."],
    columns: [{ header: "Supplier", width: 26 }, { header: "Area", width: 10 }, { header: "Check", width: 30 }, { header: "Result", width: 10 }, { header: "Detail", width: 70 }, { header: "Source", width: 26 }],
    rows: vs.flatMap((v) => [
      ...v.kyb.items.map((i) => [v.vendor.short, "KYB", i.label, i.status, i.detail, i.source] as Cellv[]),
      ...v.trust.checks.map((c) => [v.vendor.short, "Risk", c.label, c.status, c.detail, c.source] as Cellv[]),
    ]),
  };
  const notes: SheetSpec = {
    name: "Assumptions", columns: [{ header: "Assumption", width: 40 }, { header: "Value", width: 40 }],
    rows: [
      ["Price basis", BASIS],
      ["USD/INR", usd ? `${usd.rate} (${usd.source}, ${usd.as_of})` : "Not used"],
      ["Import duty on CIF quotes", A.import_duty_rate != null ? `${Math.round(A.import_duty_rate * 100)}%` : ""],
      ["Clearing on CIF quotes", A.import_clearing_rate != null ? `${Math.round(A.import_clearing_rate * 100)}%` : ""],
      ["Freight where quoted ex-works without a rate", A.freight_inr_per_kg_default != null ? `INR ${A.freight_inr_per_kg_default} per kg` : ""],
      ["Source", "Every price traces to a supplier document in Quote Desk (Bid analysis, select a price)."],
    ],
  };
  return [
    summary,
    grid("Normalized INR", (c) => statusText(c) ?? c.normalized, "inr"),
    grid("As quoted", (c) => statusText(c) ?? c.quoted, "text"),
    grid("Confidence and flags", (c) => (c.normalized == null ? statusText(c) ?? null : `${c.confidence}${c.flags.length ? `: ${c.flags.map((f) => f.message).join("; ")}` : ""}`), "text"),
    qs, risk, notes,
  ];
}

/** An award scenario as a PO-ready file: line award, supplier split, exclusions, conditions. */
export function scenarioSheets(cmp: Comparison, r: ScenarioResult, title: string, rules: string): SheetSpec[] {
  const v = (short: string) => cmp.vendors.find((x) => x.vendor.short === short || x.vendor.id === short);
  const line = (n: number) => cmp.lines.find((l) => l.line_no === n);
  const awardRows: Cellv[][] = r.awards.map((a) => {
    const vv = v(a.vendor);
    return [a.line_no, line(a.line_no)?.code ?? null, line(a.line_no) ? desc(line(a.line_no)!) : a.description, a.qty, a.vendor, a.unit_price, a.value, a.basis ?? a.confidence, a.runner_up ? `${a.runner_up.vendor} (+${a.runner_up.gap_pct}%)` : "None", vv?.kyb.status === "pending" ? "Conditional: KYB pending" : vv?.kyb.label ?? null, a.caveats.join("; ") || null];
  });
  for (const u of r.uncovered_lines) awardRows.push([u.line_no, line(u.line_no)?.code ?? null, u.description, line(u.line_no)?.annual_qty ?? null, "Not awarded", null, null, null, null, null, u.reason]);
  awardRows.sort((a, b) => Number(a[0]) - Number(b[0]));
  const tones: SheetSpec["tones"] = [];
  awardRows.forEach((row, i) => { if (row[4] === "Not awarded") tones.push({ r: i, c: 4, tone: "bad" }); if (String(row[9] || "").startsWith("Conditional")) tones.push({ r: i, c: 9, tone: "warn" }); if (row[7] === "low") tones.push({ r: i, c: 7, tone: "warn" }); });
  return [
    {
      name: "Line award", title, notes: [stamp(cmp), `Rules: ${rules}`, BASIS],
      columns: [{ header: "Line", fmt: "int", width: 6 }, { header: "Code", width: 11 }, { header: "Item", width: 40 }, { header: ql(cmp).qty, fmt: "int" }, { header: "Supplier", width: 22 }, { header: "Unit price", fmt: "inr", width: 12 }, { header: ql(cmp).value, fmt: "inr0", width: 15 }, { header: "Price basis", width: 22 }, { header: "Next best", width: 22 }, { header: "KYB", width: 24 }, { header: "Notes", width: 50 }],
      rows: awardRows, tones, totalRow: ["", "", "Total", null, "", null, r.total_value, "", "", "", ""],
    },
    {
      name: "Supplier split", notes: [stamp(cmp)],
      columns: [{ header: "Supplier", width: 24 }, { header: "Lines", fmt: "int" }, { header: "Share", fmt: "pct" }, { header: ql(cmp).value, fmt: "inr0", width: 15 }, { header: "Qualification", width: 22 }, { header: "KYB", width: 14 }, { header: "Risk" }],
      rows: r.by_vendor.map((b) => { const vv = v(b.vendor); return [b.vendor, b.lines, b.share_pct / 100, b.value, vv ? qualLabel(vv.questionnaire) : null, vv?.kyb.label ?? null, vv ? RISK[vv.trust.level] : null]; }),
      totalRow: ["Total", r.awards.length, 1, r.total_value, "", "", ""],
    },
    {
      name: "Excluded and conditions", notes: [stamp(cmp)],
      columns: [{ header: "Type", width: 16 }, { header: "Supplier", width: 22 }, { header: "Detail", width: 100 }],
      rows: [
        ...(r.reference_only ? [["Reference only", "", `Cannot be recorded as the award: ${r.reference_only}`] as Cellv[]] : []),
        ...r.excluded_vendors.map((e) => ["Excluded", e.vendor, e.reasons.join("; ")] as Cellv[]),
        ...(r.opportunities || []).map((o) => ["Saving to confirm", o.vendor, `${o.value != null ? `Up to INR ${Math.round(o.value).toLocaleString("en-IN")}: ` : ""}${o.text}`] as Cellv[]),
        ...r.conditional_discounts_applied.map((d) => ["Rebate applied", d.vendor, `${d.percent}% if ${d.condition} (saving INR ${Math.round(d.saving).toLocaleString("en-IN")})`] as Cellv[]),
        ...r.comparisons.map((c) => ["Comparison", "", `${c.label}: ${c.value != null ? `INR ${Math.round(c.value).toLocaleString("en-IN")}` : "n/a"}${c.scenario_vs_this_pct != null ? ` (${c.scenario_vs_this_pct > 0 ? "+" : ""}${c.scenario_vs_this_pct}% vs this)` : ""}. ${c.note}`] as Cellv[]),
        ...r.caveats.map((c) => ["Caveat", "", c] as Cellv[]),
      ],
    },
  ];
}

export function tableSheet(title: string, columns: string[], rows: unknown[][]): SheetSpec {
  const numeric = columns.map((_, i) => rows.length > 0 && rows.every((r) => r[i] == null || typeof r[i] === "number"));
  return {
    name: title.slice(0, 31) || "Table", title,
    columns: columns.map((h, i) => ({ header: h, fmt: numeric[i] ? (/inr|value|price|cost|₹/i.test(h) ? "inr" : "num") : "text", width: numeric[i] ? 14 : 28 })),
    rows: rows.map((r) => r.map((x) => (x == null || typeof x === "number" || typeof x === "string" ? x : String(x)))) as Cellv[][],
  };
}

export const fileSlug = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
