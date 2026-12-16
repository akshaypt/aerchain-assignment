"use client";
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { Button, Card, Checkbox, Input, Select } from "./ui";
import { Fragment, useEffect, useRef, useState } from "react";
import { bandIssues, formatRule, parseCondition, parseRule, ruleValid, type Band } from "@/lib/scoring";
import type { Draft, DraftQ } from "@/lib/draft";
import { usesKnockouts, usesScore, type QuestionnaireMode } from "@/lib/types";

const TYPE: Record<DraftQ["type"], string> = { yes_no: "Yes / no", yes_no_doc: "Yes / no + document", number: "Number", text: "Text" };

/** Questionnaire with its evaluation criteria: pass/fail, points and scoring rules are fixed before suppliers see it. */
export function QuestionnaireEditor({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  const qs = draft.questionnaire;
  // the chosen use decides which columns count; until it is chosen, everything is shown
  const mode = draft.q_mode;
  const koOn = !mode || usesKnockouts(mode), scoreOn = !mode || usesScore(mode);
  const setMode = (m: QuestionnaireMode) => setDraft({ ...draft, q_mode: m, questionnaire: usesKnockouts(m) ? qs : qs.map((q) => (q.knockout ? { ...q, knockout: false, rule: q.type === "number" ? null : q.rule } : q)) });
  const scored = qs.filter((q) => !q.knockout);
  const total = scored.reduce((t, q) => t + (Number(q.weight) || 0), 0);
  const upd = (n: number, patch: Partial<DraftQ>) => setDraft({ ...draft, questionnaire: qs.map((q) => (q.q_no === n ? { ...q, ...patch } : q)) });
  const [editRule, setEditRule] = useState<number | null>(null);
  // switching a question to knockout and back keeps what the buyer set on each side (points and rule, or the pass condition)
  const stash = useRef<Record<number, { weight?: number; rule?: string | null; cond?: string | null }>>({});
  const toggleKnockout = (q: DraftQ, on: boolean) => {
    const st = (stash.current[q.q_no] ||= {});
    if (on) { st.weight = q.weight; st.rule = q.rule ?? null; upd(q.q_no, { knockout: true, weight: 0, rule: q.type === "number" ? st.cond ?? null : null }); }
    else { if (q.type === "number") st.cond = q.rule ?? null; upd(q.q_no, { knockout: false, weight: st.weight ?? q.weight, rule: st.rule ?? null }); }
  };
  return (
    <Card title="Supplier questionnaire" description={!mode ? "Choose how the answers are used. Fixed before suppliers respond." : mode === "info" ? "Answers are for information only: they do not decide who qualifies." : mode === "knockout" ? "Pass/fail questions decide who qualifies; other answers are for information." : mode === "scored" ? "Answers are scored out of 100; a supplier needs the pass mark to qualify." : "Pass/fail questions must be met, and the scored questions must reach the pass mark."} flush>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-5 py-3 text-[13px]">
          <span className="text-fg-2">How answers are used</span>
          <span className="w-[190px]"><Select label="How answers are used" placeholder="Choose" value={mode && mode !== "none" ? mode : ""} onChange={(v) => setMode(v as QuestionnaireMode)} options={[{ value: "info", label: "For information only" }, { value: "knockout", label: "Pass/fail" }, { value: "scored", label: "Scored, pass mark" }, { value: "both", label: "Pass/fail and scored" }]} className="h-8" /></span>
          {scoreOn && <span className={clsx("tnum font-semibold", total === 100 ? "text-success" : "text-warning")}>Points {total} / 100</span>}
          {scoreOn && <label className="flex items-center gap-2 text-fg-2">Pass mark
            <span className="w-[64px]"><Input type="number" min={1} max={100} className="h-8 text-right" placeholder="e.g. 60" value={draft.pass_mark ?? ""} onChange={(e) => setDraft({ ...draft, pass_mark: e.target.value === "" ? undefined : Math.max(1, Math.min(100, Number(e.target.value) || 0)) })} aria-label="Pass mark" /></span>
          </label>}
        </div>
      <div className="overflow-x-auto overflow-y-hidden overflow-y-hidden">
        <table className="dt min-w-[620px]">
          <thead><tr><th className="num">#</th><th>Question</th>{koOn && <th>Knockout</th>}{scoreOn && <th className="num">Points</th>}<th>{scoreOn ? "Scoring rule" : "Use"}</th></tr></thead>
          <tbody>
            {qs.map((q) => {
              const ko = koOn && q.knockout;
              const needsRule = scoreOn && !ko && q.type === "number";
              const badRule = needsRule && !ruleValid(q.rule, Number(q.weight) || 0);
              return (
                <Fragment key={q.q_no}>
                <tr>
                  <td className="num text-fg-3">{q.q_no}</td>
                  <td className="min-w-[200px]"><div className="text-fg">{q.text}</div><div className="text-[12px] text-fg-3">{TYPE[q.type]} answer</div></td>
                  {koOn && <td><Checkbox checked={q.knockout} label={`Knockout: question ${q.q_no}`} onChange={(v) => toggleKnockout(q, v)} /></td>}
                  {scoreOn && <td className="num">{ko ? <span className="text-fg-4">None</span> : <span className="ml-auto block w-[72px]"><Input type="number" min={0} max={100} className="h-8 text-right" value={String(q.weight ?? 0)} onChange={(e) => upd(q.q_no, { weight: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} aria-label={`Points for question ${q.q_no}`} /></span>}</td>}
                  <td className="min-w-[210px]">
                    {ko ? (q.type === "number" ? <ConditionCell cond={q.rule || ""} qno={q.q_no} onChange={(rule) => upd(q.q_no, { rule })} /> : <span className="text-fg-3">Must be met{q.type === "yes_no_doc" ? ", with document" : ""}</span>)
                      : needsRule ? (
                        <RuleSummary rule={q.rule || ""} weight={Number(q.weight) || 0} bad={badRule} qno={q.q_no} editing={editRule === q.q_no} onEdit={() => setEditRule(q.q_no)} />
                      ) : !scoreOn ? <span className="text-fg-3">For information</span>
                      : <span className="text-fg-3">{q.type.startsWith("yes_no") ? "Full points for yes" : "Full points if answered"}</span>}
                  </td>
                </tr>
                {editRule === q.q_no && needsRule && (Number(q.weight) || 0) > 0 && (
                  <tr><td colSpan={3 + (koOn ? 1 : 0) + (scoreOn ? 1 : 0)} className="bg-subtle/70 !py-3">
                    <BandEditor rule={q.rule || ""} weight={Number(q.weight) || 0} qno={q.q_no} onChange={(rule) => upd(q.q_no, { rule })} onDone={() => setEditRule(null)} />
                  </td></tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * A scoring rule edited as bands: each row is a condition (operator and value, or a range) and the points it earns.
 * Shown as a compact list when complete; click to edit. Stored in the one format: ">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts".
 */
type Row = { op: Band["op"]; a: string; b: string; pts: string };
const toRows = (rule: string): Row[] => (parseRule(rule, 1e9) || []).map((x) => ({ op: x.op, a: String(x.a), b: x.b != null ? String(x.b) : "", pts: String(Math.round(x.pts * 100) / 100) }));
const rowOk = (r: Row, weight: number) => r.a.trim() !== "" && Number.isFinite(+r.a) && (r.op !== "range" || (r.b.trim() !== "" && +r.b >= +r.a)) && r.pts.trim() !== "" && +r.pts >= 0 && +r.pts <= weight;

/** The rule as a compact list (one band per line), or a prompt to set it. */
function RuleSummary({ rule, weight, bad, qno, editing, onEdit }: { rule: string; weight: number; bad: boolean; qno: number; editing: boolean; onEdit: () => void }) {
  if (weight <= 0) return <span className="text-[12.5px] text-warning">Give this question points first, then set how answers score.</span>;
  if (editing) return <span className="text-[12.5px] font-medium text-brand">Editing below</span>;
  const bands = bad ? null : parseRule(rule, weight);
  if (!bands) return <button type="button" onClick={onEdit} className="rounded-[8px] border border-warning-bd bg-warning-bg px-2.5 py-1.5 text-[12.5px] font-semibold text-warning hover:brightness-95">{rule ? "Fix scoring rule" : "Set scoring rule"}</button>;
  return (
    <button type="button" onClick={onEdit} aria-label={`Edit scoring rule for question ${qno}`} className="group w-full rounded-[8px] border border-transparent px-2 py-1 text-left hover:border-border hover:bg-subtle">
      {bands.map((b, i) => (
        <div key={i} className="flex items-baseline justify-between gap-3 text-[12.5px] leading-5">
          <span className="tnum text-fg-2">{b.op === "range" ? `${b.a} to ${b.b}` : b.op === "=" ? `${b.a}` : `${SYM[b.op]} ${b.a}`}</span>
          <span className="tnum font-semibold text-fg">{Math.round(b.pts * 100) / 100} {b.pts === 1 ? "pt" : "pts"}</span>
        </div>
      ))}
      <span className="text-[11px] font-medium text-brand opacity-0 group-hover:opacity-100">Edit</span>
    </button>
  );
}

/** Bands edited as rows: condition (operator and value, or a range) and the points it earns. Stored as ">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts". */
function BandEditor({ rule, weight, qno, onChange, onDone }: { rule: string; weight: number; qno: number; onChange: (rule: string) => void; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => { const r = toRows(rule); return r.length ? r : [{ op: ">=", a: "", b: "", pts: "" }]; });
  const commit = (next: Row[]) => {
    setRows(next);
    const all = next.length > 0 && next.every((r) => rowOk(r, weight));
    onChange(all ? formatRule(next.map((r) => ({ op: r.op, a: +r.a, b: r.op === "range" ? +r.b : undefined, pts: +r.pts }))) : "");
  };
  const set = (i: number, patch: Partial<Row>) => commit(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const filled = rows.every((r) => rowOk(r, weight));
  const issues = filled ? bandIssues(rows.map((r) => ({ op: r.op, a: +r.a, b: r.op === "range" ? +r.b : undefined }))) : { overlaps: [], gaps: [] };
  const allOk = filled && !issues.overlaps.length;
  return (
    <div className="max-w-[560px]">
      <div className="mb-2 text-[12.5px] font-semibold text-fg">Scoring for question {qno} <span className="font-normal text-fg-3">· up to {weight} pts · each answer falls in one band</span></div>
      <div className="space-y-1.5 [&_input]:text-right">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2 whitespace-nowrap text-[12.5px] text-fg-3">
            <span className="w-4 text-right tnum">{i + 1}</span>
            <span className="w-[100px] shrink-0"><Select label={`Band ${i + 1} condition, question ${qno}`} value={r.op} onChange={(op) => set(i, { op: op as Row["op"] })} options={OPS} className="h-8 w-full bg-white" /></span>
            <span className="w-[64px] shrink-0"><Input type="number" inputMode="decimal" className="h-8 bg-white" placeholder="–" value={r.a} onChange={(e) => set(i, { a: e.target.value })} aria-label={`Band ${i + 1} value, question ${qno}`} /></span>
            {r.op === "range" && <><span>to</span><span className="w-[64px] shrink-0"><Input type="number" inputMode="decimal" className="h-8 bg-white" placeholder="–" value={r.b} onChange={(e) => set(i, { b: e.target.value })} aria-label={`Band ${i + 1} upper value, question ${qno}`} /></span></>}
            <span aria-hidden className="px-0.5">→</span>
            <span className="w-[64px] shrink-0"><Input type="number" inputMode="decimal" className={clsx("h-8 bg-white", r.pts !== "" && +r.pts > weight && "border-warning")} placeholder="–" value={r.pts} onChange={(e) => set(i, { pts: e.target.value })} aria-label={`Band ${i + 1} points, question ${qno}`} /></span>
            <span>pts</span>
            {rows.length > 1 && <button type="button" onClick={() => commit(rows.filter((_, k) => k !== i))} aria-label={`Remove band ${i + 1}`} className="grid size-6 place-items-center rounded-full text-fg-4 hover:bg-muted hover:text-fg"><X className="size-3.5" /></button>}
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <button type="button" onClick={() => commit([...rows, { op: ">=", a: "", b: "", pts: "" }])} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand hover:underline"><Plus className="size-3.5" />Add band</button>
        <span className="text-[12px] text-warning">{filled ? "" : `Fill every band; points from 0 to ${weight}.`}</span>
        <Button size="sm" variant="primary" className="ml-auto" disabled={!allOk} onClick={onDone}>Done</Button>
      </div>
      {issues.overlaps.map((m) => <div key={m} className="mt-1.5 text-[12px] font-medium text-warning">{m} Change one of them so each answer falls in one band.</div>)}
      {!issues.overlaps.length && issues.gaps.length > 0 && <div className="mt-1.5 text-[12px] text-fg-3">Answers {issues.gaps.join(" or ")} match no band and score 0.</div>}
    </div>
  );
}

/** The pass condition of a number knockout, entered as an operator and a number (or a range): stored as ">=45", "<=15", "10-15" or "1". */
const SYM: Record<string, string> = { ">=": "≥", "<=": "≤", ">": ">", "<": "<", "=": "=" };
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
