"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import { AlertTriangle, ArrowUp, CheckCircle2, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, KV } from "@/components/ui";
import { EMPTY_DRAFT, lintDraft, type Draft } from "@/lib/draft";

type Turn = { role: "user" | "assistant"; content: string; pending?: boolean; edits?: number };
const PROMPTS = [
  "Annual rate contract for our Chakan plant: 30 corrugated packaging items. 10 three-ply RSC boxes, 10 five-ply, 3 seven-ply, 2 E-flute mailers, 2 partition sets, 2 pads and 1 sleeve. Responses due 10 January.",
  "Add a supplier questionnaire for packaging suppliers.",
  "Require delivered prices per piece, excluding GST.",
];
const RFX_ID = "rfq-2026-031";

export default function NewEventPage() {
  const key = "draft:new";
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s) { setDraft(s.draft); setTurns(s.turns); } } catch { /* ignore */ } }, []);
  useEffect(() => { if (!busy) localStorage.setItem(key, JSON.stringify({ draft, turns })); end.current?.scrollIntoView({ block: "end" }); }, [draft, turns, busy]);
  const lint = lintDraft(draft);
  const issues = lint.filter((l) => !l.ok);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500); };

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput(""); setBusy(true);
    const history = [...turns.map((t) => ({ role: t.role, content: t.content || "(updated the draft)" })), { role: "user" as const, content: q }];
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", pending: true, edits: 0 }]);
    const upd = (f: (t: Turn) => Turn) => setTurns((ts) => { const n = [...ts]; n[n.length - 1] = f(n[n.length - 1]); return n; });
    try {
      const r = await fetch(`/api/rfx/${RFX_ID}/copilot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ history, draft }) });
      if (!r.ok || !r.body) throw new Error(`Request failed (${r.status})`);
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n"); buf = parts.pop() || "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const e = JSON.parse(p.slice(6));
          if (e.type === "draft") { setDraft(e.draft); upd((t) => ({ ...t, edits: (t.edits || 0) + 1 })); }
          else if (e.type === "text") upd((t) => ({ ...t, content: e.text }));
          else if (e.type === "error") upd((t) => ({ ...t, content: `The request could not be completed. ${e.message.slice(0, 160)}` }));
        }
      }
    } catch (e) { upd((t) => ({ ...t, content: `The request could not be completed. ${(e as Error).message}` })); }
    upd((t) => ({ ...t, pending: false })); setBusy(false);
  }

  return (
    <AppShell crumbs={[{ label: "Sourcing events", href: "/events" }, { label: "New sourcing event" }]}>
      <main className="px-8 py-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="t-page">New sourcing event</h1>
            <p className="mt-1 text-[13.5px] text-fg-3">Describe your requirement and the assistant drafts the RFQ. Review the draft before publishing.</p>
          </div>
          <div className="flex gap-2">
            <Button icon={<RotateCcw className="size-4" />} onClick={() => { setDraft(EMPTY_DRAFT); setTurns([]); }}>Start over</Button>
            <Button variant="primary" disabled={!draft.lines.length} onClick={() => flash("Publishing to suppliers is not enabled in this prototype.")}>Publish to suppliers</Button>
          </div>
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
          <section className="sticky top-20 flex h-[calc(100vh-190px)] flex-col overflow-hidden rounded-[12px] border border-border bg-white shadow-sm">
            <header className="flex items-center gap-2 border-b border-border px-4 py-3"><span className="grid size-7 place-items-center rounded-[6px] bg-brand-50 text-brand"><Sparkles className="size-3.5" /></span><span className="text-[14px] font-bold text-fg">RFQ assistant</span></header>
            <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-4">
              {!turns.length && (
                <div>
                  <p className="text-[13px] text-fg-2">Start with a description of what you need, or try an example:</p>
                  <div className="mt-3 space-y-2">{PROMPTS.map((s) => <button key={s} onClick={() => ask(s)} className="w-full rounded-[8px] border border-border px-3 py-2.5 text-left text-[13px] leading-[18px] text-fg-2 hover:border-brand hover:bg-brand-50/50 hover:text-fg">{s}</button>)}</div>
                </div>
              )}
              {turns.map((t, i) => t.role === "user" ? (
                <div key={i} className="ml-10 rounded-[12px] rounded-br-[4px] bg-brand px-3.5 py-2 text-[13.5px] text-white">{t.content}</div>
              ) : (
                <div key={i} className="text-[13.5px]">
                  {t.pending && <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-fg-3"><Loader2 className="size-3.5 animate-spin" />{t.edits ? `Updating draft (${t.edits})` : "Working"}</div>}
                  {!t.pending && !!t.edits && <Badge tone="success" className="mb-1.5">Draft updated</Badge>}
                  <div className="md text-[13.5px]"><ReactMarkdown>{t.content}</ReactMarkdown></div>
                </div>
              ))}
              <div ref={end} />
            </div>
            <form className="border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
              <div className="flex items-end gap-2 rounded-[10px] border border-border-strong p-1.5 focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-100">
                <textarea rows={2} aria-label="Message" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} placeholder="Describe items, quantities or terms" className="flex-1 resize-none bg-transparent px-2 py-1 text-[13.5px] outline-none placeholder:text-fg-4" />
                <Button type="submit" variant="primary" className="size-8 px-0" disabled={busy || !input.trim()} aria-label="Send">{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}</Button>
              </div>
            </form>
          </section>

          <div className="space-y-6">
            <Card title="Comparability check" description="Checks the terms that keep supplier quotes comparable." actions={<Badge tone={issues.length ? "warning" : "success"}>{issues.length ? `${issues.length} to resolve` : "Ready"}</Badge>}>
              <ul className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
                {lint.map((x) => (
                  <li key={x.key} className="flex gap-2.5 text-[13px]">
                    {x.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />}
                    <div>
                      <div className={x.ok ? "text-fg" : "font-semibold text-fg"}>{x.label}</div>
                      {!x.ok && <div className="text-[12.5px] text-fg-3">{x.why} <button className="font-semibold text-brand hover:underline" disabled={busy} onClick={() => ask(x.fix)}>Fix with assistant</button></div>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={draft.title || "Untitled RFQ"} description={draft.plant || undefined}>
              <KV cols={3} items={[["Responses due", draft.due_on || null], ["Currency", draft.currency || null], ["Quote unit", draft.quote_unit || null], ["Price basis", draft.price_basis || null], ["Delivery", draft.delivery_terms || null], ["Freight", draft.freight || null], ["Payment terms", draft.payment_terms || null], ["Contract period", draft.validity || null]]} />
            </Card>
            <Card title="Line items" description={`${draft.lines.length} items`} flush>
              {draft.lines.length ? (
                <div className="scroll-thin max-h-[480px] overflow-auto">
                  <table className="dt">
                    <thead><tr><th className="num">#</th><th>Description</th><th>Type</th><th className="num">Ply</th><th>Size (mm)</th><th>Board (GSM)</th><th className="num">Annual qty</th></tr></thead>
                    <tbody>
                      {draft.lines.map((l) => (
                        <tr key={l.line_no}>
                          <td className="num text-fg-3">{l.line_no}</td><td>{l.description}</td><td className="text-fg-2">{l.item_type}</td>
                          <td className={clsx("num", !l.ply && "bg-warning-bg")}>{l.ply ?? ""}</td>
                          <td className={clsx("tnum", !l.L_mm && /box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description) && "bg-warning-bg")}>{l.L_mm ? `${l.L_mm} × ${l.W_mm} × ${l.H_mm}` : ""}</td>
                          <td className={clsx(!l.board_gsm && "bg-warning-bg")}>{l.board_gsm ?? ""}</td>
                          <td className={clsx("num", !l.annual_qty && "bg-warning-bg")}>{l.annual_qty?.toLocaleString("en-IN") ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="px-5 py-8 text-center text-[13px] text-fg-3">No line items yet.</p>}
            </Card>
            {draft.questionnaire.length > 0 && (
              <Card title="Supplier questionnaire" flush>
                <table className="dt">
                  <thead><tr><th className="num">#</th><th>Question</th><th>Type</th></tr></thead>
                  <tbody>{draft.questionnaire.map((q) => <tr key={q.q_no}><td className="num text-fg-3">{q.q_no}</td><td>{q.text}</td><td>{q.knockout ? <Badge tone="danger">Knockout</Badge> : <Badge tone="neutral">Scored</Badge>}</td></tr>)}</tbody>
                </table>
              </Card>
            )}
          </div>
        </div>
      </main>
      {toast && <div role="status" className="fade-in fixed bottom-6 right-6 z-[70] rounded-[10px] bg-fg px-4 py-3 text-[13.5px] font-medium text-white shadow-lg">{toast}</div>}
    </AppShell>
  );
}
