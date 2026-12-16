import { loadComparison } from "../lib/db";
const { cmp } = await loadComparison("rfq-2026-031");
for (const v of cmp.vendors) {
  console.log(v.vendor.short, "| reasons:", JSON.stringify(v.questionnaire.reasons));
  for (const a of v.questionnaire.answers.filter((a) => cmp.questions.find((q) => q.q_no === a.q_no)?.knockout)) console.log("   KO Q" + a.q_no, a.verified, "|", a.answer.slice(0, 60), "|", a.note);
}
