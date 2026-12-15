"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { ClipboardCheck, Mail, MoreHorizontal, Send, Sparkles } from "lucide-react";
import { READ_STAGES, StageList, runStaged } from "@/components/loading";
import { post, useRfx } from "@/components/store";
import { Badge, Button, Callout, Card, Checkbox, Dialog, Empty, Field, IconButton, Input, Menu, Segmented, Select, Textarea } from "@/components/ui";
import { SeverityBadge, groupIssues } from "@/components/domain";
import { ranges } from "@/lib/normalize";
import { when } from "@/components/format";
import type { Issue } from "@/lib/types";

type Row = Issue & { keys: string[] };
type Draft = { subject: string; body: string; model: string | null; note?: string };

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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stage, setStage] = useState("open");
  const [accepting, setAccepting] = useState<Row | null>(null);
  const [note, setNote] = useState("");
  const name = (vid: string | null) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || "";

  const rows: Row[] = useMemo(() => groupIssues(cmp.issues.filter((i) => !supplier || i.vendor_id === supplier)), [cmp.issues, supplier]);
  const inStatus = (r: Row) => (status === "open" ? r.status === "open" : status === "asked" ? r.status === "asked" : r.status === "resolved" || r.status === "dismissed");
  const visible = rows.filter(inStatus).sort((a, b) => ({ blocker: 0, warning: 1, info: 2 })[a.severity] - ({ blocker: 0, warning: 1, info: 2 })[b.severity]);
  const counts = { open: rows.filter((r) => r.status === "open").length, asked: rows.filter((r) => r.status === "asked").length, closed: rows.filter((r) => r.status === "resolved" || r.status === "dismissed").length };
  const askable = visible.filter((r) => r.ask && r.status === "open");
  const selected = cmp.issues.filter((i) => picked.has(i.key) && i.ask && (!supplier || i.vendor_id === supplier));
  const lastReq = state!.messages.filter((m) => m.vendor_id === supplier && m.kind === "clarification_request").at(-1);
  const replied = !!lastReq && state!.messages.some((m) => m.vendor_id === supplier && m.kind === "clarification_reply" && m.sent_at > lastReq.sent_at);
  const v = cmp.vendors.find((x) => x.vendor.id === supplier);

  useEffect(() => {
    setPicked(new Set(supplier ? cmp.issues.filter((i) => i.vendor_id === supplier && i.ask && i.status === "open").map((i) => i.key) : []));
    setDraft(null);
  }, [supplier, cmp.issues]);

  async function setIssue(keys: string[], s: string, n?: string) {
    await post(`/api/rfx/${id}/issues`, { keys, status: s, note: n });
    await refresh();
  }
  async function generate() {
    setBusy("draft");
    try { setDraft(await post<Draft>(`/api/rfx/${id}/clarify`, { action: "draft", vendor_id: supplier, asks: selected.map((i) => i.ask) })); }
    catch { toast("The AI assistant isn't responding right now. Please try again in a few minutes."); }
    setBusy(null);
  }
  async function send() {
    if (!draft) return;
    setBusy("send");
    await post(`/api/rfx/${id}/clarify`, { action: "send", vendor_id: supplier, subject: draft.subject, body: draft.body, issue_keys: selected.map((i) => i.key) });
    await refresh(); setDraft(null); setBusy(null); setStatus("asked");
    toast(`Clarification request sent to ${v?.vendor.short}.`);
  }
  async function simulateReply() {
    setBusy("reply");
    try {
      const { message_id } = await post<{ message_id: string }>(`/api/rfx/${id}/simulate-reply`, { vendor_id: supplier });
      await refresh();
      toast(`Reply received from ${v?.vendor.short}. Processing with AI.`);
      setBusy("process"); setStage("open");
      await runStaged(`/api/rfx/${id}/process`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message_id }) }, setStage);
      await refresh();
      toast("Reply processed. Updated prices are highlighted in Bid analysis.");
    } catch (e) { toast((e as Error).message); }
    setBusy(null);
  }

  const allChecked = askable.length > 0 && askable.every((r) => r.keys.every((k) => picked.has(k)));
  const someChecked = askable.some((r) => r.keys.some((k) => picked.has(k)));

  const selRows = visible.filter((r) => r.keys.some((k) => picked.has(k)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-[220px] shrink-0"><Select label="Supplier" value={supplier || "all"} onChange={(x) => setSupplier(x === "all" ? "" : x)} options={[{ value: "all", label: "All suppliers" }, ...cmp.vendors.map((vv) => ({ value: vv.vendor.id, label: vv.vendor.short }))]} /></div>
        <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: "open", label: "Open", count: counts.open }, { value: "asked", label: "Requested", count: counts.asked }, { value: "closed", label: "Closed", count: counts.closed }]} />
      </div>

      {v && busy === "process" ? (
        <Card><StageList stages={READ_STAGES} current={stage} icon={<span className="grid size-8 place-items-center rounded-[8px] bg-brand-50 text-brand"><Mail className="size-4" /></span>} title={`Reading ${v.vendor.short}'s reply`} subtitle="Updated prices replace the flagged values in Bid analysis" /></Card>
      ) : v && lastReq && (
        replied ? (
          <Callout tone="success" title={`${v.vendor.short} replied`}>The reply has been processed and the affected prices updated in Bid analysis.</Callout>
        ) : (
          <Callout tone="brand" title={`Request sent to ${v.vendor.short} ${when(lastReq.sent_at)}`} action={<Button size="sm" loading={busy === "reply"} onClick={simulateReply}>{busy === "reply" ? "Receiving reply" : "Simulate supplier reply"}</Button>}>
            Awaiting reply. Email delivery is simulated in this prototype; use Simulate supplier reply to receive the supplier&apos;s prepared response, which is then processed by AI.
          </Callout>
        )
      )}

      {!supplier && counts.open > 0 && status === "open" && <p className="text-[13px] text-fg-3">To request clarifications, select a supplier first. Requests are sent to one supplier at a time.</p>}

      {supplier && status === "open" && askable.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-brand-100 bg-brand-50 px-4 py-2.5">
          <span className="text-[13.5px] font-semibold text-fg">{selected.length} of {cmp.issues.filter((i) => i.vendor_id === supplier && i.ask && i.status === "open").length} questions selected</span>
          <span className="text-[13px] text-fg-3">Selected items are combined into one email to {v?.vendor.contact}.</span>
          <Button variant="primary" size="sm" className="ml-auto" icon={<Sparkles className="size-4" />} disabled={!selected.length} loading={busy === "draft"} onClick={generate}>Request clarification</Button>
        </div>
      )}

      <Card flush>
        {!visible.length ? (
          <Empty icon={<ClipboardCheck className="size-5" />} title={status === "open" ? "No open items" : status === "asked" ? "No pending requests" : "No closed items"} description={status === "open" ? "Every item is resolved or waiting on a supplier." : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="dt min-w-[760px]">
              <thead>
                <tr>
                  {supplier && status === "open" && <th className="w-10"><Checkbox label="Select all" checked={allChecked ? true : someChecked ? "indeterminate" : false} onChange={(on) => setPicked(new Set(on ? askable.flatMap((r) => r.keys) : []))} /></th>}
                  <th>Item</th>
                  {!supplier && <th className="w-[170px]">Supplier</th>}
                  <th className="w-[110px]">Lines</th>
                  <th className="w-[150px]">Severity</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const can = !!r.ask && r.status === "open" && !!supplier;
                  const toggle = (on: boolean) => setPicked((p) => { const n = new Set(p); r.keys.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });
                  return (
                    <tr key={r.key} className={clsx(can && "cursor-pointer hover:bg-subtle")} onClick={() => can && toggle(!r.keys.every((k) => picked.has(k)))}>
                      {supplier && status === "open" && <td onClick={(e) => e.stopPropagation()}>{can ? <Checkbox label={`Include: ${r.title}`} checked={r.keys.every((k) => picked.has(k))} onChange={toggle} /> : null}</td>}
                      <td>
                        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-fg">{r.title}</span>{r.ask ? <Badge tone="info">Supplier can answer</Badge> : <Badge tone="neutral">Internal decision</Badge>}{r.status === "asked" && <Badge tone="brand">Requested</Badge>}</div>
                        <div className="mt-1 line-clamp-2 whitespace-pre-line text-[13px] text-fg-3">{r.detail}</div>
                      </td>
                      {!supplier && <td className="text-fg-2">{name(r.vendor_id)}</td>}
                      <td onClick={(e) => e.stopPropagation()} className="text-[13px]">
                        {r.lines.length ? (r.lines.length <= 3 ? r.lines.map((n, k) => <span key={n}>{k > 0 && ", "}<button onClick={() => r.vendor_id && openCell(r.vendor_id, n)} className="tnum font-medium text-brand hover:underline">{n}</button></span>) : <span className="tnum text-fg-2">{ranges(r.lines)}</span>) : <span className="text-fg-4">All</span>}
                      </td>
                      <td><SeverityBadge s={r.severity} /></td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {r.status !== "resolved" && r.status !== "dismissed" ? (
                          <Menu trigger={<IconButton label="Actions"><MoreHorizontal className="size-4" /></IconButton>} items={[
                            { label: "Accept as is…", onSelect: () => { setAccepting(r); setNote(""); } },
                            { label: "Mark resolved", onSelect: () => setIssue(r.keys, "resolved", "Marked resolved") },
                          ]} />
                        ) : (
                          <Menu trigger={<IconButton label="Actions"><MoreHorizontal className="size-4" /></IconButton>} items={[{ label: "Reopen", onSelect: () => setIssue(r.keys, "open", "Reopened") }]} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)} title="Clarification request" description={v ? `To ${v.vendor.contact} <${v.vendor.email}>. ${selRows.length ? "" : ""}Review and edit before sending.` : ""} width={640}
        footer={<><Button onClick={() => setDraft(null)}>Cancel</Button><Button variant="primary" icon={<Send className="size-4" />} loading={busy === "send"} onClick={send}>Send request</Button></>}>
        {draft && (
          <div className="space-y-4">
            <Field label="Subject" htmlFor="subj"><Input id="subj" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></Field>
            <Field label="Message" htmlFor="msg" hint="Drafted by AI from the selected items. Review before sending."><Textarea id="msg" rows={14} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>

      <Dialog open={!!accepting} onOpenChange={(o) => !o && setAccepting(null)} title="Accept as is" description="The item is closed without a supplier response. Your reason is recorded in the audit log and on the award memo."
        footer={<><Button onClick={() => setAccepting(null)}>Cancel</Button><Button variant="primary" disabled={!note.trim()} onClick={async () => { await setIssue(accepting!.keys, "dismissed", note); setAccepting(null); toast("Item accepted and closed."); }}>Accept</Button></>}>
        <div className="space-y-3">
          <div className="rounded-[8px] bg-subtle p-3 text-[13px]"><div className="font-semibold text-fg">{accepting?.title}</div><div className="mt-0.5 line-clamp-3 text-fg-3">{accepting?.detail}</div></div>
          <Field label="Reason" htmlFor="why"><Textarea id="why" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Example: Quality team approved outsourced ECT testing" /></Field>
        </div>
      </Dialog>
    </div>
  );
}
