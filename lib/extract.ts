/**
 * Reads a vendor message (email body + attachments) and extracts RAW FACTS with provenance.
 * The model never converts units, currencies or applies discounts: that is done
 * deterministically in lib/normalize.ts so every number on screen can be traced and re-derived.
 */
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { generateJSON, Part, Usage } from "./llm";
import type { Extraction, ExtractedItem, Message, Question, RfxLine } from "./types";

export type LoadedDoc = { name: string; kind: "email" | "xlsx" | "docx" | "pdf" | "image" | "other"; text: string | null; part: Part | null };

// ------------------------------------------------------------------ attachment parsing
export async function loadDocs(msg: Pick<Message, "subject" | "body" | "from_addr" | "sent_at">, files: { name: string; mime: string; data: Buffer }[]): Promise<LoadedDoc[]> {
  const docs: LoadedDoc[] = [];
  const emailText = `From: ${msg.from_addr}\nDate: ${msg.sent_at}\nSubject: ${msg.subject}\n\n${msg.body}`;
  docs.push({ name: "email body", kind: "email", text: emailText, part: { type: "text", text: `=== DOCUMENT: "email body" ===\n${emailText}` } });
  for (const f of files) {
    const lower = f.name.toLowerCase();
    try {
      if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
        const text = await xlsxToText(f.data);
        docs.push({ name: f.name, kind: "xlsx", text, part: { type: "text", text: `=== DOCUMENT: "${f.name}" (Excel workbook; cells shown as SheetName!CellRef) ===\n${text}` } });
      } else if (lower.endsWith(".docx")) {
        const { value } = await mammoth.extractRawText({ buffer: f.data });
        const paras = value.split(/\n+/).map((p) => p.trim()).filter(Boolean);
        const text = paras.map((p, i) => `[para ${i + 1}] ${p}`).join("\n");
        docs.push({ name: f.name, kind: "docx", text, part: { type: "text", text: `=== DOCUMENT: "${f.name}" (Word document, paragraphs numbered) ===\n${text}` } });
      } else if (lower.endsWith(".pdf")) {
        let text: string | null = null;
        try {
          const pdf = await getDocumentProxy(new Uint8Array(f.data));
          const r = await extractText(pdf, { mergePages: false });
          text = (r.text as string[]).map((t, i) => `[page ${i + 1}]\n${t}`).join("\n");
        } catch {
          text = null;
        }
        docs.push({ name: f.name, kind: "pdf", text, part: { type: "pdf", base64: f.data.toString("base64") } });
      } else if (/\.(jpe?g|png|webp|heic)$/.test(lower)) {
        docs.push({ name: f.name, kind: "image", text: null, part: { type: "image", mime: f.mime || "image/jpeg", base64: f.data.toString("base64") } });
      } else if (/\.(txt|csv|eml)$/.test(lower)) {
        const text = f.data.toString("utf8");
        docs.push({ name: f.name, kind: "other", text, part: { type: "text", text: `=== DOCUMENT: "${f.name}" ===\n${text}` } });
      }
    } catch (e) {
      docs.push({ name: f.name, kind: "other", text: null, part: { type: "text", text: `=== DOCUMENT: "${f.name}" could not be parsed: ${(e as Error).message} ===` } });
    }
  }
  return docs;
}

async function xlsxToText(buf: Buffer): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const out: string[] = [];
  wb.eachSheet((ws) => {
    out.push(`--- Sheet "${ws.name}" ---`);
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        let v: unknown = cell.value;
        if (v && typeof v === "object" && "result" in (v as object)) v = (v as { result: unknown }).result;
        if (v && typeof v === "object" && "richText" in (v as object)) v = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
        if (v === null || v === undefined || v === "") return;
        cells.push(`${ws.name}!${cell.address}: ${String(v)}`);
      });
      if (cells.length) out.push(`row ${r} | ${cells.join(" | ")}`);
    });
  });
  return out.join("\n");
}

// ------------------------------------------------------------------ prompt
export function catalogText(lines: RfxLine[]): string {
  const inch = (mm?: number) => (mm ? (mm / 25.4).toFixed(1) : "");
  return lines
    .map((l) => {
      const s = l.spec;
      const dims = s.L_mm ? `${s.L_mm}x${s.W_mm}x${s.H_mm} mm (~${inch(s.L_mm)}x${inch(s.W_mm)}x${inch(s.H_mm)} in)` : s.sheet_mm ? `${s.sheet_mm[0]}x${s.sheet_mm[1]} mm sheet (~${inch(s.sheet_mm[0])}x${inch(s.sheet_mm[1])} in)` : s.cells ? `${s.cells}-cell set for line ${s.for_line}` : "";
      return `Line ${l.line_no} | ${l.code} | ${l.description} | type ${s.type} | ${s.ply}-ply | ${dims} | board ${s.board_build_gsm || ""} | annual qty ${l.annual_qty} ${l.uom}`;
    })
    .join("\n");
}

const SYSTEM = `You are the extraction engine of a procurement system. You read supplier quotations that arrive in any shape (email text, Excel in the supplier's own layout, PDFs, Word letters, phone photos of rate cards) and you record RAW FACTS with provenance.

Rules:
1. Record prices exactly as the supplier stated them. NEVER convert units, currency, tax or apply discounts yourself. If the supplier says "Rs 3,550 per 100 Nos", record price_value 3550, price_per_qty 100, price_unit "piece".
2. Every item must carry "verbatim": the exact text from the source that states the price (copy characters exactly as printed, including the number), and "source": the document name exactly as given in the === DOCUMENT header, plus a precise locator (Excel cell like "Quotation!G12", "page 1 table row 'Item 7'", "para 4", "photo row Sr 15").
3. Map each supplier line to the buyer's RFx line (rfx_line_no) using dimensions, ply and item type. Suppliers may use their own codes, own ordering, inches instead of mm (1 in = 25.4 mm, they usually round to whole inches), or local words (e.g. "khana" = cell/partition). Explain the match in match_reason and set match_confidence honestly. If you cannot map it, set rfx_line_no null.
4. Output one item per RFx line that the supplier mentions in any way. Use status:
   - "quoted": a price is given.
   - "regret": supplier explicitly declines the line.
   - "included_free": supplier says the item is free or included with another item.
   - "refer_previous": supplier points to an earlier contract or earlier prices for this specific line without giving a number.
   - "not_quoted": only if the supplier explicitly lists the line without a price.
   Do NOT invent items for lines the supplier never mentions. If the supplier says something like "rest same as last year", fill previous_contract_reference instead (applies_to "remaining_lines").
5. legibility (for photos/scans): "clear", "unclear" (blurred, cut off, ambiguous: still give your best reading), "corrected" (printed value struck out and replaced by hand: record the handwritten value and mention the struck value in notes), "not_applicable" for digital text.
6. Per-kg pricing: record price_unit "kg". If the supplier names a product family ("the 5-ply"), create one item per matching RFx line with the same verbatim, and say so in match_reason. When a family name could stretch across several item types (e.g. "the 5-ply" could mean only 5-ply boxes, or also 5-ply partitions and sleeves), apply it to the core family the phrase most naturally refers to (regular boxes of that ply) with match_confidence "medium", leave the other item types to any "rest"/previous-contract reference, and record the ambiguity in unresolved.
7. Discounts, rebates, freight, tax basis (GST inclusive or extra), Incoterm (CIF/FOB/delivered/ex-works), payment terms, validity, lead time, MOQ and price-variation clauses are often hidden in footnotes, separate sheets, signatures or paragraphs. Read every document fully. Record each discount separately with its condition. Discounts that apply unconditionally to all invoices are condition_type "none".
8. Questionnaire: only record answers the supplier actually gave. Map to the buyer's question numbers. Quote verbatim.
9. Documents: for any certificate, record holder name, certificate number, standard, issue date and expiry exactly as printed (ISO dates YYYY-MM-DD).
10. weights: if the supplier states actual weights per box, record them per RFx line.
11. vendor_identity: name, GSTIN or tax id, address and bank account name as printed on the documents, plus any claims about the company (e.g. "serving since 2001").
12. unresolved: list anything ambiguous a buyer should clarify (missing lines, unclear basis, conditions that could be read two ways). Be specific.
Use null where a fact is not stated. Never guess a price that is not on the page.`;

const nul = (t: string | string[]) => ({ type: Array.isArray(t) ? [...t, "null"] : [t, "null"] });
const srcSchema = { type: "object", properties: { doc: { type: "string" }, locator: { type: "string" } }, required: ["doc", "locator"], additionalProperties: false };

export const EXTRACTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["vendor_identity", "items", "previous_contract_reference", "discounts", "freight", "tax", "commercial", "questionnaire", "documents", "weights", "unresolved"],
  properties: {
    vendor_identity: {
      type: "object", additionalProperties: false,
      required: ["name_on_document", "gstin", "tax_id", "address", "bank_account_name", "claims"],
      properties: { name_on_document: nul("string"), gstin: nul("string"), tax_id: nul("string"), address: nul("string"), bank_account_name: nul("string"), claims: { type: "array", items: { type: "string" } } },
    },
    items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["vendor_ref", "vendor_description", "rfx_line_no", "match_reason", "match_confidence", "status", "price_value", "currency", "price_per_qty", "price_unit", "tax_basis", "delivery_basis", "verbatim", "source", "legibility", "notes"],
        properties: {
          vendor_ref: { type: "string" }, vendor_description: { type: "string" }, rfx_line_no: nul("integer"), match_reason: { type: "string" },
          match_confidence: { type: "string", enum: ["high", "medium", "low"] },
          status: { type: "string", enum: ["quoted", "not_quoted", "regret", "included_free", "refer_previous"] },
          price_value: nul("number"), currency: nul("string"), price_per_qty: nul("number"),
          price_unit: { type: ["string", "null"], enum: ["piece", "set", "kg", "other", null] },
          tax_basis: { type: "string", enum: ["ex_tax", "tax_inclusive", "unknown"] },
          delivery_basis: { type: "string", enum: ["delivered", "ex_works", "cif", "fob", "unknown"] },
          verbatim: { type: "string" }, source: srcSchema,
          legibility: { type: "string", enum: ["clear", "unclear", "corrected", "not_applicable"] }, notes: nul("string"),
        },
      },
    },
    previous_contract_reference: {
      type: "object", additionalProperties: false, required: ["present", "applies_to", "lines", "verbatim"],
      properties: { present: { type: "boolean" }, applies_to: { type: "string", enum: ["remaining_lines", "listed_lines", "none"] }, lines: { type: "array", items: { type: "integer" } }, verbatim: nul("string") },
    },
    discounts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["kind", "percent", "condition", "condition_type", "threshold_value", "verbatim", "source"],
        properties: {
          kind: { type: "string", enum: ["trade", "volume", "early_payment", "other"] }, percent: { type: "number" }, condition: nul("string"),
          condition_type: { type: "string", enum: ["none", "award_value_threshold", "sku_quantity_threshold", "payment_terms", "other"] },
          threshold_value: nul("number"), verbatim: { type: "string" }, source: srcSchema,
        },
      },
    },
    freight: {
      type: "object", additionalProperties: false, required: ["included", "rate_value", "rate_unit", "verbatim"],
      properties: { included: nul("boolean"), rate_value: nul("number"), rate_unit: { type: ["string", "null"], enum: ["per_kg", "per_trip", "percent", "other", null] }, verbatim: nul("string") },
    },
    tax: {
      type: "object", additionalProperties: false, required: ["basis", "gst_percent", "verbatim"],
      properties: { basis: { type: "string", enum: ["ex_tax", "tax_inclusive", "unknown"] }, gst_percent: nul("number"), verbatim: nul("string") },
    },
    commercial: {
      type: "object", additionalProperties: false,
      required: ["incoterm", "payment_terms", "payment_days", "advance_percent", "validity", "lead_time_days", "moq", "price_variation_clause", "currency"],
      properties: {
        incoterm: nul("string"), payment_terms: nul("string"), payment_days: nul("number"), advance_percent: nul("number"), validity: nul("string"),
        lead_time_days: nul("number"), moq: nul("string"), price_variation_clause: nul("string"), currency: nul("string"),
      },
    },
    questionnaire: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["q_no", "answer", "value_yes_no", "value_number", "verbatim", "source"],
        properties: { q_no: { type: "integer" }, answer: { type: "string" }, value_yes_no: { type: ["string", "null"], enum: ["yes", "no", "not_applicable", null] }, value_number: nul("number"), verbatim: { type: "string" }, source: srcSchema },
      },
    },
    documents: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["doc", "type", "holder", "cert_no", "standard", "issued_on", "valid_until", "issuer"],
        properties: { doc: { type: "string" }, type: { type: "string", enum: ["iso_certificate", "other"] }, holder: nul("string"), cert_no: nul("string"), standard: nul("string"), issued_on: nul("string"), valid_until: nul("string"), issuer: nul("string") },
      },
    },
    weights: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["rfx_line_no", "weight_kg", "verbatim"], properties: { rfx_line_no: { type: "integer" }, weight_kg: { type: "number" }, verbatim: { type: "string" } } },
    },
    unresolved: { type: "array", items: { type: "string" } },
  },
};

export async function extractMessage(args: {
  rfxRef: string;
  lines: RfxLine[];
  questions: Question[];
  vendorName: string;
  docs: LoadedDoc[];
  context?: string; // e.g. the clarification request this message replies to
  onStage?: (s: string) => void;
}): Promise<{ extraction: Extraction; usage: Usage; model: string; provider: string; checks: VerificationResult[] }> {
  const intro = `Buyer's RFx ${args.rfxRef}. Supplier: ${args.vendorName}.
RFx lines (the buyer's catalog to map against):
${catalogText(args.lines)}

Buyer's questionnaire:
${args.questions.map((q) => `Q${q.q_no}. ${q.text}`).join("\n")}
${args.context ? `\nThis message is a REPLY to the buyer's clarification request below. Extract only what the reply states (new prices, confirmations, weights, freight, questionnaire answers). Do not repeat facts the reply does not mention.\n--- Clarification request ---\n${args.context}\n---` : ""}

The supplier's message and attachments follow. Document names are given in === DOCUMENT headers; for binary attachments (PDF, image) the document name is listed here: ${args.docs.filter((d) => d.kind === "pdf" || d.kind === "image").map((d) => `"${d.name}"`).join(", ") || "none"}.`;
  const parts: Part[] = [{ type: "text", text: intro }];
  for (const d of args.docs) {
    if (d.kind === "pdf" || d.kind === "image") parts.push({ type: "text", text: `=== DOCUMENT: "${d.name}" (${d.kind}) follows ===` });
    if (d.part) parts.push(d.part);
  }
  args.onStage?.("read");
  const r = await generateJSON<Extraction>({ system: SYSTEM, parts, schema: EXTRACTION_SCHEMA, schemaName: "quotation_extraction" });
  const extraction = sanitize(r.data, args.lines);
  args.onStage?.("verify");
  // independent second read for anything taken from a photo / scan
  const checks = await verifyVisualReads(extraction, args.docs, args.lines);
  for (const it of extraction.items) {
    const g = groundingCheck(it, args.docs);
    if (g) checks.push(g);
  }
  return { extraction, usage: r.usage, model: r.model, provider: r.provider, checks };
}

function sanitize(e: Extraction, lines: RfxLine[]): Extraction {
  const valid = new Set(lines.map((l) => l.line_no));
  e.items = (e.items || []).map((it) => ({ ...it, rfx_line_no: it.rfx_line_no && valid.has(it.rfx_line_no) ? it.rfx_line_no : null }));
  e.discounts ||= []; e.questionnaire ||= []; e.documents ||= []; e.weights ||= []; e.unresolved ||= [];
  return e;
}

// ------------------------------------------------------------------ verification (grounding + double read)
export type VerificationResult = { rfx_line_no: number; doc: string; method: "grounding" | "second_read"; ok: boolean; detail: string; second_value?: number | null; unavailable?: boolean };

export function groundingCheck(item: ExtractedItem, docs: LoadedDoc[]): VerificationResult | null {
  if (item.rfx_line_no == null || item.price_value == null) return null;
  const doc = docs.find((d) => d.name === item.source?.doc) || null;
  if (!doc || doc.text == null) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[,₹]/g, "").replace(/rs\.?/g, "").replace(/\s+/g, " ");
  const hay = norm(doc.text);
  const nums = new Set((hay.match(/\d+(?:\.\d+)?/g) || []).map((n) => Number(n)));
  const priceFound = [...nums].some((n) => Math.abs(n - item.price_value!) < 1e-6);
  const verb = norm(item.verbatim || "");
  const verbFound = verb.length > 3 && hay.includes(verb);
  return {
    rfx_line_no: item.rfx_line_no,
    doc: doc.name,
    method: "grounding",
    ok: priceFound,
    detail: priceFound ? (verbFound ? "Price and quoted text found in source" : "Price found in source text") : "Price NOT found in the source document text",
  };
}

async function verifyVisualReads(e: Extraction, docs: LoadedDoc[], lines: RfxLine[]): Promise<VerificationResult[]> {
  const out: VerificationResult[] = [];
  for (const d of docs) {
    if (d.kind !== "image" || !d.part) continue;
    const items = e.items.filter((it) => it.source?.doc === d.name && it.rfx_line_no != null && it.status === "quoted");
    if (!items.length) continue;
    try {
      const r = await generateJSON<{ reads: { vendor_ref: string; description: string; value_text: string; value: number | null; confidence: string }[] }>({
        system: "You verify transcriptions of photographed price lists. Read the image independently and carefully. Do not assume any value; read what is printed or handwritten.",
        parts: [
          d.part,
          {
            type: "text",
            text: `For each row below, read the price shown in the image for that row. Follow the table grid lines carefully (the photo may be angled). If a printed value is struck through and a handwritten value is added, give the handwritten value.\n${items.map((it) => `- row "${it.vendor_ref}" : ${it.vendor_description}`).join("\n")}`,
          },
        ],
        schemaName: "second_read",
        schema: {
          type: "object", additionalProperties: false, required: ["reads"],
          properties: { reads: { type: "array", items: { type: "object", additionalProperties: false, required: ["vendor_ref", "description", "value_text", "value", "confidence"], properties: { vendor_ref: { type: "string" }, description: { type: "string" }, value_text: { type: "string" }, value: { type: ["number", "null"] }, confidence: { type: "string", enum: ["high", "medium", "low"] } } } } },
        },
      });
      for (const it of items) {
        const rd = r.data.reads.find((x) => x.vendor_ref === it.vendor_ref) || r.data.reads.find((x) => x.description === it.vendor_description);
        const v = rd?.value ?? null;
        const agree = v != null && it.price_value != null && Math.abs(v - it.price_value) < 0.011;
        out.push({
          rfx_line_no: it.rfx_line_no!,
          doc: d.name,
          method: "second_read",
          ok: agree && rd?.confidence !== "low",
          second_value: v,
          detail: v == null ? "Second independent read could not read this value" : agree ? `Second independent read agrees (${rd!.value_text})` : `Second independent read saw ${rd!.value_text}, first read ${it.price_value}`,
        });
      }
    } catch (err) {
      out.push(...items.map((it) => ({ rfx_line_no: it.rfx_line_no!, doc: d.name, method: "second_read" as const, ok: false, unavailable: true, detail: `Second independent read unavailable (${String((err as { status?: number }).status || "error")}); single read only` })));
    }
  }
  void lines;
  return out;
}
