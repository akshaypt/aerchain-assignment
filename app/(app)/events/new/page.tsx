"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import { AlertTriangle, CheckCircle2, ChevronDown, Download, FileUp, MessageSquareText, Paperclip, RotateCcw, Sparkles, Wand2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Composer, Dialog, IconButton, Input, KV, Select, Tip } from "@/components/ui";
import { FileIcon } from "@/components/domain";
import { EMPTY_DRAFT, draftComplete, lintDraft, type Draft } from "@/lib/draft";
import { PublishDialog } from "@/components/PublishDialog";
import { QuestionnaireEditor } from "@/components/QuestionnaireEditor";
import { qtyLabels } from "@/lib/qty";
import { applyOption, nextQuestion, questionFor } from "@/lib/draftQuestions";
import { IMPORT_STAGES, StageList, TableSkeleton, ThinkingDots, runStaged } from "@/components/loading";

/** A question in the chat. key: asked from the checklist, answered in code; without key: asked by the assistant, answered by it. */
type Ask = { question: string; why?: string; typeHint?: string; options: { id: string; label: string; recommended?: boolean }[]; key?: string; answered?: string; picked?: string };
type Turn = { role: "user" | "assistant"; content: string; pending?: boolean; edits?: number; file?: string; stage?: string; kind?: "import"; asks?: Ask[] };
/** What the assistant sees of an earlier turn: its text plus the questions it asked and their recommended options. */
const asText = (t: Turn) => {
  const qs = (t.asks || []).map((a, i) => `${i + 1}. ${a.question}${a.options.length ? ` (options: ${a.options.map((o) => o.label).join("; ")})` : ""}`);
  const rec = (t.asks || []).flatMap((a) => a.options.filter((o) => o.recommended).map((o) => o.label));
  return [t.content || (qs.length ? "" : "(updated the draft)"), qs.length ? `Questions:\n${qs.join("\n")}` : "", rec.length ? `Suggested: ${rec.join("; ")}` : ""].filter(Boolean).join("\n\n");
};
const EXAMPLES = [
  "Annual rate contract for our Chakan plant: 30 corrugated packaging items. 10 three-ply RSC boxes, 10 five-ply, 3 seven-ply, 2 E-flute mailers, 2 partition sets, 2 pads and 1 sleeve. Responses due 10 January.",
  "Add a supplier questionnaire for packaging suppliers.",
];
const RFX_ID = "rfq-2026-031";
const ACCEPT = ".xlsx,.xls,.csv,.docx,.pdf,.png,.jpg,.jpeg,.txt";
const AI_DOWN = "The AI assistant isn't responding right now. Please try again in a few minutes.";

export default function NewEventPage() {
  const key = "draft:new";
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const [showPassed, setShowPassed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s) { setDraft(s.draft); setTurns(s.turns); } } catch { /* ignore */ } setHydrated(true); }, []);
  useEffect(() => { if (hydrated && !busy) localStorage.setItem(key, JSON.stringify({ draft, turns })); }, [draft, turns, busy, hydrated]);
  // follow the conversation only when it grows (a new message, a streamed reply, new questions), not when an option is picked
  const lastT = turns[turns.length - 1];
  const growth = `${turns.length}:${lastT?.content.length ?? 0}:${lastT?.asks?.length ?? 0}:${lastT?.pending ? 1 : 0}`;
  useEffect(() => { if (hydrated) requestAnimationFrame(() => chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: "smooth" })); }, [growth, hydrated]);
  const lint = lintDraft(draft);
  const issues = lint.filter((l) => !l.ok);
  const started = turns.length > 0 || draft.lines.length > 0;
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 4000); };
  const upd = (f: (t: Turn) => Turn) => setTurns((ts) => { const n = [...ts]; n[n.length - 1] = f(n[n.length - 1]); return n; });

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (draft.lines.length) setConfirmReplace(f);
    else importFile(f);
  }

  async function importFile(f: File) {
    setConfirmReplace(null);
    setBusy(true);
    setTurns((t) => [...t, { role: "user", content: `Uploaded ${f.name}`, file: f.name }, { role: "assistant", content: "", pending: true, kind: "import", stage: "open" }]);
    const fd = new FormData();
    fd.append("files", f);
    try {
      const j = await runStaged<{ draft: Draft; notes: string[] }>("/api/draft/import", { method: "POST", body: fd }, (stage) => upd((t) => ({ ...t, stage })));
      setDraft(j.draft);
      const d = j.draft as Draft;
      const gaps = lintDraft(d).filter((x) => !x.ok);
      const lines = [
        `Imported **${d.lines.length} line items**${d.questionnaire.length ? ` and **${d.questionnaire.length} questionnaire questions**` : ""} from ${f.name}.`,
        gaps.length ? `Before publishing, ${gaps.length} item${gaps.length > 1 ? "s need" : " needs"} attention: ${gaps.map((g) => g.label.toLowerCase()).join("; ")}.` : "The draft passes the comparability check.",
        ...(j.notes as string[]).slice(0, 5).map((n) => `- ${n}`),
        gaps.length ? "Tell me how to fix them, or select **Fix with assistant** next to each item." : "",
      ].filter(Boolean);
      upd((t) => ({ ...t, content: lines.join("\n\n"), pending: false, edits: 1 }));
    } catch (e) {
      upd((t) => ({ ...t, content: (e as Error).message || AI_DOWN, pending: false }));
    }
    setBusy(false);
  }

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput(""); setBusy(true);
    const history = [...turns.map((t) => ({ role: t.role, content: asText(t) })), { role: "user" as const, content: q }];
    let latest = draft, asked = false;
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", pending: true, edits: 0 }]);
    try {
      const r = await fetch(`/api/rfx/${RFX_ID}/copilot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ history, draft }) });
      if (!r.ok || !r.body) throw new Error(AI_DOWN);
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n"); buf = parts.pop() || "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const e = JSON.parse(p.slice(6));
          if (e.type === "draft") { latest = e.draft; setDraft(e.draft); upd((t) => ({ ...t, edits: (t.edits || 0) + 1 })); }
          else if (e.type === "text") upd((t) => ({ ...t, content: e.text }));
          else if (e.type === "tool_call" && e.name === "ask_buyer") {
            asked = true;
            const qs = ((e.input?.questions || []) as { question: string; options?: (string | number)[]; recommended?: boolean }[]).slice(0, 4);
            upd((t) => ({ ...t, asks: qs.map((x) => ({ question: x.question, options: (x.options || []).slice(0, 4).map((label, k) => ({ id: String(k), label: String(label), recommended: k === 0 && !!x.recommended })) })) }));
          }
          else if (e.type === "error") upd((t) => ({ ...t, content: e.message }));
        }
      }
    } catch { upd((t) => ({ ...t, content: AI_DOWN })); }
    // open checklist items are asked with the app's own questions (clear labels, applied exactly as clicked), not the model's
    const gaps = asked && lintDraft(latest).some((l) => !l.ok);
    upd((t) => ({ ...t, pending: false, ...(gaps ? { asks: undefined } : {}) })); setBusy(false);
    if (gaps) askGuided(undefined, latest);
  }

  /** Ask about one open check (or the first open one), with options the buyer can click. No AI call. */
  function askGuided(key?: string, d: Draft = draft, lead = "") {
    const q = key ? questionFor(key, d) : nextQuestion(d);
    if (!q) {
      const done = !lintDraft(d).some((l) => !l.ok);
      setTurns((t) => [...t, { role: "assistant", content: done ? `${lead}Nothing is missing. The RFQ is complete and ready to publish.` : `${lead}Tell me in your own words how to resolve "${lintDraft(d).find((l) => !l.ok && (!key || l.key === key))?.label}", or edit it in the draft.` }]);
      return;
    }
    // the same question is already waiting for an answer: don't ask it twice
    const last = [...turns].reverse().find((t) => t.role === "assistant");
    if (!lead && last?.asks?.some((a) => !a.answered && a.key === q.key && a.question === q.question)) return;
    setTurns((t) => [...t, { role: "assistant", content: lead.trim(), asks: [{ ...q }] }]);
  }

  /** The buyer clicked an option. Checklist questions are applied exactly as labelled; the assistant's own go back to it. */
  function choose(ti: number, ai: number, id: string) {
    if (busy) return;
    const a = turns[ti]?.asks?.[ai]; const o = a?.options.find((x) => x.id === id);
    if (!a || !o || a.answered) return;
    if (a.key) {
      const nd = applyOption(a.key, id, draft);
      setTurns((ts) => ts.map((t, i) => (i === ti ? { ...t, asks: t.asks!.map((x, j) => (j === ai ? { ...x, answered: id } : x)) } : t)).concat({ role: "user", content: o.label }));
      setDraft(nd);
      askGuided(undefined, nd, "Recorded. ");
      return;
    }
    const many = (turns[ti].asks || []).filter((x) => !x.answered).length > 1;
    if (!many) {
      setTurns((ts) => ts.map((t, i) => (i === ti ? { ...t, asks: t.asks!.map((x, j) => (j === ai ? { ...x, answered: id } : x)) } : t)));
      ask(o.label);
      return;
    }
    // several open questions: collect the picks, send them together, and bring the next open question into view
    const asks = turns[ti].asks!.map((x, j) => (j === ai ? { ...x, picked: x.picked === id ? undefined : id } : x));
    setTurns((ts) => ts.map((t, i) => (i === ti ? { ...t, asks } : t)));
    const next = asks.findIndex((x, j) => j > ai && !x.answered && !x.picked);
    requestAnimationFrame(() => chat.current?.querySelector(next >= 0 ? `[data-ask="${ti}-${next}"]` : `[data-send="${ti}"]`)?.scrollIntoView({ block: next >= 0 ? "start" : "center", behavior: "smooth" }));
  }
  function sendPicks(ti: number) {
    const asks = turns[ti]?.asks || [];
    const lines = asks.map((a, i) => (a.picked ? `${i + 1}. ${a.options.find((o) => o.id === a.picked)!.label}` : null)).filter(Boolean);
    if (!lines.length) return;
    setTurns((ts) => ts.map((t, i) => (i === ti ? { ...t, asks: t.asks!.map((x) => (x.picked ? { ...x, answered: x.picked, picked: undefined } : x)) } : t)));
    ask(lines.join("\n"));
  }
  /** A checklist question no longer applies once the item was fixed another way (e.g. edited in the table). */
  const stale = (a: Ask) => !a.answered && !!a.key && questionFor(a.key, draft)?.question !== a.question;
  const openAsk = [...turns].reverse().find((t) => t.role === "assistant")?.asks?.find((a) => !a.answered && !stale(a));

  const hiddenInput = <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />;

  return (
    <AppShell crumbs={[{ label: "Sourcing events", href: "/events" }, { label: "New sourcing event" }]}>
      {hiddenInput}
      <main className={clsx("px-8 py-6", started && "xl:flex xl:h-[calc(100vh-56px)] xl:flex-col xl:overflow-hidden xl:pb-0")}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="t-page">New sourcing event</h1>
            <p className="mt-1 text-[13.5px] text-fg-3">Upload an existing RFQ document or describe your requirement. Review the draft before publishing.</p>
          </div>
          {started && (
            <div className="flex gap-2">
              <Button icon={<RotateCcw className="size-4" />} onClick={() => { setDraft(EMPTY_DRAFT); setTurns([]); }}>Start over</Button>
              {draftComplete(draft)
                ? <Button variant="primary" disabled={busy} onClick={() => setPublishing(true)}>Publish to suppliers</Button>
                : <Tip content={`The RFQ is not complete. Resolve every item in the comparability check${draft.questionnaire.length ? "" : " and add a supplier questionnaire"} before publishing.`}><span className="inline-flex"><Button variant="primary" disabled>Publish to suppliers</Button></span></Tip>}
            </div>
          )}
        </div>

        {!started ? (
          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Card>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand"><FileUp className="size-5" /></span>
                <div>
                  <h2 className="t-section">Upload an RFQ document</h2>
                  <p className="mt-1 text-[13.5px] text-fg-2">Excel, Word or PDF. The assistant reads the line items, quantities, terms and supplier questions into a draft, then checks it for gaps.</p>
                </div>
              </div>
              <button type="button" onClick={() => fileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files?.[0]); }}
                className={clsx("mt-5 flex w-full flex-col items-center gap-1.5 rounded-[10px] border border-dashed px-4 py-10 text-center transition-colors", drag ? "border-brand bg-brand-50" : "border-border-strong hover:border-brand hover:bg-subtle")}>
                <FileUp className="size-6 text-fg-3" />
                <span className="text-[14px] font-semibold text-fg">Drop a file here or <span className="text-brand">browse</span></span>
                <span className="text-[12.5px] text-fg-3">XLSX, DOCX, PDF, CSV or image, up to 15 MB</span>
              </button>
              <a href="/samples/Sample_RFQ_Corrugated_Packaging.xlsx" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline"><Download className="size-4" />Download a sample RFQ</a>
            </Card>
            <Card>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand"><MessageSquareText className="size-5" /></span>
                <div>
                  <h2 className="t-section">Describe your requirement</h2>
                  <p className="mt-1 text-[13.5px] text-fg-2">Tell the assistant what you need. It drafts the line items, terms and questionnaire, and asks for anything missing.</p>
                </div>
              </div>
              <div className="mt-5"><Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={busy} rows={4} placeholder="Example: 30 corrugated box types for our Chakan plant, annual rate contract" /></div>
              <div className="mt-3 space-y-2">
                <div className="text-[12px] font-medium text-fg-3">Examples</div>
                {EXAMPLES.map((s) => <button key={s} onClick={() => ask(s)} className="block w-full rounded-[8px] border border-border px-3 py-2 text-left text-[13px] text-fg-2 hover:border-brand hover:text-fg">{s}</button>)}
              </div>
            </Card>
          </div>
        ) : (
          <div className="grid gap-6 [&>*]:min-w-0 xl:min-h-0 xl:flex-1 xl:grid-cols-[420px_minmax(0,1fr)] xl:pb-6">
            <section className="flex h-[640px] flex-col overflow-hidden rounded-[14px] border border-border bg-white shadow-sm xl:h-full">
              <header className="flex items-center gap-2 border-b border-border px-4 py-3"><span className="grid size-7 place-items-center rounded-[6px] bg-brand-50 text-brand"><Sparkles className="size-3.5" /></span><span className="text-[14px] font-bold text-fg">RFQ assistant</span></header>
              <div ref={chat} className="scroll-thin flex-1 space-y-4 overflow-y-auto p-4">
                {turns.map((t, i) => t.role === "user" ? (
                  t.file ? (
                    <div key={i} className="ml-10 flex items-center gap-2 rounded-[10px] border border-border bg-subtle px-3 py-2 text-[13px] text-fg"><FileIcon name={t.file} /><span className="truncate">{t.file}</span></div>
                  ) : <div key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-line rounded-[14px] rounded-br-[4px] bg-brand px-3.5 py-2 text-[13.5px] text-white">{t.content}</div>
                ) : (
                  <div key={i}>
                    {t.pending && (t.kind === "import"
                      ? <div className="rounded-[10px] border border-border bg-white p-3.5"><StageList stages={IMPORT_STAGES} current={t.stage || "open"} /></div>
                      : <ThinkingDots label={t.edits ? "Updating the draft" : "Reading your request"} />)}
                    {!t.pending && !!t.edits && <Badge tone="success" className="mb-1.5">Draft updated</Badge>}
                    {t.content && <div className="md text-[13.5px]"><ReactMarkdown>{t.content}</ReactMarkdown></div>}
                    {!!t.asks?.length && (
                      <div className="mt-2 space-y-2">
                        {t.asks.map((a, j) => { const resolved = stale(a); return <AskCard key={j} id={`${i}-${j}`} a={a} resolved={resolved} n={t.asks!.length > 1 ? j + 1 : undefined} disabled={busy || !!a.answered || resolved} onPick={(id) => choose(i, j, id)} />; })}
                        {t.asks.some((a) => a.picked) && <Button data-send={i} size="sm" variant="primary" onClick={() => sendPicks(i)}>Send {t.asks.filter((a) => a.picked).length} answer{t.asks.filter((a) => a.picked).length > 1 ? "s" : ""}</Button>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="border-t border-border p-3">
                <Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={busy} placeholder={openAsk ? (openAsk.options.length ? "Type your own answer, or pick an option above" : "Type your answer") : "Ask for changes to the draft"}
                  leading={<IconButton label="Upload RFQ document" type="button" onClick={() => fileRef.current?.click()}><Paperclip className="size-4" /></IconButton>} />
              </div>
            </section>

            <div className="scroll-thin space-y-6 xl:-mr-3 xl:h-full xl:overflow-y-auto xl:pr-3">
              <Card title="Comparability check" description="Terms that keep supplier quotes comparable." actions={issues.length ? <div className="flex items-center gap-2"><Badge tone="warning">{issues.length} to resolve</Badge><Button size="sm" icon={<Wand2 className="size-3.5" />} disabled={busy} onClick={() => askGuided()}>Complete with assistant</Button></div> : <Badge tone="success">Ready to publish</Badge>}>
                {issues.length > 0 && (
                  <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2">
                    {issues.map((x) => (
                      <li key={x.key} className="flex gap-2.5 text-[13px]">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                        <div>
                          <div className="font-semibold text-fg">{x.label}</div>
                          <div className="text-[12.5px] text-fg-3">{x.why} <button className="font-semibold text-brand hover:underline disabled:opacity-50" disabled={busy} onClick={() => askGuided(x.key)}>Fix with assistant</button></div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <button onClick={() => setShowPassed(!showPassed)} className={clsx("flex items-center gap-1.5 text-[13px] font-medium text-fg-2 hover:text-fg", issues.length > 0 && "mt-4 border-t border-border pt-3 w-full")}>
                  <CheckCircle2 className="size-4 text-success" />{lint.length - issues.length} of {lint.length} checks passed<ChevronDown className={clsx("size-4 transition-transform", showPassed && "rotate-180")} />
                </button>
                {showPassed && <ul className="mt-2 grid gap-x-6 gap-y-1.5 md:grid-cols-2">{lint.filter((x) => x.ok).map((x) => <li key={x.key} className="flex items-center gap-2 text-[13px] text-fg-2"><CheckCircle2 className="size-3.5 shrink-0 text-success" />{x.label}</li>)}</ul>}
              </Card>
              <Card title={draft.title || "Untitled RFQ"} description={draft.plant || undefined}>
                <KV cols={3} items={[["Responses due", draft.due_on || null], ["Currency", draft.currency || null], ["Quote unit", draft.quote_unit || null], ["Price basis", draft.price_basis || null], ["Delivery", draft.delivery_terms || null], ["Freight", draft.freight || null], ["Payment terms", draft.payment_terms || null], ["Quote validity", draft.validity || null]]} />
              </Card>
              <Card title="Line items" description={`${draft.lines.length} items. Highlighted cells are missing.`} flush
                actions={<div className="flex flex-wrap items-center gap-2 text-[13px] text-fg-2">
                  <span>Quantities</span>
                  <div className="w-[200px]"><Select label="Quantity basis" placeholder="Choose basis" value={draft.qty_basis || ""} onChange={(v) => setDraft({ ...draft, qty_basis: v as Draft["qty_basis"] })} options={[{ value: "annual", label: "Annual estimate" }, { value: "period", label: "Contract-period estimate" }, { value: "total", label: "Firm total (one-time)" }]} /></div>
                  {!!draft.qty_basis && draft.qty_basis !== "total" && <label className="flex items-center gap-1.5">± <span className="w-[64px]"><Input type="number" min={0} max={50} className="h-9 text-right" placeholder="–" value={draft.qty_variation_pct ?? ""} onChange={(e) => setDraft({ ...draft, qty_variation_pct: e.target.value === "" ? undefined : Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} aria-label="Allowed variation in actual orders (%)" /></span>%</label>}
                </div>}>
                {!draft.lines.length && busy ? <div className="p-4"><TableSkeleton rows={6} cols={6} /></div> : draft.lines.length ? (
                  <div className="scroll-thin overflow-x-auto">
                    <table className="dt min-w-[720px]">
                      <thead><tr><th className="num">#</th><th>Description</th><th>Type</th><th className="num">Ply</th><th>Size (mm)</th><th>Board (GSM)</th><th className="num">{qtyLabels(draft.qty_basis || "annual").qty}</th></tr></thead>
                      <tbody>
                        {draft.lines.map((l) => (
                          <tr key={l.line_no}>
                            <td className="num text-fg-3">{l.line_no}</td><td>{l.description}</td><td className="whitespace-nowrap text-fg-2">{l.item_type}</td>
                            <td className={clsx("num", !l.ply && "bg-warning-bg")}>{l.ply ?? ""}</td>
                            <td className={clsx("tnum whitespace-nowrap", !l.L_mm && /box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description) && "bg-warning-bg")}>{l.L_mm ? [l.L_mm, l.W_mm, l.H_mm].filter((v) => v != null && String(v) !== "" && String(v) !== "null").join(" × ") : ""}</td>
                            <td className={clsx("whitespace-nowrap", !l.board_gsm && "bg-warning-bg")}>{l.board_gsm ?? ""}</td>
                            <td className={clsx("num", !l.annual_qty && "bg-warning-bg")}>{l.annual_qty?.toLocaleString("en-IN") ?? ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="px-5 py-8 text-center text-[13px] text-fg-3">No line items yet.</p>}
              </Card>
              {draft.questionnaire.length > 0 && <QuestionnaireEditor draft={draft} setDraft={setDraft} />}
            </div>
          </div>
        )}
      </main>
      <Dialog open={!!confirmReplace} onOpenChange={(o) => !o && setConfirmReplace(null)} title="Replace the current draft?" description={`Importing ${confirmReplace?.name || "this file"} replaces the line items, terms and questionnaire in the current draft.`}
        footer={<><Button onClick={() => setConfirmReplace(null)}>Cancel</Button><Button variant="primary" onClick={() => confirmReplace && importFile(confirmReplace)}>Replace draft</Button></>}>
        <p className="text-[13.5px] text-fg-2">The conversation history is kept.</p>
      </Dialog>
      <PublishDialog open={publishing} onOpenChange={setPublishing} draft={draft} onPublished={() => { localStorage.removeItem(key); }} />
      {toast && <div role="status" className="fade-in fixed bottom-6 right-6 z-[70] rounded-[10px] bg-fg px-4 py-3 text-[13.5px] font-medium text-white shadow-lg">{toast}</div>}
    </AppShell>
  );
}

/** One question with clickable answers. The recommended option is marked; the chosen one stays highlighted. */
function AskCard({ id, a, n, disabled, resolved, onPick }: { id: string; a: Ask; n?: number; disabled: boolean; resolved?: boolean; onPick: (id: string) => void }) {
  const closed = !!a.answered || !!resolved;
  return (
    <div data-ask={id} className="scroll-mt-3"><div className={clsx("rounded-[12px] border bg-white p-3", closed ? "border-border" : "border-brand-100 shadow-[0_4px_16px_-10px_rgba(67,22,216,0.4)]")}>
      <div className="text-[13.5px] font-semibold leading-5 text-fg">{n ? `${n}. ` : ""}{a.question}</div>
      {a.why && <div className="mt-0.5 text-[12px] leading-[17px] text-fg-3">{a.why}</div>}
      {a.options.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {a.options.map((o) => {
            const on = a.answered === o.id || a.picked === o.id;
            return (
              <button key={o.id} disabled={disabled && !on} onClick={() => onPick(o.id)}
                className={clsx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-[12.5px] font-medium leading-4 transition-colors",
                  on ? "border-brand bg-brand text-white" : closed ? "border-border text-fg-4" : "border-border-strong bg-white text-fg hover:border-brand hover:bg-brand-50 hover:text-brand",
                  disabled && !on && "cursor-default")}>
                {on && <CheckCircle2 className="size-3.5" />}{o.label}
                {o.recommended && !closed && <span className="rounded-full bg-brand-50 px-1.5 py-px text-[10.5px] font-semibold text-brand">Recommended</span>}
              </button>
            );
          })}
        </div>
      )}
      {resolved && <div className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-success"><CheckCircle2 className="size-3.5" />Resolved in the draft</div>}
      {!closed && <div className="mt-2 text-[11.5px] text-fg-4">{a.options.length ? "Or type your own answer below." : `${a.typeHint || "Type your answer"} below.`}</div>}
    </div></div>
  );
}
