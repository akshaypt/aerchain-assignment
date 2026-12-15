"use client";
import { Fragment, useMemo, useState } from "react";
import clsx from "clsx";
import { Download, SlidersHorizontal } from "lucide-react";
import { post, useRfx } from "@/components/store";
import { ConfMark, FormatIcon, PageHead, QBadge, TrustBadge, vendorFormat } from "@/components/bits";
import { inr, money } from "@/components/format";
import type { Cell, RfxLine } from "@/lib/types";

const GROUPS: { key: string; label: string; test: (l: RfxLine) => boolean }[] = [
  { key: "3", label: "3-ply boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 3 },
  { key: "5", label: "5-ply boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 5 },
  { key: "7", label: "7-ply heavy-duty boxes", test: (l) => l.spec.type === "RSC" && l.spec.ply === 7 },
  { key: "x", label: "Mailers, partitions, pads and sleeves", test: (l) => l.spec.type !== "RSC" },
];

export default function ComparePage() {
  const { state, id, openCell, changed, refresh, toast } = useRfx();
  const [mode, setMode] = useState<"normalized" | "quoted">("normalized");
  const [hideBlocked, setHideBlocked] = useState(false);
  const [showAssumptions, setShowAssumptions] = useState(false);
  const cmp = state!.cmp;
  const vendors = cmp.vendors.filter((v) => !(hideBlocked && v.trust.level === "blocked"));
  const files = (vid: string) => state!.messages.filter((m) => m.vendor_id === vid && m.direction === "in").flatMap((m) => m.attachments.map((a) => a.name));
  const cell = (vid: string, n: number) => cmp.cells.find((c) => c.vendor_id === vid && c.line_no === n)!;
  const bestOf = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of cmp.lines) {
      const xs = cmp.cells.filter((c) => c.line_no === l.line_no && c.normalized != null && vendors.some((v) => v.vendor.id === c.vendor_id && v.trust.level !== "blocked")).map((c) => c.normalized!);
      if (xs.length) m.set(l.line_no, Math.min(...xs));
    }
    return m;
  }, [cmp, vendors]);
  const stats = useMemo(() => {
    const low = cmp.cells.filter((c) => c.confidence === "low" && c.status !== "no_response" && c.status !== "regret").length;
    const med = cmp.cells.filter((c) => c.confidence === "medium").length;
    const priced = cmp.cells.filter((c) => c.normalized != null).length;
    return { low, med, priced };
  }, [cmp]);

  return (
    <div>
      <PageHead
        title="Compare quotes"
        sub={<>Five vendors, five formats, one basis: <b className="text-ink">₹ per piece, ex-GST, delivered to Chakan</b>, after unconditional discounts. Click any price to see where it came from and how it was converted.</>}
        actions={
          <>
            <div className="flex rounded-[10px] border border-line bg-white p-0.5" role="tablist" aria-label="Price view">
              {(["normalized", "quoted"] as const).map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} className={clsx("h-8 rounded-lg px-3 text-[13px] font-bold", mode === m ? "bg-lav text-indigo" : "text-ink-2")} onClick={() => setMode(m)}>
                  {m === "normalized" ? "Normalized" : "As quoted"}
                </button>
              ))}
            </div>
            <button className="btn btn-quiet" onClick={() => setShowAssumptions(!showAssumptions)}><SlidersHorizontal className="size-4" />Assumptions</button>
            <a className="btn btn-ghost" href={`/api/rfx/${id}/export`}><Download className="size-4" />Excel</a>
          </>
        }
      />
      {showAssumptions && <Assumptions onSaved={async () => { await refresh(); toast("Assumptions updated. Affected prices recalculated."); }} />}

      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-ink-2">
        <span><b className="num text-ink">{stats.priced}</b> comparable prices</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[#b9b6e6]" /> <b className="num text-ink">{stats.med}</b> rest on a stated assumption</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-orange" /> <b className="num text-ink">{stats.low}</b> need a human</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded bg-lav-2" /> lowest among vendors you can award to</span>
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={hideBlocked} onChange={(e) => setHideBlocked(e.target.checked)} className="accent-[#3b03c5]" /> Hide trust-blocked vendors
        </label>
      </div>

      <div className="panel scroll-thin overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10 bg-white">
            <tr>
              <th className="sticky left-0 z-10 min-w-[290px] border-b border-line bg-white px-4 py-3 text-left align-bottom font-bold text-ink-2">Line</th>
              <th className="border-b border-line px-3 py-3 text-right align-bottom font-bold text-ink-2">Qty / yr</th>
              {vendors.map((v) => {
                const f = vendorFormat(v, files(v.vendor.id));
                return (
                  <th key={v.vendor.id} className={clsx("min-w-[148px] border-b border-l border-line px-3 py-3 text-left align-bottom font-normal", v.trust.level === "blocked" && "bg-red-soft/40")}>
                    <div className="text-[14px] font-extrabold text-indigo">{v.vendor.short}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[12px] text-ink-2"><FormatIcon name={f.icon} className="size-3.5" />{f.label}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1"><TrustBadge level={v.trust.level} /><QBadge q={v.questionnaire} /></div>
                    <div className="mt-1.5 text-[12px] text-ink-2"><b className="num text-ink">{v.lines_quoted}</b>/30 priced</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((g) => {
              const ls = cmp.lines.filter(g.test);
              return (
                <Fragment key={g.key}>
                  <tr>
                    <td colSpan={2 + vendors.length} className="sticky left-0 border-b border-line bg-canvas px-4 py-1.5 text-[12.5px] font-bold text-ink-2">{g.label}</td>
                  </tr>
                  {ls.map((l) => (
                    <tr key={l.line_no} className="group">
                      <td className="sticky left-0 z-[1] border-b border-line-2 bg-white px-4 py-2 group-hover:bg-canvas">
                        <span className="num mr-2 text-ink-3">{String(l.line_no).padStart(2, "0")}</span>
                        <span className="text-ink">{l.description.replace("Corrugated box RSC ", "RSC ").replace(/ \(for line \d+\)/, "")}</span>
                      </td>
                      <td className="num border-b border-line-2 px-3 py-2 text-right text-ink-2 group-hover:bg-canvas">{(l.annual_qty / 1000).toFixed(1)}k</td>
                      {vendors.map((v) => (
                        <PriceCell key={v.vendor.id} c={cell(v.vendor.id, l.line_no)} best={bestOf.get(l.line_no)} blocked={v.trust.level === "blocked"} mode={mode} changed={changed.has(`${v.vendor.id}:${l.line_no}`)} onOpen={() => openCell(v.vendor.id, l.line_no)} />
                      ))}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 border-t border-line bg-white px-4 py-3 font-bold text-ink-2" colSpan={2}>Annual value of the lines each vendor priced</td>
              {vendors.map((v) => (
                <td key={v.vendor.id} className="num border-l border-t border-line px-3 py-3 text-right font-extrabold text-ink">{money(v.total_normalized_quoted_lines)}<div className="text-[11.5px] font-semibold text-ink-3">{v.lines_quoted} lines</div></td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-3">Totals are not directly comparable when coverage differs. Use Ask the analyst or Award for like-for-like scenarios.</p>
    </div>
  );
}

function PriceCell({ c, best, mode, changed, onOpen, blocked }: { c: Cell; best?: number; mode: "normalized" | "quoted"; changed: boolean; onOpen: () => void; blocked: boolean }) {
  const isBest = !blocked && c.normalized != null && best != null && Math.abs(c.normalized - best) < 0.005;
  const delta = c.normalized != null && best ? ((c.normalized - best) / best) * 100 : null;
  let body: React.ReactNode;
  if (c.status === "no_response") body = <span className="text-ink-3">No response</span>;
  else if (c.status === "regret") body = <span className="italic text-ink-3">Regret</span>;
  else if (c.status === "not_quoted") body = <span className="font-semibold text-[#b4530f]">Not quoted</span>;
  else if (c.status === "included_free") body = <span className="font-semibold text-[#b4530f]">Free*</span>;
  else if (mode === "quoted") body = <span className="text-ink-2">{c.quoted}</span>;
  else
    body = (
      <span className="inline-flex flex-col items-end">
        <span className={clsx("num", isBest ? "font-extrabold text-indigo" : "font-semibold text-ink", c.confidence !== "high" && "underline decoration-dotted underline-offset-4", c.confidence === "low" ? "decoration-orange" : "decoration-[#b9b6e6]")}>
          {inr(c.normalized)}
        </span>
        <span className="num text-[11px] text-ink-3">
          {c.status === "inferred" ? "last year's rate" : c.overridden ? "verified" : isBest ? "lowest" : delta != null ? (Math.abs(delta) < 0.05 ? "matches lowest" : `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)}%`) : ""}
        </span>
      </span>
    );
  return (
    <td className={clsx("border-b border-l border-line-2 p-0", isBest && mode === "normalized" && "bg-lav-2/70", blocked && "bg-red-soft/25 opacity-60", changed && "just-changed")}>
      <button onClick={onOpen} className="flex h-full min-h-[46px] w-full items-center justify-end gap-1.5 px-3 py-1.5 text-right hover:bg-lav/70" title={c.reasons.join("\n") || undefined}>
        <ConfMark c={c.confidence === "low" && (c.status === "regret" || c.status === "no_response") ? "high" : c.confidence} />
        {body}
      </button>
    </td>
  );
}

function Assumptions({ onSaved }: { onSaved: () => Promise<void> }) {
  const { state, id } = useRfx();
  const a = state!.cmp.rfx.assumptions;
  const usd = state!.cmp.fx.find((f) => f.pair === "USD/INR");
  const [f, setF] = useState({ usd: String(usd?.rate ?? ""), freight: String(a.freight_inr_per_kg_default), duty: String(Math.round(a.import_duty_rate * 100)), clearing: String(Math.round(a.import_clearing_rate * 100)), gst: String(Math.round(a.gst_rate * 100)), floor: String(a.kraft_board_floor_inr_per_kg) });
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof f, label: string, hint: string) => (
    <label className="block">
      <span className="text-[12.5px] font-bold text-ink-2">{label}</span>
      <input className="num mt-1 h-9 w-full rounded-lg border border-line px-3" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      <span className="text-[11.5px] text-ink-3">{hint}</span>
    </label>
  );
  return (
    <div className="panel mb-4 p-5">
      <div className="mb-3 text-[13.5px] text-ink-2">These assumptions only fill gaps the vendors left. Every cell that uses one is marked, and changes re-price instantly and are logged.</div>
      <div className="grid grid-cols-6 gap-4">
        {field("usd", "USD/INR", usd?.source || "")}
        {field("freight", "Freight ₹/kg", "when quoted ex-works")}
        {field("duty", "Import duty %", "BCD + SWS on CIF")}
        {field("clearing", "Clearing %", "port + inland haulage")}
        {field("gst", "GST %", "to strip GST-inclusive quotes")}
        {field("floor", "Board cost ₹/kg", "sanity floor")}
      </div>
      <button className="btn btn-primary mt-4" disabled={busy} onClick={async () => {
        setBusy(true);
        await post(`/api/rfx/${id}/settings`, { fx_usd_inr: Number(f.usd), assumptions: { freight_inr_per_kg_default: Number(f.freight), import_duty_rate: Number(f.duty) / 100, import_clearing_rate: Number(f.clearing) / 100, gst_rate: Number(f.gst) / 100, kraft_board_floor_inr_per_kg: Number(f.floor) } });
        await onSaved();
        setBusy(false);
      }}>Apply and re-price</button>
    </div>
  );
}
