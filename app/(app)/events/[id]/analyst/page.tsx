"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChevronRight, RotateCcw, Sparkles } from "lucide-react";
import { Spinner, ThinkingDots } from "@/components/loading";
import { useRfx } from "@/components/store";
import { ArtifactView } from "@/components/Artifacts";
import { Button, Card, Composer } from "@/components/ui";
import type { Artifact } from "@/lib/analyst";

type Step = { id: string; name: string; input: unknown; output?: unknown };
type Turn = { role: "user" | "assistant"; content: string; steps?: Step[]; artifacts?: Artifact[]; model?: string; error?: string; pending?: boolean };

const SUGGESTED = [
  "Split the award by lowest price per line, using only suppliers that passed the questionnaire.",
  "Which supplier is cheapest overall on a like-for-like basis, and how reliable is that comparison?",
  "Explain how Indrayani's price for line 15 was calculated.",
  "What is the best split if we limit the award to two suppliers?",
  "Which lines have only one credible bid or a large price gap?",
  "If USD/INR moves to 92, which lines would Mekong still win?",
  "Chart the annual cost by supplier for each product family.",
  "Export the qualified-supplier award to Excel.",
];

const STEP_LABEL: Record<string, string> = {
  query_data: "Queried bid data",
  run_award_scenario: "Ran award scenario",
  explain_price: "Retrieved price calculation",
  make_table: "Built table",
  make_chart: "Built chart",
  export_excel: "Created Excel file",
};

const STEP_ACTIVE: Record<string, string> = {
  query_data: "Querying bid data",
  run_award_scenario: "Running award scenario",
  explain_price: "Retrieving price calculation",
  make_table: "Building table",
  make_chart: "Building chart",
  export_excel: "Creating Excel file",
};

function LiveSteps({ steps, writing }: { steps: Step[]; writing: boolean }) {
  const rows = steps.map((st) => ({ key: st.id, label: st.output === undefined ? STEP_ACTIVE[st.name] || st.name : STEP_LABEL[st.name] || st.name, state: st.output === undefined ? "active" : "done" }));
  if (rows.every((r) => r.state === "done")) rows.push({ key: "answer", label: writing ? "Writing the answer" : "Working out the next step", state: "active" });
  return (
    <ol role="status" aria-live="polite" className="ld-steps ld-fade rounded-[8px] border border-border bg-subtle px-3 py-1.5">
      {rows.map((r) => (
        <li key={r.key} className={r.state}>
          <span className="ld-dot"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg></span>
          <span className={r.state === "active" ? "ld-text" : undefined}>{r.label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function AnalystPage() {
  const { id } = useRfx();
  const router = useRouter();
  const key = `analyst:${id}`;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { try { setTurns(JSON.parse(localStorage.getItem(key) || "[]")); } catch { /* ignore */ } setHydrated(true); }, [key]);
  useEffect(() => {
    if (hydrated && !busy) localStorage.setItem(key, JSON.stringify(turns));
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy, key, hydrated]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    setBusy(true);
    const history = [...turns.filter((t) => !t.error).map((t) => ({ role: t.role, content: t.content || "(results shown)" })), { role: "user" as const, content: q }];
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", steps: [], artifacts: [], pending: true }]);
    const upd = (f: (t: Turn) => Turn) => setTurns((ts) => { const n = [...ts]; n[n.length - 1] = f(n[n.length - 1]); return n; });
    try {
      const r = await fetch(`/api/rfx/${id}/analyst`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ history }) });
      if (!r.ok || !r.body) throw new Error(`Request failed (${r.status})`);
      const reader = r.body.getReader();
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
    router.push(`/events/${id}/award`);
  };

  return (
    <div className="grid items-start gap-6 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-h-[calc(100vh-260px)] flex-col">
        <div className="flex-1 space-y-6 pb-4">
          {!turns.length && (
            <Card>
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-brand-50 text-brand"><Sparkles className="size-4" /></span>
                <div>
                  <h2 className="text-[15px] font-bold text-fg">Ask about this event</h2>
                  <p className="mt-1 text-[13.5px] text-fg-2">Ask in plain language about prices, suppliers, award splits, risks or what-if changes. Answers can include tables, charts and Excel exports. Select a suggested question to start.</p>
                </div>
              </div>
            </Card>
          )}
          {turns.map((t, i) =>
            t.role === "user" ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[80%] rounded-[12px] rounded-br-[4px] bg-brand px-4 py-2.5 text-[14px] text-white">{t.content}</div>
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-brand-50 text-brand"><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1 space-y-3">
                  {t.pending && !!t.steps?.length && <LiveSteps steps={t.steps} writing={!!t.content} />}
                  {!t.pending && !!t.steps?.length && <Steps steps={t.steps} pending={false} />}
                  {t.pending && !t.steps?.length && !t.content && <ThinkingDots label="Reading the question" />}
                  {t.content && <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{t.content}</ReactMarkdown></div>}
                  {t.artifacts?.map((a, j) => <ArtifactView key={j} a={a} onUseForAward={useForAward} />)}
                  {t.error && <div className="rounded-[8px] border border-warning-bd bg-warning-bg px-3 py-2 text-[13px] text-fg">{/^(The|Something)/.test(t.error) ? t.error : "The AI assistant isn't responding right now. Please try again in a few minutes."}</div>}
                </div>
              </div>
            ),
          )}
          <div ref={end} />
        </div>
        <div className="sticky bottom-4">
          <Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={busy} placeholder="Ask a question about this event" />
          <p className="mt-1.5 px-1 text-[12px] text-fg-4">Answers use only this event&apos;s data. Every figure comes from a database query or the scenario engine.</p>
        </div>
      </div>

      <div className="sticky top-20 space-y-4">
        <Card title="Suggested questions" flush actions={turns.length ? <Button variant="ghost" size="sm" icon={<RotateCcw className="size-3.5" />} onClick={() => { setTurns([]); localStorage.removeItem(key); }}>New chat</Button> : undefined}>
          <ul className="divide-y divide-border">
            {SUGGESTED.map((s) => (
              <li key={s}><button disabled={busy} onClick={() => ask(s)} className="w-full px-4 py-2.5 text-left text-[13px] leading-[18px] text-fg-2 hover:bg-subtle hover:text-fg disabled:opacity-50">{s}</button></li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Steps({ steps, pending }: { steps: Step[]; pending: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-[8px] border border-border bg-subtle">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold text-fg-2">
        {pending ? <Spinner className="size-3.5" /> : <ChevronRight className={clsx("size-3.5 transition-transform", open && "rotate-90")} />}
        {pending ? "Working" : "How this was calculated"}
        <span className="truncate font-normal text-fg-3">{steps.map((s) => STEP_LABEL[s.name] || s.name).join(", ")}</span>
      </button>
      {open && (
        <ol className="space-y-3 border-t border-border px-3 py-3">
          {steps.map((s) => {
            const inp = s.input as Record<string, unknown>;
            return (
              <li key={s.id} className="text-[12.5px]">
                <div className="font-semibold text-fg">{STEP_LABEL[s.name] || s.name}</div>
                <pre className="scroll-thin mt-1 overflow-x-auto rounded-[6px] border border-border bg-white p-2 text-[11.5px] leading-4 text-fg-2">{typeof inp?.sql === "string" ? inp.sql : JSON.stringify(inp, null, 2)}</pre>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
