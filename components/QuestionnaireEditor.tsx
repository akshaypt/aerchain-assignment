"use client";
import clsx from "clsx";
import { Card, Checkbox, Input } from "./ui";
import { ruleValid } from "@/lib/scoring";
import type { Draft, DraftQ } from "@/lib/draft";

const TYPE: Record<DraftQ["type"], string> = { yes_no: "Yes / no", yes_no_doc: "Yes / no + document", number: "Number", text: "Text" };

/** Questionnaire with its evaluation criteria: pass/fail, points and scoring rules are fixed before suppliers see it. */
export function QuestionnaireEditor({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  const qs = draft.questionnaire;
  const scored = qs.filter((q) => !q.knockout);
  const total = scored.reduce((t, q) => t + (Number(q.weight) || 0), 0);
  const upd = (n: number, patch: Partial<DraftQ>) => setDraft({ ...draft, questionnaire: qs.map((q) => (q.q_no === n ? { ...q, ...patch } : q)) });
  return (
    <Card title="Supplier questionnaire" description="Knockout questions decide who qualifies; scored questions add up to 100. Fixed before suppliers respond." flush
      actions={
        <div className="flex shrink-0 items-center gap-4 whitespace-nowrap text-[13px]">
          <span className={clsx("tnum font-semibold", total === 100 ? "text-success" : "text-warning")}>Points {total} / 100</span>
          <label className="flex items-center gap-2 text-fg-2">Pass mark
            <span className="w-[64px]"><Input type="number" min={1} max={100} className="h-8 text-right" placeholder="e.g. 60" value={draft.pass_mark ?? ""} onChange={(e) => setDraft({ ...draft, pass_mark: e.target.value === "" ? undefined : Math.max(1, Math.min(100, Number(e.target.value) || 0)) })} aria-label="Pass mark" /></span>
          </label>
        </div>
      }>
      <div className="overflow-x-auto overflow-y-hidden overflow-y-hidden">
        <table className="dt min-w-[620px]">
          <thead><tr><th className="num">#</th><th>Question</th><th>Knockout</th><th className="num">Points</th><th>Scoring rule</th></tr></thead>
          <tbody>
            {qs.map((q) => {
              const needsRule = !q.knockout && q.type === "number";
              const badRule = needsRule && !ruleValid(q.rule, Number(q.weight) || 0);
              return (
                <tr key={q.q_no}>
                  <td className="num text-fg-3">{q.q_no}</td>
                  <td className="min-w-[200px]"><div className="text-fg">{q.text}</div><div className="text-[12px] text-fg-3">{TYPE[q.type]} answer</div></td>
                  <td><Checkbox checked={q.knockout} label={`Knockout: question ${q.q_no}`} onChange={(v) => upd(q.q_no, { knockout: v, weight: v ? 0 : q.weight, rule: v ? null : q.rule })} /></td>
                  <td className="num">{q.knockout ? <span className="text-fg-4">None</span> : <span className="ml-auto block w-[72px]"><Input type="number" min={0} max={100} className="h-8 text-right" value={String(q.weight ?? 0)} onChange={(e) => upd(q.q_no, { weight: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} aria-label={`Points for question ${q.q_no}`} /></span>}</td>
                  <td className="min-w-[210px]">
                    {q.knockout ? <span className="text-fg-3">Must be met{q.type === "yes_no_doc" ? ", with document" : ""}</span>
                      : needsRule ? (
                        <>
                          <Input className={clsx("h-8", badRule && "border-warning")} placeholder="<=10 full, 11-15 half, >15 zero" value={q.rule || ""} onChange={(e) => upd(q.q_no, { rule: e.target.value })} aria-label={`Scoring rule for question ${q.q_no}`} aria-invalid={badRule} />
                          {badRule && <div className="mt-1 text-[11.5px] text-warning">Bands like &quot;&gt;2 full, 1-2 10 pts, 0 zero&quot;; points cannot exceed the question&apos;s points</div>}
                        </>
                      ) : <span className="text-fg-3">{q.type.startsWith("yes_no") ? "Full points for yes" : "Full points if answered"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
