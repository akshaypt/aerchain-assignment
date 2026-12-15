"use client";
import { useState } from "react";
import { BellRing, CalendarClock } from "lucide-react";
import { post, useRfx } from "./store";
import { Badge, Button, ButtonLink, Callout, Card, Checkbox, Dialog, Field, Input, Stat, Textarea } from "./ui";
import { KybBadge } from "./domain";
import { when } from "./format";
import { daysBetween, fmtDate, todayIST } from "@/lib/dates";

/** Due-date status of an event: how many days are left, or how long ago it passed. */
export function deadline(due: string | null) {
  if (!due) return { overdue: false, days: null as number | null, text: "Not set" };
  const days = daysBetween(todayIST(), due);
  return { overdue: days < 0, days, text: days < 0 ? `Passed ${-days} day${days === -1 ? "" : "s"} ago` : days === 0 ? "Due today" : `In ${days} day${days === 1 ? "" : "s"}` };
}

/** Overview for a published event while quotations are awaited: who has replied, reminders, deadline changes. */
export function ResponseTracker() {
  const { state, id, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const msgs = state!.messages;
  const dl = deadline(cmp.rfx.due_on);
  const pending = cmp.vendors.filter((v) => !v.responded);
  const [remind, setRemind] = useState<Set<string> | null>(null);
  const [extend, setExtend] = useState(false);
  const [newDue, setNewDue] = useState("");
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const lastContact = (vid: string) => msgs.filter((m) => m.vendor_id === vid && m.direction === "out" && ["invite", "reminder", "deadline_change"].includes(m.kind)).sort((a, b) => +new Date(a.sent_at) - +new Date(b.sent_at)).at(-1);
  const LABEL: Record<string, string> = { invite: "Invited", reminder: "Reminded", deadline_change: "Told of new deadline" };
  const minDue = (() => { const d = new Date(todayIST()); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); })();

  async function sendReminders() {
    setBusy(true); setErr("");
    try {
      const r = await post<{ sent: number }>(`/api/rfx/${id}/invitations`, { action: "remind", vendor_ids: [...remind!] });
      await refresh(); setRemind(null); toast(`Reminder sent to ${r.sent} supplier${r.sent === 1 ? "" : "s"}.`);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function extendDeadline() {
    setBusy(true); setErr("");
    try {
      const r = await post<{ notified: number }>(`/api/rfx/${id}/invitations`, { action: "extend", due_on: newDue, reason, notify });
      await refresh(); setExtend(false); toast(`Deadline moved to ${fmtDate(newDue)}.${r.notified ? ` ${r.notified} supplier${r.notified === 1 ? " was" : "s were"} notified.` : ""}`);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const openExtend = () => { setNewDue(""); setReason(""); setNotify(true); setErr(""); setExtend(true); };
  const openRemind = (ids?: string[]) => { setErr(""); setRemind(new Set(ids || pending.map((v) => v.vendor.id))); };

  return (
    <div className="space-y-6">
      {dl.overdue ? (
        <Callout tone="warning" title={`Responses were due ${fmtDate(cmp.rfx.due_on!)}`} action={<div className="flex shrink-0 gap-2"><Button size="sm" onClick={() => openRemind()}>Send reminder</Button><Button size="sm" variant="primary" onClick={openExtend}>Extend deadline</Button></div>}>
          {pending.length} of {cmp.vendors.length} suppliers have not responded. Remind them, or give them more time with a new deadline.
        </Callout>
      ) : dl.days != null && dl.days <= 2 && pending.length > 0 ? (
        <Callout tone="info" title={`Quotations are due ${dl.days === 0 ? "today" : dl.days === 1 ? "tomorrow" : `in ${dl.days} days`}`} action={<Button size="sm" onClick={() => openRemind()}>Send reminder</Button>}>
          {pending.length} supplier{pending.length === 1 ? " has" : "s have"} not responded yet.
        </Callout>
      ) : null}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Suppliers invited" value={cmp.vendors.length} />
        <Stat label="Responses received" value={`${cmp.vendors.length - pending.length} of ${cmp.vendors.length}`} />
        <Stat label="Line items" value={cmp.lines.length} />
        <Stat label="Responses due" value={cmp.rfx.due_on ? fmtDate(cmp.rfx.due_on) : "Not set"} sub={dl.text} tone={dl.overdue ? "warning" : undefined} />
      </div>

      <Card title="Invitations" description="Bid analysis, clarifications and award options open up once quotations arrive."
        actions={<div className="flex flex-wrap gap-2"><Button icon={<BellRing className="size-4" />} disabled={!pending.length} onClick={() => openRemind()}>Send reminder</Button><Button icon={<CalendarClock className="size-4" />} onClick={openExtend}>Extend deadline</Button><ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink></div>} flush>
        <div className="overflow-x-auto overflow-y-hidden overflow-y-hidden">
          <table className="dt min-w-[720px]">
            <thead><tr><th>Supplier</th><th>KYB</th><th>Last contact</th><th>Status</th><th className="w-[110px]" /></tr></thead>
            <tbody>
              {cmp.vendors.map((v) => {
                const last = lastContact(v.vendor.id);
                return (
                  <tr key={v.vendor.id}>
                    <td><div className="font-semibold text-fg">{v.vendor.name}</div><div className="text-[12px] text-fg-3">{v.vendor.contact ? `${v.vendor.contact}, ` : ""}{v.vendor.email}</div></td>
                    <td className="whitespace-nowrap"><KybBadge kyb={v.kyb} /></td>
                    <td className="whitespace-nowrap text-fg-2">{last ? `${LABEL[last.kind]} ${when(last.sent_at)}` : ""}</td>
                    <td className="whitespace-nowrap">{v.responded ? <Badge tone="success">Quotation received</Badge> : dl.overdue ? <Badge tone="warning" dot>Overdue</Badge> : <Badge tone="neutral">Awaiting response</Badge>}</td>
                    <td className="text-right">{!v.responded && <Button size="sm" variant="ghost" onClick={() => openRemind([v.vendor.id])}>Remind</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={!!remind} onOpenChange={(o) => !o && setRemind(null)} title="Send reminder" description="Each supplier gets a short email with the deadline. Email delivery is simulated in this prototype; reminders are recorded on the event." width={560}
        footer={<><Button onClick={() => setRemind(null)}>Cancel</Button><Button variant="primary" icon={<BellRing className="size-4" />} loading={busy} disabled={!remind?.size} onClick={sendReminders}>Send {remind?.size ? `${remind.size} reminder${remind.size === 1 ? "" : "s"}` : "reminder"}</Button></>}>
        <div className="space-y-3">
          <ul className="divide-y divide-border rounded-[8px] border border-border">
            {pending.map((v) => (
              <li key={v.vendor.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px] hover:bg-subtle">
                  <Checkbox checked={!!remind?.has(v.vendor.id)} onChange={(on) => setRemind((s) => { const n = new Set(s); if (on) n.add(v.vendor.id); else n.delete(v.vendor.id); return n; })} label={`Remind ${v.vendor.name}`} />
                  <span className="min-w-0 flex-1"><span className="font-semibold text-fg">{v.vendor.name}</span><span className="block truncate text-[12px] text-fg-3">{v.vendor.email}</span></span>
                  <span className="shrink-0 text-[12px] text-fg-3">{(() => { const l = lastContact(v.vendor.id); return l ? `${LABEL[l.kind]} ${when(l.sent_at)}` : ""; })()}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="rounded-[8px] bg-subtle p-3 text-[12.5px] text-fg-2">
            {dl.overdue ? `"We have not yet received your quotation for ${cmp.rfx.title}, which was due on ${fmtDate(cmp.rfx.due_on!)}. Please share it at the earliest, or let us know if you will not be quoting."` : `"This is a reminder that quotations for ${cmp.rfx.title} are due by ${cmp.rfx.due_on ? fmtDate(cmp.rfx.due_on) : "the deadline"}. Please reply with your quotation in any format, or let us know if you will not be quoting."`}
          </div>
          {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
        </div>
      </Dialog>

      <Dialog open={extend} onOpenChange={setExtend} title="Extend deadline" description={`Current deadline: ${cmp.rfx.due_on ? `${fmtDate(cmp.rfx.due_on)} (${dl.text.toLowerCase()})` : "not set"}.`} width={520}
        footer={<><Button onClick={() => setExtend(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!newDue || newDue < minDue} onClick={extendDeadline}>Extend deadline</Button></>}>
        <div className="space-y-4">
          <Field label="New deadline" htmlFor="due"><Input id="due" type="date" min={minDue} value={newDue} onChange={(e) => setNewDue(e.target.value)} className="w-[200px]" /></Field>
          <Field label="Reason (optional)" htmlFor="why" hint="Included in the email to suppliers and kept in the audit log."><Textarea id="why" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Example: Two suppliers asked for more time to cost the 7-ply lines." /></Field>
          <label className="flex items-start gap-2.5 text-[13px] text-fg"><Checkbox checked={notify} onChange={setNotify} label="Notify suppliers" /><span>Email the {pending.length} supplier{pending.length === 1 ? "" : "s"} who {pending.length === 1 ? "has" : "have"} not responded<span className="block text-[12px] text-fg-3">Suppliers who already quoted can revise their quotation until the new deadline.</span></span></label>
          {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
        </div>
      </Dialog>
    </div>
  );
}
