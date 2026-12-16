"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { BellRing, ChevronRight, ClipboardCheck, Inbox, Mail, Send, Sparkles, X } from "lucide-react";
import { READ_STAGES, StageList, ThinkingDots, runStaged } from "@/components/loading";
import { post, useRfx } from "@/components/store";
import { Badge, Button, ButtonLink, Card, Checkbox, Dialog, Empty, Field, IconButton, Input, Segmented, Select, Sheet, Textarea } from "@/components/ui";
import { SeverityBadge, groupIssues } from "@/components/domain";
import { ranges } from "@/lib/normalize";
import { when } from "@/components/format";
import type { Issue } from "@/lib/types";

type Row = Issue & { keys: string[] };
// Findings that only change when the data changes (registry, documents, price reading, missing quotes).
// They can be accepted with a reason, never "resolved" by a click.
const DATA_DRIVEN = new Set(["RISK_GROUP", "TRUST", "QUESTIONNAIRE_CONTRADICTION", "QUESTIONNAIRE", "UNCLEAR", "OUTLIER", "BELOW_COST", "HAND_CORRECTED", "NO_RESPONSE", "MISSING_LINES", "TOTALS", "ROWS_SWAPPED", "UNMATCHED_ITEMS", "OTHER_RFQ"]);
// Findings fixed by correcting the affected prices.
const PRICE_FIX = new Set(["UNCLEAR", "OUTLIER", "BELOW_COST", "HAND_CORRECTED", "WEIGHT", "FREIGHT", "TAX_BASIS", "MATCH"]);
type Draft = { subject: string; body: string };
type Compose = { queue: { vid: string; keys: string[] }[]; i: number; drafts: Record<string, Draft | "loading" | "failed"> };

export default function Page() {
  return <Suspense><Clarifications /></Suspense>;
}

function Clarifications() {
  const { state, id, refresh, toast, openCell } = useRfx();
  const router = useRouter();
  const sp = useSearchParams();
  const cmp = state!.cmp;
  const supplier = sp.get("supplier") || "";
  const setSupplier = (v: string) => router.replace(`/events/${id}/clarifications${v ? `?supplier=${v}` : ""}`);
  const [status, setStatus] = useState<"open" | "asked" | "closed">("open");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<Compose | null>(null);
  const [sending, setSending] = useState(false);
  const [replying, setReplying] = useState<{ vid: string; stage: string } | null>(null);
  const [closing, setClosing] = useState<{ row: Row; mode: "dismissed" | "resolved" } | null>(null);
  const [note, setNote] = useState("");
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const close = (row: Row, mode: "dismissed" | "resolved") => { setNote(""); setClosing({ row, mode }); };
  const vendor = (vid: string | null) => cmp.vendors.find((v) => v.vendor.id === vid);
  const name = (vid: string | null) => vendor(vid)?.vendor.short || "";

  const rows: Row[] = useMemo(() => groupIssues(cmp.issues.filter((i) => !supplier || i.vendor_id === supplier)), [cmp.issues, supplier]);
  const inStatus = (r: Row) => (status === "open" ? r.status === "open" : status === "asked" ? r.status === "asked" : r.status === "resolved" || r.status === "dismissed");
  const visible = rows.filter(inStatus).sort((a, b) => ({ blocker: 0, warning: 1, info: 2 })[a.severity] - ({ blocker: 0, warning: 1, info: 2 })[b.severity]);
  const counts = { open: rows.filter((r) => r.status === "open").length, asked: rows.filter((r) => r.status === "asked").length, closed: rows.filter((r) => r.status === "resolved" || r.status === "dismissed").length };
  const askable = (r: Row) => !!r.ask && r.status === "open" && r.type !== "NO_RESPONSE";
  const selectable = visible.filter(askable);
  const pickedRows = rows.filter((r) => askable(r) && r.keys.every((k) => picked.has(k)));
  const pickedVendors = [...new Set(pickedRows.map((r) => r.vendor_id!))];
  const anyResponse = cmp.vendors.some((v) => v.responded);

  useEffect(() => { setPicked(new Set()); }, [supplier, status]);

  // suppliers with an unanswered clarification request
  const waiting = cmp.vendors.map((v) => {
    const req = state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.kind === "clarification_request").at(-1);
    const replied = !!req && state!.messages.some((m) => m.vendor_id === v.vendor.id && m.kind === "clarification_reply" && m.sent_at > req.sent_at);
    return req && !replied ? { v, req, n: cmp.issues.filter((i) => i.vendor_id === v.vendor.id && i.status === "asked").length } : null;
  }).filter((x) => x && (!supplier || x.v.vendor.id === supplier)) as { v: (typeof cmp.vendors)[number]; req: NonNullable<typeof state>["messages"][number]; n: number }[];

  async function setIssue(keys: string[], s: string, n?: string) {
    try { await post(`/api/rfx/${id}/issues`, { keys, status: s, note: n }); await refresh(); }
    catch (e) { toast((e as Error).message); throw e; }
  }

  // ---- compose: one email per supplier, drafted by AI from the selected items
  async function draftFor(c: Compose, i: number) {
    const q = c.queue[i];
    setCompose((cur) => cur && { ...cur, drafts: { ...cur.drafts, [q.vid]: "loading" } });
    const asks = cmp.issues.filter((x) => q.keys.includes(x.key) && x.ask).map((x) => x.ask);
    try {
      const d = await post<Draft>(`/api/rfx/${id}/clarify`, { action: "draft", vendor_id: q.vid, asks });
      setCompose((cur) => cur && { ...cur, drafts: { ...cur.drafts, [q.vid]: { subject: d.subject, body: d.body } } });
    } catch {
      setCompose((cur) => cur && { ...cur, drafts: { ...cur.drafts, [q.vid]: "failed" } });
    }
  }
  function startCompose(groups: { vid: string; keys: string[] }[]) {
    const c: Compose = { queue: groups, i: 0, drafts: {} };
    setCompose(c);
    draftFor(c, 0);
  }
  function composeSelected() {
    startCompose(pickedVendors.map((vid) => ({ vid, keys: pickedRows.filter((r) => r.vendor_id === vid).flatMap((r) => r.keys) })));
  }
  function next(c: Compose) {
    if (c.i + 1 >= c.queue.length) { setCompose(null); return; }
    const n = { ...c, i: c.i + 1 };
    setCompose(n);
    if (!n.drafts[n.queue[n.i].vid]) draftFor(n, n.i);
  }
  async function send() {
    const c = compose!; const q = c.queue[c.i]; const d = c.drafts[q.vid];
    if (!d || typeof d === "string") return;
    setSending(true);
    try {
      await post(`/api/rfx/${id}/clarify`, { action: "send", vendor_id: q.vid, subject: d.subject, body: d.body, issue_keys: q.keys });
      setPicked((p) => { const n = new Set(p); q.keys.forEach((k) => n.delete(k)); return n; });
      await refresh();
      toast(`Clarification request sent to ${name(q.vid)}.`);
      next(c);
    } catch (e) { toast((e as Error).message); }
    setSending(false);
  }

  async function remind(vid: string) {
    try { await post(`/api/rfx/${id}/invitations`, { action: "remind", vendor_ids: [vid] }); await refresh(); toast(`Reminder sent to ${name(vid)}.`); }
    catch (e) { toast((e as Error).message); }
  }

  async function simulateReply(vid: string) {
    setReplying({ vid, stage: "receive" });
    try {
      const { message_id } = await post<{ message_id: string }>(`/api/rfx/${id}/simulate-reply`, { vendor_id: vid });
      await refresh();
      setReplying({ vid, stage: "open" });
      await runStaged(`/api/rfx/${id}/process`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message_id }) }, (stage) => setReplying({ vid, stage }));
      await refresh();
      toast(`${name(vid)}'s reply was read. Updated prices are highlighted in Bid analysis.`);
    } catch (e) { toast((e as Error).message); }
    setReplying(null);
  }

  if (!anyResponse) {
    const overdue = counts.open > 0;
    return (
      <Card>
        <Empty icon={<Inbox className="size-5" />} title={overdue ? "No quotations received, and the deadline has passed" : "Nothing to clarify yet"}
          description={overdue ? "There is nothing to clarify until a supplier quotes. Send a reminder or extend the deadline from the Overview." : "Once suppliers send their quotations, anything unclear shows up here: prices that can't be compared, missing terms, unverified claims. You can then ask each supplier in one email."}
          action={<ButtonLink href={`/events/${id}`} variant={overdue ? "primary" : "secondary"}>{overdue ? "Go to invitations" : "View invitations"}</ButtonLink>} />
      </Card>
    );
  }

  const cq = compose?.queue[compose.i];
  const cd = cq ? compose!.drafts[cq.vid] : undefined;
  const cv = cq ? vendor(cq.vid) : undefined;
  const allChecked = selectable.length > 0 && selectable.every((r) => r.keys.every((k) => picked.has(k)));
  const someChecked = selectable.some((r) => r.keys.some((k) => picked.has(k)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-[220px] shrink-0"><Select label="Supplier" value={supplier || "all"} onChange={(x) => setSupplier(x === "all" ? "" : x)} options={[{ value: "all", label: "All suppliers" }, ...cmp.vendors.map((vv) => ({ value: vv.vendor.id, label: vv.vendor.short }))]} /></div>
        <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: "open", label: "Open", count: counts.open }, { value: "asked", label: "Requested", count: counts.asked }, { value: "closed", label: "Closed", count: counts.closed }]} />
      </div>

      {replying && replying.stage !== "receive" ? (
        <Card><StageList stages={READ_STAGES} current={replying.stage} icon={<span className="grid size-8 place-items-center rounded-[8px] bg-brand-50 text-brand"><Mail className="size-4" /></span>} title={`Reading ${name(replying.vid)}'s reply`} subtitle="Updated prices replace the flagged values in Bid analysis" /></Card>
      ) : waiting.length > 0 && (
        <Card title="Waiting for replies" description="Email delivery is simulated in this prototype. Simulate a reply to receive the supplier's prepared answer, which the AI then reads." flush>
          <ul className="divide-y divide-border">
            {waiting.map(({ v, req, n }) => (
              <li key={v.vendor.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-brand-50 text-brand"><Send className="size-4" /></span>
                <div className="min-w-0 flex-1"><div className="font-semibold text-fg">{v.vendor.short}</div><div className="text-fg-3">{n} question{n === 1 ? "" : "s"} sent {when(req.sent_at)} to {v.vendor.contact}</div></div>
                <Button size="sm" loading={replying?.vid === v.vendor.id} disabled={!!replying} onClick={() => simulateReply(v.vendor.id)}>{replying?.vid === v.vendor.id ? "Receiving reply" : "Simulate supplier reply"}</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {pickedRows.length > 0 && (
        <div className="ld-fade sticky top-[68px] z-20 flex flex-wrap items-center gap-3 rounded-[10px] border border-brand-100 bg-brand-50 px-4 py-2.5 shadow-sm">
          <span className="text-[13.5px] font-semibold text-fg">{pickedRows.length} item{pickedRows.length === 1 ? "" : "s"} selected for {pickedVendors.length} supplier{pickedVendors.length === 1 ? "" : "s"}</span>
          <span className="text-[13px] text-fg-3">{pickedVendors.length === 1 ? `Combined into one email to ${vendor(pickedVendors[0])?.vendor.contact}.` : "One email per supplier. You review each before it is sent."}</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => setPicked(new Set())}>Clear</Button>
            <Button size="sm" variant="primary" icon={<Sparkles className="size-4" />} onClick={composeSelected}>{pickedVendors.length === 1 ? "Draft email" : `Draft ${pickedVendors.length} emails`}</Button>
          </div>
        </div>
      )}

      <Card flush>
        {!visible.length ? (
          <Empty icon={<ClipboardCheck className="size-5" />} title={status === "open" ? "No open items" : status === "asked" ? "No pending requests" : "No closed items"} description={status === "open" ? "Every item is resolved or waiting on a supplier." : undefined} />
        ) : (
          <div className="overflow-x-auto overflow-y-hidden overflow-y-hidden">
            <table className="dt min-w-[820px]">
              <thead>
                <tr>
                  {status === "open" && selectable.length > 0 && <th className="w-10">{selectable.length > 0 && <Checkbox label="Select all questions for suppliers" checked={allChecked ? true : someChecked ? "indeterminate" : false} onChange={(on) => setPicked(new Set(on ? selectable.flatMap((r) => r.keys) : []))} />}</th>}
                  <th>Item</th>
                  {!supplier && <th className="w-[160px]">Supplier</th>}
                  <th className="w-[110px]">Lines</th>
                  <th className="w-[160px]">Impact</th>
                  <th className="w-[190px]"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const can = askable(r);
                  const on = r.keys.every((k) => picked.has(k));
                  const toggle = (v: boolean) => setPicked((p) => { const n = new Set(p); r.keys.forEach((k) => (v ? n.add(k) : n.delete(k))); return n; });
                  const closed = r.status === "resolved" || r.status === "dismissed";
                  return (
                    <tr key={r.key} className={clsx("cursor-pointer", on ? "bg-brand-50/60" : "hover:bg-subtle")} onClick={() => setDetailKey(r.key)}>
                      {status === "open" && selectable.length > 0 && <td onClick={(e) => e.stopPropagation()}>{can && <Checkbox label={`Select: ${r.title}`} checked={on} onChange={toggle} />}</td>}
                      <td>
                        <div className="font-semibold text-fg">{r.title}</div>
                        <div className="mt-0.5 line-clamp-2 whitespace-pre-line text-[13px] text-fg-3">{r.detail}</div>
                      </td>
                      {!supplier && <td className="whitespace-nowrap text-fg-2">{name(r.vendor_id)}</td>}
                      <td onClick={(e) => e.stopPropagation()} className="text-[13px]">
                        {r.lines.length ? (r.lines.length <= 3 ? r.lines.map((n, k) => <span key={n}>{k > 0 && ", "}<button onClick={() => r.vendor_id && openCell(r.vendor_id, n)} className="tnum font-medium text-brand hover:underline">{n}</button></span>) : <span className="tnum text-fg-2">{ranges(r.lines)}</span>) : <span className="text-fg-3">Whole quote</span>}
                      </td>
                      <td className="whitespace-nowrap"><SeverityBadge s={r.severity} /></td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {r.status === "open" && r.type === "NO_RESPONSE" && <Button size="sm" icon={<BellRing className="size-3.5" />} onClick={() => r.vendor_id && remind(r.vendor_id)}>Send reminder</Button>}
                          {can && <Button size="sm" onClick={() => startCompose([{ vid: r.vendor_id!, keys: r.keys }])}>Ask supplier</Button>}
                          {r.status === "open" && !r.ask && (r.severity === "info"
                            ? <Button size="sm" onClick={() => setIssue(r.keys, "resolved", "Reviewed").catch(() => {})}>Mark reviewed</Button>
                            : <Button size="sm" onClick={() => close(r, "dismissed")}>Accept as is</Button>)}
                          {r.status === "asked" && <Badge tone="brand">Requested</Badge>}
                          {closed && <Badge tone={r.status === "resolved" ? "success" : "neutral"}>{r.status === "resolved" ? "Resolved" : "Accepted as is"}</Badge>}
                          <IconButton label={`Details: ${r.title}`} onClick={() => setDetailKey(r.key)}><ChevronRight className="size-4" /></IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-[12px] text-fg-3">Impact: <b className="font-semibold text-fg-2">Blocks award</b> means the supplier cannot be awarded until it is resolved. <b className="font-semibold text-fg-2">Affects comparison</b> means a price or term may not be like-for-like. <b className="font-semibold text-fg-2">For review</b> is worth knowing but changes nothing on its own.</p>

      <Dialog open={!!compose} onOpenChange={(o) => !o && setCompose(null)}
        title={`Clarification request${compose && compose.queue.length > 1 ? ` (${compose.i + 1} of ${compose.queue.length})` : ""}`}
        description={cv ? `To ${cv.vendor.contact} <${cv.vendor.email}> at ${cv.vendor.short}. Covers ${cq!.keys.length} item${cq!.keys.length === 1 ? "" : "s"}.` : ""} width={640}
        footer={<>
          <Button onClick={() => setCompose(null)}>Cancel</Button>
          {compose && compose.queue.length > 1 && compose.i + 1 < compose.queue.length && <Button variant="ghost" onClick={() => next(compose)}>Skip</Button>}
          <Button variant="primary" icon={<Send className="size-4" />} loading={sending} disabled={!cd || typeof cd === "string"} onClick={send}>{compose && compose.i + 1 < compose.queue.length ? "Send and continue" : "Send request"}</Button>
        </>}>
        {cd === "loading" || !cd ? (
          <div className="py-6"><ThinkingDots label={`Drafting the email to ${cv?.vendor.short}`} /></div>
        ) : cd === "failed" ? (
          <div className="space-y-3 py-2 text-[13px] text-fg-2">
            <p>The AI assistant isn&apos;t responding right now, so the email could not be drafted.</p>
            <Button size="sm" onClick={() => draftFor(compose!, compose!.i)}>Try again</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Subject" htmlFor="subj"><Input id="subj" value={cd.subject} onChange={(e) => setCompose({ ...compose!, drafts: { ...compose!.drafts, [cq!.vid]: { ...cd, subject: e.target.value } } })} /></Field>
            <Field label="Message" htmlFor="msg" hint="Drafted by AI from the selected items. Review before sending."><Textarea id="msg" rows={14} value={cd.body} onChange={(e) => setCompose({ ...compose!, drafts: { ...compose!.drafts, [cq!.vid]: { ...cd, body: e.target.value } } })} /></Field>
          </div>
        )}
      </Dialog>

      <Dialog open={!!closing} onOpenChange={(o) => !o && setClosing(null)} title={closing?.mode === "resolved" ? "Resolved outside the app" : "Accept as is"}
        description={closing?.mode === "resolved" ? "Record how it was resolved, for example a phone call or an email outside Quote Desk. The note goes into the audit trail and onto the award memo." : "The item is closed without the supplier fixing it. Your reason goes into the audit trail and onto the award memo, so the approver sees the risk was taken knowingly."}
        footer={<><Button onClick={() => setClosing(null)}>Cancel</Button><Button variant="primary" disabled={note.trim().length < 5} onClick={async () => { try { await setIssue(closing!.row.keys, closing!.mode, note.trim()); toast(closing!.mode === "resolved" ? "Recorded as resolved." : "Item accepted and closed."); setClosing(null); } catch { /* message already shown */ } }}>{closing?.mode === "resolved" ? "Record as resolved" : "Accept"}</Button></>}>
        <div className="space-y-3">
          <div className="rounded-[8px] bg-subtle p-3 text-[13px]"><div className="font-semibold text-fg">{closing?.row.title}</div><div className="mt-0.5 line-clamp-3 whitespace-pre-line text-fg-3">{closing?.row.detail}</div></div>
          {closing?.mode === "resolved" && closing.row.type !== "RISK_GROUP" && PRICE_FIX.has(closing.row.type) && <p className="text-[12.5px] text-warning">If the answer changes a price, correct that price instead, so the comparison and award use it.</p>}
          <Field label={closing?.mode === "resolved" ? "How it was resolved" : "Reason"} htmlFor="why"><Textarea id="why" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={closing?.mode === "resolved" ? "Example: Vikram Joshi confirmed by phone on 16 Dec that prices exclude GST" : "Example: Quality team approved outsourced ECT testing"} /></Field>
        </div>
      </Dialog>

      {(() => {
        const r = rows.find((x) => x.key === detailKey);
        if (!r) return null;
        const v = vendor(r.vendor_id);
        const closed = r.status === "resolved" || r.status === "dismissed";
        const findings = r.type === "RISK_GROUP" ? r.detail.split("\n") : [r.detail];
        const hist = state!.audit.filter((a) => {
          const d = a.detail as { keys?: string[]; issue_keys?: string[] };
          return (d.keys || d.issue_keys || []).some((k) => r.keys.includes(k));
        });
        const LABEL: Record<string, string> = { issue_resolved: "Resolved", issue_dismissed: "Accepted as is", issue_open: "Reopened", issue_asked: "Requested", clarification_sent: "Clarification sent to supplier" };
        return (
          <Sheet open onOpenChange={(o) => !o && setDetailKey(null)} title={r.title} subtitle={<span className="flex flex-wrap items-center gap-2">{v?.vendor.name}<SeverityBadge s={r.severity} />{r.status === "asked" && <Badge tone="brand">Requested</Badge>}{closed && <Badge tone={r.status === "resolved" ? "success" : "neutral"}>{r.status === "resolved" ? "Resolved" : "Accepted as is"}</Badge>}</span>}>
            <div className="space-y-6 px-6 pt-5">
              <section>
                <h3 className="mb-2 text-[12px] font-semibold text-fg-3">What was found</h3>
                <ul className="space-y-2">
                  {findings.map((f, i) => {
                    const [head, ...rest] = f.split(": ");
                    return <li key={i} className="rounded-[8px] border border-border p-3 text-[13px]">{r.type === "RISK_GROUP" ? <><div className="font-semibold text-fg">{head}</div><div className="mt-0.5 whitespace-pre-line text-fg-2">{rest.join(": ")}</div></> : <div className="whitespace-pre-line text-fg">{f}</div>}</li>;
                  })}
                </ul>
              </section>
              {r.lines.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[12px] font-semibold text-fg-3">Affected lines</h3>
                  <p className="mb-2 text-[12.5px] text-fg-3">{PRICE_FIX.has(r.type) ? "Open a price to see the source and calculation, and correct it if needed." : "Open a price to see its source and calculation."}</p>
                  <div className="flex flex-wrap gap-1.5">{r.lines.map((n) => <button key={n} onClick={() => { setDetailKey(null); r.vendor_id && openCell(r.vendor_id, n); }} className="tnum rounded-[6px] border border-border px-2.5 py-1 text-[13px] font-medium text-brand hover:bg-brand-50">Line {n}</button>)}</div>
                </section>
              )}
              {r.ask && (
                <section>
                  <h3 className="mb-2 text-[12px] font-semibold text-fg-3">Question for the supplier</h3>
                  <p className="rounded-[8px] bg-subtle p-3 text-[13px] text-fg">{r.ask}</p>
                </section>
              )}
              <section>
                <h3 className="mb-2 text-[12px] font-semibold text-fg-3">History</h3>
                {hist.length ? <ul className="space-y-1.5 text-[13px] text-fg-2">{hist.map((h) => { const d = h.detail as { note?: string }; return <li key={h.id}><span className="tnum text-fg-3">{when(h.ts)}</span> {LABEL[h.action] || h.action}{d.note ? `: ${d.note}` : ""}</li>; })}</ul> : <p className="text-[13px] text-fg-3">Raised by the automated checks when the quotation was read. No action yet.</p>}
              </section>
              <section className="sticky bottom-0 -mx-6 border-t border-border bg-white px-6 py-4">
                {closed ? (
                  <Button onClick={() => setIssue(r.keys, "open", "Reopened").then(() => toast("Item reopened."), () => {})}>Reopen</Button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {r.type === "NO_RESPONSE" && r.status === "open" && <Button variant="primary" icon={<BellRing className="size-4" />} onClick={() => r.vendor_id && remind(r.vendor_id)}>Send reminder</Button>}
                    {askable(r) && <Button variant="primary" onClick={() => { setDetailKey(null); startCompose([{ vid: r.vendor_id!, keys: r.keys }]); }}>Ask supplier</Button>}
                    {r.severity === "info" && !r.ask
                      ? <Button onClick={() => setIssue(r.keys, "resolved", "Reviewed").then(() => setDetailKey(null), () => {})}>Mark reviewed</Button>
                      : <Button onClick={() => close(r, "dismissed")}>Accept as is</Button>}
                    {!DATA_DRIVEN.has(r.type) && r.severity !== "info" && <Button variant="ghost" onClick={() => close(r, "resolved")}>Resolved outside the app</Button>}
                  </div>
                )}
                {!closed && DATA_DRIVEN.has(r.type) && <p className="mt-2 text-[12px] text-fg-3">This clears by itself when the data changes, for example when the supplier&apos;s reply is read or a price is corrected. Until then it can only be accepted with a reason.</p>}
              </section>
            </div>
          </Sheet>
        );
      })()}
    </div>
  );
}
