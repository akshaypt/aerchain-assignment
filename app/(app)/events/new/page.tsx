"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import { AlertTriangle, CheckCircle2, Download, FileUp, MessageSquareText, Paperclip, RotateCcw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Composer, Dialog, IconButton, Input, KV, Select, Tip } from "@/components/ui";
import { FileIcon } from "@/components/domain";
import { EMPTY_DRAFT, draftComplete, lintDraft, type Draft } from "@/lib/draft";
import { PublishDialog } from "@/components/PublishDialog";
import { QuestionnaireEditor } from "@/components/QuestionnaireEditor";
import { qtyLabels } from "@/lib/qty";
import { IMPORT_STAGES, StageList, TableSkeleton, ThinkingDots, runStaged } from "@/components/loading";

type Turn = { role: "user" | "assistant"; content: string; pending?: boolean; edits?: number; file?: string; stage?: string; kind?: "import" };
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
  const end = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s) { setDraft(s.draft); setTurns(s.turns); } } catch { /* ignore */ } setHydrated(true); }, []);
  useEffect(() => { if (hydrated && !busy) localStorage.setItem(key, JSON.stringify({ draft, turns })); end.current?.scrollIntoView({ block: "end" }); }, [draft, turns, busy, hydrated]);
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
    const history = [...turns.map((t) => ({ role: t.role, content: t.content || "(updated the draft)" })), { role: "user" as const, content: q }];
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
          if (e.type === "draft") { setDraft(e.draft); upd((t) => ({ ...t, edits: (t.edits || 0) + 1 })); }
          else if (e.type === "text") upd((t) => ({ ...t, content: e.text }));
          else if (e.type === "error") upd((t) => ({ ...t, content: e.message }));
        }
      }
    } catch { upd((t) => ({ ...t, content: AI_DOWN })); }
    upd((t) => ({ ...t, pending: false })); setBusy(false);
  }

  const hiddenInput = <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />;

  return (
    <AppShell crumbs={[{ label: "Sourcing events", href: "/events" }, { label: "New sourcing event" }]}>
      {hiddenInput}
      <main className="px-8 py-6">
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
          <div className="grid items-start gap-6 [&>*]:min-w-0 xl:grid-cols-[400px_minmax(0,1fr)]">
            <section className="flex h-[calc(100vh-190px)] min-h-[480px] flex-col overflow-hidden rounded-[12px] border border-border bg-white shadow-sm xl:sticky xl:top-20">
              <header className="flex items-center gap-2 border-b border-border px-4 py-3"><span className="grid size-7 place-items-center rounded-[6px] bg-brand-50 text-brand"><Sparkles className="size-3.5" /></span><span className="text-[14px] font-bold text-fg">RFQ assistant</span></header>
              <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-4">
                {turns.map((t, i) => t.role === "user" ? (
                  t.file ? (
                    <div key={i} className="ml-10 flex items-center gap-2 rounded-[10px] border border-border bg-subtle px-3 py-2 text-[13px] text-fg"><FileIcon name={t.file} /><span className="truncate">{t.file}</span></div>
                  ) : <div key={i} className="ml-10 rounded-[12px] rounded-br-[4px] bg-brand px-3.5 py-2 text-[13.5px] text-white">{t.content}</div>
                ) : (
                  <div key={i}>
                    {t.pending && (t.kind === "import"
                      ? <div className="rounded-[10px] border border-border bg-white p-3.5"><StageList stages={IMPORT_STAGES} current={t.stage || "open"} /></div>
                      : <ThinkingDots label={t.edits ? "Updating the draft" : "Reading your request"} />)}
                    {!t.pending && !!t.edits && <Badge tone="success" className="mb-1.5">Draft updated</Badge>}
                    <div className="md text-[13.5px]"><ReactMarkdown>{t.content}</ReactMarkdown></div>
                  </div>
                ))}
                <div ref={end} />
              </div>
              <div className="border-t border-border p-3">
                <Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={busy} placeholder="Ask for changes to the draft"
                  leading={<IconButton label="Upload RFQ document" type="button" onClick={() => fileRef.current?.click()}><Paperclip className="size-4" /></IconButton>} />
              </div>
            </section>

            <div className="space-y-6">
              <Card title="Comparability check" description="Terms that keep supplier quotes comparable." actions={<Badge tone={issues.length ? "warning" : "success"}>{issues.length ? `${issues.length} to resolve` : "Ready to publish"}</Badge>}>
                <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2">
                  {lint.map((x) => (
                    <li key={x.key} className="flex gap-2.5 text-[13px]">
                      {x.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />}
                      <div>
                        <div className={x.ok ? "text-fg" : "font-semibold text-fg"}>{x.label}</div>
                        {!x.ok && <div className="text-[12.5px] text-fg-3">{x.why} <button className="font-semibold text-brand hover:underline disabled:opacity-50" disabled={busy} onClick={() => ask(`Help me complete "${x.label}". Ask me what you need; don't fill it in until I answer.`)}>Fix with assistant</button></div>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title={draft.title || "Untitled RFQ"} description={draft.plant || undefined}>
                <KV cols={3} items={[["Responses due", draft.due_on || null], ["Currency", draft.currency || null], ["Quote unit", draft.quote_unit || null], ["Price basis", draft.price_basis || null], ["Delivery", draft.delivery_terms || null], ["Freight", draft.freight || null], ["Payment terms", draft.payment_terms || null], ["Contract period", draft.validity || null]]} />
              </Card>
              <Card title="Line items" description={`${draft.lines.length} items. Highlighted cells are missing.`} flush
                actions={<div className="flex flex-wrap items-center gap-2 text-[13px] text-fg-2">
                  <span>Quantities</span>
                  <div className="w-[230px]"><Select label="Quantity basis" placeholder="Choose quantity basis" value={draft.qty_basis || ""} onChange={(v) => setDraft({ ...draft, qty_basis: v as Draft["qty_basis"] })} options={[{ value: "annual", label: "Estimated annual (rate contract)" }, { value: "period", label: "Estimated for contract period" }, { value: "total", label: "Firm total (one-time buy)" }]} /></div>
                  {!!draft.qty_basis && draft.qty_basis !== "total" && <label className="flex items-center gap-1.5">± <span className="w-[56px]"><Input type="number" min={0} max={50} className="h-9 text-right" placeholder="e.g. 25" value={draft.qty_variation_pct ?? ""} onChange={(e) => setDraft({ ...draft, qty_variation_pct: e.target.value === "" ? undefined : Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} aria-label="Allowed variation in actual orders (%)" /></span>%</label>}
                </div>}>
                {!draft.lines.length && busy ? <div className="p-4"><TableSkeleton rows={6} cols={6} /></div> : draft.lines.length ? (
                  <div className="scroll-thin max-h-[480px] overflow-auto">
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
