"use client";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Popover } from "radix-ui";
import { Download, Maximize2, Minimize2, Settings2, SlidersHorizontal } from "lucide-react";
import { labelsFor } from "@/lib/qty";
import { LINE_GROUPS, analysisSheet, fileSlug } from "@/lib/exportSheets";
import { downloadWorkbook } from "@/components/download";
import { post, useRfx } from "@/components/store";
import { Button, ButtonLink, Card, Dialog, Empty, Field, IconButton, Input, Segmented, Switch, Tip } from "@/components/ui";
import { FileIcon, RISK, qualification, responseFormat } from "@/components/domain";
import { inr, money } from "@/components/format";
import type { Cell, VendorSummary } from "@/lib/types";
import { awardable } from "@/lib/sensitivity";

/**
 * Bid analysis: a single, quiet comparison grid. One scroll area (the page itself does not scroll),
 * one line per row, the lowest price per line as a green pill, everything secondary in the View menu.
 */
export default function AnalysisPage() {
  const { state, id, openCell, changed, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const ql = labelsFor(cmp);
  const [mode, setMode] = useState<"normalized" | "quoted">("normalized");
  const [hideRisk, setHideRisk] = useState(false);
  const [showBase, setShowBase] = useState(true);
  const [dense, setDense] = useState(false);
  const [full, setFull] = useState(false);
  const [assumptions, setAssumptions] = useState(false);
  const [exporting, setExporting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridH, setGridH] = useState<number | null>(null);

  // short windows start in compact rows
  useEffect(() => { if (window.innerHeight < 820) setDense(true); }, []);

  // one scroll area: the grid takes exactly the height left in the window
  useLayoutEffect(() => {
    if (full) return;
    const fit = () => {
      const el = gridRef.current; if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const main = el.closest("main");
      const pb = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      setGridH(Math.max(220, Math.floor(window.innerHeight - top - pb - 1)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, [full]);

  // full screen: real browser full screen where allowed, a full-window view otherwise; Esc exits
  useEffect(() => {
    if (!full) return;
    // Esc closes an open menu, dialog or panel first; only then does it leave full screen
    const layerOpen = () => !!document.querySelector("[data-radix-popper-content-wrapper], [role=dialog]");
    let layerWasOpen = false;
    const onKeyCapture = (e: KeyboardEvent) => { if (e.key === "Escape") layerWasOpen = layerOpen(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !layerWasOpen) setFull(false); };
    const onFs = () => { if (!document.fullscreenElement && !layerWasOpen && !layerOpen()) setFull(false); };
    window.addEventListener("keydown", onKeyCapture, true);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    document.body.style.overflow = "hidden";
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onKeyCapture, true);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = "";
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [full]);

  const vendors = cmp.vendors.filter((v) => !(hideRisk && !awardable(v)));
  const cell = (vid: string, n: number) => cmp.cells.find((c) => c.vendor_id === vid && c.line_no === n)!;
  const hasBase = cmp.baseline.some((b) => b.status === "matched");
  const withBase = showBase && hasBase;
  const vname = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;
  const range = useMemo(() => {
    const m = new Map<number, { lo: number; hi: number }>();
    for (const l of cmp.lines) {
      const xs = vendors.filter((v) => awardable(v)).map((v) => cell(v.vendor.id, l.line_no)).filter((c) => c.normalized != null).map((c) => c.normalized!);
      if (xs.length) m.set(l.line_no, { lo: Math.min(...xs), hi: Math.max(...xs) });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmp, vendors.length]);
  const review = cmp.cells.filter((c) => c.normalized != null && c.confidence === "low").length;
  const assumed = cmp.cells.filter((c) => c.confidence === "medium").length;
  const rowH = dense ? "h-9" : "h-11";

  if (!cmp.vendors.some((v) => v.responded))
    return <Card><Empty title="No quotations yet" description="The comparison appears when suppliers' quotations are added under Responses." action={<ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink>} /></Card>;

  return (
    <div ref={rootRef} className={full ? "fixed inset-0 z-[45] flex flex-col gap-3 bg-bg p-4" : "space-y-3"}>
      {/* toolbar: one quiet row */}
      <div className="flex items-center gap-3">
        {full && <div className="mr-2 min-w-0 max-w-[340px]"><div className="truncate text-[14px] font-bold text-fg">{cmp.rfx.title}</div><div className="text-[11.5px] text-fg-3">Bid analysis. Esc to exit.</div></div>}
        <Segmented label="Price view" value={mode} onChange={setMode} options={[{ value: "normalized", label: "Normalized" }, { value: "quoted", label: "As quoted" }]} />
        <Popover.Root>
          <Popover.Trigger asChild><Button icon={<Settings2 className="size-4" />}>View</Button></Popover.Trigger>
          <Popover.Portal>
            <Popover.Content align="start" sideOffset={6} collisionPadding={12} className="fade-in z-[60] max-h-[var(--radix-popover-content-available-height)] w-[320px] overflow-y-auto rounded-[10px] border border-border bg-white p-4 shadow-lg">
              <div className="space-y-3">
                {hasBase && <Switch id="v-base" checked={showBase} onChange={setShowBase} label="Show current contract price" />}
                <Switch id="v-risk" checked={hideRisk} onChange={setHideRisk} label="Hide non-awardable suppliers" />
                <Switch id="v-dense" checked={dense} onChange={setDense} label="Compact rows" />
              </div>
              <div className="mt-4 border-t border-border pt-3 text-[12.5px] text-fg-2">
                <div className="mb-2 font-semibold text-fg">How to read the grid</div>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2"><span className="tnum rounded-full bg-success-bg px-2 py-px text-[12px] font-bold text-success">₹6.25</span>Lowest price for the line</li>
                  <li className="flex items-center gap-2"><span className="tnum text-[12px] font-semibold text-danger">₹7.07</span>Highest price for the line</li>
                  <li className="flex items-center gap-2"><span className="tnum text-[12px] font-semibold text-fg underline decoration-info decoration-dotted underline-offset-4">₹7.26</span>Assumption applied ({assumed})</li>
                  <li className="flex items-center gap-2"><span className="inline-flex items-center gap-1 text-[12px] font-semibold text-fg"><span className="size-1.5 rounded-full bg-warning" />₹4.24</span>Needs review ({review})</li>
                  <li className="text-fg-3">+% is the gap to the lowest price among suppliers who can be awarded under the RFQ's rules (greyed columns cannot). ₹ per unit, ex-GST, delivered, after unconditional discounts.</li>
                </ul>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        {mode === "normalized" && (
          <div className="hidden min-w-0 items-center gap-3.5 overflow-hidden whitespace-nowrap text-[12px] text-fg-3 xl:flex" aria-label="Legend">
            <span className="inline-flex items-center gap-1.5"><span className="rounded-full bg-success-bg px-1.5 font-bold text-success">₹</span>Lowest eligible</span>
            <span className="inline-flex items-center gap-1.5"><span className="font-semibold text-fg-2">+4%</span>gap</span>
            <span className="inline-flex items-center gap-1.5"><span className="underline decoration-info/60 decoration-dotted underline-offset-[4px]">₹</span>assumption</span>
            <span className="inline-flex items-center"><Tip content="Low confidence: set aside in awards until it is confirmed or corrected"><span className="inline-flex cursor-help items-center gap-1.5"><span className="size-1.5 rounded-full bg-warning" />needs review</span></Tip></span>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button icon={<SlidersHorizontal className="size-4" />} onClick={() => setAssumptions(true)}>Assumptions</Button>
          <Button icon={<Download className="size-4" />} loading={exporting} onClick={async () => {
            setExporting(true);
            try { await downloadWorkbook({ filename: `Bid analysis ${fileSlug(cmp.rfx.ref)}`, sheets: [analysisSheet(cmp, { mode, hideRisk, showLy: withBase })] }); } catch (e) { toast((e as Error).message); }
            setExporting(false);
          }}>Export</Button>
          {full
            ? <Button icon={<Minimize2 className="size-4" />} onClick={() => setFull(false)}>Exit full screen</Button>
            : <Tip content="Full screen"><IconButton label="Full screen" className="size-9 border border-border-strong bg-white text-fg hover:bg-subtle" onClick={() => setFull(true)}><Maximize2 className="size-4" /></IconButton></Tip>}
        </div>
      </div>

      <div className={clsx("overflow-hidden rounded-[12px] border border-border bg-white shadow-sm", full && "flex min-h-0 flex-1 flex-col")}>
        <div ref={gridRef} className={clsx("scroll-thin overflow-auto overscroll-contain", full && "min-h-0 flex-1")} style={full ? undefined : { height: gridH ?? 520 }}>
          <table className="table-fixed border-separate border-spacing-0 text-[13px]" style={{ width: 318 + (withBase ? 80 : 0) + vendors.length * 166, minWidth: "100%" }}>
            <colgroup>
              <col style={{ width: 318 }} />
              {withBase && <col style={{ width: 80 }} />}
              {vendors.map((v) => <col key={v.vendor.id} style={{ width: 166 }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-[4] border-b border-r border-border bg-white px-4 py-2.5 text-left align-bottom text-[12px] font-semibold text-fg-3"><div className="flex items-end justify-between gap-3"><span>Item</span><span className="whitespace-nowrap text-right">{ql.qty}</span></div></th>
                {withBase && <th className="sticky top-0 z-[3] border-b border-border bg-white px-3 py-2.5 text-right align-bottom text-[12px] font-semibold text-fg-3"><Tip content="What we pay today for the same item and specification, whichever supplier holds it, volume-weighted across current contracts."><span className="cursor-help border-b border-dotted border-fg-4">Current</span></Tip></th>}
                {vendors.map((v) => <SupplierHead key={v.vendor.id} v={v} file={responseFormat(state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in").flatMap((m) => m.attachments.map((a) => a.name)))} />)}
              </tr>
            </thead>
            <tbody>
              {LINE_GROUPS.map((g) => {
                const lines = cmp.lines.filter(g.test);
                if (!lines.length) return null;
                return (
                  <Fragment key={g.key}>
                    <tr><td colSpan={1 + (withBase ? 1 : 0) + vendors.length} className="border-b border-border bg-subtle p-0"><div className="sticky left-0 w-fit px-4 py-1.5 text-[12px] font-semibold text-fg-2">{g.label} <span className="font-normal text-fg-3">· {lines.length}</span></div></td></tr>
                    {lines.map((l) => {
                      const b = cmp.baseline.find((x) => x.line_no === l.line_no);
                      return (
                        <tr key={l.line_no} className="group">
                          <td className={clsx("sticky left-0 z-[1] border-b border-r border-border bg-white px-4 group-hover:bg-subtle", rowH)}>
                            <div className="flex items-baseline gap-2.5 whitespace-nowrap">
                              <span className="tnum w-5 shrink-0 text-right text-[12px] text-fg-4">{l.line_no}</span>
                              <span className="min-w-0 truncate text-fg" title={l.description}>{l.description.replace("Corrugated box ", "").replace(/ \(for line \d+\)/, "")}</span>
                              <span className="tnum ml-auto shrink-0 pl-3 text-[12px] text-fg-3">{l.annual_qty.toLocaleString("en-IN")}</span>
                            </div>
                          </td>
                          {withBase && (
                            <td className={clsx("tnum border-b border-border px-3 text-right text-fg-3 group-hover:bg-subtle", rowH)}>
                              {b?.status === "matched"
                                ? <Tip content={<span className="block max-w-[280px]">{b.contracts.map((c) => <span key={c.contract_ref + c.vendor_id} className="block">{vname(c.vendor_id)}: {inr(c.price)} for {c.qty.toLocaleString("en-IN")} ({c.contract_ref}, {c.valid_from} to {c.valid_to})</span>)}{b.contracts.length > 1 && <span className="mt-1 block">Volume-weighted average.</span>}</span>}><span className="cursor-help">{inr(b.price)}</span></Tip>
                                : <span className="text-fg-4">{b?.status === "spec_changed" ? "Spec changed" : "None"}</span>}
                            </td>
                          )}
                          {vendors.map((v) => <PriceCell key={v.vendor.id} unmatched={!!v.unmatched_items} c={cell(v.vendor.id, l.line_no)} rng={range.get(l.line_no)} blocked={!awardable(v)} mode={mode} rowH={rowH} changed={changed.has(`${v.vendor.id}:${l.line_no}`)} onOpen={() => openCell(v.vendor.id, l.line_no)} />)}
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky bottom-0 left-0 z-[4] border-r border-t border-border bg-subtle px-4 py-2.5 text-[12.5px] font-semibold text-fg-2"><Tip content="Suppliers price different lines, so these totals are not like-for-like. Use the AI analyst or Award for comparable options."><span className="cursor-help border-b border-dotted border-fg-4">{ql.value} of priced lines</span></Tip></td>
                {withBase && <td className="sticky bottom-0 z-[2] border-t border-border bg-subtle" />}
                {vendors.map((v) => (
                  <td key={v.vendor.id} className="tnum sticky bottom-0 z-[2] border-l border-t border-border bg-subtle px-3 py-2.5 text-right">
                    <span className={clsx("font-bold", !awardable(v) ? "text-fg-3" : "text-fg")}>{money(v.total_normalized_quoted_lines)}</span>
                    <Tip content={`Priced ${v.lines_quoted} of ${cmp.lines.length} lines`}><span className={clsx("ml-1.5 cursor-help text-[11.5px]", v.lines_quoted < cmp.lines.length ? "font-semibold text-warning" : "text-fg-4")}>{v.lines_quoted}/{cmp.lines.length}</span></Tip>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <AssumptionsDialog open={assumptions} onOpenChange={setAssumptions} onSaved={async () => { await refresh(); toast("Assumptions updated. Affected prices were recalculated."); }} />
    </div>
  );
}

function SupplierHead({ v, file }: { v: VendorSummary; file: { file: string; label: string } }) {
  const q = qualification(v.questionnaire);
  const r = RISK[v.trust.level];
  const blocked = v.trust.level === "blocked";
  const chip = blocked ? { t: "Not awardable", c: "bg-danger-bg text-danger", why: `Blocked by a risk check: ${v.trust.checks.find((c) => c.severity === "blocker")?.label || "high risk"}. Cannot be awarded under any rule.` }
    : v.questionnaire.mode === "none" || v.questionnaire.mode === "info" ? { t: "Eligible", c: "bg-success-bg text-success", why: v.questionnaire.mode === "none" ? "This RFQ has no supplier questionnaire, so there is no qualification step." : "Questionnaire answers are for information only and do not decide qualification." }
    : q.label === "Qualified" ? { t: "Qualified", c: "bg-success-bg text-success", why: "Met the questionnaire's qualification rules." }
    : q.label === "Conditionally qualified" ? { t: "Conditional", c: "bg-warning-bg text-warning", why: "A knockout question is only partly met. Included only if the award allows conditionally qualified suppliers." }
    : !v.questionnaire.submitted ? { t: "No questionnaire", c: "bg-muted text-fg-2", why: "Questionnaire not received, so the supplier cannot qualify under the RFQ's rules. Prices are shown for reference." }
    : { t: "Not qualified", c: "bg-muted text-fg-2", why: `${v.questionnaire.reasons[0] || "The qualification rules were not met"}. The supplier cannot be awarded under the RFQ's rules; prices are shown for reference.` };
  return (
    <th className="sticky top-0 z-[3] whitespace-nowrap border-b border-l border-border bg-white px-3 py-2.5 text-right align-bottom font-normal">
      <Tip content={<span className="block max-w-[280px]"><span className="block font-semibold">{v.vendor.name}</span><span className="block">{chip.t}: {chip.why}</span><span className="block text-white/80">{r.label}. Response: {file.label}, {v.lines_quoted} of {v.lines_total} lines priced{v.unmatched_items ? `; ${v.unmatched_items.count} quoted item${v.unmatched_items.count > 1 ? "s" : ""} match no RFQ line` : ""}.</span></span>}>
        <span className="inline-flex cursor-default flex-col items-end gap-1">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-fg"><span className={clsx("size-2 rounded-full", r.tone === "danger" ? "bg-danger" : r.tone === "warning" ? "bg-warning" : r.tone === "success" ? "bg-success" : "bg-fg-4")} />{v.vendor.short}<FileIcon name={file.file} className="size-3.5" /></span>
          <span className={clsx("rounded-full px-2 py-px text-[11px] font-semibold", chip.c)}>{chip.t}</span>
        </span>
      </Tip>
    </th>
  );
}

function PriceCell({ c, rng, mode, changed, onOpen, blocked, rowH, unmatched }: { c: Cell; rng?: { lo: number; hi: number }; mode: "normalized" | "quoted"; changed: boolean; onOpen: () => void; blocked: boolean; rowH: string; unmatched?: boolean }) {
  const isLo = !blocked && c.normalized != null && rng && Math.abs(c.normalized - rng.lo) < 0.005 && rng.hi > rng.lo;
  const isHi = !blocked && c.normalized != null && rng && Math.abs(c.normalized - rng.hi) < 0.005 && rng.hi > rng.lo;
  const delta = c.normalized != null && rng && rng.hi > rng.lo && !isLo && !blocked ? ((c.normalized - rng.lo) / rng.lo) * 100 : null;
  const why = c.confidence === "high" ? "" : `${c.confidence === "low" ? "Needs review" : "Assumption applied"}: ${c.reasons.slice(0, 2).join("; ")}`;
  let body: React.ReactNode;
  if (c.status === "no_response") body = <span className="text-[12px] text-fg-4">No response</span>;
  else if (c.status === "regret") body = <span className="text-[12px] text-fg-4">Declined</span>;
  // the quote prices items that fit no RFQ line: say so, rather than suggest the supplier skipped this line
  else if (c.status === "not_quoted" && unmatched) body = <span className="text-[12px] text-warning" title="The quotation has no item matching this line. Its items describe other products; see Clarifications.">No match</span>;
  else if (c.status === "not_quoted") body = <span className="text-[12px] text-warning">Not quoted</span>;
  else if (c.status === "included_free") body = <span className="text-[12px] text-warning">Free, conditional</span>;
  else if (mode === "quoted") body = <span className="max-w-[180px] truncate text-[12.5px] text-fg-2" title={c.quoted || ""}>{c.quoted}</span>;
  else body = (
    <>
      {delta != null && delta >= 0.05 && <span className="tnum text-[11.5px] text-fg-4">+{delta.toFixed(1)}%</span>}
      <span className={clsx("tnum inline-flex items-center gap-1",
        isLo ? "rounded-full bg-success-bg px-2 py-0.5 font-bold text-success" : isHi ? "font-semibold text-danger" : blocked ? "text-fg-4" : "font-semibold text-fg",
        c.confidence === "medium" && !isLo && "underline decoration-info/50 decoration-dotted underline-offset-[5px]",
        c.confidence === "medium" && isLo && "underline decoration-success/50 decoration-dotted underline-offset-[5px]")}>
        {c.confidence === "low" && <span className="size-1.5 rounded-full bg-warning" />}
        {inr(c.normalized)}{c.overridden && <span className="text-[10px] font-semibold text-brand">edited</span>}
      </span>
    </>
  );
  return (
    <td className={clsx("border-b border-l border-border p-0 group-hover:bg-subtle", blocked && "bg-subtle/60", changed && "flash")}>
      <button onClick={onOpen} title={why || undefined} aria-label={`Line ${c.line_no}${isLo ? ", lowest" : isHi ? ", highest" : ""}${why ? `, ${why}` : ""}. View price details`}
        className={clsx("flex w-full items-center justify-end gap-2.5 px-3 text-right transition-colors hover:bg-brand-50 focus-visible:bg-brand-50", rowH)}>
        {body}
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
