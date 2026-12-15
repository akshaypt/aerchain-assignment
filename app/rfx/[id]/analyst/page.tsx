"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, ChevronRight, Database, FileSpreadsheet, LineChart, Loader2, RotateCcw, Scale, Search, Table2 } from "lucide-react";
import { useRfx } from "@/components/store";
import { ArtifactView } from "@/components/Artifacts";
import type { Artifact } from "@/lib/analyst";

type Step = { id: string; name: string; input: unknown; output?: unknown };
type Turn = { role: "user" | "assistant"; content: string; steps?: Step[]; artifacts?: Artifact[]; model?: string; error?: string; pending?: boolean };

const STARTERS = [
  "What if we split it, cheapest per line, but only among vendors who cleared the quality questionnaire?",
  "Who is cheapest overall on a like-for-like basis, and how confident are you in that?",
  "Why does Indrayani look cheap on 5-ply? Walk me through line 15.",
  "Cap it at two vendors. What is the best split and what does it cost us versus no cap?",
  "Which lines are we most exposed on: only one credible bid, or a big gap to the next best?",
  "If the rupee weakens to 92 per dollar, does Mekong still win anything?",
  "Chart total cost by vendor for each product family.",
  "Export the qualified-vendor award to Excel for the VP.",
];

const TOOL_LABEL: Record<string, { label: string; icon: typeof Database }> = {
  query_data: { label: "Queried the comparison", icon: Database },
  run_award_scenario: { label: "Ran an award scenario", icon: Scale },
  explain_price: { label: "Traced a price to its source", icon: Search },
  make_table: { label: "Built a table", icon: Table2 },
  make_chart: { label: "Built a chart", icon: LineChart },
  export_excel: { label: "Exported to Excel", icon: FileSpreadsheet },
};

export default function AnalystPage() {
  const { id, state } = useRfx();
  const router = useRouter();
  const key = `analyst:${id}`;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try { setTurns(JSON.parse(localStorage.getItem(key) || "[]")); } catch { /* ignore */ }
  }, [key]);
  useEffect(() => {
    if (!busy) localStorage.setItem(key, JSON.stringify(turns));
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy, key]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    setBusy(true);
    const history = [...turns.filter((t) => !t.error).map((t) => ({ role: t.role, content: t.content || (t.artifacts?.length ? "(showed results)" : "") })), { role: "user" as const, content: q }];
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", steps: [], artifacts: [], pending: true }]);
    const upd = (f: (t: Turn) => Turn) => setTurns((ts) => { const n = [...ts]; n[n.length - 1] = f(n[n.length - 1]); return n; });
    try {
      const r = await fetch(`/api/rfx/${id}/analyst`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ history }) });
      const reader = r.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const e = JSON.parse(p.slice(6));
          if (e.type === "tool_call") upd((t) => ({ ...t, steps: [...(t.steps || []), { id: e.id, name: e.name, input: e.input }] }));
          else if (e.type === "tool_result") upd((t) => ({ ...t, steps: (t.steps || []).map((s) => (s.id === e.id ? { ...s, output: e.output } : s)) }));
          else if (e.type === "artifact") upd((t) => ({ ...t, artifacts: [...(t.artifacts || []), e.artifact] }));
          else if (e.type === "text") upd((t) => ({ ...t, content: e.text }));
          else if (e.type === "done") upd((t) => ({ ...t, model: e.model, pending: false }));
          else if (e.type === "error") upd((t) => ({ ...t, error: e.message, pending: false }));
        }
      }
    } catch (e) {
      upd((t) => ({ ...t, error: (e as Error).message, pending: false }));
    }
    upd((t) => ({ ...t, pending: false }));
    setBusy(false);
  }

  const useForAward = (a: Extract<Artifact, { kind: "scenario" }>) => {
    localStorage.setItem(`award:${id}`, JSON.stringify({ title: a.title, params: a.result.params }));
    router.push(`/rfx/${id}/award`);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-56px)] max-w-[1040px] flex-col">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-black leading-tight">Ask the analyst</h1>
          <div className="mt-1 text-ink-2">Plain-language questions over all {state?.cmp.cells.length} prices, the questionnaire, trust checks and last year&apos;s contract. Every number comes from a query or the scenario engine, never from the model&apos;s memory.</div>
        </div>
        {turns.length > 0 && <button className="btn btn-quiet btn-sm" onClick={() => { setTurns([]); localStorage.removeItem(key); }}><RotateCcw className="size-3.5" />New conversation</button>}
      </div>

      <div className="flex-1 space-y-6 pb-6">
        {!turns.length && (
          <div className="grid gap-2 md:grid-cols-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => ask(s)} className="panel group flex items-start gap-2 p-3.5 text-left text-[13.5px] text-ink hover:border-indigo">
                <ChevronRight className="mt-0.5 size-4 shrink-0 text-violet-2" />
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[78%] rounded-2xl rounded-br-md bg-gradient-to-r from-violet to-violet-2 px-4 py-2.5 text-[14.5px] font-semibold text-white">{t.content}</div>
            </div>
          ) : (
            <div key={i} className="space-y-3">
              {!!t.steps?.length && <Steps steps={t.steps} pending={!!t.pending} />}
              {t.pending && !t.steps?.length && <div className="flex items-center gap-2 text-[13px] text-ink-3"><Loader2 className="size-4 animate-spin" />Reading the question…</div>}
              {t.content && <div className="prose-ai max-w-none text-ink"><ReactMarkdown remarkPlugins={[remarkGfm]}>{t.content}</ReactMarkdown></div>}
              {t.artifacts?.map((a, j) => <ArtifactView key={j} a={a} onUseForAward={useForAward} />)}
              {t.error && <div className="rounded-xl bg-red-soft p-3 text-[13px] text-red">The analyst could not finish: {t.error.slice(0, 240)}. Try again, or rephrase.</div>}
              {t.model && !t.pending && <div className="text-[11.5px] text-ink-3">Answered by {t.model}</div>}
            </div>
          ),
        )}
        <div ref={end} />
      </div>

      <form className="sticky bottom-4 mt-2" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <div className="panel flex items-end gap-2 p-2 shadow-[0_8px_30px_rgba(16,14,91,0.12)]">
          <textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }}
            placeholder="Ask about prices, vendors, splits, risks or what-ifs…" className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-[14.5px] outline-none" />
          <button type="submit" aria-label="Ask" className="btn btn-primary size-10 justify-center p-0" disabled={busy || !input.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}</button>
        </div>
      </form>
    </div>
  );
}

function Steps({ steps, pending }: { steps: Step[]; pending: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-line bg-white">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-bold text-ink-2">
        {pending ? <Loader2 className="size-3.5 animate-spin text-violet-2" /> : <ChevronRight className={clsx("size-3.5 transition-transform", open && "rotate-90")} />}
        {pending ? "Working: " : "Show the work: "}
        <span className="font-semibold text-ink-3">{steps.map((s) => TOOL_LABEL[s.name]?.label || s.name).join(", ")}</span>
      </button>
      {open && (
        <ol className="space-y-2 border-t border-line-2 px-3 py-2.5">
          {steps.map((s) => {
            const T = TOOL_LABEL[s.name] || { label: s.name, icon: Database };
            const inp = s.input as Record<string, unknown>;
            return (
              <li key={s.id} className="text-[12.5px]">
                <div className="flex items-center gap-1.5 font-bold text-indigo"><T.icon className="size-3.5" />{T.label}</div>
                {typeof inp?.sql === "string" ? <pre className="mt-1 overflow-x-auto rounded-lg bg-canvas p-2 text-[11.5px] text-ink-2">{inp.sql}</pre> : <pre className="mt-1 overflow-x-auto rounded-lg bg-canvas p-2 text-[11.5px] text-ink-2">{JSON.stringify(inp, null, 1)}</pre>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
