import { todayIST } from "./dates";
/** Reads a buyer's existing RFQ document (Excel, Word, PDF, image or text) into an editable RFQ draft. */
import { generateJSON } from "./llm";
import { loadDocs, type LoadedDoc } from "./extract";
import { EMPTY_DRAFT, type Draft } from "./draft";
import { logUsage } from "./cost";
import { normalizeCondition, normalizeRule } from "./scoring";

const nul = (t: string) => ({ type: [t, "null"] });
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["title", "category", "plant", "due_on", "currency", "price_basis", "delivery_terms", "freight", "payment_terms", "validity", "quote_unit", "other_terms", "qty_basis", "qty_variation_pct", "q_mode", "ref", "lines", "questionnaire", "notes"],
  properties: {
    q_mode: { type: "string", enum: ["info", "knockout", "scored", "both", "none", "unstated"], description: "How the document says questionnaire answers are used: info = for information only; knockout = some questions are mandatory/pass-fail and decide qualification, nothing scored; scored = answers carry points with a pass mark; both = pass/fail questions and points; none = no questionnaire; unstated = there are questions but the document does not say how they are used" },
    qty_basis: { type: "string", enum: ["annual", "period", "total", "unstated"], description: "annual = estimated annual usage (rate contract); period = estimated for a contract period of another length; total = firm quantity for a one-time buy; unstated = the document does not say" },
    qty_variation_pct: { type: ["number", "null"], description: "For estimated quantities: how far actual orders may vary, in percent, as the document states it (e.g. 20 for '±20%'); null if not stated" },
    ref: { type: "string", description: "The RFQ's own reference number exactly as printed (e.g. 'ABC/RFQ/2026-041'), or empty if none" },
    title: { type: "string" }, category: { type: "string" }, plant: { type: "string" }, due_on: { type: "string", description: "YYYY-MM-DD or empty" },
    currency: { type: "string" }, price_basis: { type: "string" }, delivery_terms: { type: "string" }, freight: { type: "string" },
    payment_terms: { type: "string" }, validity: { type: "string" }, quote_unit: { type: "string" }, other_terms: { type: "array", items: { type: "string" } },
    lines: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["line_no", "description", "item_type", "ply", "L_mm", "W_mm", "H_mm", "board_gsm", "annual_qty", "uom"],
        properties: { line_no: { type: "integer" }, description: { type: "string" }, item_type: { type: "string" }, ply: nul("integer"), L_mm: nul("number"), W_mm: nul("number"), H_mm: nul("number"), board_gsm: nul("string"), annual_qty: nul("number"), uom: { type: "string" } },
      },
    },
    questionnaire: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["q_no", "text", "type", "knockout", "weight", "rule"], properties: { q_no: { type: "integer" }, text: { type: "string" }, type: { type: "string", enum: ["yes_no", "yes_no_doc", "number", "text"] }, knockout: { type: "boolean" }, weight: { type: "number" }, rule: { type: ["string", "null"] } } },
    },
    notes: { type: "array", items: { type: "string" } },
  },
};

export async function importRfq(files: { name: string; mime: string; data: Buffer }[], onStage?: (s: string) => void): Promise<{ draft: Draft; notes: string[] }> {
  onStage?.("open");
  const docs: LoadedDoc[] = (await loadDocs({ subject: "RFQ document", body: "", from_addr: "buyer", sent_at: new Date().toISOString() }, files)).filter((d) => d.name !== "email body");
  const parts = [{ type: "text" as const, text: `Read the buyer's RFQ document(s) and convert them into a structured RFQ draft. Document names: ${docs.map((d) => `"${d.name}"`).join(", ")}.` }];
  for (const d of docs) if (d.part) parts.push(d.part as never);
  onStage?.("read");
  const r = await generateJSON<Draft & { notes: string[] }>({
    task: "extract",
    system: `You convert a procurement buyer's existing RFQ document into structured data. Copy what the document states; do not invent values.
- Every line item becomes one entry, keeping the document's numbering. Dimensions in millimetres (convert from cm or inches if the document says so, and mention it in notes). Board GSM as written (e.g. "150/120/150"). item_type: RSC box, die-cut mailer, partition, pad, sleeve or other.
- Today is ${todayIST()}. due_on must be a future date: if the document's deadline has already passed or has no year, use an empty string and say so in notes.
- Use an empty string for header fields the document does not state, and null for unknown numbers. Never fill gaps with assumptions.
- qty_basis: "annual" when the document says quantities are yearly or estimated usage for a rate contract, "period" when they cover a contract of another length, "total" for a one-time purchase, "unstated" when the document does not say. Leave any field the document does not state empty; the buyer will be asked. qty_variation_pct: the variation the document allows on estimated quantities (e.g. "may vary by up to ±20%" gives 20), null if not stated.
- q_mode: only what the document states (mandatory or pass/fail questions, points or weights, or "for information"); "unstated" when it has questions but does not say how they are used; "none" when there is no questionnaire.
- Questionnaire: copy the supplier questions; mark a question as knockout only if the document says it is mandatory, pass/fail or disqualifying. Copy points/weights and scoring bands if the document gives them (rule format: '<=10 full, 11-15 half, >15 zero'); otherwise weight 0 and rule null. Only when the document says answers are scored but gives no points, say in notes that scoring must be set; never ask for scoring when the questions are pass/fail or for information.
- Question type: the answer type the document gives, if any. Otherwise yes_no for a question that asks "is/are/do/does/have you...", even when it also asks for a detail such as a registration number; yes_no_doc when it asks to attach a document; number when the answer is a quantity, days or years; text only for descriptive answers.
- ref: the RFQ reference number printed on the document; do not repeat it in other_terms.
- notes: short, plain statements of anything ambiguous or missing that the buyer should fix before publishing.`,
    parts,
    schema: SCHEMA,
    schemaName: "rfq_draft",
  });
  onStage?.("check");
  await logUsage(null, "rfq_import", r.model, r.usage);
  const { notes, ...rest } = r.data;
  rest.questionnaire = (rest.questionnaire || []).map((q) => ({ ...q, rule: q.type !== "number" ? q.rule : q.knockout ? normalizeCondition(q.rule) : normalizeRule(q.rule, Number(q.weight) || 0) }));
  return { draft: { ...EMPTY_DRAFT, ...rest, currency: rest.currency || "", qty_basis: (rest.qty_basis as string) === "unstated" ? undefined : rest.qty_basis, qty_variation_pct: rest.qty_basis === "annual" || rest.qty_basis === "period" ? (rest.qty_variation_pct ?? undefined) : undefined, q_mode: (rest as { q_mode?: string }).q_mode === "unstated" || !(rest as { q_mode?: string }).q_mode ? undefined : ((rest as { q_mode?: string }).q_mode as Draft["q_mode"]) }, notes: notes || [] };
}
