// Reproduces a buyer's targeted edit on a complete draft: only that question should change.
import { runCopilot, EMPTY_DRAFT, lintDraft } from "../lib/copilot";
import { STANDARD_QUESTIONNAIRE } from "../lib/draftQuestions";
import type { ChatTurn } from "../lib/llm";
const L = (n: number, ply: number, l: number, w: number, h: number | null, g: string, q: number) => ({ line_no: n, description: `Corrugated box RSC ${ply}-ply`, item_type: h ? "RSC box" : "pad", ply, L_mm: l, W_mm: w, H_mm: h, board_gsm: g, annual_qty: q, uom: "piece" });
let draft = { ...structuredClone(EMPTY_DRAFT), title: "Corrugated packaging annual rate contract", category: "Corrugated packaging", plant: "Chakan plant, Pune", due_on: "2027-01-10", currency: "INR", price_basis: "Excluding GST", delivery_terms: "Delivered to our plant (DAP)", freight: "Included in the unit price", payment_terms: "45 days from receipt of goods", validity: "90 days", quote_unit: "Per piece", qty_basis: "annual" as const, qty_variation_pct: 25, pass_mark: 60,
  lines: [L(1, 3, 320, 250, 150, "150/120/150", 60000), L(2, 5, 800, 600, 500, "180/120/150/120/180", 12500)], questionnaire: [...STANDARD_QUESTIONNAIRE.map((q) => ({ ...q, weight: q.knockout ? 0 : 0, rule: null })), { q_no: 10, text: "Are you registered as an MSME (Udyam)? Provide Udyam number.", type: "text" as const, knockout: false, weight: 0, rule: null }] };
const history: ChatTurn[] = [
  { role: "user", content: "Annual rate contract for our Chakan plant: 3-ply RSC 320x250x150 (60,000 a year), 5-ply RSC 800x600x500 (12,500). Quotes due 10 January." },
  { role: "assistant", content: "Recorded. Nothing is missing. The RFQ is complete and ready to publish." },
  { role: "user", content: "4. Use standard points and rules" },
];
const before = JSON.stringify(draft);
let text = ""; let asked = false;
const r = await runCopilot({ draft, history, onEvent: (e) => { if (e.type === "text") text = (e as { text: string }).text; if (e.type === "tool_call" && (e as { name: string }).name === "ask_buyer") asked = true; } });
draft = r.draft as typeof draft;
console.log("REPLY:", text, "| asked other questions:", asked);
console.log("questions:", draft.questionnaire.length, "| pass mark:", draft.pass_mark, "| Q8:", JSON.stringify(draft.questionnaire.find((q) => /printing/i.test(q.text))));
const b = JSON.parse(before); const changed = Object.keys(b).filter((k) => k !== "questionnaire" && JSON.stringify(b[k]) !== JSON.stringify((draft as Record<string, unknown>)[k]));
console.log("points:", draft.questionnaire.map((q) => q.knockout ? "KO" : q.weight).join(","), "| rules:", draft.questionnaire.filter((q) => q.rule).length);
console.log("other fields changed:", changed, "| other questions changed:", draft.questionnaire.filter((q, k) => !/printing/i.test(q.text) && JSON.stringify(q) !== JSON.stringify(b.questionnaire[k])).length, "| open gaps:", lintDraft(draft).filter((l) => !l.ok).map((l) => l.label));
