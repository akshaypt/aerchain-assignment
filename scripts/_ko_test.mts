// Adds a number knockout (">=45") to the demo event in memory, gives every supplier an answer, and shows the result.
import { loadInputs } from "../lib/db";
import { buildComparison } from "../lib/normalize";
const inp = await loadInputs("rfq-2026-031");
const qn = Math.max(...inp.questions.map((q) => q.q_no)) + 1;
inp.questions.push({ ...inp.questions[0], q_no: qn, text: "Quote validity period (days)", type: "number", knockout: true, weight: 0, rule: ">=45" } as (typeof inp.questions)[number]);
const vals = [60, 30, 45, null, 90];
inp.extractions.forEach((x, i) => { (x.result as { questionnaire: unknown[] }).questionnaire?.push({ q_no: qn, answer: String(vals[i % vals.length] ?? ""), value_yes_no: null, value_number: vals[i % vals.length], verbatim: "", source: null }); });
const cmp = buildComparison(inp);
for (const v of cmp.vendors) {
  const a = v.questionnaire.answers.find((x) => x.q_no === qn);
  console.log(v.vendor.short.padEnd(20), "answer", String(a?.answer).padEnd(4), "|", a?.verified, "|", a?.note, "| knockouts ok:", v.questionnaire.knockouts_ok, "| reasons:", v.questionnaire.reasons.filter((r) => /Q\d+ knockout/.test(r)).join("; ") || "-");
}
