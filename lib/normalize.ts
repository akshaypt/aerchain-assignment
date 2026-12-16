import { kybSummary } from "./kyb";
import { daysBetween, fmtDate, todayIST } from "./dates";
import { computeBaseline, specKey, type HistoryRow } from "./baseline";
import { conditionMet, describeCondition, ruleScore } from "./scoring";
import { qMode, usesKnockouts, usesScore } from "./types";
/**
 * Deterministic normalization: raw extracted facts -> one comparable number per vendor x line,
 * with every step recorded. No LLM calls here. Same inputs always give the same outputs.
 * Basis: INR per piece/set, ex-GST, delivered Chakan, after unconditional discounts.
 */
import type {
  Assumptions, Cell, Comparison, Extraction, ExtractedItem, Flag, Issue, Message, Question, Rfx, RfxLine, Step,
  TrustCheck, Vendor, VendorQuestionnaire, VendorSummary, VendorTrust,
} from "./types";
import type { VerificationResult } from "./extract";

/** 1,2,3,5,7,8 -> "1-3, 5, 7-8" */
export function ranges(ns: number[]): string {
  const a = [...new Set(ns)].sort((x, y) => x - y);
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`);
    i = j;
  }
  return out.join(", ");
}

export const fmtINR = (n: number, d = 2) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

// ------------------------------------------------------------------ weight from spec
export function specWeight(l: RfxLine): { kg: number; how: string } {
  const s = l.spec;
  const gsm = s.board_gsm;
  let area = 0, how = "";
  if (s.type === "RSC" && s.L_mm && s.W_mm && s.H_mm) {
    const a = 2 * (s.L_mm + s.W_mm) + 40, b = s.H_mm + s.W_mm;
    area = (a * b) / 1e6;
    how = `RSC blank ${a}×${b} mm = ${area.toFixed(3)} m²`;
  } else if (s.blank_mm) {
    area = (s.blank_mm[0] * s.blank_mm[1]) / 1e6;
    how = `die-cut blank ${s.blank_mm[0]}×${s.blank_mm[1]} mm = ${area.toFixed(3)} m²`;
  } else if (s.board_area_m2) {
    area = s.board_area_m2;
    how = `partition board area ${area} m²`;
  } else if (s.sheet_mm) {
    area = (s.sheet_mm[0] * s.sheet_mm[1]) / 1e6;
    how = `sheet ${s.sheet_mm[0]}×${s.sheet_mm[1]} mm = ${area.toFixed(3)} m²`;
  } else if (s.type === "SLEEVE" && s.L_mm && s.W_mm && s.H_mm) {
    const a = 2 * (s.L_mm + s.W_mm) + 40;
    area = (a * s.H_mm) / 1e6;
    how = `sleeve blank ${a}×${s.H_mm} mm = ${area.toFixed(3)} m²`;
  }
  const kg = (area * gsm) / 1000;
  return { kg: Math.round(kg * 10000) / 10000, how: `${how} × ${gsm} gsm board` };
}

// ------------------------------------------------------------------ merge a vendor's extractions over time
export type StoredExtraction = { id: string; message_id: string; created_at: string; result: Extraction & { checks?: VerificationResult[] } };
export type MergedItem = ExtractedItem & { message_id: string; superseded?: { value: number | null; verbatim: string; message_id: string }[] };
export type Merged = {
  items: Map<number, MergedItem>;
  extra: Extraction;
  checks: Map<number, VerificationResult[]>;
  unresolved: { text: string; message_id: string }[];
  messageIds: string[];
  /** quoted items the reader could not place on any RFQ line */
  unmatched: string[];
};

export function mergeExtractions(list: { msg: Message; ex: StoredExtraction }[]): Merged {
  const sorted = [...list].sort((a, b) => +new Date(a.msg.sent_at) - +new Date(b.msg.sent_at));
  const items = new Map<number, MergedItem>();
  const checks = new Map<number, VerificationResult[]>();
  const extra: Extraction = {
    vendor_identity: { name_on_document: null, gstin: null, tax_id: null, address: null, bank_account_name: null, claims: [] },
    items: [],
    previous_contract_reference: { present: false, applies_to: "none", lines: [], verbatim: null },
    discounts: [],
    freight: { included: null, rate_value: null, rate_unit: null, verbatim: null },
    tax: { basis: "unknown", gst_percent: null, verbatim: null },
    commercial: { incoterm: null, payment_terms: null, payment_days: null, advance_percent: null, validity: null, lead_time_days: null, moq: null, price_variation_clause: null, currency: null },
    questionnaire: [], documents: [], weights: [], unresolved: [],
  };
  const unresolved: Merged["unresolved"] = [];
  const unmatched = new Map<string, string>();
  for (const { msg, ex } of sorted) {
    const e = ex.result;
    for (const it of e.items || []) {
      if (it.rfx_line_no == null) {
        if (it.status === "quoted") { const d = (it.vendor_description || it.verbatim || "").replace(/\s+/g, " ").trim(); if (d) unmatched.set(d.toLowerCase(), d); }
        continue;
      }
      const prev = items.get(it.rfx_line_no);
      // a reply that only confirms without a price should not wipe a price
      if (prev && it.status !== "quoted" && prev.status === "quoted" && it.status !== "regret") continue;
      const superseded = prev ? [...(prev.superseded || []), { value: prev.price_value, verbatim: prev.verbatim, message_id: prev.message_id }] : undefined;
      items.set(it.rfx_line_no, { ...it, message_id: msg.id, superseded });
      checks.delete(it.rfx_line_no);
    }
    for (const c of e.checks || []) checks.set(c.rfx_line_no, [...(checks.get(c.rfx_line_no) || []), c]);
    const vi = e.vendor_identity || ({} as Extraction["vendor_identity"]);
    for (const k of ["name_on_document", "gstin", "tax_id", "address", "bank_account_name"] as const) if (vi[k]) extra.vendor_identity[k] = vi[k];
    extra.vendor_identity.claims.push(...(vi.claims || []));
    if (e.previous_contract_reference?.present) extra.previous_contract_reference = e.previous_contract_reference;
    if (e.stated_total?.value != null) extra.stated_total = e.stated_total;
    for (const d of e.discounts || []) if (!extra.discounts.some((x) => x.kind === d.kind && x.percent === d.percent)) extra.discounts.push(d);
    else extra.discounts = extra.discounts.map((x) => (x.kind === d.kind && x.percent === d.percent ? d : x));
    if (e.freight) {
      if (e.freight.included !== null) extra.freight.included = e.freight.included;
      if (e.freight.rate_value !== null) { extra.freight.rate_value = e.freight.rate_value; extra.freight.rate_unit = e.freight.rate_unit; }
      if (e.freight.verbatim) extra.freight.verbatim = extra.freight.verbatim && e.freight.rate_value !== null ? `${extra.freight.verbatim} / ${e.freight.verbatim}` : e.freight.verbatim;
    }
    if (e.tax && e.tax.basis !== "unknown") extra.tax = e.tax;
    for (const [k, v] of Object.entries(e.commercial || {})) if (v !== null && v !== undefined) (extra.commercial as Record<string, unknown>)[k] = v;
    for (const q of e.questionnaire || []) {
      extra.questionnaire = extra.questionnaire.filter((x) => x.q_no !== q.q_no);
      extra.questionnaire.push(q);
    }
    for (const d of e.documents || []) if (!extra.documents.some((x) => x.cert_no && x.cert_no === d.cert_no)) extra.documents.push(d);
    for (const w of e.weights || []) {
      extra.weights = extra.weights.filter((x) => x.rfx_line_no !== w.rfx_line_no);
      extra.weights.push(w);
    }
    for (const u of e.unresolved || []) unresolved.push({ text: u, message_id: msg.id });
  }
  return { items, extra, checks, unresolved, messageIds: sorted.map((s) => s.msg.id), unmatched: [...unmatched.values()] };
}

// ------------------------------------------------------------------ inputs
export type Inputs = {
  rfx: Rfx;
  lines: RfxLine[];
  questions: Question[];
  vendors: Vendor[];
  messages: Message[];
  extractions: StoredExtraction[];
  overrides: { vendor_id: string; line_no: number | null; field: string; value: unknown; reason: string; actor: string; created_at: string }[];
  issueState: { issue_key: string; status: string; note: string | null }[];
  registry: Record<string, Record<string, unknown>>;
  internal: Record<string, { data: Record<string, unknown> | null; bank_account_name: string | null }>;
  history: HistoryRow[]; // contract prices for this event's item codes only
  fx: { pair: string; rate: number; as_of: string; source: string }[];
  today: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

// ------------------------------------------------------------------ main
export function buildComparison(inp: Inputs): Comparison {
  const A: Assumptions = inp.rfx.assumptions;
  const ovr = (vendor_id: string, field: string) => inp.overrides.filter((o) => o.vendor_id === vendor_id && o.field === field).at(-1);
  const fxOverride = inp.overrides.filter((o) => o.field === "fx_usd_inr").at(-1);
  const usd = inp.fx.find((f) => f.pair === "USD/INR");
  const usdRate = fxOverride ? Number(fxOverride.value) : usd?.rate || 0;

  const cells: Cell[] = [];
  const summaries: VendorSummary[] = [];
  const mergedByVendor = new Map<string, Merged>();

  for (const v of inp.vendors) {
    const msgs = inp.messages.filter((m) => m.vendor_id === v.id && m.direction === "in");
    const pairs = msgs
      .map((m) => ({ msg: m, ex: inp.extractions.filter((e) => e.message_id === m.id).sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at)).at(-1)! }))
      .filter((p) => p.ex);
    const merged = mergeExtractions(pairs);
    mergedByVendor.set(v.id, merged);
    const responded = pairs.length > 0;
    const E = merged.extra;
    const freightOverride = ovr(v.id, "freight_inr_per_kg");

    // grounding reliability per document: if most prices from a doc cannot be found in its text layer, the text layer is unreliable
    const groundByDoc = new Map<string, { ok: number; n: number }>();
    for (const cs of merged.checks.values()) for (const c of cs) if (c.method === "grounding") {
      const g = groundByDoc.get(c.doc) || { ok: 0, n: 0 };
      g.n++; if (c.ok) g.ok++;
      groundByDoc.set(c.doc, g);
    }

    // a response that cites another RFQ's reference (and not this one) may be a quote for something else
    const otherRfq = new Map<string, string>();
    for (const m of inp.messages.filter((x) => x.vendor_id === v.id && x.direction === "in")) {
      // the message itself, plus what the reader copied from its attachments (text and notes)
      const read = inp.extractions.filter((x) => x.message_id === m.id).map((x) => JSON.stringify(x.result)).join("\n");
      const refs = [...new Set(`${m.subject || ""}\n${m.body || ""}\n${read}`.match(/\b[A-Z]{2,6}\/RFQ\/[A-Z0-9]+\/\d{4}-\d{2,4}\b/g) || [])];
      const foreign = refs.filter((r) => r !== inp.rfx.ref);
      if (foreign.length) otherRfq.set(m.id, foreign[0]);
    }

    // the reader matches quoted items to RFQ lines; when the quote states a size, code checks it is the line's size
    for (const l of inp.lines) {
      const it0 = merged.items.get(l.line_no);
      if (it0 && it0.status === "quoted" && sizeConflict(it0.vendor_description || it0.verbatim || "", l.spec)) {
        merged.items.delete(l.line_no);
        merged.unmatched.push((it0.vendor_description || it0.verbatim || "").replace(/\s+/g, " ").trim());
      }
    }

    for (const l of inp.lines) {
      const it = merged.items.get(l.line_no);
      const steps: Step[] = [];
      const flags: Flag[] = [];
      const reasons: string[] = [];
      let confidence: Cell["confidence"] = "high";
      const lower = (c: Cell["confidence"]) => {
        if (c === "low" || (c === "medium" && confidence === "high")) confidence = c;
      };
      const w = specWeight(l);
      const vendorWeight = E.weights.find((x) => x.rfx_line_no === l.line_no);
      const cell: Cell = {
        vendor_id: v.id, line_no: l.line_no, status: responded ? "not_quoted" : "no_response", quoted: null, normalized: null,
        conditional: [], steps, confidence: "high", reasons, flags, source: null, weight_kg: vendorWeight?.weight_kg ?? w.kg,
      };

      const prevRef = E.previous_contract_reference;
      // the supplier's own current price for the same item and specification ("rest same as last year")
      const historyRow = inp.history.filter((h) => h.vendor_id === v.id && h.line_code === l.code && (!h.spec_key || h.spec_key === specKey(l))).sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0];
      const coveredByRef = prevRef.present && (prevRef.applies_to === "remaining_lines" || prevRef.lines.includes(l.line_no));

      if (!responded) {
        cells.push({ ...cell });
        continue;
      }
      if ((!it && coveredByRef) || it?.status === "refer_previous") {
        if (historyRow) {
          cell.status = "inferred";
          cell.quoted = `"${prevRef.verbatim || it?.verbatim || "same as last year"}"`;
          steps.push({ label: "Supplier wording", value: `"${prevRef.verbatim || it?.verbatim}"` });
          steps.push({ label: `Resolved from contract ${historyRow.contract_ref} (${historyRow.valid_from} to ${historyRow.valid_to})`, value: `${fmtINR(historyRow.unit_price_inr)} per ${l.uom}, delivered, ex-GST`, assumption: true });
          cell.normalized = historyRow.unit_price_inr;
          lower("medium");
          reasons.push("Price taken from the supplier's current contract (they wrote \"same as last year\"), not stated in this quote");
          flags.push({ code: "INFERRED_HISTORY", severity: "info", message: `Inferred from ${historyRow.contract_ref}; supplier did not state a number` });
          cell.source = { doc: "price history", locator: historyRow.contract_ref, verbatim: prevRef.verbatim || "", message_id: merged.messageIds.at(-1) || "" };
        } else {
          cell.status = "not_quoted";
          lower("low");
          flags.push({ code: "REF_NO_HISTORY", severity: "warning", message: "Supplier referred to previous prices but no contract history exists for this line" });
        }
        finalizeOverride();
        cells.push({ ...cell, confidence });
        continue;
      }
      if (!it) {
        flags.push({ code: "NOT_ADDRESSED", severity: "warning", message: "Line not addressed in the supplier's response" });
        cells.push({ ...cell, confidence: "low" });
        continue;
      }
      cell.source = { doc: it.source?.doc, locator: it.source?.locator, verbatim: it.verbatim, message_id: it.message_id, legibility: it.legibility };
      if (it.match_confidence !== "high") {
        lower(it.match_confidence);
        reasons.push(`Line match ${it.match_confidence}: ${it.match_reason}`);
      }
      if (it.status === "regret" || it.status === "not_quoted") {
        cell.status = it.status;
        cell.quoted = it.status === "regret" ? "Regret" : "Not quoted";
        cells.push({ ...cell, confidence });
        continue;
      }
      if (it.status === "included_free") {
        cell.status = "included_free";
        cell.quoted = "Free*";
        flags.push({ code: "CONDITIONAL_FREE", severity: "warning", message: `Offered free with conditions (${it.notes || it.verbatim}). Not ranked as ₹0; ask for a standalone price.` });
        lower("low");
        cells.push({ ...cell, confidence });
        continue;
      }
      if (it.price_value == null) {
        cell.status = "not_quoted";
        flags.push({ code: "NO_PRICE", severity: "warning", message: "Item mentioned without a readable price" });
        cells.push({ ...cell, confidence: "low" });
        continue;
      }

      // ---------------- quoted: build the conversion chain
      cell.status = "quoted";
      const cur = (it.currency || E.commercial.currency || "INR").toUpperCase();
      const perQty = it.price_per_qty && it.price_per_qty > 0 ? it.price_per_qty : 1;
      const unit = it.price_unit || "piece";
      cell.quoted = `${cur === "INR" ? "₹" : cur + " "}${it.price_value.toLocaleString("en-IN")} ${unit === "kg" ? "/kg" : perQty > 1 ? `/${perQty} ${unit === "set" ? "sets" : "pcs"}` : `/${unit === "set" ? "set" : "pc"}`}`;
      steps.push({ label: "As quoted", value: `${cell.quoted}  ·  "${it.verbatim.slice(0, 120)}"` });
      let p = it.price_value;
      if (perQty > 1) {
        p = p / perQty;
        steps.push({ label: `÷ ${perQty} (quoted per ${perQty})`, value: `${cur === "INR" ? fmtINR(p, 4) : p.toFixed(4)} per ${l.uom}` });
      }
      let kgForFreight = vendorWeight?.weight_kg ?? w.kg;
      if (unit === "kg") {
        if (vendorWeight) {
          p = p * vendorWeight.weight_kg;
          steps.push({ label: `× ${vendorWeight.weight_kg} kg per ${l.uom} (supplier-stated weight)`, value: `${fmtINR(p, 4)}` });
        } else {
          p = p * w.kg;
          steps.push({ label: `× ${w.kg} kg per ${l.uom} (ESTIMATED from spec: ${w.how})`, value: `${fmtINR(p, 4)}`, assumption: true });
          lower("medium");
          reasons.push("Per-kg price converted with an estimated box weight (±5%)");
          flags.push({ code: "WEIGHT_ESTIMATED", severity: "warning", message: "Per-kg price converted using weight estimated from the spec; supplier's actual board weight may differ" });
        }
      } else if (unit === "other") {
        lower("low");
        flags.push({ code: "UNIT_UNKNOWN", severity: "warning", message: "Unit of the quoted price is unclear" });
      }
      kgForFreight = vendorWeight?.weight_kg ?? w.kg;
      // A price in a currency with no exchange rate cannot be compared: it must not turn into a rupee figure.
      const notComparable = (code: string, message: string) => {
        lower("low");
        flags.push({ code, severity: "blocker", message });
        steps.push({ label: `${message}: not comparable until an exchange rate is set or the supplier quotes in INR`, value: "Not comparable" });
        cell.normalized = null;
        finalizeOverride();
        cells.push({ ...cell, confidence });
      };
      if (cur === "USD" && !usdRate) { notComparable("NO_FX", "No USD/INR rate configured"); continue; }
      if (cur !== "INR" && cur !== "USD") { notComparable("FX_MISSING", `Quoted in ${cur}; no ${cur}/INR rate is set`); continue; }
      if (cur === "USD") {
        {
          p = p * usdRate;
          steps.push({ label: `× ${usdRate} INR/USD (${fxOverride ? "buyer override" : `${usd?.source}, ${usd?.as_of}`})`, value: fmtINR(p, 4), assumption: true });
          reasons.push("Converted from USD");
        }
      }
      const taxBasis = it.tax_basis !== "unknown" ? it.tax_basis : E.tax.basis;
      if (taxBasis === "tax_inclusive") {
        const g = E.tax.gst_percent ? E.tax.gst_percent / 100 : A.gst_rate;
        p = p / (1 + g);
        steps.push({ label: `÷ ${(1 + g).toFixed(2)} (quoted GST-inclusive @ ${Math.round(g * 100)}%)`, value: fmtINR(p, 4), assumption: !E.tax.gst_percent });
      } else if (taxBasis === "unknown" && cur === "INR") {
        lower("medium");
        reasons.push("GST basis not stated; assumed exclusive");
        flags.push({ code: "TAX_BASIS_UNKNOWN", severity: "warning", message: "Supplier did not say whether GST is included; treated as ex-GST" });
        steps.push({ label: "GST basis not stated: assumed ex-GST", value: fmtINR(p, 4), assumption: true });
      }
      for (const d of E.discounts) {
        if (d.condition_type === "none") {
          p = p * (1 - d.percent / 100);
          steps.push({ label: `− ${d.percent}% ${d.kind} discount ("${d.verbatim.slice(0, 80)}")`, value: fmtINR(p, 4) });
        } else {
          cell.conditional.push({ percent: d.percent, condition: d.condition || d.verbatim, condition_type: d.condition_type, threshold_value: d.threshold_value });
        }
      }
      const delivery = it.delivery_basis !== "unknown" ? it.delivery_basis : /cif/i.test(E.commercial.incoterm || "") ? "cif" : E.freight.included === false ? "ex_works" : "delivered";
      cell.normalized_before_freight = r2(p);
      if (delivery === "cif" || delivery === "fob") {
        const add = A.import_duty_rate + A.import_clearing_rate;
        p = p * (1 + add);
        steps.push({ label: `+ ${(A.import_duty_rate * 100).toFixed(0)}% customs duty + ${(A.import_clearing_rate * 100).toFixed(0)}% clearing & inland haulage (${delivery.toUpperCase()} → Chakan)`, value: fmtINR(p, 4), assumption: true });
        lower("medium");
        reasons.push("Landed cost uses import duty & clearing assumptions");
      } else if (delivery === "ex_works" || E.freight.included === false) {
        const rate = freightOverride ? Number(freightOverride.value) : E.freight.rate_value && E.freight.rate_unit === "per_kg" ? E.freight.rate_value : null;
        if (rate !== null) {
          p = p + rate * kgForFreight;
          steps.push({ label: `+ freight ₹${rate}/kg × ${kgForFreight} kg (${freightOverride ? "buyer override" : "supplier-stated"})`, value: fmtINR(p, 4) });
        } else {
          p = p + A.freight_inr_per_kg_default * kgForFreight;
          steps.push({ label: `+ freight ESTIMATED ₹${A.freight_inr_per_kg_default}/kg × ${kgForFreight} kg (lane assumption)`, value: fmtINR(p, 4), assumption: true });
          lower("medium");
          reasons.push("Freight not stated; estimated from lane rate");
          flags.push({ code: "FREIGHT_ESTIMATED", severity: "warning", message: `"Freight extra" with no rate: estimated at ₹${A.freight_inr_per_kg_default}/kg` });
        }
      }
      cell.normalized = r2(p);
      steps.push({ label: "Normalized: ex-GST, delivered Chakan", value: `${fmtINR(cell.normalized)} per ${l.uom}` });

      // ---------------- reading quality
      if (it.legibility === "unclear") {
        lower("low");
        reasons.push("Value is hard to read in the source");
        flags.push({ code: "UNCLEAR_READ", severity: "warning", message: `Hard to read in ${it.source?.doc}: ${it.notes || "best reading shown"}` });
      } else if (it.legibility === "corrected") {
        lower("medium");
        reasons.push("Printed value corrected by hand");
        flags.push({ code: "HAND_CORRECTED", severity: "info", message: it.notes || "Handwritten correction used" });
      }
      // a price read once from a scan or picture, with no text layer to confirm it and no second read, is not verified
      const lineChecks = merged.checks.get(l.line_no) || [];
      const fromDoc = lineChecks.filter((c) => c.doc === it.source?.doc);
      const g0 = groundByDoc.get(it.source?.doc || "");
      const textUnreliable = !!g0 && g0.ok / g0.n < 0.5;
      if (it.price_value != null && (fromDoc.length === 0 || (textUnreliable && !fromDoc.some((c) => c.method === "second_read"))) && it.source?.doc !== "email body"
        && !/\.(xlsx|xlsm|docx)$/i.test(it.source?.doc || "")) {
        lower("medium");
        reasons.push("Read once from a scanned page or picture; not independently checked");
      }
      for (const c of lineChecks) {
        if (c.method === "second_read" && !c.ok && (c.unavailable || /unavailable|failed/i.test(c.detail))) {
          lower("medium");
          reasons.push("Read from a photo once; independent second read not available");
        } else if (c.method === "second_read" && !c.ok) {
          lower("low");
          flags.push({ code: "SECOND_READ_DISAGREES", severity: "warning", message: c.detail });
        }
        if (c.method === "grounding" && !c.ok) {
          const g = groundByDoc.get(c.doc);
          if (g && g.ok / g.n >= 0.5) {
            lower("low");
            flags.push({ code: "NOT_GROUNDED", severity: "warning", message: `${c.detail} (${c.doc})` });
          }
        }
        if (c.ok) reasons.push(c.detail);
      }
      if (it.superseded?.length) {
        const s = it.superseded.at(-1)!;
        flags.push({ code: "UPDATED_BY_REPLY", severity: "info", message: `Updated by clarification reply (was ${s.value ?? "n/a"})` });
      }
      if (otherRfq.has(it.message_id)) {
        lower("low");
        flags.push({ code: "OTHER_RFQ", severity: "warning", message: `The response cites ${otherRfq.get(it.message_id)}, not this RFQ (${inp.rfx.ref})` });
        reasons.push(`From a response that cites ${otherRfq.get(it.message_id)}, not ${inp.rfx.ref}: set aside until the supplier confirms it applies`);
      }
      finalizeOverride();
      cells.push({ ...cell, confidence });

      function finalizeOverride() {
        const o = inp.overrides.filter((x) => x.vendor_id === v.id && x.line_no === l.line_no && x.field === "normalized").at(-1);
        if (o) {
          cell.overridden = { value: Number(o.value), reason: o.reason, actor: o.actor, at: o.created_at };
          steps.push({ label: `Manual override by ${o.actor}: ${o.reason}`, value: fmtINR(Number(o.value)) });
          cell.normalized = Number(o.value);
          if (cell.status !== "quoted" && cell.status !== "inferred") cell.status = "quoted";
          confidence = "high";
          reasons.push("Buyer-verified override");
          flags.push({ code: "OVERRIDDEN", severity: "info", message: `Overridden by ${o.actor}: ${o.reason}` });
        }
      }
    }

    // The quote's own arithmetic. When a grand total disagrees with the line amounts, the unit price prevails
    // (the usual tender rule) and the buyer is told, because a wrong total can hide a wrong rate.
    const amounts = [...merged.items.values()].filter((x) => x.status === "quoted" && x.amount != null);
    const stated = E.stated_total?.value;
    const doc_totals = stated != null && amounts.length >= 2 ? { stated, sum: Math.round(amounts.reduce((t, x) => t + x.amount!, 0) * 100) / 100, lines: amounts.length, verbatim: E.stated_total?.verbatim ?? null } : null;

    summaries.push({
      vendor: v, responded, messages: merged.messageIds, doc_totals,
      lines_quoted: 0, lines_total: inp.lines.length,
      terms: {
        ...E.commercial,
        freight: E.freight.included === true ? "Included" : E.freight.included === false ? (E.freight.rate_value ? `Extra: ₹${E.freight.rate_value}/kg` : "Extra, rate not stated") : /cif/i.test(E.commercial.incoterm || "") ? "CIF port; duty & haulage extra" : "Not stated",
        tax: E.tax.basis === "tax_inclusive" ? `GST inclusive${E.tax.gst_percent ? ` @${E.tax.gst_percent}%` : ""}` : E.tax.basis === "ex_tax" ? "Ex-GST" : "Not stated",
        discounts: E.discounts.map((d) => `${d.percent}% ${d.kind}${d.condition_type !== "none" ? ` if ${d.condition}` : " (unconditional)"}`),
      },
      questionnaire: { mode: qMode(inp.rfx.pass_rule.mode), submitted: false, answers: [], score: 0, knockouts_ok: false, passed: !usesKnockouts(qMode(inp.rfx.pass_rule.mode)) && !usesScore(qMode(inp.rfx.pass_rule.mode)), borderline: false, reasons: [] },
      trust: { level: "unknown", checks: [], summary: "" },
      kyb: kybSummary(v, inp.registry[v.id]),
      total_normalized_quoted_lines: 0,
      documents: E.documents,
      unresolved: merged.unresolved.map((u) => u.text),
      other_rfq: [...otherRfq.values()][0],
      unmatched_items: merged.unmatched.length ? { count: merged.unmatched.length, examples: merged.unmatched.slice(0, 3).map((x) => (x.length > 70 ? `${x.slice(0, 69).trimEnd()}…` : x)) } : undefined,
    });
  }

  // ---------------- cross-vendor checks (outliers, below material cost)
  for (const l of inp.lines) {
    const row = cells.filter((c) => c.line_no === l.line_no && c.normalized != null && c.status === "quoted");
    for (const c of row) {
      const others = row.filter((o) => o.vendor_id !== c.vendor_id).map((o) => o.normalized!).sort((a, b) => a - b);
      if (others.length >= 2) {
        const med = others[Math.floor(others.length / 2)];
        const ratio = c.normalized! / med;
        if (ratio < 0.7 || ratio > 1.45) {
          c.flags.push({ code: "OUTLIER", severity: "warning", message: `${Math.round(Math.abs(1 - ratio) * 100)}% ${ratio < 1 ? "below" : "above"} the median of other quotes (${fmtINR(med)}). Check unit or basis.` });
          if (c.confidence === "high") c.confidence = "medium";
        }
      }
      const floor = (c.weight_kg || specWeight(l).kg) * A.kraft_board_floor_inr_per_kg;
      if (c.normalized! < floor) {
        c.flags.push({ code: "BELOW_MATERIAL_COST", severity: "warning", message: `Below estimated board cost alone (~${fmtINR(floor)} at ₹${A.kraft_board_floor_inr_per_kg}/kg). Possible error or quality risk.` });
      }
    }
  }

  // ---------------- row mix-ups: two adjacent prices that look swapped
  // A supplier usually sits at a steady level against the other bidders. If two neighbouring lines move in opposite
  // directions from that level and swapping them restores it, the prices were probably read from the wrong rows.
  const peerMedian = (vid: string, n: number) => {
    const o = cells.filter((c) => c.line_no === n && c.vendor_id !== vid && c.normalized != null && c.status === "quoted").map((c) => c.normalized!).sort((a, b) => a - b);
    return o.length >= 2 ? o[Math.floor(o.length / 2)] : null;
  };
  for (const v of inp.vendors) {
    const mine = cells.filter((c) => c.vendor_id === v.id && c.normalized != null && c.status === "quoted").sort((a, b) => a.line_no - b.line_no);
    const idx = mine.map((c) => { const m = peerMedian(v.id, c.line_no); return m ? c.normalized! / m : null; });
    const known = idx.filter((x): x is number => x != null).sort((a, b) => a - b);
    if (known.length < 4) continue;
    const level = known[Math.floor(known.length / 2)];
    const T = 0.1;
    for (let i = 0; i + 1 < mine.length; i++) {
      const a = mine[i], b = mine[i + 1];
      if (b.line_no !== a.line_no + 1 || idx[i] == null || idx[i + 1] == null) continue;
      const da = idx[i]! / level - 1, db = idx[i + 1]! / level - 1;
      const ma = peerMedian(v.id, a.line_no)!, mb = peerMedian(v.id, b.line_no)!;
      const sa = b.normalized! / ma / level - 1, sb = a.normalized! / mb / level - 1;
      if (Math.abs(da) > T && Math.abs(db) > T && Math.sign(da) !== Math.sign(db) && Math.abs(sa) < T / 2 && Math.abs(sb) < T / 2) {
        for (const [c, other] of [[a, b], [b, a]] as const) {
          c.flags.push({ code: "ROWS_SWAPPED", severity: "warning", message: `Lines ${a.line_no} and ${b.line_no} look swapped: each is out of step with this supplier's other prices, and swapping them fits. Check line ${c.line_no} against line ${other.line_no} in the source.` });
          c.confidence = "low";
          c.reasons.push("Possibly read from the wrong row");
        }
      }
    }
  }

  // ---------------- per-vendor rollups
  for (const s of summaries) {
    const vc = cells.filter((c) => c.vendor_id === s.vendor.id);
    s.lines_quoted = vc.filter((c) => c.normalized != null).length;
    s.total_normalized_quoted_lines = r2(vc.reduce((a, c) => a + (c.normalized != null ? c.normalized * (inp.lines.find((l) => l.line_no === c.line_no)!.annual_qty) : 0), 0));
    const merged = mergedByVendor.get(s.vendor.id)!;
    s.questionnaire = scoreQuestionnaire(inp, s.vendor, merged);
    s.trust = vendorTrust(inp, s.vendor, merged, vc);
  }

  const issues = buildIssues(inp, summaries, cells);
  return { rfx: inp.rfx, lines: inp.lines, vendors: summaries, cells, issues, fx: inp.fx.map((f) => (f.pair === "USD/INR" && fxOverride ? { ...f, rate: usdRate, source: "Buyer override" } : f)), questions: inp.questions, history: inp.history, baseline: computeBaseline(inp.lines, inp.history), generated_at: new Date().toISOString() };
}

// ------------------------------------------------------------------ questionnaire
const normName = (s: string | null | undefined) => (s || "").toLowerCase().replace(/private|pvt\.?|limited|ltd\.?|co\.,?|company|[.,]/g, "").replace(/\s+/g, " ").trim();

/**
 * A quoted item's size conflicts with the RFQ line when the item states L x W (x H) that does not fit the line's size.
 * Units: mm by default, cm or inches when stated; unitless sizes under 100 are taken as inches (common on rate cards).
 * Order does not matter; tolerance is 8 mm or 4%. No stated size means no conflict (the reader's match stands).
 */
export function sizeConflict(text: string, spec: { L_mm?: number | null; W_mm?: number | null; H_mm?: number | null }): boolean {
  const want = [spec.L_mm, spec.W_mm, spec.H_mm].filter((x): x is number => typeof x === "number" && x > 0);
  if (want.length < 2) return false;
  const m = text.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?\s*(mm|cm|in(?:ch(?:es)?)?|"|”|'')?/i);
  if (!m) return false;
  let got = [m[1], m[2], m[3]].filter(Boolean).map(Number);
  const unit = (m[4] || "").toLowerCase();
  const f = unit === "cm" ? 10 : /^in|["”]|''/.test(unit) ? 25.4 : unit === "mm" ? 1 : Math.max(...got) < 100 ? 25.4 : 1;
  got = got.map((x) => x * f);
  if (got.length !== want.length) return got.length > want.length ? false : true;
  const a = [...got].sort((x, y) => x - y), b = [...want].sort((x, y) => x - y);
  return a.some((x, i) => Math.abs(x - b[i]) > Math.max(8, b[i] * 0.04));
}

/** Short quote of a supplier's answer, and the subject of a question ("ISO 9001 certificate"), for reasons a buyer reads. */
const clip = (t: string, n = 110) => { const x = t.replace(/\s+/g, " ").trim(); if (x.length <= n) return x; const cut = x.slice(0, n); return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), n - 20)).replace(/[,;:]$/, "")}…`; };
function topic(text: string): string {
  if (/iso\s*9001/i.test(text)) return "(ISO 9001 certificate)";
  if (/\bgst\b/i.test(text)) return "(GST registration)";
  if (/bct|ect|burst|lab/i.test(text)) return "(in-house testing lab)";
  const t = text.replace(/^(do|does|are|is|have|has)\s+(you|your)\s+/i, "").replace(/[?.].*$/, "").trim();
  return `(${clip(t, 40)})`;
}

function scoreQuestionnaire(inp: Inputs, v: Vendor, m: Merged): VendorQuestionnaire {
  const E = m.extra;
  const reg = (inp.registry[v.id] || {}) as { gst?: { status?: string } };
  const answers: VendorQuestionnaire["answers"] = [];
  const submitted = E.questionnaire.length >= Math.ceil(inp.questions.length / 2);
  let score = 0, knock = true;
  const reasons: string[] = [];
  const partialKnockouts: string[] = [];
  const knockoutFails: string[] = [];
  for (const q of inp.questions) {
    const a = E.questionnaire.find((x) => x.q_no === q.q_no);
    let verified: VendorQuestionnaire["answers"][number]["verified"] = "unverified";
    let note: string | null = null;
    let pts = 0;
    if (!a) {
      verified = "no";
      note = "Not answered";
      if (q.knockout) { knock = false; knockoutFails.push(`Q${q.q_no} ${topic(q.text)} not answered`); }
    } else if (q.type.startsWith("yes_no")) {
      const yes = a.value_yes_no === "yes" || /^yes/i.test(a.answer);
      const na = a.value_yes_no === "not_applicable";
      if (q.q_no === 1 || /iso/i.test(q.text)) {
        const cert = E.documents.find((d) => d.type === "iso_certificate");
        if (yes && cert) {
          const holderOk = normName(cert.holder) === normName(v.name) || normName(cert.holder).includes(normName(v.short));
          const valid = cert.valid_until && cert.valid_until >= inp.today;
          if (valid && holderOk) { verified = "yes"; note = `Certificate ${cert.cert_no} valid until ${cert.valid_until}`; }
          else { verified = "contradicted"; note = !valid ? `Answer says yes but attached certificate EXPIRED on ${cert.valid_until}` : `Certificate holder "${cert.holder}" does not match vendor`; }
        } else if (yes) { verified = "unverified"; note = "Claimed but no certificate attached"; }
        else { verified = "no"; note = a.answer?.trim() && !/^no\b/i.test(a.answer.trim()) ? `No valid certificate confirmed: "${clip(a.answer)}"` : "Answered no"; }
      } else if (/gst/i.test(q.text)) {
        const st = reg.gst?.status;
        if (v.country !== "IN") { verified = yes ? "n/a" : "no"; note = "Overseas: Indian GST not applicable; foreign tax registration declared"; }
        else if (yes && st === "Active") { verified = "yes"; note = "GST registration active (registry, simulated)"; }
        else if (yes && st) { verified = "contradicted"; note = `Answer says yes but GST registry shows ${st}`; }
        else verified = yes ? "unverified" : "no";
      } else if (/either way/i.test(q.rule || "")) {
        verified = "unverified";
        note = "Disclosed";
      } else {
        const partial = !yes && !na && a.value_yes_no !== "no" && a.answer.trim().length > 0;
        verified = na ? "n/a" : yes ? "unverified" : partial ? "partial" : "no";
        note = yes ? "Self-declared" : partial ? `Partially meets the requirement: "${a.answer}"` : null;
      }
      const passes = verified === "yes" || verified === "n/a" || (verified === "unverified" && yes && !(q.q_no === 1));
      if (q.knockout && verified === "partial") partialKnockouts.push(`Q${q.q_no}: ${a.answer}`);
      if (q.knockout && !passes) {
        knock = false;
        if (verified !== "contradicted" && verified !== "partial") knockoutFails.push(`Q${q.q_no} ${topic(q.text)} not met; ${a.answer?.trim() ? `the supplier answered "${clip(a.answer)}"` : "not answered"}`);
      }
      pts = q.weight ? (yes || na || /either way/i.test(q.rule || "") ? q.weight : 0) : 0;
    } else if (q.type === "number" && q.knockout) {
      // a number knockout passes or fails against the buyer's condition, e.g. at least 30
      const need = describeCondition(q.rule);
      const met = conditionMet(q.rule, a.value_number);
      if (met === true) { verified = "unverified"; note = `Self-declared ${a.value_number}; meets the condition (${need})`; }
      else if (met === false) { verified = "no"; note = `Answered ${a.value_number}; must be ${need}`; knock = false; knockoutFails.push(`Q${q.q_no} knockout not met: must be ${need}, answered ${a.value_number}`); }
      else { verified = "no"; note = a.value_number == null ? "No number given" : "No pass condition set"; knock = false; knockoutFails.push(`Q${q.q_no} knockout: ${note.toLowerCase()}`); }
    } else if (q.type === "number") {
      pts = ruleScore(q.rule, a.value_number, q.weight);
      verified = "unverified"; note = "Self-declared";
    } else {
      pts = a.answer && a.answer.trim() ? q.weight : 0;
      verified = "unverified"; note = "Self-declared";
    }
    score += pts;
    answers.push({ q_no: q.q_no, answer: a?.answer || "Not answered", verified, note, points: pts, max: q.weight, source: a?.source || null });
  }
  const mode = qMode(inp.rfx.pass_rule.mode);
  // Information only (or no questionnaire): answers are recorded and checked, and contradictions still raise risk
  // findings, but nobody qualifies or fails on the questionnaire.
  if (!usesKnockouts(mode) && !usesScore(mode)) return { mode, submitted, answers, score, knockouts_ok: true, passed: true, borderline: false, reasons: [] };
  const useK = usesKnockouts(mode), useS = usesScore(mode);
  const min = inp.rfx.pass_rule.min_score;
  const knockOk = !useK || knock, scoreOk = !useS || score >= min;
  // When nothing was submitted, that is the only reason: the knockout and score failures follow from it.
  if (!submitted) reasons.push("Questionnaire not submitted");
  else {
    if (useK) {
      if (partialKnockouts.length) reasons.push(`Knockout question only partly met (${partialKnockouts.join("; ")})`);
      for (const a of answers.filter((x) => x.verified === "contradicted" && inp.questions.find((q) => q.q_no === x.q_no)?.knockout)) reasons.push(`Q${a.q_no} contradicted: ${a.note}`);
      reasons.push(...knockoutFails);
      if (!knock && !partialKnockouts.length && !knockoutFails.length && !answers.some((x) => x.verified === "contradicted")) {
        const failed = inp.questions.filter((q) => q.knockout && !answers.find((x) => x.q_no === q.q_no && (x.verified === "yes" || x.verified === "n/a" || x.verified === "unverified")));
        reasons.push(failed.length ? failed.map((q) => `Q${q.q_no} ${topic(q.text)} not met`).join("; ") : "A knockout question was not met");
      }
    }
    if (useS && score < min) reasons.push(`Score ${score} below pass mark ${min}`);
  }
  const passed = submitted && knockOk && scoreOk;
  const borderline = !passed && submitted && scoreOk && useK && partialKnockouts.length > 0 && !answers.some((x) => x.verified === "contradicted");
  return { mode, submitted, answers, score, knockouts_ok: knock, passed, borderline, reasons };
}

// ------------------------------------------------------------------ vendor trust
export function gstinValid(g: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let s = 0;
  for (let i = 0; i < 14; i++) {
    const v = chars.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    s += Math.floor(v / 36) + (v % 36);
  }
  return chars[(36 - (s % 36)) % 36] === g[14];
}
export const STATE_CODES: Record<string, string> = { "27": "Maharashtra", "29": "Karnataka", "33": "Tamil Nadu", "24": "Gujarat", "07": "Delhi", "09": "Uttar Pradesh", "36": "Telangana", "19": "West Bengal" };

function monthsBetween(a: string, b: string) {
  const d1 = new Date(a), d2 = new Date(b);
  return (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
}

function vendorTrust(inp: Inputs, v: Vendor, m: Merged, vc: Cell[]): VendorTrust {
  const checks: TrustCheck[] = [];
  const E = m.extra;
  const reg = (inp.registry[v.id] || {}) as {
    gst?: { gstin: string; legal_name: string; status: string; cancelled_on?: string; cancellation_reason?: string; registered_on: string; returns_filed_last_12m: number };
    mca?: { cin: string; status: string; incorporated_on: string; paid_up_capital_inr: number; director_disqualified: boolean };
    udyam?: { udyam_no: string; category: string };
    litigation?: { case_no: string; court: string; parties: string; nature: string; status: string; matched_on: string }[];
    debarment?: { list: string; detail: string }[];
    note?: string;
  };
  const docGstin = E.vendor_identity.gstin?.replace(/\s/g, "").toUpperCase() || null;
  const gstin = docGstin || v.gstin;
  if (v.country !== "IN") {
    checks.push({ code: "OVERSEAS", label: "Indian registries", status: "n/a", severity: "info", detail: reg.note || "Overseas supplier: verify through home-country registry or a D&B report", source: "Rule", simulated: false });
  } else if (gstin) {
    const ok = gstinValid(gstin);
    checks.push({ code: "GSTIN_CHECKSUM", label: "GSTIN format & checksum", status: ok ? "pass" : "fail", severity: ok ? "ok" : "warning", detail: ok ? `${gstin} is well-formed (checksum valid)` : `${gstin} fails the GSTIN checksum: possible typo or misread`, source: "Computed", simulated: false });
    if (v.pan) {
      const panOk = gstin.slice(2, 12) === v.pan;
      checks.push({ code: "PAN_MATCH", label: "PAN inside GSTIN", status: panOk ? "pass" : "fail", severity: panOk ? "ok" : "warning", detail: panOk ? `Embedded PAN ${v.pan} matches vendor master` : `Embedded PAN ${gstin.slice(2, 12)} differs from vendor master ${v.pan}`, source: "Computed", simulated: false });
    }
    const st = STATE_CODES[gstin.slice(0, 2)];
    if (st) checks.push({ code: "STATE_CODE", label: "GSTIN state vs address", status: st === v.state ? "pass" : "warn", severity: st === v.state ? "ok" : "warning", detail: `State code ${gstin.slice(0, 2)} = ${st}; address in ${v.state}`, source: "Computed", simulated: false });
    if (docGstin && v.gstin && docGstin !== v.gstin) checks.push({ code: "GSTIN_MISMATCH", label: "GSTIN on quote vs vendor master", status: "fail", severity: "warning", detail: `Quote shows ${docGstin}, master has ${v.gstin}`, source: "Computed", simulated: false });
  } else {
    checks.push({ code: "GSTIN_MISSING", label: "GSTIN", status: "warn", severity: "info", detail: "No GSTIN on the response; using vendor master", source: "Computed", simulated: false });
  }
  if (reg.gst) {
    const active = reg.gst.status === "Active";
    checks.push({
      code: "GST_STATUS", label: "GST registration status", status: active ? "pass" : "fail", severity: active ? "ok" : "blocker",
      detail: active ? `Active since ${reg.gst.registered_on}; ${reg.gst.returns_filed_last_12m}/12 returns filed` : `${reg.gst.status} on ${reg.gst.cancelled_on}: ${reg.gst.cancellation_reason}. Input tax credit would be at risk.`,
      source: "GST portal (simulated)", simulated: true,
    });
    if (active && reg.gst.returns_filed_last_12m < 10) checks.push({ code: "GST_FILING", label: "GST filing regularity", status: "warn", severity: "warning", detail: `Only ${reg.gst.returns_filed_last_12m}/12 returns filed`, source: "GST portal (simulated)", simulated: true });
    const nameOk = normName(reg.gst.legal_name) === normName(v.name) || normName(reg.gst.legal_name).includes(normName(v.short)) || normName(v.name).includes(normName(reg.gst.legal_name));
    checks.push({ code: "LEGAL_NAME", label: "Legal name on GST", status: nameOk ? "pass" : "info", severity: nameOk ? "ok" : "info", detail: nameOk ? reg.gst.legal_name : `Registered to ${reg.gst.legal_name} (trade name may differ, e.g. proprietorship)`, source: "GST portal (simulated)", simulated: true });
  }
  if (reg.mca) {
    const age = monthsBetween(reg.mca.incorporated_on, inp.today);
    checks.push({ code: "MCA_STATUS", label: "Company status (MCA)", status: reg.mca.status === "Active" ? "pass" : "fail", severity: reg.mca.status === "Active" ? "ok" : "blocker", detail: `${reg.mca.status}; CIN ${reg.mca.cin}; paid-up ₹${reg.mca.paid_up_capital_inr.toLocaleString("en-IN")}`, source: "MCA21 (simulated)", simulated: true });
    if (age < 12) checks.push({ code: "NEW_COMPANY", label: "Company age", status: "warn", severity: "warning", detail: `Incorporated ${reg.mca.incorporated_on} (${age} months ago)`, source: "MCA21 (simulated)", simulated: true });
    const inc = Number(reg.mca.incorporated_on.slice(0, 4));
    for (const c of E.vendor_identity.claims) {
      const y = c.match(/since\s+(\d{4})/i);
      if (y && Number(y[1]) < inc - 1) checks.push({ code: "CLAIM_CONTRADICTION", label: "Claims vs registry", status: "fail", severity: "warning", detail: `Quote claims "${c}" but the company was incorporated in ${reg.mca.incorporated_on}`, source: "Quote vs MCA21 (simulated)", simulated: true });
    }
    for (const d of E.documents) {
      if (d.issued_on && d.issued_on < reg.mca.incorporated_on) checks.push({ code: "CERT_BEFORE_COMPANY", label: "Certificate vs incorporation", status: "fail", severity: "warning", detail: `ISO certificate ${d.cert_no} dated ${d.issued_on}, before the company existed (${reg.mca.incorporated_on})`, source: "Document vs MCA21 (simulated)", simulated: true });
    }
    if (reg.mca.director_disqualified) checks.push({ code: "DIRECTOR_DQ", label: "Director disqualification", status: "fail", severity: "blocker", detail: "A director is disqualified", source: "MCA21 (simulated)", simulated: true });
  }
  if (reg.udyam) checks.push({ code: "UDYAM", label: "MSME (Udyam)", status: "info", severity: "ok", detail: `${reg.udyam.category} enterprise, ${reg.udyam.udyam_no}. MSME payment terms (45 days) apply.`, source: "Udyam (simulated)", simulated: true });
  for (const c of reg.litigation || []) {
    const strong = /cin|gstin|pan/i.test(c.matched_on) && !/name only/i.test(c.matched_on);
    checks.push({
      code: "LITIGATION", label: strong ? "Litigation" : "Possible litigation match", status: strong ? "warn" : "info", severity: strong ? "warning" : "info",
      detail: `${c.nature}. ${c.parties}. ${c.court}, ${c.case_no}: ${c.status}. Matched on ${c.matched_on}.${strong ? "" : " Likely a different entity; not held against the vendor."}`,
      source: "eCourts (simulated)", simulated: true,
    });
  }
  for (const d of reg.debarment || []) checks.push({ code: "DEBARRED", label: "Debarment", status: "fail", severity: "blocker", detail: `${d.list}: ${d.detail}`, source: "Debarment lists (simulated)", simulated: true });
  if (v.country === "IN" && !(reg.litigation || []).length && reg.gst) checks.push({ code: "NO_LITIGATION", label: "Litigation", status: "pass", severity: "ok", detail: "No cases found against CIN/GSTIN", source: "eCourts (simulated)", simulated: true });
  const bank = E.vendor_identity.bank_account_name;
  if (bank) {
    const ok = normName(bank) === normName(v.name) || normName(bank).includes(normName(v.short));
    checks.push({ code: "BANK_NAME", label: "Bank account name", status: ok ? "pass" : "fail", severity: ok ? "ok" : "warning", detail: ok ? `Account in vendor's name (${bank})` : `Account name "${bank}" is not the quoting entity "${v.name}". Classic payment-diversion risk: verify before onboarding.`, source: "Quote document", simulated: false });
  }
  const hist = inp.internal[v.id]?.data as { vendor_since: string; otif_pct: number; quality_rejections_24m: number; pos_last_24m: number } | null;
  if (hist) checks.push({ code: "HISTORY", label: "Our history", status: "pass", severity: "ok", detail: `Supplier since ${hist.vendor_since}; ${hist.pos_last_24m} POs in 24 months; OTIF ${hist.otif_pct}%; ${hist.quality_rejections_24m} quality rejections`, source: "Internal ERP (simulated)", simulated: true });
  else checks.push({ code: "NO_HISTORY", label: "Our history", status: "info", severity: "info", detail: "New supplier: no purchase history with us. Unknown, not negative.", source: "Internal ERP (simulated)", simulated: true });
  const below = vc.filter((c) => c.flags.some((f) => f.code === "BELOW_MATERIAL_COST")).length;
  if (below) checks.push({ code: "PRICE_SANITY", label: "Price sanity", status: "warn", severity: "warning", detail: `${below} line(s) priced below estimated board cost`, source: "Computed", simulated: false });

  const level: VendorTrust["level"] = checks.some((c) => c.severity === "blocker") ? "blocked" : checks.some((c) => c.severity === "warning") ? "caution" : checks.length ? "clear" : "unknown";
  const top = checks.filter((c) => c.severity === "blocker" || c.severity === "warning").map((c) => c.detail);
  const summary = level === "blocked" ? `Do not award without resolution: ${top[0]}` : level === "caution" ? `Proceed with care: ${top.slice(0, 2).join("; ")}` : v.country !== "IN" ? "Overseas supplier: Indian checks not applicable; obtain independent verification." : "No adverse findings.";
  return { level, checks, summary };
}

// ------------------------------------------------------------------ issues (review queue)
function buildIssues(inp: Inputs, vs: VendorSummary[], cells: Cell[]): Issue[] {
  const out: Issue[] = [];
  const st = (key: string) => inp.issueState.find((s) => s.issue_key === key)?.status || "open";
  const add = (i: Omit<Issue, "status" | "key"> & { key?: string }) => {
    const key = i.key || `${i.vendor_id}:${i.type}:${i.lines.join(",")}`;
    out.push({ ...i, key, status: st(key) });
  };
  const L = (n: number) => inp.lines.find((l) => l.line_no === n)!;
  for (const s of vs) {
    const v = s.vendor;
    if (!s.responded) {
      // Waiting for a quote before the deadline is normal, not an issue. It becomes one once the deadline has passed.
      const due = inp.rfx.due_on, today = todayIST();
      if (due && due < today) {
        const days = daysBetween(due, today);
        add({ vendor_id: v.id, severity: "warning", type: "NO_RESPONSE", title: "No quotation by the due date", detail: `Responses were due ${fmtDate(due)} (${days} day${days === 1 ? "" : "s"} ago). Send a reminder, or extend the deadline from the Overview.`, lines: [], ask: "We have not yet received your quotation, which was due on the stated date. Please share it, or let us know if you will not be quoting." });
      }
      continue;
    }
    const vc = cells.filter((c) => c.vendor_id === v.id);
    const by = (code: string) => vc.filter((c) => c.flags.some((f) => f.code === code));
    const unclear = [...by("UNCLEAR_READ"), ...by("SECOND_READ_DISAGREES")].filter((c, i, a) => a.findIndex((x) => x.line_no === c.line_no) === i);
    if (unclear.length) add({ vendor_id: v.id, severity: "warning", type: "UNCLEAR", title: `Price${unclear.length > 1 ? "s" : ""} not clearly legible`, detail: unclear.map((c) => `Line ${c.line_no}: read as ${c.quoted}. ${c.flags.find((f) => f.code === "UNCLEAR_READ" || f.code === "SECOND_READ_DISAGREES")?.message}`).join("\n"), lines: unclear.map((c) => c.line_no), ask: `Please confirm your rate for ${unclear.map((c) => `line ${c.line_no} (${L(c.line_no).description})`).join(", ")}; it is not clearly legible in the copy we received.` });
    const corrected = by("HAND_CORRECTED");
    if (corrected.length) add({ vendor_id: v.id, severity: "info", type: "HAND_CORRECTED", title: "Handwritten correction on rate card", detail: corrected.map((c) => `Line ${c.line_no}: ${c.flags.find((f) => f.code === "HAND_CORRECTED")?.message}`).join("\n"), lines: corrected.map((c) => c.line_no), ask: `Please confirm the handwritten rate for ${corrected.map((c) => `line ${c.line_no}`).join(", ")} is final.` });
    const missing = vc.filter((c) => c.flags.some((f) => f.code === "NOT_ADDRESSED"));
    const dt = s.doc_totals;
    if (dt && Math.abs(dt.stated - dt.sum) > Math.max(1, dt.sum * 0.005)) add({ vendor_id: v.id, severity: "info", type: "TOTALS", title: "Quote's totals do not add up", detail: `The grand total on the quote (${fmtINR(dt.stated)}) differs from the sum of its ${dt.lines} line amounts (${fmtINR(dt.sum)}). The comparison uses the unit prices, which normally prevail; confirm none of them is wrong.`, lines: [], ask: `The grand total in your quotation (${fmtINR(dt.stated)}) does not match the sum of the line amounts (${fmtINR(dt.sum)}). Please confirm your unit rates are correct and send a corrected total.` });
    if (s.other_rfq) add({ vendor_id: v.id, severity: "warning", type: "OTHER_RFQ", title: "Response refers to a different RFQ",
      detail: `The response cites ${s.other_rfq}; this event is ${inp.rfx.ref}. Its prices are set aside (low confidence) until the supplier confirms they are for this RFQ.`,
      lines: [], ask: `Your response refers to ${s.other_rfq}. Please confirm your prices are for our RFQ ${inp.rfx.ref}, or send a quotation against it.` });
    const um = s.unmatched_items;
    if (um) add({ vendor_id: v.id, severity: "warning", type: "UNMATCHED_ITEMS",
      title: s.lines_quoted === 0 ? `None of the ${um.count} quoted item${um.count > 1 ? "s" : ""} match this RFQ` : `${um.count} quoted item${um.count > 1 ? "s" : ""} match no RFQ line`,
      detail: `The quotation prices items that are not on this RFQ, e.g. ${um.examples.map((x) => `"${x}"`).join("; ")}. They may belong to a different RFQ or describe a different specification, so they are not compared.`,
      lines: [], ask: `Your quotation lists items that are not on our RFQ ${inp.rfx.ref} (for example ${um.examples.slice(0, 2).map((x) => `"${x}"`).join(", ")}). Please quote against the line items of ${inp.rfx.ref}.` });
    if (missing.length) add({ vendor_id: v.id, severity: "warning", type: "MISSING_LINES", title: `${missing.length} line${missing.length > 1 ? "s" : ""} not addressed`, detail: `Lines ${ranges(missing.map((c) => c.line_no))} ${um ? "have no matching price: the quoted items describe other products (see the unmatched items)." : "are absent from the response."}`, lines: missing.map((c) => c.line_no), ask: `Your response does not cover ${missing.map((c) => `line ${c.line_no} (${L(c.line_no).description})`).join("; ")}. Please quote or confirm you are not quoting.` });
    const regret = vc.filter((c) => c.status === "regret");
    if (regret.length) add({ vendor_id: v.id, severity: "info", type: "REGRET", title: `${regret.length} line${regret.length > 1 ? "s" : ""} declined`, detail: `Lines ${ranges(regret.map((c) => c.line_no))} were declined by the supplier.`, lines: regret.map((c) => c.line_no), ask: null });
    const est = by("WEIGHT_ESTIMATED");
    if (est.length) add({ vendor_id: v.id, severity: "warning", type: "WEIGHT", title: "Quoted per kg; box weights estimated", detail: `${est.length} lines converted from per-kg prices using box weights estimated from the specification. Actual weights can differ by about 5%.`, lines: est.map((c) => c.line_no), ask: `You quoted per kg. Please share the actual weight per box (kg) for lines ${ranges(est.map((c) => c.line_no))} so we can compare per-box prices.` });
    const fr = by("FREIGHT_ESTIMATED");
    if (fr.length) add({ vendor_id: v.id, severity: "warning", type: "FREIGHT", title: "Freight extra, rate not stated", detail: `Freight estimated at ₹${inp.rfx.assumptions.freight_inr_per_kg_default}/kg on ${fr.length} lines.`, lines: fr.map((c) => c.line_no), ask: "You mentioned freight is extra. Please confirm the freight charge to our Chakan plant (per kg or per trip)." });
    const tax = by("TAX_BASIS_UNKNOWN");
    if (tax.length) add({ vendor_id: v.id, severity: "warning", type: "TAX_BASIS", title: "GST basis not stated", detail: "Prices are treated as excluding GST. If they include GST, they are overstated by 18%.", lines: tax.map((c) => c.line_no), ask: "Please confirm whether your rates are exclusive or inclusive of GST." });
    const inf = by("INFERRED_HISTORY");
    if (inf.length) add({ vendor_id: v.id, severity: "info", type: "INFERRED", title: `${inf.length} prices taken from the supplier's current contract`, detail: `"${inf[0].source?.verbatim || "same as last year"}": resolved to contract prices for lines ${ranges(inf.map((c) => c.line_no))}.`, lines: inf.map((c) => c.line_no), ask: `For lines ${ranges(inf.map((c) => c.line_no))} you referred to last year's rates. Please confirm these are the rates in contract VAL/PKG/RC-2025-014 and that they are delivered prices.` });
    const free = by("CONDITIONAL_FREE");
    if (free.length) add({ vendor_id: v.id, severity: "warning", type: "FREE", title: `Line${free.length > 1 ? "s" : ""} ${free.map((c) => c.line_no).join(", ")} offered free with conditions`, detail: free[0].flags.find((f) => f.code === "CONDITIONAL_FREE")!.message, lines: free.map((c) => c.line_no), ask: `For line ${free.map((c) => c.line_no).join(", ")} you offered the item free with other orders. Please give a standalone price and the free-issue ratio.` });
    const sw = by("ROWS_SWAPPED");
    if (sw.length) add({ vendor_id: v.id, severity: "warning", type: "ROWS_SWAPPED", title: "Two prices may be on the wrong rows", detail: sw.map((c) => `Line ${c.line_no}: ${c.flags.find((f) => f.code === "ROWS_SWAPPED")!.message}`).join("\n"), lines: sw.map((c) => c.line_no), ask: `Please confirm your rates for ${sw.map((c) => `line ${c.line_no} (${L(c.line_no).description})`).join(" and ")}; we want to be sure each rate belongs to the right size.` });
    const out_ = by("OUTLIER");
    if (out_.length) add({ vendor_id: v.id, severity: "warning", type: "OUTLIER", title: `${out_.length} price${out_.length > 1 ? "s" : ""} far from other quotes`, detail: out_.map((c) => `Line ${c.line_no}: ${c.flags.find((f) => f.code === "OUTLIER")!.message}`).join("\n"), lines: out_.map((c) => c.line_no), ask: null });
    const below = by("BELOW_MATERIAL_COST");
    if (below.length) add({ vendor_id: v.id, severity: "warning", type: "BELOW_COST", title: `${below.length} line${below.length > 1 ? "s" : ""} below material cost`, detail: `Lines ${ranges(below.map((c) => c.line_no))} are priced below the estimated board cost.`, lines: below.map((c) => c.line_no), ask: null });
    const lowMatch = vc.filter((c) => c.reasons.some((r) => r.startsWith("Line match low")));
    if (lowMatch.length) add({ vendor_id: v.id, severity: "warning", type: "MATCH", title: "Uncertain line mapping", detail: lowMatch.map((c) => `Line ${c.line_no}: ${c.reasons.find((r) => r.startsWith("Line match"))}`).join("\n"), lines: lowMatch.map((c) => c.line_no), ask: `Please confirm which of our line numbers your items correspond to: ${lowMatch.map((c) => c.line_no).join(", ")}.` });
    const cond = vc.flatMap((c) => c.conditional.map((d) => ({ ...d, line: c.line_no }))).filter((d, i, a) => a.findIndex((x) => x.condition === d.condition) === i);
    for (const d of cond) {
      const ambiguous = d.condition_type === "sku_quantity_threshold";
      add({ key: `${v.id}:COND:${d.condition}`, vendor_id: v.id, severity: ambiguous ? "warning" : "info", type: "CONDITIONAL_DISCOUNT", title: `Conditional ${d.percent}% discount`, detail: `"${d.condition}". ${d.condition_type === "award_value_threshold" ? "Applied in award scenarios only when the awarded value crosses the threshold." : ambiguous ? "Unclear whether the threshold is per order or annual quantity. Not applied to the comparison until confirmed." : "Not applied automatically."}`, lines: [], ask: ambiguous ? `Your ${d.percent}% discount applies "${d.condition}". Is the 50,000-unit threshold per individual order or on the annual contracted quantity per SKU?` : null });
    }
    const q = s.questionnaire;
    if (!q.submitted && q.mode !== "none" && inp.questions.length) {
      const qualifies = usesKnockouts(q.mode) || usesScore(q.mode);
      const iso = inp.questions.some((x) => /iso\s*9001/i.test(x.text));
      add({ vendor_id: v.id, severity: qualifies ? "warning" : "info", type: "QUESTIONNAIRE", title: "Questionnaire not submitted",
        detail: qualifies ? "The supplier cannot qualify until the questionnaire is received." : "The questionnaire is for information only, so this does not affect the award.", lines: [],
        ask: `Please complete the supplier questionnaire (${inp.questions.length} question${inp.questions.length === 1 ? "" : "s"}) sent with the enquiry${iso ? ", with a copy of your ISO 9001 certificate" : ""}.` });
    }
    // a contradicted answer blocks the award only where it decides qualification (a knockout that counts); otherwise it is a risk to review
    for (const a of q.answers.filter((x) => x.verified === "contradicted")) add({ key: `${v.id}:QCONTRA:${a.q_no}`, vendor_id: v.id, severity: usesKnockouts(q.mode) && inp.questions.find((x) => x.q_no === a.q_no)?.knockout ? "blocker" : "warning", type: "QUESTIONNAIRE_CONTRADICTION", title: `Questionnaire answer contradicted (Q${a.q_no})`, detail: a.note || "", lines: [], ask: /certificate/i.test(a.note || "") ? "The ISO 9001 certificate you attached has expired. Please share your current valid certificate." : null });
    for (const t of s.trust.checks.filter((c) => c.severity === "blocker" || c.severity === "warning")) add({ key: `${v.id}:TRUST:${t.code}`, vendor_id: v.id, severity: t.severity as Issue["severity"], type: "TRUST", title: t.label, detail: `${t.detail}${t.simulated ? " (simulated source)" : ""}`, lines: [], ask: null });
  }
  const sevRank = { blocker: 0, warning: 1, info: 2 };
  // The reader's own open points, minus those an existing finding for the same supplier already covers.
  const TOPIC: [RegExp, string[]][] = [
    [/total/i, ["TOTALS"]], [/free/i, ["FREE"]], [/current contract|last year|previous/i, ["INFERRED"]], [/blur|legib|unclear|smudge/i, ["UNCLEAR"]],
    [/struck|handwritten|hand-?corrected/i, ["HAND_CORRECTED", "UNCLEAR"]], [/expired|certificate|questionnaire|Q\d/i, ["QUESTIONNAIRE", "QUESTIONNAIRE_CONTRADICTION", "TRUST"]],
    [/bank|GSTIN|GST registr|incorporat/i, ["TRUST"]], [/not quoted|missing|not in the quot|absent/i, ["MISSING_LINES"]], [/regret|declin/i, ["REGRET"]],
    [/per kg|weight/i, ["WEIGHT"]], [/freight/i, ["FREIGHT"]], [/GST basis|GST|tax/i, ["TAX_BASIS"]], [/swap|wrong row/i, ["ROWS_SWAPPED"]],
  ];
  for (const s of vs) {
    const have = new Set(out.filter((i) => i.vendor_id === s.vendor.id).map((i) => i.type));
    const fresh = s.unresolved.filter((u) => !TOPIC.some(([re, types]) => re.test(u) && types.some((t) => have.has(t))));
    if (fresh.length) add({ vendor_id: s.vendor.id, severity: "info", type: "READER_NOTES", title: `${fresh.length} point${fresh.length === 1 ? "" : "s"} to clarify, noted while reading the quote`, detail: fresh.map((u) => `• ${u}`).join("\n"), lines: [], ask: `While reviewing your quotation we noted the following. Please clarify:\n${fresh.map((u) => `- ${u}`).join("\n")}` });
  }
  return out.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
}
