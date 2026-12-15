"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ExternalLink, PencilLine, Undo2, X } from "lucide-react";
import { post, useRfx } from "./store";
import { FormatIcon, SevIcon } from "./bits";
import { inr } from "./format";

const CONF = {
  high: { t: "High confidence", c: "bg-green-soft text-green" },
  medium: { t: "Medium confidence", c: "bg-lav text-indigo" },
  low: { t: "Needs a human", c: "bg-orange-soft text-[#b4530f]" },
};

export function EvidenceDrawer() {
  const { state, drawer, closeCell, id, refresh, toast } = useRfx();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState("");
  const [reason, setReason] = useState("");
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    setEditing(false); setVal(""); setReason(""); setZoom(false);
  }, [drawer?.vendor_id, drawer?.line_no]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && closeCell();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [closeCell]);
  if (!drawer || !state) return null;
  const { cmp, messages } = state;
  const c = cmp.cells.find((x) => x.vendor_id === drawer.vendor_id && x.line_no === drawer.line_no);
  const v = cmp.vendors.find((x) => x.vendor.id === drawer.vendor_id);
  const l = cmp.lines.find((x) => x.line_no === drawer.line_no);
  if (!c || !v || !l) return null;
  const msg = messages.find((m) => m.id === c.source?.message_id);
  const att = msg?.attachments.find((a) => a.name === c.source?.doc);
  const isImg = att && /\.(jpe?g|png)$/i.test(att.name);
  const row = cmp.cells.filter((x) => x.line_no === l.line_no && x.normalized != null && cmp.vendors.find((vv) => vv.vendor.id === x.vendor_id)?.trust.level !== "blocked").sort((a, b) => a.normalized! - b.normalized!);
  const best = row[0]?.normalized;

  async function saveOverride() {
    const n = Number(val);
    if (!n || n <= 0) return toast("Enter the verified price per piece, ex-GST, delivered");
    if (!reason.trim()) return toast("Say why, for the audit trail");
    await post(`/api/rfx/${id}/override`, { vendor_id: c!.vendor_id, line_no: c!.line_no, field: "normalized", value: n, reason });
    await refresh();
    toast("Override saved and logged");
    setEditing(false);
  }
  async function removeOverride() {
    await post(`/api/rfx/${id}/override`, { vendor_id: c!.vendor_id, line_no: c!.line_no, field: "normalized" }, "DELETE");
    await refresh();
    toast("Override removed");
  }

  const highlight = (text: string, needle: string | undefined) => {
    if (!needle) return text;
    const i = text.indexOf(needle.trim());
    if (i < 0) return text;
    return (
      <>
        {text.slice(0, i)}
        <mark className="rounded bg-orange-soft px-0.5 text-ink">{needle.trim()}</mark>
        {text.slice(i + needle.trim().length)}
      </>
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-30 bg-navy/20" onClick={closeCell} />
      <aside role="dialog" aria-label="Price evidence" className="scroll-thin fixed right-0 top-0 z-40 h-screen w-[520px] overflow-y-auto border-l border-line bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-4">
          <div>
            <div className="text-[12.5px] text-ink-2">{v.vendor.short} on line {l.line_no}</div>
            <div className="text-[16px] font-extrabold text-indigo">{l.description}</div>
            <div className="text-[12.5px] text-ink-3">{l.annual_qty.toLocaleString("en-IN")} {l.uom}s a year</div>
          </div>
          <button className="btn btn-quiet btn-sm" onClick={closeCell} aria-label="Close"><X className="size-4" /></button>
        </div>
        <div className="space-y-6 px-6 py-5">
          <section>
            <div className="flex items-end gap-3">
              <div className="num text-[34px] font-black leading-none text-ink">{c.normalized != null ? inr(c.normalized) : c.quoted || "No price"}</div>
              {c.normalized != null && <div className="pb-1 text-[12.5px] text-ink-2">per {l.uom}, ex-GST, delivered Chakan</div>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={clsx("chip", CONF[c.confidence].c)}>{CONF[c.confidence].t}</span>
              {c.quoted && <span className="chip bg-line-2 text-ink-2">Quoted as {c.quoted}</span>}
              {best != null && c.normalized != null && c.normalized > best && <span className="chip bg-line-2 text-ink-2">+{(((c.normalized - best) / best) * 100).toFixed(1)}% vs lowest awardable</span>}
              {best != null && c.normalized === best && <span className="chip bg-lav text-indigo">Best on this line</span>}
            </div>
            {c.reasons.length > 0 && (
              <ul className="mt-3 space-y-1 text-[13px] text-ink-2">
                {c.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            )}
          </section>

          {c.source && (
            <section>
              <h3 className="mb-2 text-[13px] font-extrabold">Where this came from</h3>
              <div className="rounded-xl border border-line bg-canvas p-3">
                <div className="flex items-center gap-2 text-[13px] font-bold">
                  <FormatIcon name={c.source.doc || ""} />
                  <span className="truncate">{c.source.doc}</span>
                  {att?.url && <a className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-blue" href={att.url} target="_blank" rel="noreferrer">Open original <ExternalLink className="size-3.5" /></a>}
                </div>
                <div className="mt-0.5 text-[12px] text-ink-3">{c.source.locator}{c.source.legibility && c.source.legibility !== "not_applicable" ? `, read as ${c.source.legibility}` : ""}</div>
                <blockquote className="mt-2 border-l-2 border-orange pl-3 text-[13.5px] text-ink">&ldquo;{c.source.verbatim}&rdquo;</blockquote>
                {isImg && att?.url && (
                  <button className="mt-3 block w-full overflow-hidden rounded-lg border border-line" onClick={() => setZoom(!zoom)} title="Click to zoom">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={att.url} alt={`Photo of ${v.vendor.short}'s rate card`} className={clsx("w-full", zoom ? "" : "max-h-[260px] object-cover object-top")} />
                  </button>
                )}
                {c.source.doc === "email body" && msg && (
                  <pre className="mt-3 max-h-[220px] overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 font-sans text-[12.5px] text-ink-2">{highlight(msg.body, c.source.verbatim)}</pre>
                )}
              </div>
            </section>
          )}

          {c.steps.length > 0 && (
            <section>
              <h3 className="mb-2 text-[13px] font-extrabold">How we got to this number</h3>
              <ol className="space-y-0">
                {c.steps.map((s, i) => (
                  <li key={i} className="relative border-l border-line pb-3 pl-4 last:pb-0">
                    <span className={clsx("absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-white", s.assumption ? "bg-orange" : i === c.steps.length - 1 ? "bg-indigo" : "bg-ink-3")} />
                    <div className="text-[13px] text-ink-2">{s.label}{s.assumption && <span className="ml-1.5 chip h-[18px] bg-orange-soft px-1.5 text-[11px] text-[#b4530f]">Assumption</span>}</div>
                    <div className="num text-[13.5px] font-bold text-ink">{s.value}</div>
                  </li>
                ))}
              </ol>
              {c.steps.some((s) => s.assumption) && <p className="mt-2 text-[12.5px] text-ink-3">Assumptions are editable in Compare, under Assumptions, and every change is logged.</p>}
            </section>
          )}

          {c.conditional.length > 0 && (
            <section>
              <h3 className="mb-2 text-[13px] font-extrabold">Conditional discounts, not applied here</h3>
              {c.conditional.map((d, i) => <div key={i} className="text-[13px] text-ink-2">{d.percent}% if {d.condition}</div>)}
            </section>
          )}

          {c.flags.length > 0 && (
            <section>
              <h3 className="mb-2 text-[13px] font-extrabold">Flags</h3>
              <ul className="space-y-2">
                {c.flags.map((f, i) => (
                  <li key={i} className="flex gap-2 text-[13px]"><SevIcon s={f.severity} className="mt-0.5 size-4 shrink-0" /><span>{f.message}</span></li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-[13px] font-extrabold">Everyone on line {l.line_no}</h3>
            <table className="w-full text-[13px]">
              <tbody>
                {cmp.vendors.map((vv) => {
                  const x = cmp.cells.find((y) => y.vendor_id === vv.vendor.id && y.line_no === l.line_no)!;
                  return (
                    <tr key={vv.vendor.id} className={clsx("border-b border-line-2", vv.vendor.id === v.vendor.id && "bg-lav/60")}>
                      <td className="py-1.5 pl-2">{vv.vendor.short}</td>
                      <td className="num py-1.5 pr-2 text-right font-bold">{x.normalized != null ? inr(x.normalized) : <span className="font-normal text-ink-3">{x.quoted || x.status.replace("_", " ")}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="border-t border-line pt-4">
            {c.overridden ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-lav p-3 text-[13px]">
                <span>Overridden by {c.overridden.actor}: {c.overridden.reason}</span>
                <button className="btn btn-quiet btn-sm" onClick={removeOverride}><Undo2 className="size-3.5" />Undo</button>
              </div>
            ) : editing ? (
              <div className="space-y-2">
                <label className="block text-[12.5px] font-bold text-ink-2">Verified price per {l.uom}, ex-GST, delivered (₹)
                  <input autoFocus className="num mt-1 h-9 w-full rounded-lg border border-line px-3 text-[14px]" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} />
                </label>
                <label className="block text-[12.5px] font-bold text-ink-2">Why (kept in the audit trail)
                  <input className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-[14px]" placeholder="e.g. confirmed on call with Santosh, 16 Dec" value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="flex gap-2"><button className="btn btn-primary btn-sm" onClick={saveOverride}>Save override</button><button className="btn btn-quiet btn-sm" onClick={() => setEditing(false)}>Cancel</button></div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}><PencilLine className="size-3.5" />Correct this price</button>
                <Link className="btn btn-quiet btn-sm" href={`/rfx/${id}/review?vendor=${v.vendor.id}`} onClick={closeCell}>Ask {v.vendor.short}</Link>
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}
