"use client";
import { useState } from "react";
import clsx from "clsx";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, Download, FileSignature } from "lucide-react";
import type { Artifact } from "@/lib/analyst";
import { inr, money, pct } from "./format";

export const PALETTE = ["#373192", "#9b38fc", "#f37a27", "#2d62ff", "#17845a", "#100e5b", "#c06bd8"];

export function ArtifactView({ a, onUseForAward }: { a: Artifact; onUseForAward?: (r: Extract<Artifact, { kind: "scenario" }>) => void }) {
  if (a.kind === "table") return <TableArt a={a} />;
  if (a.kind === "chart") return <ChartArt a={a} />;
  if (a.kind === "file")
    return (
      <a href={a.url} className="panel flex items-center gap-3 p-3 hover:border-indigo">
        <span className="grid size-9 place-items-center rounded-lg bg-green-soft text-green"><Download className="size-4" /></span>
        <span><span className="block text-[13.5px] font-bold text-ink">{a.title}</span><span className="text-[12px] text-ink-3">{a.name}</span></span>
      </a>
    );
  return <ScenarioCard a={a} onUse={onUseForAward} />;
}

function fmtCell(v: unknown, col: string) {
  if (typeof v === "number") {
    if (/inr|price|value|total|cost|saving|amount|rate/i.test(col)) return Math.abs(v) >= 1e5 ? money(v) : inr(v);
    if (/pct|percent|%/i.test(col)) return `${v.toFixed(1)}%`;
    return v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  return v == null ? "—" : String(v);
}

function TableArt({ a }: { a: Extract<Artifact, { kind: "table" }> }) {
  const [all, setAll] = useState(false);
  const rows = all ? a.rows : a.rows.slice(0, 12);
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-line px-4 py-2.5 text-[13.5px] font-extrabold text-indigo">{a.title}</div>
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead><tr>{a.columns.map((c) => <th key={c} className="whitespace-nowrap border-b border-line bg-canvas px-3 py-2 text-left font-bold text-ink-2">{c.replace(/_/g, " ")}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line-2">
                {r.map((v, j) => <td key={j} className={clsx("px-3 py-1.5", typeof v === "number" && "num text-right")}>{fmtCell(v, a.columns[j])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.rows.length > 12 && <button className="w-full py-2 text-[12.5px] font-bold text-indigo hover:bg-lav" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${a.rows.length} rows`}</button>}
    </div>
  );
}

function ChartArt({ a }: { a: Extract<Artifact, { kind: "chart" }> }) {
  const big = a.data.some((d) => a.y.some((y) => Math.abs(Number(d[y])) >= 1e5));
  const tick = (v: number) => (big ? (Math.abs(v) >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : `${(v / 1e5).toFixed(0)}L`) : v.toLocaleString("en-IN"));
  return (
    <div className="panel p-4">
      <div className="mb-2 text-[13.5px] font-extrabold text-indigo">{a.title}</div>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          {a.chart_type === "line" ? (
            <LineChart data={a.data}>
              <CartesianGrid stroke="#eef1f7" vertical={false} />
              <XAxis dataKey={a.x} tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={tick} tick={{ fontSize: 11 }} width={56} />
              <Tooltip formatter={(v) => (typeof v === "number" ? (big ? money(v) : inr(v)) : String(v))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {a.y.map((y, i) => <Line key={y} dataKey={y} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={false} />)}
            </LineChart>
          ) : (
            <BarChart data={a.data}>
              <CartesianGrid stroke="#eef1f7" vertical={false} />
              <XAxis dataKey={a.x} tick={{ fontSize: 11 }} interval={0} angle={a.data.length > 8 ? -30 : 0} textAnchor={a.data.length > 8 ? "end" : "middle"} height={a.data.length > 8 ? 60 : 30} />
              <YAxis tickFormatter={tick} tick={{ fontSize: 11 }} width={56} />
              <Tooltip formatter={(v) => (typeof v === "number" ? (big ? money(v) : inr(v)) : String(v))} cursor={{ fill: "#efeefa" }} />
              {a.y.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {a.y.map((y, i) => <Bar key={y} dataKey={y} stackId={a.chart_type === "stacked_bar" ? "s" : undefined} fill={PALETTE[i % PALETTE.length]} radius={a.chart_type === "stacked_bar" ? 0 : [4, 4, 0, 0]} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {a.y_label && <div className="text-center text-[11.5px] text-ink-3">{a.y_label}</div>}
    </div>
  );
}

export function ScenarioCard({ a, onUse }: { a: Extract<Artifact, { kind: "scenario" }>; onUse?: (r: Extract<Artifact, { kind: "scenario" }>) => void }) {
  const [open, setOpen] = useState(false);
  const r = a.result;
  const ly = r.comparisons[0];
  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-start gap-4 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] text-ink-3">Scenario</div>
          <div className="text-[15px] font-extrabold text-indigo">{a.title}</div>
        </div>
        <div className="text-right">
          <div className="num text-[24px] font-black leading-none text-ink">{money(r.total_value)}</div>
          {ly?.value != null && <div className={clsx("num mt-1 text-[12.5px] font-bold", (ly.scenario_vs_this_pct ?? 0) <= 0 ? "text-green" : "text-[#b4530f]")}>{pct(ly.scenario_vs_this_pct)} vs last year&apos;s prices</div>}
        </div>
      </div>
      <div className="px-4 pt-3">
        <div className="flex h-3 overflow-hidden rounded-full bg-line-2">
          {r.by_vendor.map((b, i) => <div key={b.vendor} style={{ width: `${b.share_pct}%`, background: PALETTE[i % PALETTE.length] }} title={`${b.vendor} ${b.share_pct}%`} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
          {r.by_vendor.map((b, i) => (
            <span key={b.vendor} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} /><b className="text-ink">{b.vendor}</b><span className="num text-ink-2">{b.lines} lines, {money(b.value)}</span></span>
          ))}
        </div>
      </div>
      {(r.excluded_vendors.length > 0 || r.caveats.length > 0 || r.conditional_discounts_applied.length > 0) && (
        <div className="mt-3 grid gap-3 border-t border-line-2 px-4 py-3 text-[12.5px] md:grid-cols-2">
          {r.excluded_vendors.length > 0 && (
            <div>
              <div className="mb-1 font-bold text-ink-2">Left out</div>
              {r.excluded_vendors.map((e) => <div key={e.vendor} className="text-ink-2"><b className="text-ink">{e.vendor}:</b> {e.reasons.join("; ")}</div>)}
            </div>
          )}
          <div>
            {r.conditional_discounts_applied.length > 0 && <><div className="mb-1 font-bold text-ink-2">Rebates earned by this award</div>{r.conditional_discounts_applied.map((d) => <div key={d.vendor} className="text-ink-2">{d.vendor}: {d.percent}% ({money(d.saving)})</div>)}</>}
            {r.caveats.length > 0 && <><div className="mb-1 mt-1 font-bold text-[#b4530f]">Watch-outs</div>{r.caveats.map((c, i) => <div key={i} className="text-ink-2">{c}</div>)}</>}
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-line-2 px-4 py-2">
        <button className="btn btn-quiet btn-sm" onClick={() => setOpen(!open)}><ChevronDown className={clsx("size-3.5 transition-transform", open && "rotate-180")} />{open ? "Hide" : "Show"} line-by-line award</button>
        {onUse && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => onUse(a)}><FileSignature className="size-3.5" />Use for award memo</button>}
      </div>
      {open && (
        <div className="scroll-thin max-h-[360px] overflow-auto border-t border-line-2">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-canvas"><tr>{["Line", "Item", "Awarded to", "₹/unit", "Annual value", "Next best", "Confidence"].map((h) => <th key={h} className="px-3 py-1.5 text-left font-bold text-ink-2">{h}</th>)}</tr></thead>
            <tbody>
              {r.awards.map((w) => (
                <tr key={w.line_no} className="border-b border-line-2">
                  <td className="num px-3 py-1.5 text-ink-3">{w.line_no}</td>
                  <td className="px-3 py-1.5">{w.description.replace("Corrugated box ", "")}</td>
                  <td className="px-3 py-1.5 font-bold">{w.vendor}</td>
                  <td className="num px-3 py-1.5 text-right">{inr(w.unit_price)}</td>
                  <td className="num px-3 py-1.5 text-right">{money(w.value)}</td>
                  <td className="px-3 py-1.5 text-ink-2">{w.runner_up ? `${w.runner_up.vendor} +${w.runner_up.gap_pct}%` : "none"}</td>
                  <td className={clsx("px-3 py-1.5", w.confidence === "low" ? "font-bold text-[#b4530f]" : w.confidence === "medium" ? "text-indigo" : "text-green")}>{w.confidence}</td>
                </tr>
              ))}
              {r.uncovered_lines.map((u) => <tr key={u.line_no} className="border-b border-line-2 bg-orange-soft/40"><td className="num px-3 py-1.5">{u.line_no}</td><td className="px-3 py-1.5" colSpan={6}>{u.description}: {u.reason}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
