import { runCopilot, EMPTY_DRAFT, lintDraft } from "../lib/copilot";
import type { ChatTurn } from "../lib/llm";
const turns = [
  "Annual rate contract for our Chakan plant, quotes due 10 January: 3-ply RSC boxes 250x200x150 mm (60,000 a year) and 300x250x200 mm (40,000), 5-ply RSC 400x300x300 mm (25,000) and 600x400x400 mm (12,000), and a 3-ply pad 600x400 mm (30,000).",
];
let draft = structuredClone(EMPTY_DRAFT); const history: ChatTurn[] = [];
for (const t of turns) {
  history.push({ role: "user", content: t });
  let text = "";
  const r = await runCopilot({ draft, history, onEvent: (e) => { if (e.type === "text") text = (e as { text: string }).text; if (e.type === "tool_call" && (e as { name: string }).name === "ask_buyer") console.log("--- ASK_BUYER:", JSON.stringify((e as { input: unknown }).input)); } });
  draft = r.draft; history.push({ role: "assistant", content: text });
  console.log("\n=== BUYER:", t.slice(0, 60), "\n--- COPILOT:", text);
  const { lines, questionnaire, ...head } = draft;
  console.log("--- header:", JSON.stringify(head));
  console.log("--- lines:", lines.map((l) => `${l.line_no}|${l.ply}|${l.L_mm}x${l.W_mm}x${l.H_mm ?? "-"}|${l.board_gsm}|${l.annual_qty}`).join("  "));
  console.log("--- questionnaire:", questionnaire.length, "pass", draft.pass_mark, "| open gaps:", lintDraft(draft).filter((l) => !l.ok).map((l) => l.label).join("; "));
}
