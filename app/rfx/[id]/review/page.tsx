"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { Check, Mail, MailCheck, Send, Sparkles, Inbox } from "lucide-react";
import { post, useRfx } from "@/components/store";
import { Empty, PageHead, SevIcon } from "@/components/bits";
import type { Issue } from "@/lib/types";

type Draft = { subject: string; body: string; model: string | null; note?: string };

export default function ReviewPage() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}

function Review() {
  const { state, id, refresh, toast, openCell } = useRfx();
  const sp = useSearchParams();
  const cmp = state!.cmp;
  const [vendor, setVendor] = useState<string>(sp.get("vendor") || "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const name = (vid: string | null) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || "General";

  const raw = cmp.issues.filter((i) => (!vendor || i.vendor_id === vendor) && (showClosed || i.status === "open" || i.status === "asked"));
  // fold each vendor's trust findings into one card so one risky vendor does not drown the queue
  const issues: (Issue & { keys?: string[] })[] = [];
  for (const i of raw) {
    if (i.type !== "TRUST" && !(i.type === "QUESTIONNAIRE_CONTRADICTION" && !i.ask)) { issues.push(i); continue; }
    const g = issues.find((x) => x.type === "TRUST_GROUP" && x.vendor_id === i.vendor_id);
    const line = `${i.title.replace(/^[^:]+: /, "")}: ${i.detail}`;
    if (g) {
      g.detail += "\n• " + line;
      g.keys!.push(i.key);
      if (i.severity === "blocker") g.severity = "blocker";
    } else issues.push({ ...i, key: `group:${i.vendor_id}`, type: "TRUST_GROUP", title: `${name(i.vendor_id)}: vendor risk findings`, detail: "• " + line, keys: [i.key] });
  }
  for (const g of issues.filter((x) => x.type === "TRUST_GROUP")) g.title = `${name(g.vendor_id)}: ${g.keys!.length} vendor risk finding${g.keys!.length > 1 ? "s" : ""}`;
  issues.sort((a, b) => ({ blocker: 0, warning: 1, info: 2 })[a.severity] - ({ blocker: 0, warning: 1, info: 2 })[b.severity]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cmp.issues) if (i.status === "open" && i.severity !== "info") m.set(i.vendor_id || "", (m.get(i.vendor_id || "") || 0) + 1);
    return m;
  }, [cmp.issues]);
  const pickedIssues = cmp.issues.filter((i) => picked.has(i.key) && i.ask);
  const composeVendor = vendor || pickedIssues[0]?.vendor_id || "";
  const asked = state!.messages.filter((m) => m.vendor_id === composeVendor && m.kind === "clarification_request").at(-1);
  const replied = asked && state!.messages.some((m) => m.vendor_id === composeVendor && m.kind === "clarification_reply" && m.sent_at > asked.sent_at);

  useEffect(() => {
    // default: pick every open question for the selected vendor
    if (!vendor) return;
    setPicked(new Set(cmp.issues.filter((i) => i.vendor_id === vendor && i.ask && i.status === "open").map((i) => i.key)));
    setDraft(null);
  }, [vendor, cmp.issues]);

  async function setStatus(keys: string[], status: string, note?: string) {
    await post(`/api/rfx/${id}/issues`, { keys, status, note });
    await refresh();
  }
  async function makeDraft() {
    setBusy("draft");
    try {
      const d = await post<Draft>(`/api/rfx/${id}/clarify`, { action: "draft", vendor_id: composeVendor, asks: pickedIssues.filter((i) => i.vendor_id === composeVendor).map((i) => i.ask) });
      setDraft(d);
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(null);
  }
  async function send() {
    if (!draft) return;
    setBusy("send");
    await post(`/api/rfx/${id}/clarify`, { action: "send", vendor_id: composeVendor, subject: draft.subject, body: draft.body, issue_keys: pickedIssues.filter((i) => i.vendor_id === composeVendor).map((i) => i.key) });
    await refresh();
    setDraft(null);
    setBusy(null);
    toast(`Sent to ${name(composeVendor)}. Email is simulated in this prototype.`);
  }
  async function deliverReply() {
    setBusy("reply");
    try {
      const { message_id } = await post<{ message_id: string }>(`/api/rfx/${id}/simulate-reply`, { vendor_id: composeVendor });
      await refresh();
      toast(`Reply from ${name(composeVendor)} arrived. Reading it now…`);
      setBusy("read");
      await post(`/api/rfx/${id}/process`, { message_id });
      await refresh();
      toast(`Reply read. Changed prices are highlighted in Compare.`);
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(null);
  }

  return (
    <div>
      <PageHead
        title="Review and ask"
        sub="Everything the system was not sure about, in one queue. Most of it is quicker to ask the vendor than to guess, so each item that a vendor can answer becomes a question in one clarification email."
      />
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {[{ id: "", label: "All vendors" }, ...cmp.vendors.map((v) => ({ id: v.vendor.id, label: v.vendor.short }))].map((t) => (
          <button key={t.id} onClick={() => setVendor(t.id)} className={clsx("h-8 rounded-full px-3 text-[13px] font-bold", vendor === t.id ? "bg-indigo text-white" : "bg-white text-ink-2 ring-1 ring-line hover:text-indigo")}>
            {t.label}
            {t.id && counts.get(t.id) ? <span className={clsx("ml-1.5 rounded-full px-1.5 text-[11px]", vendor === t.id ? "bg-white/25" : "bg-orange-soft text-[#b4530f]")}>{counts.get(t.id)}</span> : null}
          </button>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-[12.5px] text-ink-2"><input type="checkbox" className="accent-[#3b03c5]" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />Show resolved</label>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_420px] items-start gap-5">
        <div className="space-y-2.5">
          {!issues.length && <Empty title="Nothing waiting on you">Every open question for this view is resolved or asked.</Empty>}
          {issues.map((i) => (
            <IssueCard key={i.key} i={i} vendorName={name(i.vendor_id)} picked={picked.has(i.key)} onPick={(on) => { const n = new Set(picked); if (on) n.add(i.key); else n.delete(i.key); setPicked(n); }} onStatus={setStatus} onLine={(n) => i.vendor_id && openCell(i.vendor_id, n)} />
          ))}
        </div>

        <aside className="panel sticky top-6 p-5">
          {!composeVendor ? (
            <div className="text-ink-2"><div className="mb-1 text-[15px] font-extrabold text-indigo">Clarification email</div>Pick a vendor above to collect their open questions into one email.</div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[15px] font-extrabold text-indigo"><Mail className="size-4" />Ask {name(composeVendor)}</div>
              {asked && (
                <div className={clsx("mt-3 rounded-xl p-3 text-[13px]", replied ? "bg-green-soft text-green" : "bg-lav text-indigo")}>
                  {replied ? <span className="inline-flex items-center gap-1.5"><MailCheck className="size-4" />Replied. The reply was read and the comparison updated.</span> : <>Clarification sent {new Date(asked.sent_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Waiting for a reply.</>}
                </div>
              )}
              <div className="mt-3 text-[12.5px] font-bold text-ink-2">{pickedIssues.filter((i) => i.vendor_id === composeVendor).length} question(s) selected</div>
              <ul className="mt-1 space-y-1 text-[13px] text-ink-2">
                {pickedIssues.filter((i) => i.vendor_id === composeVendor).map((i) => <li key={i.key} className="line-clamp-2">• {i.ask}</li>)}
              </ul>
              {!draft ? (
                <button className="btn btn-primary mt-4 w-full justify-center" disabled={!pickedIssues.some((i) => i.vendor_id === composeVendor) || !!busy} onClick={makeDraft}><Sparkles className="size-4" />{busy === "draft" ? "Writing…" : "Draft the email"}</button>
              ) : (
                <div className="mt-4 space-y-2">
                  <input className="h-9 w-full rounded-lg border border-line px-3 text-[13.5px] font-bold" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
                  <textarea className="h-[260px] w-full rounded-lg border border-line p-3 text-[13px] leading-relaxed" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                  <div className="text-[11.5px] text-ink-3">{draft.model ? `Drafted by ${draft.model}. Edit freely before sending.` : draft.note}</div>
                  <button className="btn btn-primary w-full justify-center" disabled={!!busy} onClick={send}><Send className="size-4" />{busy === "send" ? "Sending…" : "Send to vendor"}</button>
                </div>
              )}
              {asked && !replied && (
                <div className="mt-5 border-t border-dashed border-line pt-4">
                  <div className="text-[12px] text-ink-3">Demo control: the mailbox is simulated, so deliver the vendor&apos;s prepared reply here. Reading it is real AI extraction.</div>
                  <button className="btn btn-ghost mt-2 w-full justify-center" disabled={!!busy} onClick={deliverReply}><Inbox className="size-4" />{busy === "reply" ? "Delivering…" : busy === "read" ? "Reading the reply…" : `Deliver ${name(composeVendor)}'s reply`}</button>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function IssueCard({ i, vendorName, picked, onPick, onStatus, onLine }: { i: Issue & { keys?: string[] }; vendorName: string; picked: boolean; onPick: (on: boolean) => void; onStatus: (k: string[], s: string, note?: string) => Promise<void>; onLine: (n: number) => void }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const closed = i.status === "resolved" || i.status === "dismissed";
  return (
    <div className={clsx("panel flex gap-3 p-4", closed && "opacity-60", i.severity === "blocker" && "border-red/40")}>
      <div className="pt-0.5">{i.ask && !closed ? <input type="checkbox" aria-label="Include in clarification email" className="size-4 accent-[#3b03c5]" checked={picked} onChange={(e) => onPick(e.target.checked)} /> : <SevIcon s={i.severity} />}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {i.ask && !closed && <SevIcon s={i.severity} className="size-3.5" />}
          <span className="text-[14px] font-extrabold text-ink">{i.title}</span>
          {i.status === "asked" && <span className="chip bg-lav text-indigo">Asked</span>}
          {closed && <span className="chip bg-green-soft text-green">{i.status === "resolved" ? "Resolved" : "Accepted as is"}</span>}
          <span className="ml-auto text-[12px] text-ink-3">{vendorName}</span>
        </div>
        <div className="mt-1 whitespace-pre-line text-[13px] text-ink-2">{i.detail}</div>
        {i.lines.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {i.lines.slice(0, 24).map((n) => <button key={n} onClick={() => onLine(n)} className="num rounded-md bg-canvas px-1.5 text-[12px] font-bold text-indigo ring-1 ring-line hover:bg-lav">L{n}</button>)}
          </div>
        )}
        {!closed && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!noteOpen ? (
              <>
                <button className="btn btn-quiet btn-sm" onClick={() => setNoteOpen(true)}><Check className="size-3.5" />{i.severity === "blocker" ? "Accept the risk" : "Accept as is"}</button>
                {i.status === "asked" && <button className="btn btn-quiet btn-sm" onClick={() => onStatus(i.keys || [i.key], "resolved", "Resolved after vendor reply")}>Mark resolved</button>}
              </>
            ) : (
              <>
                <input autoFocus className="h-8 min-w-[280px] flex-1 rounded-lg border border-line px-3 text-[13px]" placeholder="Why it's acceptable (kept in the audit trail)" value={note} onChange={(e) => setNote(e.target.value)} />
                <button className="btn btn-ghost btn-sm" disabled={!note.trim()} onClick={() => onStatus(i.keys || [i.key], "dismissed", note)}>Save</button>
                <button className="btn btn-quiet btn-sm" onClick={() => setNoteOpen(false)}>Cancel</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
