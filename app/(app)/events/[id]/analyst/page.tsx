"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, ChevronRight, Info, MessageSquareDashed, RotateCcw, Sparkles } from "lucide-react";
import { ThinkingDots } from "@/components/loading";
import { useRfx } from "@/components/store";
import { ArtifactView } from "@/components/Artifacts";
import { Button, ButtonLink, Card, Composer, Empty } from "@/components/ui";
import type { Artifact } from "@/lib/analyst";
import { describeStep, suggestQuestions } from "@/lib/suggest";
import { DecisionDialog } from "@/components/DecisionDialog";
import { runScenario } from "@/lib/scenario";

type Step = { id: string; name: string; input: unknown; output?: unknown };
type Turn = { role: "user" | "assistant"; content: string; steps?: Step[]; artifacts?: Artifact[]; model?: string; error?: string; pending?: boolean };


const STEP_ACTIVE: Record<string, string> = {
  query_data: "Querying bid data",
  run_award_scenario: "Running award scenario",
  explain_price: "Retrieving price calculation",
  make_table: "Building table",
  make_chart: "Building chart",
  export_excel: "Creating Excel file",
};

/** The one thing being worked on now. It sits right under the output that is still growing. */
function LiveLine({ steps, writing }: { steps: Step[]; writing: boolean }) {
  const last = steps[steps.length - 1];
  const label = last && last.output === undefined ? STEP_ACTIVE[last.name] || "Working" : writing ? "Writing the answer" : "Working out the next step";
  return (
    <ol role="status" aria-live="polite" className="ld-steps ld-fade">
      <li className="active">
        <span className="ld-dot" />
        <span className="ld-text">{label}</span>
      </li>
    </ol>
  );
}

/**
 * Earlier answers are sent back as text plus a short [Context] note of the tools they ran and their key results,
 * so a follow-up ("now cap it at 60%") can reuse the same scenario settings instead of guessing.
 */
/** The model sometimes copies the [Context] note into its own answer ("[Context: ...]"): drop any such paragraph. */
const stripContext = (md: string) => md.replace(/(^|\n)[ \t]*\[Context\b[\s\S]*?\][ \t]*(?=\n|$)/g, "").replace(/(^|\n)[ \t]*\[Context\b[\s\S]*$/, "").trim();

function withContext(t: Turn): string {
  const notes = (t.steps || []).filter((s) => s.output !== undefined).map((s) => {
    const i = (s.input || {}) as Record<string, unknown>, o = (s.output || {}) as Record<string, unknown>;
    if (s.name === "run_award_scenario") {
      const { title, ...params } = i;
      const split = ((o.by_vendor as { vendor: string; share_pct: number }[]) || []).map((b) => `${b.vendor} ${b.share_pct}%`).join(", ");
      return `run_award_scenario "${title}" params ${JSON.stringify(params)} -> total ${o.total_fmt ?? o.total_value_inr}; ${split}${o.reference_only ? "; reference only" : ""}${o.hypothetical ? "; hypothetical" : ""}`;
    }
    if (s.name === "explain_price") return `explain_price ${i.vendor_id} line ${i.line_no}`;
    if (s.name === "make_table" || s.name === "make_chart") return `${s.name} "${i.title}"`;
    if (s.name === "export_excel") return `export_excel "${i.title}"`;
    return null;
  }).filter(Boolean);
  const body = stripContext(t.content || "") || "(results shown above)";
  return notes.length ? `${body}\n\n[Context] ${notes.join(" | ").slice(0, 1500)}` : body;
}

/** A list item that starts with "+" (as in "+ freight") would render as a nested bullet: escape it. */
const tidyMd = (md: string) => stripContext(md).replace(/^(\s*(?:\d+\.|[-*])\s+)\+\s/gm, "$1\\+ ");

export default function AnalystPage() {
  const { id, state } = useRfx();
  const cmp = state!.cmp;
  const vname = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid || v.vendor.short.toLowerCase().includes(vid.toLowerCase()))?.vendor.short || vid;
  const responded = cmp.vendors.filter((v) => v.responded);
  const suggestions = suggestQuestions(cmp);
  const router = useRouter();
  const key = `analyst:${id}`;
  const [turns, setTurns] = useState<Turn[]>([]);
  const firstScenarioTurn = turns.findIndex((t) => t.artifacts?.some((a) => a.kind === "scenario"));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { try { setTurns(JSON.parse(localStorage.getItem(key) || "[]")); } catch { /* ignore */ } setHydrated(true); }, [key]);
  useEffect(() => { if (hydrated && !busy) localStorage.setItem(key, JSON.stringify(turns)); }, [turns, busy, key, hydrated]);
  // While the AI works, keep its progress in view (above the pinned composer). When the answer is ready,
  // bring its question to the top so the answer reads from its start.
  const last = turns[turns.length - 1];
  const progress = `${turns.length}:${last?.steps?.length ?? 0}:${last?.pending ? 1 : 0}`;
  const wasPending = useRef(false);
  useEffect(() => {
    if (!hydrated) return;
    if (last?.pending) { wasPending.current = true; requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" })); return; }
    if (wasPending.current) {
      wasPending.current = false;
      requestAnimationFrame(() => document.querySelector(`[data-turn="${turns.length - 2}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end" }));
  }, [progress, hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    setBusy(true);
    // Failed answers are dropped with their question, so the model never sees two questions in a row.
    const ok = turns.filter((t, i) => !t.error && !(t.role === "user" && turns[i + 1]?.error));
    const history = [...ok.map((t) => ({ role: t.role, content: t.role === "assistant" ? withContext(t) : t.content })), { role: "user" as const, content: q }];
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

  const [deciding, setDeciding] = useState<Extract<Artifact, { kind: "scenario" }> | null>(null);
  const useForAward = (a: Extract<Artifact, { kind: "scenario" }>) => setDeciding(a);

  if (!responded.length) {
    return (
      <Card>
        <Empty icon={<MessageSquareDashed className="size-5" />} title="The analyst works on received quotations"
          description={`No quotations yet (0 of ${cmp.vendors.length} suppliers${cmp.rfx.due_on ? `, due ${new Date(cmp.rfx.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}). Once they arrive, you can ask about prices, award splits, risks and what-if changes here.`}
          action={<ButtonLink href={`/events/${id}`}>View invitations</ButtonLink>} />
      </Card>
    );
  }

  return (
    <div className="grid items-start gap-6 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-h-[calc(100vh-260px)] flex-col">
        {responded.length < cmp.vendors.length && (
          <div className="mb-4 flex items-start gap-2 rounded-[10px] border border-info-bd bg-info-bg px-3.5 py-2.5 text-[13px] text-fg">
            <Info className="mt-0.5 size-4 shrink-0 text-info" />
            <span>Answers are based on <b>{responded.length} of {cmp.vendors.length}</b> quotations received. Not yet quoted: {cmp.vendors.filter((v) => !v.responded).map((v) => v.vendor.short).join(", ")}.</span>
          </div>
        )}
        {turns.length > 0 && (
          <div className="mb-3 flex justify-end"><Button variant="ghost" size="sm" icon={<RotateCcw className="size-3.5" />} disabled={busy} onClick={() => { setTurns([]); localStorage.removeItem(key); }}>New chat</Button></div>
        )}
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
              <div key={i} data-turn={i} className="flex scroll-mt-20 justify-end">
                <div className="max-w-[80%] rounded-[12px] rounded-br-[4px] bg-brand px-4 py-2.5 text-[14px] text-white">{t.content}</div>
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-brand-50 text-brand"><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1 space-y-3">
                  {!!t.steps?.some((s) => s.output !== undefined) && <Steps steps={t.steps!} vname={vname} live={t.pending} />}
                  {/* while the AI works only its progress shows; the answer, tables and cards appear together once it is done */}
                  {t.pending ? (
                    !t.steps?.length && !t.content ? <ThinkingDots label="Reading the question" /> : <LiveLine steps={t.steps || []} writing={!!t.content} />
                  ) : (
                    <>
                      {t.content && <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{tidyMd(t.content)}</ReactMarkdown></div>}
                      {/* the specific answer (table, chart, price) before the scenario it was built from; later scenario cards start collapsed */}
                      {(t.artifacts || []).map((a, j) => ({ a, j })).sort((x, y) => (x.a.kind === "scenario" ? 1 : 0) - (y.a.kind === "scenario" ? 1 : 0) || x.j - y.j)
                        .map(({ a, j }) => <div key={j} className="fade-in"><ArtifactView a={a} onUseForAward={useForAward} compact={a.kind === "scenario" && i > firstScenarioTurn} /></div>)}
                    </>
                  )}
                  {t.error && <div className="rounded-[8px] border border-warning-bd bg-warning-bg px-3 py-2 text-[13px] text-fg">{/^(The|Something)/.test(t.error) ? t.error : "The AI assistant isn't responding right now. Please try again in a few minutes."}</div>}
                </div>
              </div>
            ),
          )}
          <div ref={end} className="scroll-mb-[150px]" />
        </div>
        <div className="sticky bottom-0 z-10 -mx-1 bg-bg px-1 pb-4 pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-b before:from-transparent before:to-bg">
          <Composer value={input} onChange={setInput} onSubmit={() => ask(input)} busy={busy} placeholder="Ask a question about this event" />
          <p className="mt-1.5 px-1 text-[12px] text-fg-4">Answers use only this event&apos;s data. Every figure comes from a database query or the scenario engine.</p>
        </div>
      </div>

      {deciding && <DecisionDialog open onOpenChange={(o) => !o && setDeciding(null)} title={deciding.title} params={deciding.result.params} preview={runScenario(cmp, deciding.result.params)} source="analyst" />}
      <div className="sticky top-20 space-y-4">
        <Card title="Suggested questions" description="Based on this event's quotations" flush>
          <ul className="divide-y divide-border">
            {suggestions.map((s) => {
              const asked = turns.some((t) => t.role === "user" && t.content === s);
              return (
                <li key={s}><button disabled={busy} onClick={() => ask(s)} className={clsx("flex w-full gap-2 px-4 py-2.5 text-left text-[13px] leading-[18px] hover:bg-subtle hover:text-fg disabled:opacity-50", asked ? "text-fg-4" : "text-fg-2")}>
                  <span className="flex-1">{s}</span>{asked && <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-label="Asked" />}
                </button></li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Steps({ steps, vname, live }: { steps: Step[]; vname: (id: string) => string; live?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tech, setTech] = useState(false);
  const done = steps.filter((s) => s.output !== undefined);
  return (
    <div className="rounded-[8px] border border-border bg-subtle">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold text-fg-2">
        <ChevronRight className={clsx("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="shrink-0">{live ? "Working it out" : "How this was worked out"}</span>
        <span className="truncate font-normal text-fg-3">{live ? `${done.length} step${done.length === 1 ? "" : "s"} done` : `${steps.length} step${steps.length === 1 ? "" : "s"}`}</span>
      </button>
      {open && (
        <div className="border-t border-border px-3 py-2.5">
          <ol className="ld-steps">
            {done.map((s) => (
              <li key={s.id} className="done">
                <span className="ld-dot"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg></span>
                <span className="min-w-0">
                  <span className="text-fg">{describeStep(s, vname)}</span>
                  {tech && <pre className="scroll-thin mt-1 overflow-x-auto overflow-y-hidden rounded-[6px] border border-border bg-white p-2 text-[11.5px] font-normal leading-4 text-fg-2">{typeof (s.input as Record<string, unknown>)?.sql === "string" ? String((s.input as Record<string, unknown>).sql) : JSON.stringify(s.input, null, 2)}</pre>}
                </span>
              </li>
            ))}
          </ol>
          <button onClick={() => setTech(!tech)} className="mt-1.5 text-[12px] font-semibold text-brand hover:underline">{tech ? "Hide technical details" : "Show technical details"}</button>
        </div>
      )}
    </div>
  );
}
