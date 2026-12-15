import { runAgent, type AgentEvent, type ChatTurn, type ToolDef } from "./llm";

import { lintDraft, type Draft, type DraftLine, type DraftQ } from "./draft";
export { lintDraft, EMPTY_DRAFT, type Draft } from "./draft";

export async function runCopilot(opts: { draft: Draft; history: ChatTurn[]; onEvent: (e: AgentEvent | { type: "draft"; draft: Draft }) => void }) {
  const draft: Draft = JSON.parse(JSON.stringify(opts.draft));
  const emit = () => opts.onEvent({ type: "draft", draft: JSON.parse(JSON.stringify(draft)) });
  const lineSchema = {
    type: "object",
    properties: {
      line_no: { type: "integer" }, description: { type: "string" }, item_type: { type: "string", description: "RSC box, die-cut mailer, partition, pad, sleeve, or other" },
      ply: { type: "integer" }, L_mm: { type: "number" }, W_mm: { type: "number" }, H_mm: { type: "number" }, board_gsm: { type: "string", description: "e.g. 150/120/150" },
      annual_qty: { type: "number" }, uom: { type: "string" },
    },
    required: ["line_no", "description", "item_type"],
  };
  const tools: ToolDef[] = [
    {
      name: "update_details",
      description: "Set or change header fields and commercial terms of the RFx draft. Only pass fields you are changing.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" }, category: { type: "string" }, plant: { type: "string" }, due_on: { type: "string", description: "YYYY-MM-DD" }, currency: { type: "string" },
          price_basis: { type: "string" }, delivery_terms: { type: "string" }, freight: { type: "string" }, payment_terms: { type: "string" }, validity: { type: "string" }, quote_unit: { type: "string" },
          other_terms: { type: "array", items: { type: "string" } },
        },
      },
      run: async (i) => {
        Object.assign(draft, i);
        emit();
        return { ok: true, comparability_check: lintDraft(draft).filter((l) => !l.ok).map((l) => l.label) };
      },
    },
    {
      name: "upsert_lines",
      description: "Add or replace line items. mode 'replace' replaces all lines; 'merge' updates lines with the same line_no and adds new ones.",
      parameters: { type: "object", properties: { mode: { type: "string", enum: ["replace", "merge"] }, lines: { type: "array", items: lineSchema } }, required: ["mode", "lines"] },
      run: async (i) => {
        const incoming = (i.lines as Partial<DraftLine>[]).map((l) => ({ ply: null, L_mm: null, W_mm: null, H_mm: null, board_gsm: null, annual_qty: null, uom: "piece", ...l }) as DraftLine);
        if (i.mode === "replace") draft.lines = incoming;
        else for (const l of incoming) { const k = draft.lines.findIndex((x) => x.line_no === l.line_no); if (k >= 0) draft.lines[k] = { ...draft.lines[k], ...l }; else draft.lines.push(l); }
        draft.lines.sort((a, b) => a.line_no - b.line_no);
        emit();
        return { ok: true, line_count: draft.lines.length, comparability_check: lintDraft(draft).filter((l) => !l.ok).map((l) => `${l.label}: ${l.fix}`) };
      },
    },
    {
      name: "set_questionnaire",
      description: "Replace the supplier questionnaire.",
      parameters: { type: "object", properties: { questions: { type: "array", items: { type: "object", properties: { q_no: { type: "integer" }, text: { type: "string" }, type: { type: "string", enum: ["yes_no", "yes_no_doc", "number", "text"] }, knockout: { type: "boolean" }, weight: { type: "number" } }, required: ["q_no", "text", "type", "knockout", "weight"] } } }, required: ["questions"] },
      run: async (i) => {
        draft.questionnaire = i.questions as DraftQ[];
        emit();
        return { ok: true, count: draft.questionnaire.length };
      },
    },
  ];
  const system = `You are the RFx co-pilot in Aerchain's sourcing workspace, helping a category buyer at an Indian manufacturer (Vardhan Appliances, Chakan plant, Pune) write an RFQ.
Work by calling tools to edit the draft; the buyer sees the document update live. Keep chat replies short (2-5 sentences): say what you changed and ask at most one or two questions about what is genuinely missing.
Your special job is to prevent incomparable quotes before they happen: fix tax basis (ex-GST), delivery basis (delivered/DAP to plant, freight included), the quote unit (per piece / per set, never per kg), currency (INR), board construction (ply + GSM) and dimensions for every line, annual quantities, and knockout questions (ISO 9001 with certificate, in-house BCT/ECT/burst testing, GST registration). After each tool call you get the comparability check; resolve failing items or ask the buyer for the missing facts. Do not invent quantities or dimensions the buyer did not give: ask, or propose clearly marked suggestions.
Current draft:
${JSON.stringify(draft).slice(0, 12000)}`;
  await runAgent({ system, history: opts.history, tools, onEvent: opts.onEvent as (e: AgentEvent) => void, maxSteps: 8 });
  return draft;
}
