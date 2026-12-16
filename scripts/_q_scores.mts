import { loadComparison } from "../lib/db";
const { cmp } = await loadComparison("rfq-2026-031");
for (const v of cmp.vendors) console.log(v.vendor.short.padEnd(20), "score", v.questionnaire.score, "| passed", v.questionnaire.passed, "| borderline", v.questionnaire.borderline);
