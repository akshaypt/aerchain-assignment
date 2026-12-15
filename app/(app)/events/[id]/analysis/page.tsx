"use client";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { labelsFor } from "@/lib/qty";
import clsx from "clsx";
import { AlertTriangle, Download, Info, Maximize2, Minimize2, SlidersHorizontal } from "lucide-react";
import { LINE_GROUPS, analysisSheet, fileSlug } from "@/lib/exportSheets";
import { downloadWorkbook } from "@/components/download";
import { post, useRfx } from "@/components/store";
import { Button, ButtonLink, Card, Dialog, Empty, Field, Input, Segmented, Switch, Tip } from "@/components/ui";
import { ConfidenceIcon, FileIcon, RISK, qualification, responseFormat } from "@/components/domain";
import { inr, money } from "@/components/format";
import type { Cell, RfxLine } from "@/lib/types";

const GROUPS = LINE_GROUPS;

export default function AnalysisPage() {
  const { state, id, openCell, changed, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const [mode, setMode] = useState<"normalized" | "quoted">("normalized");
  const [hideRisk, setHideRisk] = useState(false);
  const [showLy, setShowLy] = useState(true);
  const [assumptions, setAssumptions] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [full, setFull] = useState(false);
  const [dense, setDense] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridH, setGridH] = useState<number | null>(null);
  // One scroll area: the grid takes exactly the space left in the window, so the page itself does not scroll.
  useLayoutEffect(() => {
    if (full) return;
    const fit = () => {
      const el = gridRef.current; if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const main = el.closest("main");
      const pb = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      setGridH(Math.max(260, Math.floor(window.innerHeight - top - pb - 1)));
    };
    fit();
    // re-fit when anything above the grid changes height (web fonts loading, wrapping controls, banners)
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, [full, hideRisk, showLy]);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [full]);
  const vendors = cmp.vendors.filter((v) => !(hideRisk && v.trust.level === "blocked"));
  const cell = (vid: string, n: number) => cmp.cells.find((c) => c.vendor_id === vid && c.line_no === n)!;
  const base = (n: number) => cmp.baseline.find((b) => b.line_no === n);
  const vname = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;
  const hasBase = cmp.baseline.some((b) => b.status === "matched");
  const range = useMemo(() => {
    const m = new Map<number, { lo: number; hi: number }>();
    for (const l of cmp.lines) {
      const xs = vendors.filter((v) => v.trust.level !== "blocked").map((v) => cell(v.vendor.id, l.line_no)).filter((c) => c.normalized != null).map((c) => c.normalized!);
      if (xs.length) m.set(l.line_no, { lo: Math.min(...xs), hi: Math.max(...xs) });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmp, vendors.length]);
  const review = cmp.cells.filter((c) => c.normalized != null && c.confidence === "low").length;
  const assumed = cmp.cells.filter((c) => c.confidence === "medium").length;

  if (!cmp.vendors.some((v) => v.responded))
    return <Card><Empty title="No responses yet" description="The comparison appears when suppliers' quotations are added under Responses." action={<ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink>} /></Card>;
  return (
    <div className={full ? "fixed inset-0 z-[45] flex flex-col gap-3 bg-bg px-5 py-4" : "space-y-2.5"}>
      {full && (
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0"><div className="truncate text-[15px] font-bold text-fg">{cmp.rfx.title}</div><div className="text-[12px] text-fg-3">Bid analysis, full screen. Press Esc to exit.</div></div>
          <Button icon={<Minimize2 className="size-4" />} onClick={() => setFull(false)}>Exit full screen</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented label="Price view" value={mode} onChange={setMode} options={[{ value: "normalized", label: "Normalized" }, { value: "quoted", label: "As quoted" }]} />
        {hasBase && <Switch id="ly" checked={showLy} onChange={setShowLy} label="Current price" />}
        <Switch id="risk" checked={hideRisk} onChange={setHideRisk} label="Hide high-risk" />
        <Switch id="dense" checked={dense} onChange={setDense} label="Compact rows" />
        <div className="ml-auto flex gap-2">
          <Button icon={<SlidersHorizontal className="size-4" />} onClick={() => setAssumptions(true)}>Assumptions</Button>
          <Button icon={<Download className="size-4" />} loading={exporting} onClick={async () => {
            setExporting(true);
            try { await downloadWorkbook({ filename: `Bid analysis ${fileSlug(cmp.rfx.ref)}`, sheets: [analysisSheet(cmp, { mode, hideRisk, showLy: showLy && hasBase })] }); } catch (e) { toast((e as Error).message); }
            setExporting(false);
          }}>Export</Button>
          {!full && <Button variant="primary" icon={<Maximize2 className="size-4" />} onClick={() => setFull(true)}>Full screen</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-fg-3">
        <Tip content="Unit prices in ₹ per piece or set, excluding GST, delivered to Chakan, after unconditional discounts. Select a price to see its source and calculation."><span className="inline-flex cursor-help items-center gap-1 border-b border-dotted border-fg-4">₹ per unit, ex-GST, delivered</span></Tip>
        <span className="inline-flex items-center gap-1.5"><span className="rounded-[3px] bg-success-bg px-1 text-[11px] font-bold text-success">₹</span>Lowest per line</span>
        <span className="inline-flex items-center gap-1.5"><span className="text-[11px] font-semibold text-danger">₹</span>Highest</span>
        <span className="inline-flex items-center gap-1.5"><Info className="size-3.5 text-info" />Assumption applied ({assumed})</span>
        <span className="inline-flex items-center gap-1.5"><AlertTriangle className="size-3.5 text-warning" />Needs review ({review})</span>
      </div>

      <Card flush className={clsx("overflow-hidden", full && "flex min-h-0 flex-1 flex-col")} bodyClass={full ? "flex min-h-0 flex-1 flex-col" : undefined}>
        <div ref={gridRef} className={clsx("scroll-thin overflow-auto overscroll-contain", full && "min-h-0 flex-1")} style={full ? undefined : { height: gridH ?? 560 }}>
          <table className="dt">
            <thead>
              <tr>
                <th className="sticky left-0 !z-[4] w-[280px] min-w-[260px] border-r border-border bg-subtle align-bottom">Item<div className="mt-0.5 text-[12px] font-normal text-fg-3">{labelsFor(cmp).qty}</div></th>
                {showLy && hasBase && <th className="num align-bottom"><Tip content="What we pay today for the same item and specification, whichever supplier holds it. Weighted by contracted volumes."><span className="cursor-help border-b border-dotted border-fg-4">Current price</span></Tip></th>}
                {vendors.map((v) => {
                  const f = responseFormat(state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in").flatMap((m) => m.attachments.map((a) => a.name)));
                  const q = qualification(v.questionnaire);
                  const r = RISK[v.trust.level];
                  return (
                    <th key={v.vendor.id} className="min-w-[132px] border-l border-border align-bottom font-normal">
                      <div className="truncate text-[13px] font-bold text-fg" title={v.vendor.name}>{v.vendor.short}</div>
                      <div className="mt-0.5 flex items-center gap-1 text-[12px] text-fg-3"><FileIcon name={f.file} className="size-3" />{f.label}, {v.lines_quoted}/{cmp.lines.length}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-[12px] font-medium">
                        <span className={clsx("size-2 shrink-0 rounded-full", r.tone === "danger" ? "bg-danger" : r.tone === "warning" ? "bg-warning" : r.tone === "success" ? "bg-success" : "bg-fg-4")} />
                        <span className="truncate text-fg-2" title={`${r.label}. ${q.label}`}>{r.label.replace(" risk", "")} risk, {q.label === "Conditionally qualified" ? "conditional" : q.label === "Questionnaire pending" ? "no questionnaire" : q.label.toLowerCase()}</span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((g) => (
                <Fragment key={g.key}>
                  <tr><td colSpan={1 + (showLy && hasBase ? 1 : 0) + vendors.length} className="bg-muted !p-0"><div className="sticky left-0 w-fit px-3 py-1.5 text-[12px] font-semibold text-fg-2">{g.label}</div></td></tr>
                  {cmp.lines.filter(g.test).map((l) => (
                    <tr key={l.line_no}>
                      <td className={clsx("sticky left-0 z-[1] border-r border-border bg-white", dense ? "!py-1" : "!py-2")}>
                        <div className={clsx("flex gap-2.5", dense && "whitespace-nowrap")}><span className="tnum w-5 shrink-0 pt-px text-right text-fg-4">{l.line_no}</span><span className={clsx("min-w-0", dense && "flex items-baseline")}><span className={clsx("text-fg", dense ? "truncate" : "block")} title={l.description}>{l.description.replace("Corrugated box ", "").replace(/ \(for line \d+\)/, "")}</span><span className={clsx("tnum text-[12px] text-fg-3", dense ? "ml-2 shrink-0" : "block")}>{l.annual_qty.toLocaleString("en-IN")} {l.uom === "set" ? "sets" : "pcs"}</span></span></div>
                      </td>
                      {showLy && hasBase && (() => {
                        const b = base(l.line_no);
                        if (!b || b.status === "none") return <td className="num text-fg-4">None</td>;
                        if (b.status === "spec_changed") return <td className="num text-fg-4"><Tip content="The item was contracted with a different specification, so its old price is not comparable."><span className="cursor-help">Spec changed</span></Tip></td>;
                        return <td className="num text-fg-3"><Tip content={<span className="block max-w-[280px]">{b.contracts.map((c) => <span key={c.contract_ref + c.vendor_id} className="block">{vname(c.vendor_id)}: {inr(c.price)} for {c.qty.toLocaleString("en-IN")} pcs ({c.contract_ref}, {c.valid_from} to {c.valid_to})</span>)}{b.contracts.length > 1 && <span className="mt-1 block">Shown: volume-weighted average.</span>}</span>}><span className="cursor-help">{inr(b.price)}</span></Tip></td>;
                      })()}
                      {vendors.map((v) => (
                        <PriceCell key={v.vendor.id} dense={dense} c={cell(v.vendor.id, l.line_no)} rng={range.get(l.line_no)} blocked={v.trust.level === "blocked"} mode={mode} changed={changed.has(`${v.vendor.id}:${l.line_no}`)} onOpen={() => openCell(v.vendor.id, l.line_no)} />
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky bottom-0 left-0 z-[4] border-r border-t border-border bg-subtle px-3 py-2.5 font-semibold text-fg"><Tip content="Totals are not comparable when suppliers price different lines. Use the AI analyst or Award to compare like-for-like options."><span className="cursor-help border-b border-dotted border-fg-4">{labelsFor(cmp).value} of priced lines</span></Tip></td>
                {showLy && hasBase && <td className="sticky bottom-0 z-[2] border-t border-border bg-subtle" />}
                {vendors.map((v) => <td key={v.vendor.id} className="tnum sticky bottom-0 z-[2] border-l border-t border-border bg-subtle px-3 py-2.5 text-right font-bold text-fg">{money(v.total_normalized_quoted_lines)}<div className="text-[11.5px] font-medium text-fg-3">{v.lines_quoted} of {cmp.lines.length} lines</div></td>)}
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <AssumptionsDialog open={assumptions} onOpenChange={setAssumptions} onSaved={async () => { await refresh(); toast("Assumptions updated. Affected prices were recalculated."); }} />
    </div>
  );
}

function PriceCell({ c, rng, mode, changed, onOpen, blocked, dense }: { c: Cell; rng?: { lo: number; hi: number }; mode: "normalized" | "quoted"; changed: boolean; onOpen: () => void; blocked: boolean; dense?: boolean }) {
  const isLo = !blocked && c.normalized != null && rng && Math.abs(c.normalized - rng.lo) < 0.005 && rng.hi > rng.lo;
  const isHi = !blocked && c.normalized != null && rng && Math.abs(c.normalized - rng.hi) < 0.005 && rng.hi > rng.lo;
  const delta = c.normalized != null && rng && !isLo ? ((c.normalized - rng.lo) / rng.lo) * 100 : null;
  const priced = c.normalized != null && c.status !== "regret" && c.status !== "no_response" && c.status !== "not_quoted" && c.status !== "included_free";
  let main: React.ReactNode, sub: React.ReactNode = null;
  if (c.status === "no_response") main = <span className="text-fg-4">No response</span>;
  else if (c.status === "regret") main = <span className="text-fg-3">Declined</span>;
  else if (c.status === "not_quoted") main = <span className="font-medium text-warning">Not quoted</span>;
  else if (c.status === "included_free") { main = <span className="font-medium text-warning">Free</span>; sub = "with conditions"; }
  else if (mode === "quoted") main = <span className="text-fg-2">{c.quoted}</span>;
  else {
    main = <span className={clsx("tnum", blocked ? "text-fg-3" : isLo ? "font-bold text-success" : isHi ? "font-semibold text-danger" : "font-semibold text-fg")}>{inr(c.normalized)}</span>;
    sub = c.overridden ? "Corrected" : blocked ? "Not awardable" : isLo ? "Lowest" : delta != null ? (delta < 0.05 ? "Equal lowest" : `+${delta.toFixed(1)}%`) : "";
  }
  return (
    <td className={clsx("border-l border-border !p-0", isLo && mode === "normalized" && "bg-success-bg/60", blocked && "bg-muted/50", changed && "flash")}>
      <button onClick={onOpen} className={clsx("flex w-full text-right transition-colors hover:bg-brand-50/70 focus-visible:bg-brand-50/70", dense ? "min-h-[32px] items-center justify-end gap-2 px-3 py-1" : "min-h-[46px] flex-col items-end justify-center px-3 py-1.5")} aria-label={`Line ${c.line_no}, view price details`}>
        {main}
        <span className={clsx("flex items-center gap-1 text-[11.5px] text-fg-3", dense ? "min-w-[52px] justify-end" : "h-4")}>
          <span className="tnum">{sub}</span>
          {priced && <ConfidenceIcon c={c.confidence} reasons={c.reasons} />}
        </span>
      </button>
    </td>
  );
}

function AssumptionsDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => Promise<void> }) {
  const { state, id } = useRfx();
  const a = state!.cmp.rfx.assumptions;
  const usd = state!.cmp.fx.find((f) => f.pair === "USD/INR");
  const [f, setF] = useState({ usd: String(usd?.rate ?? ""), freight: String(a.freight_inr_per_kg_default), duty: String(Math.round(a.import_duty_rate * 100)), clearing: String(Math.round(a.import_clearing_rate * 100)), gst: String(Math.round(a.gst_rate * 100)), floor: String(a.kraft_board_floor_inr_per_kg) });
  const [busy, setBusy] = useState(false);
  const fld = (k: keyof typeof f, label: string, hint: string) => <Field label={label} hint={hint} htmlFor={`a-${k}`}><Input id={`a-${k}`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Normalization assumptions" description="Used only where a supplier did not state the value. Changes recalculate all affected prices and are recorded in the audit log." width={600}
      footer={<><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
        setBusy(true);
        await post(`/api/rfx/${id}/settings`, { fx_usd_inr: Number(f.usd), assumptions: { freight_inr_per_kg_default: Number(f.freight), import_duty_rate: Number(f.duty) / 100, import_clearing_rate: Number(f.clearing) / 100, gst_rate: Number(f.gst) / 100, kraft_board_floor_inr_per_kg: Number(f.floor) } });
        await onSaved(); setBusy(false); onOpenChange(false);
      }}>Save and recalculate</Button></>}>
      <div className="grid grid-cols-2 gap-4">
        {fld("usd", "USD to INR rate", `${usd?.source || ""}, ${usd?.as_of || ""}`)}
        {fld("freight", "Freight (₹ per kg)", "For ex-works quotes without a freight rate")}
        {fld("duty", "Import duty (%)", "Applied to CIF value")}
        {fld("clearing", "Clearing and inland haulage (%)", "Port to Chakan")}
        {fld("gst", "GST rate (%)", "Used to remove GST from inclusive quotes")}
        {fld("floor", "Board cost floor (₹ per kg)", "Prices below this are flagged")}
      </div>
    </Dialog>
  );
}
