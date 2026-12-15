"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, ArrowUp, CheckCircle2, Copy, Loader2, RotateCcw, Send } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useRfx } from "@/components/store";
import { EMPTY_DRAFT, lintDraft, type Draft } from "@/lib/draft";

type Turn = { role: "user" | "assistant"; content: string; pending?: boolean; edits?: number };
const STARTERS = [
  "Annual rate contract for our Chakan plant: 30 corrugated items. 10 three-ply RSC boxes, 10 five-ply, 3 seven-ply heavy duty, 2 E-flute mailers, 2 partition sets, 2 pads and a sleeve. Quotes due 10 Dec.",
  "Add a supplier questionnaire for packaging vendors.",
  "Make sure nobody can quote per kg or ex-works this time.",
];

export default function DraftPage() {
  const { state, id, toast } = useRfx();
  const [tab, setTab] = useState<"copilot" | "issued">("copilot");
  const key = `draft:${id}`;
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s) { setDraft(s.draft); setTurns(s.turns); } } catch { /* ignore */ }
  }, [key]);
  useEffect(() => {
    if (!busy) localStorage.setItem(key, JSON.stringify({ draft, turns }));
    end.current?.scrollIntoView({ block: "end" });
  }, [draft, turns, busy, key]);

  const issued: Draft = useMemo(() => {
    const c = state!.cmp;
    return {
      title: c.rfx.title, category: c.rfx.category, plant: "Chakan Plant, Pune", due_on: c.rfx.due_on, currency: c.rfx.currency,
      price_basis: c.rfx.terms.price_basis, delivery_terms: c.rfx.terms.delivery, freight: "Included in delivered price", payment_terms: c.rfx.terms.payment, validity: c.rfx.terms.validity, quote_unit: "Per piece / per set", other_terms: [c.rfx.terms.quality],
      lines: c.lines.map((l) => ({ line_no: l.line_no, description: l.description, item_type: l.spec.type, ply: l.spec.ply, L_mm: l.spec.L_mm ?? null, W_mm: l.spec.W_mm ?? null, H_mm: l.spec.H_mm ?? null, board_gsm: l.spec.board_build_gsm || null, annual_qty: l.annual_qty, uom: l.uom })),
      questionnaire: [],
    };
  }, [state]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput(""); setBusy(true);
    const history = [...turns.map((t) => ({ role: t.role, content: t.content || "(updated the draft)" })), { role: "user" as const, content: q }];
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", pending: true, edits: 0 }]);
    const upd = (f: (t: Turn) => Turn) => setTurns((ts) => { const n = [...ts]; n[n.length - 1] = f(n[n.length - 1]); return n; });
    try {
      const r = await fetch(`/api/rfx/${id}/copilot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ history, draft }) });
      const reader = r.body!.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n"); buf = parts.pop() || "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const e = JSON.parse(p.slice(6));
          if (e.type === "draft") { setDraft(e.draft); upd((t) => ({ ...t, edits: (t.edits || 0) + 1 })); }
          else if (e.type === "text") upd((t) => ({ ...t, content: e.text }));
          else if (e.type === "error") upd((t) => ({ ...t, content: `Could not finish: ${e.message.slice(0, 200)}` }));
        }
      }
    } catch (e) { upd((t) => ({ ...t, content: `Could not finish: ${(e as Error).message}` })); }
    upd((t) => ({ ...t, pending: false })); setBusy(false);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-black leading-tight">Draft an RFx</h1>
          <div className="mt-1 max-w-[760px] text-ink-2">Describe what you need in plain words. The co-pilot writes the RFx and checks, as you go, for anything that would make quotes hard to compare later.</div>
        </div>
        <div className="flex rounded-[10px] border border-line bg-white p-0.5">
          {([["copilot", "Co-pilot draft"], ["issued", "Issued RFx"]] as const).map(([k, l]) => <button key={k} className={clsx("h-8 rounded-lg px-3 text-[13px] font-bold", tab === k ? "bg-lav text-indigo" : "text-ink-2")} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      {tab === "issued" ? (
        <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-5">
          <DocView d={issued} />
          <div className="panel sticky top-6 p-4 text-[13px] text-ink-2"><LintList d={issued} /><p className="mt-3">This RFx was clean, and vendors still sent Excel in their own layout, a PDF with a footnote discount, USD prose, a photo and a one-line email. A good template helps; it does not replace reading what comes back.</p></div>
        </div>
      ) : (
        <div className="grid grid-cols-[400px_minmax(0,1fr)] items-start gap-5">
          <div className="panel sticky top-6 flex h-[calc(100vh-150px)] flex-col">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="text-[13.5px] font-extrabold text-indigo">Co-pilot</span>
              <span className="flex gap-1">
                <button className="btn btn-quiet btn-sm" title="Copy the issued RFx as a starting point" onClick={() => { setDraft({ ...issued, title: issued.title.replace("FY 2027-28", "FY 2028-29"), due_on: "" }); toast("Started from last year's RFx"); }}><Copy className="size-3.5" />From last RFx</button>
                <button className="btn btn-quiet btn-sm" onClick={() => { setDraft(EMPTY_DRAFT); setTurns([]); }} title="Start over"><RotateCcw className="size-3.5" /></button>
              </span>
            </div>
            <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4">
              {!turns.length && STARTERS.map((s) => <button key={s} onClick={() => ask(s)} className="block w-full rounded-xl border border-line p-3 text-left text-[13px] text-ink hover:border-indigo">{s}</button>)}
              {turns.map((t, i) => t.role === "user" ? (
                <div key={i} className="ml-8 rounded-2xl rounded-br-md bg-gradient-to-r from-violet to-violet-2 px-3.5 py-2 text-[13.5px] font-semibold text-white">{t.content}</div>
              ) : (
                <div key={i} className="text-[13.5px] text-ink">
                  {t.pending && <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-ink-3"><Loader2 className="size-3.5 animate-spin" />{t.edits ? `Editing the draft (${t.edits} change${t.edits > 1 ? "s" : ""})` : "Thinking"}</div>}
                  {!t.pending && !!t.edits && <div className="mb-1 text-[12px] font-bold text-green">Updated the draft</div>}
                  <div className="prose-ai"><ReactMarkdown>{t.content}</ReactMarkdown></div>
                </div>
              ))}
              <div ref={end} />
            </div>
            <form className="border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
              <div className="flex items-end gap-2">
                <textarea rows={2} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} placeholder="e.g. Pads should be 3-ply 150/120/150, 50k a year" className="flex-1 resize-none rounded-lg px-2 py-1.5 text-[13.5px] outline-none" />
                <button className="btn btn-primary size-9 justify-center p-0" disabled={busy || !input.trim()} aria-label="Send">{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}</button>
              </div>
            </form>
          </div>
          <div className="space-y-4">
            <div className="panel p-4"><LintList d={draft} onFix={(f) => ask(f)} /></div>
            <DocView d={draft} />
            <div className="flex justify-end">
              <button className="btn btn-primary" disabled={!draft.lines.length} onClick={() => toast("Sending is simulated in this prototype. The issued RFx is the one vendors answered.")}><Send className="size-4" />Send to vendors</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LintList({ d, onFix }: { d: Draft; onFix?: (fix: string) => void }) {
  const l = lintDraft(d);
  const bad = l.filter((x) => !x.ok);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-[13.5px] font-extrabold text-indigo">Comparability check<span className={clsx("chip", bad.length ? "bg-orange-soft text-[#b4530f]" : "bg-green-soft text-green")}>{bad.length ? `${bad.length} to fix` : "All clear"}</span></div>
      <ul className="grid gap-1.5 md:grid-cols-2">
        {l.map((x) => (
          <li key={x.key} className="flex gap-2 text-[12.5px]">
            {x.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-green" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-orange" />}
            <span><span className={clsx("font-bold", x.ok ? "text-ink" : "text-[#b4530f]")}>{x.label}</span>{!x.ok && <span className="block text-ink-2">{x.why} {onFix && <button className="font-bold text-blue" onClick={() => onFix(x.fix)}>Fix it</button>}</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DocView({ d }: { d: Draft }) {
  const row = (k: string, v: string) => <div className="contents"><dt className="text-ink-3">{k}</dt><dd className={clsx(!v && "italic text-ink-3")}>{v || "not set"}</dd></div>;
  return (
    <div className="panel p-6">
      <div className="text-[12px] text-ink-3">Request for quotation{d.plant ? `, ${d.plant}` : ""}</div>
      <h2 className={clsx("text-[20px] font-black", !d.title && "text-ink-3")}>{d.title || "Untitled RFx"}</h2>
      <dl className="mt-3 grid grid-cols-[140px_1fr] gap-x-4 gap-y-1 text-[13px]">
        {row("Due", d.due_on)}{row("Currency", d.currency)}{row("Price basis", d.price_basis)}{row("Delivery", d.delivery_terms)}{row("Freight", d.freight)}{row("Quote unit", d.quote_unit)}{row("Payment", d.payment_terms)}{row("Validity", d.validity)}
        {d.other_terms.map((t, i) => <div key={i} className="contents"><dt className="text-ink-3">Also</dt><dd>{t}</dd></div>)}
      </dl>
      <h3 className="mb-1 mt-5 text-[14px] font-extrabold">Line items ({d.lines.length})</h3>
      {d.lines.length ? (
        <div className="scroll-thin max-h-[420px] overflow-auto">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-ink-2">{["#", "Description", "Type", "Ply", "L×W×H mm", "Board GSM", "Annual qty"].map((h) => <th key={h} className="py-1.5 pr-2 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {d.lines.map((l) => (
                <tr key={l.line_no} className="border-b border-line-2">
                  <td className="num py-1 pr-2 text-ink-3">{l.line_no}</td><td className="py-1 pr-2">{l.description}</td><td className="py-1 pr-2 text-ink-2">{l.item_type}</td>
                  <td className={clsx("num py-1 pr-2", !l.ply && "bg-orange-soft")}>{l.ply ?? ""}</td>
                  <td className={clsx("num py-1 pr-2", !l.L_mm && /box|rsc|carton|mailer|sleeve/i.test(l.item_type + l.description) && "bg-orange-soft")}>{l.L_mm ? `${l.L_mm}×${l.W_mm}×${l.H_mm}` : ""}</td>
                  <td className={clsx("py-1 pr-2", !l.board_gsm && "bg-orange-soft")}>{l.board_gsm ?? ""}</td>
                  <td className={clsx("num py-1 pr-2 text-right", !l.annual_qty && "bg-orange-soft")}>{l.annual_qty?.toLocaleString("en-IN") ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-[13px] text-ink-3">No lines yet. Describe what you buy, or start from last year&apos;s RFx.</p>}
      {d.questionnaire.length > 0 && (
        <>
          <h3 className="mb-1 mt-5 text-[14px] font-extrabold">Supplier questionnaire ({d.questionnaire.length})</h3>
          <ol className="space-y-1 text-[13px]">{d.questionnaire.map((q) => <li key={q.q_no}><span className="num text-ink-3">Q{q.q_no}.</span> {q.text} {q.knockout && <span className="chip h-[18px] bg-red-soft px-1.5 text-[11px] text-red">Knockout</span>}</li>)}</ol>
        </>
      )}
    </div>
  );
}
