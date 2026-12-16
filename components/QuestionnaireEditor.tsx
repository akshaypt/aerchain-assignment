"use client";
import clsx from "clsx";
import { Card, Checkbox, Input, Select } from "./ui";
import { useEffect, useState } from "react";
import { normalizeRule, parseCondition, parseRule, ruleValid } from "@/lib/scoring";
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
                    {q.knockout ? (q.type === "number" ? <ConditionCell cond={q.rule || ""} qno={q.q_no} onChange={(rule) => upd(q.q_no, { rule })} /> : <span className="text-fg-3">Must be met{q.type === "yes_no_doc" ? ", with document" : ""}</span>)
                      : needsRule ? (
                        <RuleCell rule={q.rule || ""} weight={Number(q.weight) || 0} bad={badRule} qno={q.q_no} onChange={(rule) => upd(q.q_no, { rule })} />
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

/** A scoring rule shown as one band per line ("1-2 → 10 pts"); click to edit. Typed shorthand (full, half, zero) is rewritten into points on leaving the field. */
function RuleCell({ rule, weight, bad, qno, onChange }: { rule: string; weight: number; bad: boolean; qno: number; onChange: (rule: string) => void }) {
  const [editing, setEditing] = useState(false);
  const bands = parseRule(rule, weight);
  const sym = (op: string) => (op === ">=" ? "≥ " : op === "<=" ? "≤ " : op === ">" ? "> " : op === "<" ? "< " : "");
  if (!editing && bands && !bad) {
    return (
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit scoring rule for question ${qno}`} className="group w-full rounded-[8px] border border-transparent px-2 py-1 text-left hover:border-border hover:bg-subtle">
        {bands.map((b, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3 text-[12.5px] leading-5">
            <span className="tnum text-fg-2">{b.op === "range" ? `${b.a} to ${b.b}` : `${sym(b.op)}${b.a}`}</span>
            <span className="tnum font-semibold text-fg">{Math.round(b.pts * 100) / 100} pts</span>
          </div>
        ))}
        <span className="text-[11px] font-medium text-brand opacity-0 group-hover:opacity-100">Edit</span>
      </button>
    );
  }
  return (
    <>
      <Input autoFocus={editing} onFocus={() => setEditing(true)} className={clsx("h-8", bad && "border-warning")} placeholder=">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts" value={rule}
        onChange={(e) => onChange(e.target.value)} onBlur={() => { setEditing(false); if (ruleValid(rule, weight)) onChange(normalizeRule(rule, weight) || rule); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        aria-label={`Scoring rule for question ${qno}`} aria-invalid={bad} />
      <div className={clsx("mt-1 text-[11.5px]", bad ? "text-warning" : "text-fg-3")}>{bad ? `Write bands like ">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts" (or full, half, zero). No band can give more than ${weight} pts.` : "Each band: a condition, then its points. Full, half and zero also work."}</div>
    </>
  );
}

/** The pass condition of a number knockout, entered as an operator and a number (or a range): stored as ">=45", "<=15", "10-15" or "1". */
const OPS = [{ value: ">=", label: "≥" }, { value: "<=", label: "≤" }, { value: ">", label: ">" }, { value: "<", label: "<" }, { value: "=", label: "=" }, { value: "range", label: "range" }];
function ConditionCell({ cond, qno, onChange }: { cond: string; qno: number; onChange: (c: string) => void }) {
  const init = () => { const c = parseCondition(cond); return { op: c?.op ?? ">=", a: c ? String(c.a) : "", b: c?.b != null ? String(c.b) : "" }; };
  const [st, setSt] = useState(init);
  // follow changes made elsewhere (e.g. by the assistant)
  useEffect(() => { if (parseCondition(cond)) setSt(init()); }, [cond]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (n: typeof st) => {
    setSt(n);
    const x = n.a.trim(), y = n.b.trim();
    const ok = x !== "" && Number.isFinite(+x) && (n.op !== "range" || (y !== "" && Number.isFinite(+y) && +y >= +x));
    onChange(!ok ? "" : n.op === "range" ? `${+x}-${+y}` : n.op === "=" ? `${+x}` : `${n.op}${+x}`);
  };
  const ok = !!parseCondition(cond);
  return (
    <div>
      <div className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-fg-2 [&_input::-webkit-inner-spin-button]:appearance-none [&_input]:[appearance:textfield]">
        <span>Pass if</span>
        <span className="w-[96px] shrink-0"><Select label={`Condition for question ${qno}`} value={st.op} onChange={(op) => commit({ ...st, op: op as typeof st.op })} options={OPS} className="h-8 w-full" /></span>
        <span className="w-[60px] shrink-0"><Input type="number" inputMode="decimal" className={clsx("h-8 text-right", !ok && !st.a && "border-warning")} placeholder="0" value={st.a} onChange={(e) => commit({ ...st, a: e.target.value })} aria-label={`Value for question ${qno}`} /></span>
        {st.op === "range" && <><span>to</span><span className="w-[60px] shrink-0"><Input type="number" inputMode="decimal" className={clsx("h-8 text-right", !ok && "border-warning")} placeholder="0" value={st.b} onChange={(e) => commit({ ...st, b: e.target.value })} aria-label={`Upper value for question ${qno}`} /></span></>}
      </div>
      {!ok && <div className="mt-1 text-[11.5px] text-warning">{st.op === "range" && st.a && st.b && +st.b < +st.a ? "The upper value must be at least the lower one." : "Set the value that passes."}</div>}
    </div>
  );
}
