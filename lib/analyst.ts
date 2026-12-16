import { describeCondition } from "./scoring";
import { qtyBasis, qtyLabels } from "./qty";
import path from "path";
import initSqlJs, { Database } from "sql.js";
import ExcelJS from "exceljs";
import { qMode } from "./types";
import type { Comparison } from "./types";
import { buildComparison, fmtINR, type Inputs } from "./normalize";
import { runScenario, type ScenarioParams } from "./scenario";
import { runAgent, type AgentEvent, type ChatTurn, type ToolDef } from "./llm";
import { db, publicUrl } from "./db";
import { awardable, qualificationOf, sensitivity } from "./sensitivity";

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function sqlLib() {
  return (SQL ??= await initSqlJs({ locateFile: (f) => path.join(process.cwd(), "node_modules/sql.js/dist", f) }));
}

export async function buildSqlDb(cmp: Comparison): Promise<Database> {
  const S = await sqlLib();
  const d = new S.Database();
  const name = (id: string) => cmp.vendors.find((v) => v.vendor.id === id)!.vendor.short;
  d.run(`create table lines(line_no int, code text, description text, item_type text, ply int, L_mm int, W_mm int, H_mm int, uom text, annual_qty real);
    create table vendors(vendor_id text, vendor text, legal_name text, country text, responded int, lines_priced int, qualification text, qualification_reason text, awardable int, trust_level text, trust_summary text, kyb_status text, kyb_detail text, questionnaire_passed int, questionnaire_borderline int, questionnaire_score real, questionnaire_notes text, incoterm text, payment_terms text, payment_days real, advance_percent real, lead_time_days real, freight text, gst_basis text, validity text, price_variation_clause text, discounts text);
    create table quotes(vendor_id text, vendor text, line_no int, status text, quoted_as text, unit_price_inr real, confidence text, flags text, annual_value_inr real);
    create table questionnaire_answers(vendor_id text, vendor text, q_no int, question text, knockout int, pass_condition text, answer text, verification text, note text, points real, max_points real);
    create table scenario_awards(line_no int, item text, supplier text, unit_price_inr real, value_inr real, current_price_inr real, vs_current_pct real, price_basis text, confidence text, next_best_supplier text, next_best_gap_pct real, note text);
    create table vendor_totals(vendor_id text, vendor text, qualification text, awardable int, lines_priced int, lines_missing text, value_priced real, common_lines int, value_common_lines real, value_gap_filled real, gap_fill_note text, high_conf_lines int, medium_conf_lines int, low_conf_lines int);
    create table trust_checks(vendor_id text, vendor text, check_name text, status text, severity text, detail text, source text, simulated int);
    create table issues(vendor_id text, vendor text, severity text, type text, title text, detail text, lines text, status text);
    create table current_prices(line_no int, item_code text, status text, current_price_inr real, contracts text);
    create table contract_prices(vendor_id text, vendor text, line_no int, item_code text, unit_price_inr real, annual_qty int, contract_ref text, valid_from text, valid_to text);`);
  const ins = (t: string, rows: unknown[][]) => {
    if (!rows.length) return;
    const st = d.prepare(`insert into ${t} values (${rows[0].map(() => "?").join(",")})`);
    for (const r of rows) st.run(r as (string | number | null)[]);
    st.free();
  };
  ins("lines", cmp.lines.map((l) => [l.line_no, l.code, l.description, l.spec.type, l.spec.ply, l.spec.L_mm ?? null, l.spec.W_mm ?? null, l.spec.H_mm ?? null, l.uom, l.annual_qty]));
  ins("vendors", cmp.vendors.map((v) => [v.vendor.id, v.vendor.short, v.vendor.name, v.vendor.country, v.responded ? 1 : 0, v.lines_quoted, qualificationOf(v).status, qualificationOf(v).reason, awardable(v) ? 1 : 0, v.trust.level, v.trust.summary, v.kyb.status, v.kyb.detail, v.questionnaire.passed ? 1 : 0, v.questionnaire.borderline ? 1 : 0, v.questionnaire.score, v.questionnaire.reasons.join("; "), v.terms.incoterm, v.terms.payment_terms, v.terms.payment_days, v.terms.advance_percent, v.terms.lead_time_days, v.terms.freight, v.terms.tax, v.terms.validity, v.terms.price_variation_clause, v.terms.discounts.join("; ")]));
  ins("quotes", cmp.cells.map((c) => {
    const l = cmp.lines.find((x) => x.line_no === c.line_no)!;
    return [c.vendor_id, name(c.vendor_id), c.line_no, c.status, c.quoted, c.normalized, c.confidence, c.flags.map((f) => `${f.code}: ${f.message}`).join(" | "), c.normalized != null ? Math.round(c.normalized * l.annual_qty) : null];
  }));
  const qOf = (n: number) => cmp.questions.find((q) => q.q_no === n);
  for (const v of cmp.vendors) ins("questionnaire_answers", v.questionnaire.answers.map((a) => [v.vendor.id, v.vendor.short, a.q_no, qOf(a.q_no)?.text ?? "", qOf(a.q_no)?.knockout ? 1 : 0, qOf(a.q_no)?.knockout ? (qOf(a.q_no)?.type === "number" ? `must be ${describeCondition(qOf(a.q_no)?.rule) ?? "(no condition set)"}` : "must be met") : null, a.answer, a.verified, a.note, a.points, a.max]));

  // Like-for-like totals. Suppliers price different sets of lines, so a plain sum is not comparable:
  // value_common_lines uses only the lines every responding supplier priced; value_gap_filled fills each missing
  // line with the median of the other suppliers' prices for it (a "plug", as in bid levelling).
  const resp = cmp.vendors.filter((v) => v.responded);
  const priced = (vid: string, n: number) => cmp.cells.find((c) => c.vendor_id === vid && c.line_no === n)?.normalized ?? null;
  const common = cmp.lines.filter((l) => resp.every((v) => priced(v.vendor.id, l.line_no) != null));
  const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
  ins("vendor_totals", resp.map((v) => {
    const mine = cmp.cells.filter((c) => c.vendor_id === v.vendor.id);
    const missing = cmp.lines.filter((l) => priced(v.vendor.id, l.line_no) == null);
    const val = (ls: typeof cmp.lines) => ls.reduce((t, l) => t + (priced(v.vendor.id, l.line_no) ?? 0) * l.annual_qty, 0);
    const plug = missing.reduce((t, l) => t + (median(resp.filter((o) => o.vendor.id !== v.vendor.id).map((o) => priced(o.vendor.id, l.line_no)).filter((x): x is number => x != null)) ?? 0) * l.annual_qty, 0);
    const why = (n: number) => { const c = mine.find((x) => x.line_no === n); return c ? ({ regret: "declined", included_free: "free with conditions", not_quoted: "not quoted", no_response: "no response" } as Record<string, string>)[c.status] || c.status : "not quoted"; };
    return [v.vendor.id, v.vendor.short, qualificationOf(v).status, awardable(v) ? 1 : 0, v.lines_quoted, missing.map((l) => `L${l.line_no} (${why(l.line_no)})`).join(", "), Math.round(val(cmp.lines)), common.length, Math.round(val(common)), Math.round(val(cmp.lines) + plug),
      missing.length ? `${missing.length} missing line(s) filled with the median of other suppliers' prices` : "all lines priced",
      mine.filter((c) => c.normalized != null && c.confidence === "high").length, mine.filter((c) => c.normalized != null && c.confidence === "medium").length, mine.filter((c) => c.normalized != null && c.confidence === "low").length];
  }));
  for (const v of cmp.vendors) ins("trust_checks", v.trust.checks.map((c) => [v.vendor.id, v.vendor.short, c.label, c.status, c.severity, c.detail, c.source, c.simulated ? 1 : 0]));
  ins("issues", cmp.issues.map((i) => [i.vendor_id, i.vendor_id ? name(i.vendor_id) : null, i.severity, i.type, i.title, i.detail, i.lines.join(","), i.status]));
  const lineOf = (code: string) => cmp.lines.find((l) => l.code === code)?.line_no ?? null;
  ins("current_prices", cmp.baseline.map((b) => [b.line_no, cmp.lines.find((l) => l.line_no === b.line_no)?.code ?? "", b.status, b.price, b.contracts.map((c) => `${name(c.vendor_id)} ${c.price} x ${c.qty} (${c.contract_ref}, ${c.valid_from} to ${c.valid_to})`).join("; ")]));
  ins("contract_prices", cmp.history.map((h) => [h.vendor_id, name(h.vendor_id), lineOf(h.line_code), h.line_code, h.unit_price_inr, h.annual_qty_awarded, h.contract_ref, h.valid_from, h.valid_to]));
  return d;
}

function runSql(d: Database, sql: string, limit = 200) {
  const s = sql.trim().replace(/;+\s*$/, "");
  if (!/^(select|with)\b/i.test(s) || /;\s*\S/.test(s)) throw new Error("Only a single read-only SELECT query is allowed");
  const res = d.exec(s);
  if (!res.length) return { columns: [], rows: [] as unknown[][], truncated: false };
  const r = res[0];
  return { columns: r.columns, rows: r.values.slice(0, limit), truncated: r.values.length > limit };
}

const SCHEMA_DOC = `Tables (SQLite):
- lines(line_no, code, description, item_type [RSC|MAILER|PARTITION|PAD|SLEEVE], ply, L_mm, W_mm, H_mm, uom, annual_qty)
- scenario_awards(line_no, item, supplier, unit_price_inr, value_inr, current_price_inr, vs_current_pct, price_basis, confidence, next_best_supplier, next_best_gap_pct, note)  -- the line awards of the MOST RECENT run_award_scenario call (empty until one runs); use it for per-line questions about that award (which lines go up vs current prices, thin margins to the next bid)
- vendor_totals(vendor_id, vendor, qualification, awardable, lines_priced, lines_missing, value_priced, common_lines, value_common_lines, value_gap_filled, gap_fill_note, high_conf_lines, medium_conf_lines, low_conf_lines)  -- USE THIS for "cheapest overall / total by supplier": suppliers priced different lines, so compare value_common_lines (same lines for everyone) or value_gap_filled (missing lines filled with the median of other bids), never value_priced alone
- vendors(vendor_id, vendor [short name], legal_name, country, responded, lines_priced, qualification [qualified|conditional|not qualified, under the RFQ's published rules], qualification_reason, awardable [1 = can win lines under the RFQ's rules: qualified or conditional, not high risk], trust_level [clear|caution|blocked|unknown], trust_summary, kyb_status [verified|pending|blocked: supplier onboarding; pending means the award is conditional and no PO can be issued until KYB completes], kyb_detail, questionnaire_passed 0/1, questionnaire_borderline 0/1, questionnaire_score (of 100), questionnaire_notes, incoterm, payment_terms, payment_days, advance_percent, lead_time_days, freight, gst_basis, validity, price_variation_clause, discounts)
- quotes(vendor_id, vendor, line_no, status [quoted|inferred|regret|not_quoted|included_free|no_response], quoted_as [as the vendor wrote it], unit_price_inr [NORMALIZED: INR per piece/set, ex-GST, delivered Chakan, unconditional discounts applied; NULL if not comparable], confidence [high|medium|low], flags, annual_value_inr)
- questionnaire_answers(vendor_id, vendor, q_no, question, knockout [1 = pass/fail knockout question], pass_condition [for knockouts: what passes, e.g. "must be at least 30"], answer, verification [yes|no|contradicted|unverified|partial|n/a], note, points, max_points)
- trust_checks(vendor_id, vendor, check_name, status, severity [ok|info|warning|blocker], detail, source, simulated)
- issues(vendor_id, vendor, severity, type, title, detail, lines, status [open|asked|resolved|dismissed])
- current_prices(line_no, item_code, status [matched|spec_changed|none], current_price_inr, contracts)  -- BASELINE: what we pay today for the same item and specification, whichever supplier holds it, volume-weighted across current contracts. Use this for "vs current prices" comparisons; never call it last year's price.
- contract_prices(vendor_id, vendor, line_no, item_code, unit_price_inr, annual_qty, contract_ref, valid_from, valid_to)  -- the individual current contracts behind the baseline (use for incumbent questions, e.g. how a supplier's new quote compares with its own contract)`;

export function analystSystem(cmp: Comparison) {
  const n = cmp.lines.length;
  const v = cmp.vendors.map((x) => {
    const q = qualificationOf(x);
    return `${x.vendor.short} (id ${x.vendor.id}, ${x.vendor.country === "IN" ? x.vendor.city : x.vendor.state}; ${x.responded ? `${x.lines_quoted}/${n} priced` : "no response"}; ${q.status}${q.reason ? ` (${q.reason})` : ""}; risk ${x.trust.level}; KYB ${x.kyb.status}${awardable(x) ? "" : "; CANNOT win lines under the RFQ's rules"})`;
  }).join("\n");
  const ql = qtyLabels(qtyBasis(cmp.rfx.terms));
  return `You are the procurement analyst inside Aerchain's sourcing workspace. The buyer is Priya Kulkarni (category manager, packaging) at Vardhan Appliances; her approver is Rajesh Menon (VP Procurement). You answer questions about RFx ${cmp.rfx.ref}: "${cmp.rfx.title}". Today is ${new Date().toISOString().slice(0, 10)}.

Suppliers:
${v}

Data available through tools:
${SCHEMA_DOC}
Quantity basis for this event: ${ql.basis}. lines.annual_qty holds the RFQ quantity on that basis; call values "${ql.value.toLowerCase()}" rather than annual unless the basis is annual.

How you work:
- NEVER do arithmetic in your head or invent numbers (including percentages and differences: use the *_pct fields the tools return, or query_data to compute). Every number you state must come from a tool result in this conversation.
- Only attribute a reason to a flag or caveat if a tool result states that reason. Do not describe patterns unless a tool result shows them.
- Use query_data for lookups and aggregations, run_award_scenario for any award, split or what-if, explain_price for how a single price was derived.
- This RFQ's questionnaire: ${{ none: "there is no supplier questionnaire, so there is no qualification step", info: "answers are for information only; they do not decide who qualifies (do not exclude anyone on them, but do mention contradicted answers as risks)", knockout: "pass/fail questions decide who qualifies; there is no score or pass mark", scored: `answers are scored; a supplier needs ${cmp.rfx.pass_rule.min_score} of ${cmp.rfx.pass_rule.max_score} points; there are no pass/fail questions`, both: `pass/fail questions must be met and the score must reach ${cmp.rfx.pass_rule.min_score} of ${cmp.rfx.pass_rule.max_score}` }[qMode(cmp.rfx.pass_rule.mode)]}.
- The RFQ's published rules decide who can be awarded: a supplier must clear the questionnaire (where it decides qualification) (a partly met knockout makes it conditionally qualified, which is allowed but flagged), and high-risk suppliers are out. run_award_scenario applies these rules by default. A supplier that did not qualify can only appear in a reference scenario that shows what the rules cost (require_questionnaire_pass false); say so plainly and never recommend awarding to it.
- "Cheapest overall" or totals by supplier: suppliers priced different lines, so use vendor_totals (value_common_lines, or value_gap_filled with its note), never a plain sum of what each priced. Charts and tables of totals by supplier must use the same lines for everyone or say which lines are missing.
- When a question has an ambiguous term ("cleared the questionnaire", "cheapest", "risky", "best"), state the interpretation you used in one line, and if a reasonable alternative changes the answer, run it too and show both.
- Always surface what a buyer must know before acting: suppliers excluded and why, awarded lines that rest on low-confidence or assumed prices, conditional discounts, trust flags, KYB pending, prices that are not firm. Keep this to a short "Watch-outs" list.
- Scenario results include possible_savings_to_confirm (free lines with conditions, discounts not counted, suppliers excluded only on the questionnaire). Mention the largest ones as next steps: each needs the supplier's confirmation, so never add them to the total.
- explain_price returns a sensitivity range: say whether the assumptions could change the price's rank on the line.
- Different payment terms (advance payment vs credit days) have a financing cost. Mention it when it matters. Quantify it only if the buyer asks, with query_data, using the method amount × annual rate × days early ÷ 365 and a rate the buyer gives (if none, say which rate you assumed).
- Award decisions are made by the buyer, not by you. When the buyer settles on an option, run it with run_award_scenario and tell them to choose "Make this the award decision" on that card; it is then recorded with their reason and sent for approval from the Award page. Never claim an award has been decided or recorded.
- Low-confidence prices are set aside by default (min_confidence medium); say so when it changes a winner, and only use min_confidence "low" if the buyer explicitly accepts unconfirmed prices. Scenarios with what_if are hypothetical and cannot be recorded; for them, use what_if_vs_today to say what changes.
- "vs current prices" compares the awarded value with today's contract prices for the same items and specifications at the awarded quantities, on the lines that have a current price; always state that coverage. Never call it last year's price.
- Follow-up questions: earlier answers in the conversation end with a [Context] note listing the tools they ran and their key results. Reuse those scenario settings unless the buyer changes them (e.g. "now cap it at 60%" means the previous scenario plus max_share_pct 60). The system adds those notes; never write a [Context] note in your own answer.
- Prefer make_table for any list longer than 5 rows and make_chart when a comparison is visual. Do not repeat a table's full contents in text; summarise the takeaway.
- Tables are read by buyers: name columns in plain words, translate codes into words with CASE (e.g. trust_level 'blocked' → 'High risk', confidence 'medium' → 'Assumption'), and never show internal ids.
- When a table puts the recommended or eligible supplier next to the lowest bidder (L1), keep every line but do not repeat the supplier: where they match, write "Same" in the L1 columns; where they differ, give L1's supplier, price and the reason it was not chosen (e.g. "Zentrix ₹12.85, high risk: GSTIN cancelled"). Awarding away from L1 needs a recorded reason, so that reason must be on the row.
- Money: INR with Indian grouping; use lakh (L) and crore (Cr) for large totals (1 Cr = 100 L = 10,000,000).
- Be concise and decisive like a senior analyst: lead with the answer in 1-3 sentences, then the evidence, then watch-outs and next steps. Use short markdown headings only when the answer is long. Never start a list item with "+" or "-" as a math sign; write "plus" or "minus".
- If the data cannot answer the question (e.g. future paper prices, a supplier's financial health beyond the checks shown), say exactly what is missing and how to get it.
- Registry, litigation and internal-history data are SIMULATED in this demo; say so if you rely on them.`;
}

export type Artifact =
  | { kind: "table"; title: string; columns: string[]; rows: unknown[][] }
  | { kind: "chart"; title: string; chart_type: "bar" | "stacked_bar" | "line"; x: string; y: string[]; data: Record<string, unknown>[]; y_label?: string }
  | { kind: "file"; title: string; url: string; name: string }
  | { kind: "scenario"; title: string; result: ReturnType<typeof runScenario> }
  | { kind: "price"; title: string; vendor_id: string; line_no: number };

export async function runAnalyst(opts: { rfxId: string; inp: Inputs; cmp: Comparison; history: ChatTurn[]; onEvent: (e: AgentEvent | { type: "artifact"; artifact: Artifact }) => void }) {
  const tools = await analystTools({ rfxId: opts.rfxId, inp: opts.inp, cmp: opts.cmp, emit: (a) => opts.onEvent({ type: "artifact", artifact: a }) });
  return runAgent({ system: analystSystem(opts.cmp), history: opts.history, tools, onEvent: opts.onEvent as (e: AgentEvent) => void, maxSteps: 8, effort: "medium", maxTokensPerCall: 16000, maxToolResultChars: 8000 });
}

/** The analyst's tools. Exported so they can be exercised directly (scripts/analyst-cli.mts) without a model. */
export async function analystTools(opts: { rfxId: string; inp: Inputs; cmp: Comparison; emit: (a: Artifact) => void }): Promise<ToolDef[]> {
  const { cmp, inp, emit } = opts;
  const d = await buildSqlDb(cmp);
  const scenarioSchema = {
    type: "object",
    properties: {
      strategy: { type: "string", enum: ["lowest_per_line", "single_vendor", "best_k_vendors"], description: "lowest_per_line = split each line to the cheapest eligible vendor; best_k_vendors = optimal split using at most k vendors; single_vendor = award everything to one vendor (vendor_id, or the cheapest full-coverage vendor if omitted)" },
      k: { type: "integer" },
      vendor_id: { type: "string" },
      require_questionnaire_pass: { type: "boolean", description: "Default true: the RFQ's published rules (knockouts met, score at or above the pass mark). Set false ONLY to show what the rules cost; any non-qualified winner makes the result reference-only (cannot be recorded)." },
      accept_borderline_questionnaire: { type: "boolean", description: "Default true: conditionally qualified suppliers (a partly met knockout) may win, flagged as conditional. Set false for strictly qualified suppliers only." },
      exclude_trust_blocked: { type: "boolean", description: "Exclude vendors with a trust blocker (default true)" },
      require_kyb_verified: { type: "boolean", description: "Only vendors whose KYB (onboarding) is complete. Default false: KYB-pending vendors can win, but their award is conditional" },
      exclude_vendors: { type: "array", items: { type: "string" } },
      include_only_vendors: { type: "array", items: { type: "string" } },
      min_confidence: { type: "string", enum: ["low", "medium", "high"], description: "Default medium: low-confidence prices (unclear reads, disagreeing double reads, outliers) are set aside. Use low only if the buyer explicitly accepts them." },
      max_share_pct: { type: "number", description: "No supplier above this % of the awarded value (e.g. 60)" },
      max_lead_time_days: { type: "number", description: "Exclude suppliers quoting a longer lead time" },
      min_payment_days: { type: "number", description: "Exclude suppliers with shorter credit terms or any advance payment" },
      lines: { type: "array", items: { type: "integer" } },
      what_if: {
        type: "object",
        description: "Temporary what-if changes for this scenario only",
        properties: { usd_inr: { type: "number" }, freight_inr_per_kg_default: { type: "number" }, import_duty_rate: { type: "number", description: "fraction, e.g. 0.11" } },
      },
      title: { type: "string", description: "Short title for the scenario card" },
    },
    required: ["strategy", "title"],
  };
  const withWhatIf = (w?: { usd_inr?: number; freight_inr_per_kg_default?: number; import_duty_rate?: number }) => {
    if (!w || !Object.keys(w).length) return cmp;
    const i2: Inputs = { ...inp, rfx: { ...inp.rfx, assumptions: { ...inp.rfx.assumptions, ...(w.freight_inr_per_kg_default != null ? { freight_inr_per_kg_default: w.freight_inr_per_kg_default } : {}), ...(w.import_duty_rate != null ? { import_duty_rate: w.import_duty_rate } : {}) } } };
    if (w.usd_inr) i2.overrides = [...inp.overrides, { vendor_id: "", line_no: null, field: "fx_usd_inr", value: w.usd_inr, reason: "what-if", actor: "analyst", created_at: new Date().toISOString() }];
    return buildComparison(i2);
  };

  const tools: ToolDef[] = [
    {
      name: "query_data",
      description: "Run ONE read-only SQLite SELECT over the comparison data. Returns up to 60 rows; aggregate in SQL rather than fetching raw rows.",
      parameters: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] },
      run: async (i) => runSql(d, String(i.sql), 60),
    },
    {
      name: "run_award_scenario",
      description: "Compute an award scenario deterministically (eligibility rules, per-line winners, totals, vendor split, change vs current contract prices on the same awarded items and quantities, award-dependent rebates, caveats). Also shown to the buyer as a scenario card.",
      parameters: scenarioSchema,
      run: async (i) => {
        const { what_if, title, ...p } = i as ScenarioParams & { what_if?: Record<string, number>; title: string };
        const res = runScenario(withWhatIf(what_if), { ...p, what_if: what_if || null });
        if (what_if && Object.keys(what_if).length) {
          // the same rules at today's assumptions, so the buyer sees exactly what the what-if changes
          const today = runScenario(cmp, p);
          const lines = res.awards.flatMap((a) => { const t = today.awards.find((x) => x.line_no === a.line_no); return t && t.vendor !== a.vendor ? [{ line_no: a.line_no, today: t.vendor, what_if: a.vendor }] : []; });
          res.what_if_changes = { total_today: today.total_value, total_what_if: res.total_value, change_pct: Math.round(((res.total_value - today.total_value) / today.total_value) * 1000) / 10, lines };
        }
        emit({ kind: "scenario", title: title || "Scenario", result: res });
        // keep the line awards queryable, so tables and per-line answers come from the engine, not the model
        d.run("delete from scenario_awards");
        const st = d.prepare("insert into scenario_awards values (?,?,?,?,?,?,?,?,?,?,?,?)");
        for (const a of res.awards) {
          const b = cmp.baseline.find((x) => x.line_no === a.line_no);
          const cur = b?.status === "matched" ? b.price : null;
          st.run([a.line_no, a.description, a.vendor, a.unit_price, a.value, cur, cur ? Math.round(((a.unit_price - cur) / cur) * 1000) / 10 : null, a.basis ?? null, a.confidence, a.runner_up?.vendor ?? null, a.runner_up?.gap_pct ?? null, a.caveats.filter((c) => /rebate|cap|set aside|Awarded to/i.test(c)).join(" ") || null]);
        }
        st.free();
        return {
          rules_applied: res.rules, hypothetical: res.hypothetical ? `HYPOTHETICAL (${res.hypothetical}): for exploration only, it cannot be recorded as the award decision` : null,
          reference_only: res.reference_only ? `REFERENCE ONLY: ${res.reference_only}. Cannot be recorded as the award; the buyer can ask the supplier to fix the gap.` : null,
          what_if_vs_today: res.what_if_changes ?? null,
          possible_savings_to_confirm: res.opportunities,
          total_value_inr: res.total_value, total_fmt: fmtINR(res.total_value, 0), by_vendor: res.by_vendor, eligible_vendors: res.eligible_vendors, excluded_vendors: res.excluded_vendors,
          uncovered_lines: res.uncovered_lines, comparisons: res.comparisons, rebates_applied: res.conditional_discounts_applied, awarded_vendor_notes: res.awarded_vendor_notes, caveats: res.caveats, what_if: what_if || null,
          awards: res.awards.map((a) => ({ line: a.line_no, vendor: a.vendor, unit: a.unit_price, value: a.value, confidence: a.confidence, runner_up: a.runner_up ? `${a.runner_up.vendor} +${a.runner_up.gap_pct}%` : null })),
        };
      },
    },
    {
      name: "explain_price",
      description: "How one vendor's price for one line was derived: source text, conversion steps, assumptions, confidence, flags, and a sensitivity range showing whether the assumptions could change its rank on the line. Also shows the buyer a price card with a link to the source document.",
      parameters: { type: "object", properties: { vendor_id: { type: "string" }, line_no: { type: "integer" } }, required: ["vendor_id", "line_no"] },
      run: async (i) => {
        const vid = cmp.vendors.find((v) => v.vendor.id === i.vendor_id || v.vendor.short.toLowerCase().includes(String(i.vendor_id).toLowerCase()))?.vendor.id;
        const c = cmp.cells.find((x) => x.vendor_id === vid && x.line_no === Number(i.line_no));
        if (!c) return { error: "not found" };
        emit({ kind: "price", title: `${cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short}, line ${c.line_no}`, vendor_id: c.vendor_id, line_no: c.line_no });
        const others = cmp.vendors.filter((v) => v.vendor.id !== vid).map((v) => { const x = cmp.cells.find((y) => y.vendor_id === v.vendor.id && y.line_no === c.line_no); return { vendor: v.vendor.short, awardable: awardable(v), price: x?.normalized ?? null, confidence: x?.confidence ?? null, status: x?.status ?? null }; });
        return { status: c.status, quoted: c.quoted, normalized: c.normalized, confidence: c.confidence, reasons: c.reasons, steps: c.steps, flags: c.flags, source: c.source, conditional_discounts: c.conditional, sensitivity: sensitivity(cmp, c), other_suppliers_on_this_line: others };
      },
    },
    {
      name: "make_table",
      description: "Show a table to the buyer, built from a read-only SELECT. Use clear column aliases.",
      parameters: { type: "object", properties: { title: { type: "string" }, sql: { type: "string" } }, required: ["title", "sql"] },
      run: async (i) => {
        const r = runSql(d, String(i.sql), 100);
        emit({ kind: "table", title: String(i.title), columns: r.columns, rows: r.rows });
        return { shown: true, columns: r.columns, row_count: r.rows.length, first_rows: r.rows.slice(0, 8) };
      },
    },
    {
      name: "make_chart",
      description: "Show a chart built from a read-only SELECT. x = category column; y = one or more numeric columns. stacked_bar stacks the y columns.",
      parameters: {
        type: "object",
        properties: { title: { type: "string" }, sql: { type: "string" }, chart_type: { type: "string", enum: ["bar", "stacked_bar", "line"] }, x: { type: "string" }, y: { type: "array", items: { type: "string" } }, y_label: { type: "string" } },
        required: ["title", "sql", "chart_type", "x", "y"],
      },
      run: async (i) => {
        const r = runSql(d, String(i.sql), 60);
        const data = r.rows.map((row) => Object.fromEntries(r.columns.map((c, j) => [c, row[j]])));
        emit({ kind: "chart", title: String(i.title), chart_type: i.chart_type as "bar", x: String(i.x), y: i.y as string[], data, y_label: i.y_label as string | undefined });
        return { shown: true, points: data.length, data: data.slice(0, 12) };
      },
    },
    {
      name: "export_excel",
      description: "Create a downloadable Excel workbook; each sheet is a read-only SELECT.",
      parameters: { type: "object", properties: { title: { type: "string" }, sheets: { type: "array", items: { type: "object", properties: { name: { type: "string" }, sql: { type: "string" } }, required: ["name", "sql"] } } }, required: ["title", "sheets"] },
      run: async (i) => {
        const wb = new ExcelJS.Workbook();
        for (const s of i.sheets as { name: string; sql: string }[]) {
          const r = runSql(d, s.sql, 5000);
          const ws = wb.addWorksheet(s.name.slice(0, 30));
          ws.addRow(r.columns).font = { bold: true };
          r.rows.forEach((row) => ws.addRow(row as unknown[]));
          ws.columns.forEach((c) => (c.width = 18));
        }
        const buf = Buffer.from(await wb.xlsx.writeBuffer());
        const name = `${String(i.title).replace(/[^\w]+/g, "_").slice(0, 60)}.xlsx`;
        const p = `exports/${opts.rfxId}/${Date.now()}-${name}`;
        await db().storage.from("files").upload(p, buf, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true });
        const url = publicUrl(p);
        emit({ kind: "file", title: String(i.title), url, name });
        return { url, name };
      },
    },
  ];
  return tools;
}
