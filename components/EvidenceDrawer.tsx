"use client";
import { useEffect, useState } from "react";
import { labelsFor } from "@/lib/qty";
import Link from "next/link";
import clsx from "clsx";
import { Tabs } from "radix-ui";
import { AlertTriangle, ExternalLink, Info, ShieldAlert } from "lucide-react";
import { post, useRfx } from "./store";
import { Badge, Button, Dialog, Field, Input, Sheet } from "./ui";
import { FileIcon } from "./domain";
import { inr } from "./format";
import { awardable as canAward } from "@/lib/sensitivity";

const CONF = {
  high: { label: "High confidence", tone: "success" as const, help: "Read directly from the source and verified. No assumptions applied." },
  medium: { label: "Assumption applied", tone: "info" as const, help: "The price depends on a stated assumption. See Calculation." },
  low: { label: "Needs review", tone: "warning" as const, help: "Confirm with the supplier or correct the price before awarding." },
};

export function EvidenceSheet() {
  const { state, drawer, closeCell, id, refresh, toast } = useRfx();
  const [tab, setTab] = useState("summary");
  const [correcting, setCorrecting] = useState(false);
  const [val, setVal] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTab("summary"); setVal(""); setReason(""); }, [drawer?.vendor_id, drawer?.line_no]);
  if (!state) return null;
  const { cmp, messages } = state;
  const c = drawer && cmp.cells.find((x) => x.vendor_id === drawer.vendor_id && x.line_no === drawer.line_no);
  const v = drawer && cmp.vendors.find((x) => x.vendor.id === drawer.vendor_id);
  const l = drawer && cmp.lines.find((x) => x.line_no === drawer.line_no);
  const open = !!(c && v && l);
  const msg = c ? messages.find((m) => m.id === c.source?.message_id) : undefined;
  const att = msg?.attachments.find((a) => a.name === c?.source?.doc);
  const isImg = !!att && /\.(jpe?g|png)$/i.test(att.name);
  const row = l ? cmp.vendors.map((vv) => ({ vv, x: cmp.cells.find((y) => y.vendor_id === vv.vendor.id && y.line_no === l.line_no)! })) : [];
  // "lowest" means lowest among suppliers who can be awarded under the RFQ's rules
  const awardable = row.filter((r) => r.x.normalized != null && canAward(r.vv)).map((r) => r.x.normalized!);
  const best = awardable.length ? Math.min(...awardable) : null;

  async function save() {
    if (!c) return;
    const n = Number(val);
    if (!(n > 0)) return toast("Enter a valid unit price.");
    setBusy(true);
    await post(`/api/rfx/${id}/override`, { vendor_id: c.vendor_id, line_no: c.line_no, field: "normalized", value: n, reason });
    await refresh();
    setBusy(false);
    setCorrecting(false);
    toast("Price corrected. The change is recorded in the audit log.");
  }
  async function undo() {
    if (!c) return;
    await post(`/api/rfx/${id}/override`, { vendor_id: c.vendor_id, line_no: c.line_no, field: "normalized" }, "DELETE");
    await refresh();
    toast("Correction removed.");
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => !o && closeCell()} title={l ? `Line ${l.line_no}: ${l.description}` : ""} subtitle={v?.vendor.name} width={600}
        headerExtra={
          open && (
            <Tabs.Root value={tab} onValueChange={setTab}>
              <Tabs.List className="flex gap-1 border-b border-border px-5">
                {[["summary", "Summary"], ["source", "Source"], ["calc", "Calculation"]].map(([k, t]) => (
                  <Tabs.Trigger key={k} value={k} className="relative h-10 px-3 text-[13.5px] font-semibold text-fg-3 data-[state=active]:text-brand data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:-bottom-px data-[state=active]:after:h-0.5 data-[state=active]:after:bg-brand">{t}</Tabs.Trigger>
                ))}
              </Tabs.List>
            </Tabs.Root>
          )
        }>
        {open && c && v && l && (
          <div className="px-6 py-5">
            {tab === "summary" && (
              <div className="space-y-6">
                <div>
                  <div className="text-[12px] font-medium text-fg-3">Normalized unit price</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="tnum text-[28px] font-bold leading-9 text-fg">{c.normalized != null ? inr(c.normalized) : "Not available"}</span>
                    {c.normalized != null && <span className="text-[13px] text-fg-3">per {l.uom}, excl. GST, delivered</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge tone={CONF[c.confidence].tone}>{CONF[c.confidence].label}</Badge>
                    {c.status === "inferred" && <Badge tone="neutral">From previous contract</Badge>}
                    {c.overridden && <Badge tone="brand">Corrected by buyer</Badge>}
                    {best != null && c.normalized != null && canAward(v) && (c.normalized === best ? <Badge tone="success">Lowest eligible</Badge> : <Badge tone="neutral">{`+${(((c.normalized - best) / best) * 100).toFixed(1)}% vs lowest eligible`}</Badge>)}
                  </div>
                  <p className="mt-2 text-[13px] text-fg-3">{CONF[c.confidence].help}</p>
                </div>

                <dl className="grid grid-cols-2 gap-4 rounded-[10px] border border-border bg-subtle p-4 text-[13px]">
                  <div><dt className="text-fg-3">As quoted</dt><dd className="mt-0.5 font-semibold text-fg">{c.quoted || "Not quoted"}</dd></div>
                  <div><dt className="text-fg-3">{labelsFor(state!.cmp).qty}</dt><dd className="tnum mt-0.5 font-semibold text-fg">{l.annual_qty.toLocaleString("en-IN")} {l.uom}s</dd></div>
                  <div><dt className="text-fg-3">{labelsFor(state!.cmp).value}</dt><dd className="tnum mt-0.5 font-semibold text-fg">{c.normalized != null ? inr(c.normalized * l.annual_qty, 0) : "Not available"}</dd></div>
                  <div><dt className="text-fg-3">Source</dt><dd className="mt-0.5 truncate font-semibold text-fg">{c.source?.doc || "None"}</dd></div>
                </dl>

                {(c.flags.length > 0 || c.reasons.length > 0) && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-bold text-fg">Checks</h3>
                    <ul className="space-y-2">
                      {c.flags.map((f, i) => (
                        <li key={i} className="flex gap-2.5 text-[13px] text-fg">
                          {f.severity === "blocker" ? <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" /> : f.severity === "warning" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" /> : <Info className="mt-0.5 size-4 shrink-0 text-info" />}
                          {f.message}
                        </li>
                      ))}
                      {c.reasons.filter((r) => /agrees|found in source/i.test(r)).map((r, i) => (
                        <li key={`r${i}`} className="flex gap-2.5 text-[13px] text-fg"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-success" />{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {c.conditional.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-bold text-fg">Conditional discounts (not included)</h3>
                    {c.conditional.map((d, i) => <p key={i} className="text-[13px] text-fg-2">{d.percent}% if {d.condition}</p>)}
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-[13px] font-bold text-fg">All suppliers on this line</h3>
                  <div className="overflow-hidden rounded-[10px] border border-border">
                    <table className="dt">
                      <thead><tr><th>Supplier</th><th className="num">Unit price</th><th className="num">vs lowest eligible</th></tr></thead>
                      <tbody>
                        {row.map(({ vv, x }) => (
                          <tr key={vv.vendor.id} className={clsx(vv.vendor.id === v.vendor.id && "bg-brand-50/60")}>
                            <td className={clsx(!canAward(vv) && "text-fg-3")}>{vv.vendor.short}{vv.trust.level === "blocked" ? <span className="ml-1.5 text-[12px] text-danger">High risk</span> : !canAward(vv) && <span className="ml-1.5 text-[12px] text-fg-3">Not qualified</span>}</td>
                            <td className="num font-semibold">{x.normalized != null ? inr(x.normalized) : <span className="font-normal text-fg-3">{x.status === "regret" ? "Declined" : x.status === "included_free" ? "Free with conditions" : "No price"}</span>}</td>
                            <td className={clsx("num", x.normalized === best && canAward(vv) ? "font-semibold text-success" : "text-fg-3")}>{x.normalized != null && best != null ? (x.normalized === best && canAward(vv) ? "Lowest" : `${x.normalized >= best ? "+" : "−"}${Math.abs(((x.normalized - best) / best) * 100).toFixed(1)}%`) : ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-border pt-5">
                  {c.overridden ? (
                    <Button onClick={undo}>Remove correction</Button>
                  ) : (
                    <Button onClick={() => setCorrecting(true)}>Correct price</Button>
                  )}
                  <Link href={`/events/${id}/clarifications?supplier=${v.vendor.id}`} onClick={closeCell} className="inline-flex h-9 items-center rounded-[8px] px-3.5 text-[14px] font-semibold text-brand hover:bg-brand-50">Request clarification</Link>
                </div>
              </div>
            )}

            {tab === "source" && (
              c.source ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <FileIcon name={c.source.doc || ""} className="size-5" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold text-fg">{c.source.doc}</div>
                      <div className="text-[12px] text-fg-3">{c.source.locator}{c.source.legibility && c.source.legibility !== "not_applicable" ? `. Legibility: ${c.source.legibility}` : ""}</div>
                    </div>
                    {att?.url && <a href={att.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">Open file<ExternalLink className="size-3.5" /></a>}
                  </div>
                  <div>
                    <div className="mb-1.5 text-[12px] font-medium text-fg-3">Extracted text</div>
                    <blockquote className="rounded-[8px] border-l-[3px] border-brand bg-brand-50/60 px-4 py-3 text-[14px] text-fg">{c.source.verbatim}</blockquote>
                  </div>
                  {isImg && att?.url && (
                    <div>
                      <div className="mb-1.5 text-[12px] font-medium text-fg-3">Original image</div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <a href={att.url} target="_blank" rel="noreferrer"><img src={att.url} alt={`${v.vendor.short} rate card`} className="w-full rounded-[8px] border border-border" /></a>
                    </div>
                  )}
                  {c.source.doc === "email body" && msg && (
                    <div>
                      <div className="mb-1.5 text-[12px] font-medium text-fg-3">Email from {msg.from_addr}</div>
                      <pre className="whitespace-pre-wrap rounded-[8px] border border-border bg-subtle p-4 font-sans text-[13px] leading-5 text-fg">{msg.body}</pre>
                    </div>
                  )}
                </div>
              ) : <p className="text-[13px] text-fg-3">No source document for this cell.</p>
            )}

            {tab === "calc" && (
              c.steps.length ? (
                <div>
                  <p className="mb-4 text-[13px] text-fg-3">Each step is applied by rule, not by the AI model. Steps marked as assumptions use values you can change under Assumptions in Bid analysis.</p>
                  <ol className="overflow-hidden rounded-[10px] border border-border">
                    {c.steps.map((s, i) => (
                      <li key={i} className={clsx("flex items-start justify-between gap-4 border-b border-border px-4 py-3 last:border-b-0", i === c.steps.length - 1 && "bg-subtle")}>
                        <div className="min-w-0">
                          <div className="text-[13px] text-fg">{s.label}</div>
                          {s.assumption && <Badge tone="info" className="mt-1">Assumption</Badge>}
                        </div>
                        <div className={clsx("tnum shrink-0 text-right text-[13px]", i === c.steps.length - 1 ? "font-bold text-fg" : "font-semibold text-fg-2")}>{s.value.length > 40 ? s.value.slice(0, 40) + "…" : s.value}</div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : <p className="text-[13px] text-fg-3">No calculation for this cell.</p>
            )}
          </div>
        )}
      </Sheet>
      <Dialog open={correcting} onOpenChange={setCorrecting} title="Correct price" description={c && v ? `${v.vendor.short}, line ${c.line_no}. The corrected price replaces the extracted value everywhere.` : ""}
        footer={<><Button onClick={() => setCorrecting(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!val || !reason.trim()} onClick={save}>Save correction</Button></>}>
        <div className="space-y-4">
          <Field label="Unit price (₹, excl. GST, delivered)" htmlFor="corr-val"><Input id="corr-val" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder={c?.normalized?.toFixed(2)} /></Field>
          <Field label="Reason" hint="Recorded in the audit log and shown on the award memo." htmlFor="corr-reason"><Input id="corr-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Confirmed by phone with the supplier on 16 Dec" /></Field>
        </div>
      </Dialog>
    </>
  );
}
