// ---------------------------------------------------------------- RFx (buyer side)
export type LineSpec = {
  type: "RSC" | "MAILER" | "PARTITION" | "PAD" | "SLEEVE" | string;
  ply: number;
  board_build_gsm?: string;
  board_gsm: number;
  bf?: number;
  print?: string;
  L_mm?: number; W_mm?: number; H_mm?: number;
  blank_mm?: [number, number];
  sheet_mm?: [number, number];
  board_area_m2?: number;
  cells?: number;
  for_line?: number;
  flute?: string;
};
export type RfxLine = { line_no: number; code: string; description: string; uom: string; annual_qty: number; spec: LineSpec };
export type Question = { q_no: number; text: string; type: string; knockout: boolean; weight: number; rule: string | null };
export type Assumptions = {
  freight_inr_per_kg_default: number;
  gst_rate: number;
  import_duty_rate: number;
  import_clearing_rate: number;
  kraft_board_floor_inr_per_kg: number;
};
export type Rfx = {
  id: string; ref: string; title: string; category: string; currency: string; status: string;
  buyer: Record<string, string>; terms: Record<string, string>;
  /** mode: how questionnaire answers are used (absent on older events = "both") */
  pass_rule: { min_score: number; knockouts_must_be_verified_yes: boolean; max_score: number; mode?: QuestionnaireMode };
  assumptions: Assumptions; issued_on: string; due_on: string;
};
export type Vendor = {
  id: string; name: string; short: string; city: string; state: string; country: string;
  pan: string | null; gstin: string | null; tax_id: string | null; contact: string; email: string;
  kyb?: import("./kyb").KybRecord | null;
};
export type Attachment = { name: string; path: string; mime: string; size: number };
export type Message = {
  id: string; rfx_id: string; vendor_id: string; direction: "in" | "out"; kind: string;
  from_addr: string; to_addr: string; subject: string; body: string; sent_at: string;
  attachments: Attachment[]; status: string; meta: Record<string, unknown>;
};

// ---------------------------------------------------------------- extraction (LLM output, raw facts only)
export type SourceRef = { doc: string; locator: string };
export type ExtractedItem = {
  /** Line amount exactly as printed (rate x quantity on the supplier's quote), when the quote shows one. */
  amount?: number | null;
  vendor_ref: string;
  vendor_description: string;
  rfx_line_no: number | null;
  match_reason: string;
  match_confidence: "high" | "medium" | "low";
  status: "quoted" | "not_quoted" | "regret" | "included_free" | "refer_previous";
  price_value: number | null;
  currency: string | null;
  price_per_qty: number | null; // e.g. 100 when "per 100 Nos"
  price_unit: "piece" | "set" | "kg" | "other" | null;
  tax_basis: "ex_tax" | "tax_inclusive" | "unknown";
  delivery_basis: "delivered" | "ex_works" | "cif" | "fob" | "unknown";
  verbatim: string;
  source: SourceRef;
  legibility: "clear" | "unclear" | "corrected" | "not_applicable";
  notes: string | null;
};
export type ExtractedDiscount = {
  kind: "trade" | "volume" | "early_payment" | "other";
  percent: number;
  condition: string | null;
  condition_type: "none" | "award_value_threshold" | "sku_quantity_threshold" | "payment_terms" | "other";
  threshold_value: number | null;
  verbatim: string;
  source: SourceRef;
};
export type Extraction = {
  vendor_identity: {
    name_on_document: string | null; gstin: string | null; tax_id: string | null; address: string | null;
    bank_account_name: string | null; claims: string[];
  };
  items: ExtractedItem[];
  /** Grand total exactly as printed on the quote, when it shows one (never computed by the model). */
  stated_total?: { value: number | null; verbatim: string | null } | null;
  previous_contract_reference: { present: boolean; applies_to: "remaining_lines" | "listed_lines" | "none"; lines: number[]; verbatim: string | null };
  discounts: ExtractedDiscount[];
  freight: { included: boolean | null; rate_value: number | null; rate_unit: "per_kg" | "per_trip" | "percent" | "other" | null; verbatim: string | null };
  tax: { basis: "ex_tax" | "tax_inclusive" | "unknown"; gst_percent: number | null; verbatim: string | null };
  commercial: {
    incoterm: string | null; payment_terms: string | null; payment_days: number | null; advance_percent: number | null;
    validity: string | null; lead_time_days: number | null; moq: string | null; price_variation_clause: string | null;
    currency: string | null;
  };
  questionnaire: { q_no: number; answer: string; value_yes_no: "yes" | "no" | "not_applicable" | null; value_number: number | null; verbatim: string; source: SourceRef }[];
  documents: { doc: string; type: "iso_certificate" | "other"; holder: string | null; cert_no: string | null; standard: string | null; issued_on: string | null; valid_until: string | null; issuer: string | null }[];
  weights: { rfx_line_no: number; weight_kg: number; verbatim: string }[];
  unresolved: string[];
  /** The quote's own arithmetic: its grand total against the sum of its printed line amounts. */
  doc_totals?: { stated: number; sum: number; lines: number; verbatim: string | null } | null;
};

// ---------------------------------------------------------------- normalized comparison
export type Severity = "blocker" | "warning" | "info";
export type Flag = { code: string; severity: Severity; message: string };
export type Step = { label: string; value: string; assumption?: boolean };
export type CellStatus = "quoted" | "not_quoted" | "regret" | "included_free" | "inferred" | "no_response";
export type Cell = {
  vendor_id: string;
  line_no: number;
  status: CellStatus;
  quoted: string | null; // human readable as-quoted
  normalized: number | null; // INR per uom, ex-GST, delivered Chakan, after unconditional discounts
  normalized_before_freight?: number | null;
  conditional: { percent: number; condition: string; condition_type: string; threshold_value: number | null }[];
  steps: Step[];
  confidence: "high" | "medium" | "low";
  reasons: string[];
  flags: Flag[];
  source: (SourceRef & { verbatim: string; message_id: string; legibility?: string }) | null;
  overridden?: { value: number; reason: string; actor: string; at: string } | null;
  weight_kg?: number;
};
/**
 * How an RFQ uses its supplier questionnaire:
 *  none      no questionnaire
 *  info      answers are for information only; nobody qualifies or fails on them
 *  knockout  pass/fail questions decide who qualifies; other answers are for information
 *  scored    a score out of 100 must reach the pass mark; no pass/fail questions
 *  both      pass/fail questions must be met and the score must reach the pass mark
 */
export type QuestionnaireMode = "none" | "info" | "knockout" | "scored" | "both";
export const qMode = (m: QuestionnaireMode | undefined | null): QuestionnaireMode => m || "both";
export const usesKnockouts = (m: QuestionnaireMode) => m === "knockout" || m === "both";
export const usesScore = (m: QuestionnaireMode) => m === "scored" || m === "both";
export type VendorQuestionnaire = {
  mode: QuestionnaireMode;
  submitted: boolean;
  answers: { q_no: number; answer: string; verified: "yes" | "no" | "contradicted" | "unverified" | "partial" | "n/a"; note: string | null; points: number; max: number; source: SourceRef | null }[];
  score: number;
  knockouts_ok: boolean;
  passed: boolean;
  borderline: boolean; // passes on score, only a knockout is partially met
  reasons: string[];
};
export type TrustCheck = { code: string; label: string; status: "pass" | "fail" | "warn" | "info" | "n/a"; severity: Severity | "ok"; detail: string; source: string; simulated: boolean };
export type VendorTrust = { level: "blocked" | "caution" | "clear" | "unknown"; checks: TrustCheck[]; summary: string };
export type VendorSummary = {
  vendor: Vendor;
  responded: boolean;
  messages: string[];
  lines_quoted: number;
  lines_total: number;
  /** quoted items that match no RFQ line (e.g. a quotation for a different RFQ), with a few descriptions as examples */
  unmatched_items?: { count: number; examples: string[] };
  /** reference of another RFQ that this supplier's response cites instead of this one */
  other_rfq?: string;
  terms: Extraction["commercial"] & { freight: string; tax: string; discounts: string[] };
  questionnaire: VendorQuestionnaire;
  trust: VendorTrust;
  kyb: import("./kyb").KybSummary;
  total_normalized_quoted_lines: number;
  documents: Extraction["documents"];
  unresolved: string[];
  /** The quote's own arithmetic: its grand total against the sum of its printed line amounts. */
  doc_totals?: { stated: number; sum: number; lines: number; verbatim: string | null } | null;
};
export type Issue = {
  key: string;
  vendor_id: string | null;
  severity: Severity;
  type: string;
  title: string;
  detail: string;
  lines: number[];
  ask: string | null; // question to ask the vendor, if a clarification would resolve it
  status: string;
};
export type Comparison = {
  rfx: Rfx;
  lines: RfxLine[];
  vendors: VendorSummary[];
  cells: Cell[]; // vendor x line
  issues: Issue[];
  fx: { pair: string; rate: number; as_of: string; source: string }[];
  questions: Question[];
  history: import("./baseline").HistoryRow[];
  baseline: import("./baseline").Baseline[];
  generated_at: string;
};
