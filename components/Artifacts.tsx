"use client";
import { useState } from "react";
import clsx from "clsx";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
import { inr, money, pct } from "./format";

export const PALETTE = ["#4316d8", "#9b38fc", "#f37a27", "#2753d6", "#0f7a4f", "#100e5b", "#c06bd8"];

export function ArtifactView({ a, onUseForAward }: { a: Artifact; onUseForAward?: (r: Extract<Artifact, { kind: "scenario" }>) => void }) {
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
  return <ScenarioCard a={a} onUse={onUseForAward} />;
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
  const big = a.data.some((d) => a.y.some((y) => Math.abs(Number(d[y])) >= 1e5));
  const tick = (v: number) => (big ? (Math.abs(v) >= 1e7 ? `${(v / 1e7).toFixed(1)} Cr` : `${(v / 1e5).toFixed(0)} L`) : v.toLocaleString("en-IN"));
  const fmt = (v: unknown) => (typeof v === "number" ? (big ? money(v) : inr(v)) : String(v));
  return (
    <Frame title={a.title} action={<DownloadXlsx label="Download data" build={() => ({ filename: fileSlug(a.title) || "chart-data", sheets: [tableSheet(a.title, [titleCase(a.x), ...a.y.map(titleCase)], a.data.map((d) => [d[a.x], ...a.y.map((y) => d[y])]))] })} />}>
      <div className="h-[300px] px-2 pb-2 pt-4">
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
            <BarChart data={a.data}>
              <CartesianGrid stroke="#eef1f6" vertical={false} />
              <XAxis dataKey={a.x} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={{ stroke: "#e2e6ee" }} interval={0} angle={a.data.length > 8 ? -30 : 0} textAnchor={a.data.length > 8 ? "end" : "middle"} height={a.data.length > 8 ? 64 : 30} />
              <YAxis tickFormatter={tick} tick={{ fontSize: 11, fill: "#7b8291" }} tickLine={false} axisLine={false} width={60} />
              <Tooltip formatter={fmt} cursor={{ fill: "#f3f0fe" }} />
              {a.y.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {a.y.map((y, i) => <Bar key={y} dataKey={y} name={titleCase(y)} stackId={a.chart_type === "stacked_bar" ? "s" : undefined} fill={PALETTE[i % PALETTE.length]} radius={a.chart_type === "stacked_bar" ? 0 : [3, 3, 0, 0]} maxBarSize={44} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </Frame>
  );
}

export function ScenarioCard({ a, onUse }: { a: Extract<Artifact, { kind: "scenario" }>; onUse?: (r: Extract<Artifact, { kind: "scenario" }>) => void }) {
  const [open, setOpen] = useState(false);
  const { state } = useRfx();
  const ql = labelsFor(state!.cmp);
  const r = a.result;
  const ly = r.comparisons[0];
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 px-4 pt-4">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-medium text-fg-3">Award option{r.hypothetical && <Badge tone="info">Hypothetical: {r.hypothetical}</Badge>}</div>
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
          {r.caveats.length > 0 && <div className="min-w-0"><div className="mb-1.5 font-semibold text-warning">Considerations</div><ul className="space-y-1">{r.caveats.map((c, i) => <li key={i} className="text-fg-3">{c}</li>)}</ul></div>}
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-border bg-subtle px-3 py-2">
        <Button variant="ghost" size="sm" icon={<ChevronDown className={clsx("size-4 transition-transform", open && "rotate-180")} />} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"} line awards</Button>
        {r.conditional_discounts_applied.length > 0 && <Badge tone="success">Rebate included</Badge>}
        <span className="ml-auto flex items-center gap-1">
          <DownloadXlsx build={(cmp) => ({ filename: `Scenario ${fileSlug(a.title)}`, sheets: scenarioSheets(cmp, r, a.title, (r.rules?.length ? r.rules : [scenarioRules(r)]).join("; ")) })} />
          {onUse && (r.hypothetical
            ? <span className="text-[12px] text-fg-3">What-if only: cannot be recorded</span>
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
    return { tag: k === "trust blocker" ? "Risk blocker" : k === "kyb blocked" ? "KYB blocked" : k === "kyb pending" ? "KYB pending" : "Not qualified", text: tidy(m[2]), hard: k !== "kyb pending" };
  }
  if (/^no response/i.test(x)) return { tag: "No quotation", text: "Did not respond to this RFQ", hard: false };
  if (/^excluded by request/i.test(x)) return { tag: "Your choice", text: "Excluded in this scenario", hard: false };
  if (/^not in requested vendor set/i.test(x)) return { tag: "Your choice", text: "Not among the suppliers chosen for this scenario", hard: false };
  if (/^lead time/i.test(x)) return { tag: "Lead time", text: tidy(x), hard: false };
  if (/^(asks|payment terms)/i.test(x)) return { tag: "Payment terms", text: tidy(x), hard: false };
  return { tag: "Excluded", text: tidy(x), hard: false };
}
