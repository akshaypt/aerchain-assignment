"use client";
import { useState } from "react";
import clsx from "clsx";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, Download, FileSpreadsheet } from "lucide-react";
import { useRfx } from "./store";
import { labelsFor } from "@/lib/qty";
import { downloadWorkbook } from "./download";
import { fileSlug, scenarioSheets, tableSheet } from "@/lib/exportSheets";
import type { WorkbookSpec } from "@/lib/sheets";
import type { Comparison } from "@/lib/types";
import type { ScenarioResult } from "@/lib/scenario";
import type { Artifact } from "@/lib/analyst";
import { Badge, Button, Tip } from "./ui";
import { priceBasis } from "@/lib/basis";
import { awardable, sensitivity } from "@/lib/sensitivity";
import { inr, money, pct } from "./format";

export const PALETTE = ["#4316d8", "#9b38fc", "#f37a27", "#2753d6", "#0f7a4f", "#100e5b", "#c06bd8"];

export function ArtifactView({ a, onUseForAward, compact }: { a: Artifact; onUseForAward?: (r: Extract<Artifact, { kind: "scenario" }>) => void; compact?: boolean }) {
  if (a.kind === "table") return <TableArt a={a} />;
  if (a.kind === "chart") return <ChartArt a={a} />;
  if (a.kind === "file")
    return (
      <a href={a.url} className="flex items-center gap-3 rounded-[10px] border border-border bg-white px-4 py-3 shadow-sm hover:border-brand">
        <span className="grid size-9 place-items-center rounded-[8px] bg-success-bg text-success"><FileSpreadsheet className="size-4" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-fg">{a.title}</span><span className="text-[12px] text-fg-3">{a.name}</span></span>
        <span className="text-[13px] font-semibold text-brand">Download</span>
      </a>
    );
  if (a.kind === "price") return <PriceCard a={a} />;
  return <ScenarioCard a={a} onUse={onUseForAward} compact={compact} />;
}

/** A price's build-up, drawn from the comparison itself (not from the model's words), with its source and sensitivity. */
function PriceCard({ a }: { a: Extract<Artifact, { kind: "price" }> }) {
  const { state, openCell } = useRfx();
  const cmp = state!.cmp;
  const c = cmp.cells.find((x) => x.vendor_id === a.vendor_id && x.line_no === a.line_no);
  const v = cmp.vendors.find((x) => x.vendor.id === a.vendor_id);
  const l = cmp.lines.find((x) => x.line_no === a.line_no);
  if (!c || !v || !l) return null;
  const sens = sensitivity(cmp, c);
  const row = cmp.vendors.filter((o) => o.responded).map((o) => ({ o, x: cmp.cells.find((y) => y.vendor_id === o.vendor.id && y.line_no === l.line_no)! }))
    .filter((r) => r.x?.normalized != null).sort((p, q) => p.x.normalized! - q.x.normalized!);
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 px-4 pt-4">
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-fg-3">Price build-up</div>
          <div className="text-[14px] font-bold text-fg">{v.vendor.short} · Line {l.line_no}</div>
          <div className="text-[12px] text-fg-3">{l.description}</div>
        </div>
        <div className="text-right">
          <div className="tnum text-[22px] font-bold leading-7 text-fg">{c.normalized != null ? inr(c.normalized) : "No price"}</div>
          <div className="text-[12px] text-fg-3">per {l.uom}, excl. GST, delivered · {priceBasis(c)}</div>
        </div>
      </div>
      {c.source && <div className="mx-4 mt-3 rounded-[8px] bg-subtle px-3 py-2 text-[12.5px] text-fg-2"><span className="font-semibold text-fg">Supplier wrote:</span> &ldquo;{c.source.verbatim}&rdquo; <span className="text-fg-3">({c.source.doc}, {c.source.locator})</span></div>}
      {c.steps.length > 0 && (
        <ol className="mx-4 mt-3 divide-y divide-border rounded-[8px] border border-border text-[12.5px]">
          {c.steps.map((st, i) => (
            <li key={i} className={clsx("flex items-baseline justify-between gap-4 px-3 py-1.5", i === c.steps.length - 1 && "bg-subtle font-semibold text-fg")}>
              <span className="min-w-0 text-fg-2">{st.label}{st.assumption && <span className="ml-1.5 rounded-[4px] bg-info-bg px-1.5 text-[11px] font-semibold text-info">Assumption</span>}</span>
              <span className="tnum shrink-0 text-fg">{st.value}</span>
            </li>
          ))}
        </ol>
      )}
      {sens && (
        <div className={clsx("mx-4 mt-3 rounded-[8px] border px-3 py-2 text-[12.5px]", sens.rank_low === sens.rank_high ? "border-success/30 bg-success-bg" : "border-warning-bd bg-warning-bg")}>
          <div className="text-fg"><span className="font-semibold">If the assumptions are off:</span> {inr(sens.low)} to {inr(sens.high)}. {sens.verdict}</div>
          <ul className="mt-1 text-fg-3">{sens.cases.map((k) => <li key={k.label}>{k.label}: {inr(k.low)} to {inr(k.high)}</li>)}</ul>
        </div>
      )}
      <div className="mx-4 mt-3 text-[12.5px]">
        <div className="mb-1 font-semibold text-fg-2">Everyone on this line</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {row.map(({ o, x }) => (
            <span key={o.vendor.id} className={clsx("tnum", o.vendor.id === v.vendor.id ? "font-semibold text-brand" : awardable(o) ? "text-fg-2" : "text-fg-4 line-through decoration-fg-4/60")} title={awardable(o) ? undefined : "Cannot be awarded under the RFQ's rules"}>
              {o.vendor.short} {inr(x.normalized!)}{x.confidence === "low" ? " (unclear)" : ""}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center border-t border-border bg-subtle px-3 py-2">
        <Button variant="ghost" size="sm" onClick={() => openCell(c.vendor_id, c.line_no)}>Open source and checks</Button>
      </div>
    </div>
  );
}

/** Saves an analyst result as Excel. Uses the event in context so scenario files carry line details and KYB. */
function DownloadXlsx({ build, label = "Download" }: { build: (cmp: Comparison) => WorkbookSpec; label?: string }) {
  const { state, toast } = useRfx();
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="ghost" size="sm" icon={<Download className="size-3.5" />} loading={busy} onClick={async () => {
      setBusy(true);
      try { await downloadWorkbook(build(state!.cmp)); } catch (e) { toast((e as Error).message); }
      setBusy(false);
    }}>{label}</Button>
  );
}

const Frame = ({ title, children, footer, action }: { title: string; children: React.ReactNode; footer?: React.ReactNode; action?: React.ReactNode }) => (
  <div className="overflow-hidden rounded-[10px] border border-border bg-white shadow-sm">
    <div className="flex items-center justify-between gap-3 border-b border-border py-1.5 pl-4 pr-2 text-[13.5px] font-semibold text-fg"><span className="min-w-0 truncate py-1">{title}</span>{action}</div>
    {children}
    {footer}
  </div>
);

function fmtCell(v: unknown, col: string) {
  if (typeof v === "number") {
    if (/inr|price|value|total|cost|saving|amount|rate/i.test(col)) return Math.abs(v) >= 1e5 ? money(v) : inr(v);
    if (/pct|percent|%/i.test(col)) return `${v.toFixed(1)}%`;
    return v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  return v == null ? "" : String(v);
}
const titleCase = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function TableArt({ a }: { a: Extract<Artifact, { kind: "table" }> }) {
  const [all, setAll] = useState(false);
  const rows = all ? a.rows : a.rows.slice(0, 10);
  return (
    <Frame title={a.title} action={<DownloadXlsx build={() => ({ filename: fileSlug(a.title) || "table", sheets: [tableSheet(a.title, a.columns.map(titleCase), a.rows)] })} />} footer={a.rows.length > 10 && <button className="w-full border-t border-border py-2 text-[13px] font-semibold text-brand hover:bg-subtle" onClick={() => setAll(!all)}>{all ? "Show fewer rows" : `Show all ${a.rows.length} rows`}</button>}>
      <div className="scroll-thin overflow-x-auto overflow-y-hidden">
        <table className="dt">
          <thead><tr>{a.columns.map((c) => <th key={c}>{titleCase(c)}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={clsx(typeof v === "number" && "num")}>{fmtCell(v, a.columns[j])}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </Frame>
  );
}

function ChartArt({ a }: { a: Extract<Artifact, { kind: "chart" }> }) {
  // one unit per axis, chosen from the largest value, so ticks never mix lakh and crore
  const max = Math.max(0, ...a.data.flatMap((d) => a.y.map((y) => Math.abs(Number(d[y]) || 0))));
  const unit = max >= 1e7 ? { d: 1e7, s: " Cr" } : max >= 1e5 ? { d: 1e5, s: " L" } : null;
  const tick = (v: number) => (v === 0 ? "0" : unit ? `${+(v / unit.d).toFixed(unit.d === 1e7 && max < 1e8 ? 1 : 0)}${unit.s}` : v.toLocaleString("en-IN"));
  const fmt = (v: unknown) => (typeof v === "number" ? (unit ? money(v) : inr(v)) : String(v));
  return (
    <Frame title={a.title} action={<DownloadXlsx label="Download data" build={() => ({ filename: fileSlug(a.title) || "chart-data", sheets: [tableSheet(a.title, [titleCase(a.x), ...a.y.map(titleCase)], a.data.map((d) => [d[a.x], ...a.y.map((y) => d[y])]))] })} />}>
      {a.y_label && <div className="px-5 pt-3 text-[12px] font-medium text-fg-3">{a.y_label}</div>}
      <div className={clsx("h-[300px] px-2 pb-2", a.y_label ? "pt-2" : "pt-4")}>
        <ResponsiveContainer width="100%" height="100%">
          {a.chart_type === "line" ? (
            <LineChart data={a.data}>
              <CartesianGrid stroke="#eef1f6" vertical={false} />
              <XAxis dataKey={a.x} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={{ stroke: "#e2e6ee" }} />
              <YAxis tickFormatter={tick} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={false} width={60} />
              <Tooltip formatter={fmt} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {a.y.map((y, i) => <Line key={y} dataKey={y} name={titleCase(y)} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={false} />)}
            </LineChart>
          ) : (
            <BarChart data={a.data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#eef1f6" vertical={false} />
              <XAxis dataKey={a.x} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={{ stroke: "#e2e6ee" }} interval={0} angle={a.data.length > 8 ? -30 : 0} textAnchor={a.data.length > 8 ? "end" : "middle"} height={a.data.length > 8 ? 64 : 30} />
              <YAxis tickFormatter={tick} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={false} width={60} />
              <Tooltip formatter={fmt} cursor={{ fill: "#f3f0fe" }} />
              {a.y.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {a.y.map((y, i) => (
                <Bar key={y} dataKey={y} name={titleCase(y)} stackId={a.chart_type === "stacked_bar" ? "s" : undefined} fill={PALETTE[i % PALETTE.length]} radius={a.chart_type === "stacked_bar" ? 0 : [3, 3, 0, 0]} maxBarSize={44}>
                  {/* a simple comparison reads better with the numbers on the bars */}
                  {a.y.length === 1 && a.chart_type === "bar" && a.data.length <= 12 && <LabelList dataKey={y} position="top" formatter={(v: unknown) => (typeof v === "number" ? (unit ? tick(v) : v.toLocaleString("en-IN")) : String(v ?? ""))} style={{ fontSize: 11, fontWeight: 600, fill: "#3b4150" }} />}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </Frame>
  );
}

/** compact: a follow-up card in the same chat keeps the headline and hides the detail sections behind a toggle. */
export function ScenarioCard({ a, onUse, compact }: { a: Extract<Artifact, { kind: "scenario" }>; onUse?: (r: Extract<Artifact, { kind: "scenario" }>) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(!compact);
  const { state } = useRfx();
  const ql = labelsFor(state!.cmp);
  const r = a.result;
  const ly = r.comparisons[0];
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 px-4 pt-4">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-medium text-fg-3">Award option{r.hypothetical && <Badge tone="info">Hypothetical: {r.hypothetical}</Badge>}{r.reference_only && <Badge tone="warning">Reference only</Badge>}</div>
          <div className="text-[14px] font-bold text-fg">{a.title}</div>
          {!!r.rules?.length && <div className="mt-0.5 max-w-[520px] text-[12px] text-fg-3">{r.rules.join("; ")}</div>}
        </div>
        <div className="text-right">
          <div className="tnum text-[22px] font-bold leading-7 text-fg">{money(r.total_value)}</div>
          {ly?.value != null && <div className={clsx("tnum text-[12.5px] font-semibold", (ly.scenario_vs_this_pct ?? 0) <= 0 ? "text-success" : "text-warning")}>{pct(ly.scenario_vs_this_pct)} vs current prices</div>}
        </div>
      </div>
      <div className="px-4 pt-3">
        <div className="flex h-2 overflow-hidden rounded-full bg-muted">{r.by_vendor.map((b, i) => <div key={b.vendor} style={{ width: `${b.share_pct}%`, background: PALETTE[i % PALETTE.length] }} />)}</div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
          {r.by_vendor.map((b, i) => <span key={b.vendor} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="font-semibold text-fg">{b.vendor}</span><span className="tnum text-fg-3">{b.lines} lines, {money(b.value)}</span></span>)}
        </div>
      </div>
      {r.reference_only && (
        <div className="mx-4 mt-3 rounded-[8px] border border-warning-bd bg-warning-bg px-3 py-2 text-[12.5px] text-fg">
          <span className="font-semibold">Cannot be recorded as the award.</span> {tidyDates(r.reference_only)}. It shows what the qualification rules cost; ask the supplier to fix the gap, then evaluate again.
        </div>
      )}
      {r.what_if_changes && (
        <div className="mx-4 mt-3 rounded-[8px] border border-info-bd bg-info-bg px-3 py-2 text-[12.5px] text-fg">
          <span className="font-semibold">Against today&apos;s assumptions:</span> {money(r.what_if_changes.total_today)} today, {money(r.what_if_changes.total_what_if)} in this what-if ({pct(r.what_if_changes.change_pct)}).{" "}
          {r.what_if_changes.lines.length ? <>{r.what_if_changes.lines.length} line{r.what_if_changes.lines.length === 1 ? " changes" : "s change"} supplier: {r.what_if_changes.lines.slice(0, 6).map((l) => `L${l.line_no} ${l.today} → ${l.what_if}`).join("; ")}{r.what_if_changes.lines.length > 6 ? "; and more" : ""}.</> : "No line changes supplier."}
        </div>
      )}
      {compact && (!!r.opportunities?.length || r.excluded_vendors.length > 0 || r.caveats.length > 0) && (
        <button onClick={() => setDetails(!details)} className="mt-3 flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-[12.5px] font-semibold text-fg-2 hover:bg-subtle">
          <ChevronDown className={clsx("size-4 transition-transform", details && "rotate-180")} />
          {details ? "Hide details" : [r.opportunities?.length ? `${r.opportunities.length} possible saving${r.opportunities.length === 1 ? "" : "s"}` : "", r.excluded_vendors.length ? `${r.excluded_vendors.length} excluded` : "", r.caveats.length ? `${r.caveats.length} consideration${r.caveats.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}
        </button>
      )}
      {details && (<>
      {!!r.opportunities?.length && (
        <div className="mt-3 border-t border-border px-4 py-3 text-[12.5px]">
          <div className="mb-1.5 font-semibold text-success">Possible savings to confirm</div>
          <ul className="space-y-1.5">
            {r.opportunities.map((o, i) => (
              <li key={i} className="flex items-baseline gap-2 text-fg-2">
                {o.value != null && <span className="tnum shrink-0 rounded-[4px] bg-success-bg px-1.5 text-[11px] font-semibold leading-[18px] text-success">up to {money(o.value)}</span>}
                <span className="min-w-0">{tidyDates(o.text)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(r.excluded_vendors.length > 0 || r.caveats.length > 0) && (
        <div className={clsx("mt-3 grid gap-x-8 gap-y-4 border-t border-border px-4 py-3 text-[12.5px]", r.excluded_vendors.length > 0 && r.caveats.length > 0 && "lg:grid-cols-2")}>
          {r.excluded_vendors.length > 0 && (
            <div className="min-w-0">
              <div className="mb-1.5 font-semibold text-fg-2">Excluded suppliers</div>
              <ul className="space-y-2">
                {r.excluded_vendors.map((e) => (
                  <li key={e.vendor} className="min-w-0">
                    <div className="font-semibold text-fg">{e.vendor}</div>
                    {e.reasons.map((x, k) => { const rr = excludedReason(x); return <div key={k} className="mt-0.5 flex items-baseline gap-2 text-fg-3"><span className={clsx("shrink-0 rounded-[4px] px-1.5 text-[11px] font-semibold leading-[18px]", rr.hard ? "bg-danger-bg text-danger" : "bg-muted text-fg-2")}>{rr.tag}</span><span className="min-w-0">{rr.text}</span></div>; })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.caveats.length > 0 && <div className="min-w-0"><div className="mb-1.5 font-semibold text-warning">Considerations</div><ul className="space-y-1">{r.caveats.map((c, i) => <li key={i} className="text-fg-3">{tidyDates(c)}</li>)}</ul></div>}
        </div>
      )}
      </>)}
      <div className="flex items-center gap-2 border-t border-border bg-subtle px-3 py-2">
        <Button variant="ghost" size="sm" icon={<ChevronDown className={clsx("size-4 transition-transform", open && "rotate-180")} />} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"} line awards</Button>
        {r.conditional_discounts_applied.length > 0 && <Badge tone="success">Rebate included</Badge>}
        <span className="ml-auto flex items-center gap-1">
          <DownloadXlsx build={(cmp) => ({ filename: `Scenario ${fileSlug(a.title)}`, sheets: scenarioSheets(cmp, r, a.title, (r.rules?.length ? r.rules : [scenarioRules(r)]).join("; ")) })} />
          {onUse && (r.hypothetical
            ? <span className="text-[12px] text-fg-3">What-if only: cannot be recorded</span>
            : r.reference_only
              ? <span className="text-[12px] text-fg-3">Reference only: cannot be recorded</span>
              : <Button size="sm" variant="primary" onClick={() => onUse(a)}>Make this the award decision</Button>)}
        </span>
      </div>
      {open && (
        <div className="scroll-thin max-h-[340px] overflow-auto border-t border-border">
          <table className="dt">
            <thead><tr><th className="num">Line</th><th>Item</th><th>Supplier</th><th className="num">Unit price</th><th className="num">{ql.value}</th><th>Next best</th><th><Tip content="How the price was arrived at. Anything other than As quoted relies on a conversion or assumption; hover a row for details."><span className="cursor-help border-b border-dotted border-fg-4">Price basis</span></Tip></th></tr></thead>
            <tbody>
              {r.awards.map((w) => (
                <tr key={w.line_no}>
                  <td className="num text-fg-3">{w.line_no}</td>
                  <td>{w.description.replace("Corrugated box ", "")}</td>
                  <td className="font-semibold">{w.vendor}</td>
                  <td className="num">{inr(w.unit_price)}</td>
                  <td className="num">{money(w.value)}</td>
                  <td className="text-fg-3">{w.runner_up ? `${w.runner_up.vendor} +${w.runner_up.gap_pct}%` : "None"}</td>
                  <td className="whitespace-nowrap">{(() => { const label = w.basis || (w.confidence === "high" ? "As quoted" : w.confidence === "medium" ? "Includes an assumption" : "Needs review"); const el = <span className={w.confidence === "low" ? "font-medium text-warning" : w.confidence === "medium" ? "text-fg-2" : "text-fg-3"}>{label}</span>; return w.confidence !== "high" && w.caveats[0] ? <Tip content={w.caveats[0].replace(/^(medium|low) confidence: /, "")}><span className="cursor-help border-b border-dotted border-fg-4">{el}</span></Tip> : el; })()}</td>
                </tr>
              ))}
              {r.uncovered_lines.map((u) => <tr key={u.line_no}><td className="num">{u.line_no}</td><td colSpan={6} className="text-warning">{u.description}: {u.reason}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function scenarioRules(r: ScenarioResult) {
  const p = r.params;
  return [
    ({ lowest_per_line: "Lowest price per line", best_k_vendors: `Lowest total with at most ${p.k ?? 2} suppliers`, single_vendor: "Single supplier" } as Record<string, string>)[p.strategy],
    p.require_questionnaire_pass ? (p.accept_borderline_questionnaire ? "qualified suppliers, including conditionally qualified" : "qualified suppliers only") : "questionnaire not required",
    p.exclude_trust_blocked !== false ? "high-risk suppliers excluded" : "high-risk suppliers allowed",
    p.require_kyb_verified ? "KYB-verified suppliers only" : "KYB-pending suppliers allowed (conditional)",
    p.exclude_vendors?.length ? `excluded on request: ${p.exclude_vendors.join(", ")}` : "",
    p.lines?.length ? `lines ${p.lines.join(", ")} only` : "",
  ].filter(Boolean).join("; ");
}

/** Engine reasons ("trust blocker: ...") as a short tag plus a readable sentence. */
export function excludedReason(x: string): { tag: string; text: string; hard: boolean } {
  const tidy = (t: string) => { const y = t.trim().replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, a, b, c) => new Date(`${a}-${b}-${c}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })); return y ? y[0].toUpperCase() + y.slice(1) : y; };
  const m = x.match(/^(trust blocker|KYB blocked|KYB pending|questionnaire not cleared):\s*(.*)$/i);
  if (m) {
    const k = m[1].toLowerCase();
    const partly = k === "questionnaire not cleared" && /^knockout question only partly met/i.test(m[2]);
    return { tag: k === "trust blocker" ? "Risk blocker" : k === "kyb blocked" ? "KYB blocked" : k === "kyb pending" ? "KYB pending" : partly ? "Conditional" : "Not qualified", text: tidy(m[2]), hard: k !== "kyb pending" && !partly };
  }
  if (/^no response/i.test(x)) return { tag: "No quotation", text: "Did not respond to this RFQ", hard: false };
  if (/^excluded by request/i.test(x)) return { tag: "Your choice", text: "Excluded in this scenario", hard: false };
  if (/^not in requested vendor set/i.test(x)) return { tag: "Your choice", text: "Not among the suppliers chosen for this scenario", hard: false };
  if (/^lead time/i.test(x)) return { tag: "Lead time", text: tidy(x), hard: false };
  if (/^(asks|payment terms)/i.test(x)) return { tag: "Payment terms", text: tidy(x), hard: false };
  return { tag: "Excluded", text: tidy(x), hard: false };
}

/** ISO dates from the engine ("2026-03-31") read better as "31 Mar 2026". */
function tidyDates(t: string) {
  return t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, a, b, c) => new Date(`${a}-${b}-${c}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));
}
