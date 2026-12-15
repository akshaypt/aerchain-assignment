import { runAgent, type AgentEvent, type ChatTurn, type ToolDef, type Usage } from "./llm";
import { lintDraft, type Draft, type DraftLine, type DraftQ } from "./draft";
export { lintDraft, EMPTY_DRAFT, type Draft } from "./draft";

/** Compact one-line-per-item view of the draft: far fewer tokens than JSON, enough to edit by line number. */
function compactDraft(d: Draft) {
  const head = Object.entries({ title: d.title, category: d.category, plant: d.plant, due_on: d.due_on, currency: d.currency, price_basis: d.price_basis, delivery_terms: d.delivery_terms, freight: d.freight, payment_terms: d.payment_terms, validity: d.validity, quote_unit: d.quote_unit })
    .map(([k, v]) => `${k}=${v || "(empty)"}`).join("; ");
  const lines = d.lines.map((l) => `${l.line_no}|${l.description}|${l.item_type}|${l.ply ?? "?"}|${l.L_mm ? `${l.L_mm}x${l.W_mm}x${l.H_mm}` : "?"}|${l.board_gsm ?? "?"}|${l.annual_qty ?? "?"}|${l.uom}`).join("\n");
  const qs = d.questionnaire.map((q) => `${q.q_no}. ${q.text} [${q.type}] ${q.knockout ? "[pass/fail]" : `[${q.weight || 0} pts${q.rule ? `; rule: ${q.rule}` : ""}]`}`).join("\n");
  const gaps = lintDraft(d).filter((x) => !x.ok).map((x) => `- ${x.label}: ${x.fix}`).join("\n");
  return `Header: ${head}${d.other_terms.length ? `\nOther terms: ${d.other_terms.join("; ")}` : ""}
Quantity basis: ${d.qty_basis || "annual"}${(d.qty_basis || "annual") !== "total" ? ` (±${d.qty_variation_pct ?? 25}%)` : ""}
Lines (${d.lines.length}) as no|description|type|ply|LxWxH mm|board gsm|qty|unit:
${lines || "(none)"}
Questionnaire (${d.questionnaire.length}; pass mark ${d.pass_mark ?? 60}):
${qs || "(none)"}
Comparability gaps:
${gaps || "(none)"}`;
}

export async function runCopilot(opts: { draft: Draft; history: ChatTurn[]; onEvent: (e: AgentEvent | { type: "draft"; draft: Draft }) => void }): Promise<{ draft: Draft; usage?: Usage; model?: string }> {
  const draft: Draft = JSON.parse(JSON.stringify(opts.draft));
  const emit = () => opts.onEvent({ type: "draft", draft: JSON.parse(JSON.stringify(draft)) });
  // short keys keep the model's output small for 30-line drafts
  const lineSchema = {
    type: "object",
    properties: {
      n: { type: "integer", description: "line number" }, d: { type: "string", description: "description" }, t: { type: "string", description: "item type: RSC box, die-cut mailer, partition, pad, sleeve or other" },
      p: { type: "integer", description: "ply" }, l: { type: "number", description: "length mm" }, w: { type: "number", description: "width mm" }, h: { type: "number", description: "height mm" },
      g: { type: "string", description: "board GSM, e.g. 150/120/150" }, q: { type: "number", description: "annual quantity" }, u: { type: "string", description: "unit: piece or set" },
    },
    required: ["n"],
  };
  const tools: ToolDef[] = [
    {
      name: "apply_changes",
      description: "Apply ALL edits for this turn in one call. Include only the parts that change. lines.mode 'replace' replaces every line and each item must have n, d, t, p and g. 'merge' updates or adds lines by number; new lines need n, d, t, p and g, edits only need n plus the changed fields.",
      parameters: {
        type: "object",
        properties: {
          details: {
            type: "object",
            properties: {
              title: { type: "string" }, category: { type: "string" }, plant: { type: "string" }, due_on: { type: "string", description: "YYYY-MM-DD" }, currency: { type: "string" },
              price_basis: { type: "string" }, delivery_terms: { type: "string" }, freight: { type: "string" }, payment_terms: { type: "string" }, validity: { type: "string" }, quote_unit: { type: "string" },
              other_terms: { type: "array", items: { type: "string" } },
              pass_mark: { type: "number", description: "Minimum questionnaire score out of 100 to qualify (default 60)" },
              qty_basis: { type: "string", enum: ["annual", "period", "total"], description: "annual = estimated annual usage (rate contract, default); period = estimated for a contract period that is not 12 months; total = firm quantity for a one-time buy" },
              qty_variation_pct: { type: "number", description: "For estimated quantities: how far actual orders may vary (default 25)" },
            },
          },
          lines: { type: "object", properties: { mode: { type: "string", enum: ["replace", "merge"] }, items: { type: "array", items: lineSchema } }, required: ["mode", "items"] },
          questionnaire: { type: "array", items: { type: "object", properties: { text: { type: "string" }, type: { type: "string", enum: ["yes_no", "yes_no_doc", "number", "text"] }, knockout: { type: "boolean" }, weight: { type: "number", description: "Points for scored questions; scored points total 100; 0 for pass/fail" }, rule: { type: "string", description: "For number questions only: bands like '<=10 full, 11-15 half, >15 zero' or '>=200 full, 100-199 half, <100 zero'" } }, required: ["text", "type", "knockout", "weight"] } },
        },
      },
      run: async (i) => {
        const inp = i as { details?: Partial<Draft>; lines?: { mode: string; items: Record<string, unknown>[] }; questionnaire?: Omit<DraftQ, "q_no">[] };
        if (inp.details) Object.assign(draft, inp.details);
        if (inp.lines?.items?.length) {
          const conv = (x: Record<string, unknown>): Partial<DraftLine> => {
            const o: Partial<DraftLine> = { line_no: Number(x.n) };
            if (x.d != null) o.description = String(x.d);
            if (x.t != null) o.item_type = String(x.t);
            if (x.p != null) o.ply = Number(x.p);
            if (x.l != null) o.L_mm = Number(x.l);
            if (x.w != null) o.W_mm = Number(x.w);
            if (x.h != null) o.H_mm = Number(x.h);
            if (x.g != null) o.board_gsm = String(x.g);
            if (x.q != null) o.annual_qty = Number(x.q);
            if (x.u != null) o.uom = String(x.u);
            return o;
          };
          const base: DraftLine = { line_no: 0, description: "", item_type: "", ply: null, L_mm: null, W_mm: null, H_mm: null, board_gsm: null, annual_qty: null, uom: "piece" };
          const incoming = inp.lines.items.map(conv);
          if (inp.lines.mode === "replace") draft.lines = incoming.map((l) => ({ ...base, ...l }) as DraftLine);
          else for (const l of incoming) { const k = draft.lines.findIndex((x) => x.line_no === l.line_no); if (k >= 0) draft.lines[k] = { ...draft.lines[k], ...l }; else draft.lines.push({ ...base, ...l } as DraftLine); }
          draft.lines.sort((a, b) => a.line_no - b.line_no);
        }
        if (inp.questionnaire?.length) draft.questionnaire = inp.questionnaire.map((q, k) => ({ ...q, weight: q.knockout ? 0 : q.weight ?? 0, rule: q.type === "number" ? q.rule || null : null, q_no: k + 1 }) as DraftQ);
        emit();
        return { ok: true, lines: draft.lines.length, questions: draft.questionnaire.length, remaining_gaps: lintDraft(draft).filter((l) => !l.ok).map((l) => l.label) };
      },
    },
  ];
  const system = `You are the RFQ assistant in Aerchain's sourcing workspace, helping a category buyer at an Indian manufacturer (Vardhan Appliances, Chakan plant, Pune) write an RFQ.
Edit the draft with ONE apply_changes call per turn that contains every change (header, terms, lines and questionnaire together), then reply. Do not call the tool again unless the first call failed.
Reply in 2-4 short sentences: what you changed, then at most two questions about facts only the buyer knows.
Prevent incomparable quotes: set tax basis (excluding GST), delivery basis (delivered to plant, freight included), quote unit (per piece; per set for partitions; never per kg), currency (INR), ply, board GSM and dimensions for every line, annual quantities, and pass/fail questions, called knockout in the data (ISO 9001 with certificate, in-house BCT/ECT/burst testing, GST registration).
Line items: every line needs a specific description (e.g. "Corrugated box RSC 3-ply", "Die-cut mailer 3-ply E-flute", "Partition set 5-ply"), its type, its ply and its board GSM. Fill board GSM with the standard for the ply (3-ply 150/120/150, 5-ply 180/120/150/120/180, 7-ply 200/140/180/140/180/140/200) unless the buyer gave one, and say so in your reply.
Quantities: rate contracts use estimated annual quantities (qty_basis annual); set period if the contract runs for another length, or total for a one-time purchase. If unclear, keep annual and ask. Never invent quantities or dimensions the buyer did not give. Leave them empty and ask for them.
In replies to the buyer, call knockout questions "pass/fail questions". Questionnaire: when creating one, include the three pass/fail questions (knockout: true) plus scored questions on monthly capacity, lead time, defect rate (PPM), backup plant or continuity plan, printing capability and recycled content. Scored questions carry points that total exactly 100 (pass/fail questions carry 0), and every number question gets a scoring rule in the band format. Keep the pass mark at 60 unless the buyer says otherwise. Mention the points and pass mark briefly in your reply so the buyer can change them.
Today is ${new Date().toISOString().slice(0, 10)}. Interpret dates without a year as the next future occurrence.

Current draft:
${compactDraft(draft)}`;
  let usage: Usage | undefined; let model: string | undefined;
  await runAgent({
    system, history: opts.history, tools, maxSteps: 3, effort: "low", maxTokensPerCall: 12000, maxToolResultChars: 2000,
    onEvent: (e) => { if (e.type === "done") { usage = e.usage; model = e.model; } (opts.onEvent as (e: AgentEvent) => void)(e); },
  });
  return { draft, usage, model };
}
