import { qtyBasis, qtyLabels } from "./qty";
import path from "path";
import initSqlJs, { Database } from "sql.js";
import ExcelJS from "exceljs";
import type { Comparison } from "./types";
import { buildComparison, fmtINR, type Inputs } from "./normalize";
import { runScenario, type ScenarioParams } from "./scenario";
import { runAgent, type AgentEvent, type ChatTurn, type ToolDef } from "./llm";
import { db, publicUrl } from "./db";

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function sqlLib() {
  return (SQL ??= await initSqlJs({ locateFile: (f) => path.join(process.cwd(), "node_modules/sql.js/dist", f) }));
}

export async function buildSqlDb(cmp: Comparison): Promise<Database> {
  const S = await sqlLib();
  const d = new S.Database();
  const name = (id: string) => cmp.vendors.find((v) => v.vendor.id === id)!.vendor.short;
  d.run(`create table lines(line_no int, code text, description text, item_type text, ply int, L_mm int, W_mm int, H_mm int, uom text, annual_qty real);
    create table vendors(vendor_id text, vendor text, legal_name text, country text, responded int, lines_priced int, trust_level text, trust_summary text, kyb_status text, kyb_detail text, questionnaire_passed int, questionnaire_borderline int, questionnaire_score real, questionnaire_notes text, incoterm text, payment_terms text, payment_days real, advance_percent real, lead_time_days real, freight text, gst_basis text, validity text, price_variation_clause text, discounts text);
    create table quotes(vendor_id text, vendor text, line_no int, status text, quoted_as text, unit_price_inr real, confidence text, flags text, annual_value_inr real);
    create table questionnaire_answers(vendor_id text, vendor text, q_no int, question text, knockout int, answer text, verification text, note text, points real, max_points real);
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
  ins("vendors", cmp.vendors.map((v) => [v.vendor.id, v.vendor.short, v.vendor.name, v.vendor.country, v.responded ? 1 : 0, v.lines_quoted, v.trust.level, v.trust.summary, v.kyb.status, v.kyb.detail, v.questionnaire.passed ? 1 : 0, v.questionnaire.borderline ? 1 : 0, v.questionnaire.score, v.questionnaire.reasons.join("; "), v.terms.incoterm, v.terms.payment_terms, v.terms.payment_days, v.terms.advance_percent, v.terms.lead_time_days, v.terms.freight, v.terms.tax, v.terms.validity, v.terms.price_variation_clause, v.terms.discounts.join("; ")]));
  ins("quotes", cmp.cells.map((c) => {
    const l = cmp.lines.find((x) => x.line_no === c.line_no)!;
    return [c.vendor_id, name(c.vendor_id), c.line_no, c.status, c.quoted, c.normalized, c.confidence, c.flags.map((f) => `${f.code}: ${f.message}`).join(" | "), c.normalized != null ? Math.round(c.normalized * l.annual_qty) : null];
  }));
  const qtext = new Map(cmp.lines.length ? [] : []);
  void qtext;
  for (const v of cmp.vendors) ins("questionnaire_answers", v.questionnaire.answers.map((a) => [v.vendor.id, v.vendor.short, a.q_no, "", 0, a.answer, a.verified, a.note, a.points, a.max]));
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
- vendors(vendor_id, vendor [short name], legal_name, country, responded, lines_priced, trust_level [clear|caution|blocked|unknown], trust_summary, kyb_status [verified|pending|blocked: supplier onboarding; pending means the award is conditional and no PO can be issued until KYB completes], kyb_detail, questionnaire_passed 0/1, questionnaire_borderline 0/1, questionnaire_score (of 100), questionnaire_notes, incoterm, payment_terms, payment_days, advance_percent, lead_time_days, freight, gst_basis, validity, price_variation_clause, discounts)
- quotes(vendor_id, vendor, line_no, status [quoted|inferred|regret|not_quoted|included_free|no_response], quoted_as [as the vendor wrote it], unit_price_inr [NORMALIZED: INR per piece/set, ex-GST, delivered Chakan, unconditional discounts applied; NULL if not comparable], confidence [high|medium|low], flags, annual_value_inr)
- questionnaire_answers(vendor_id, vendor, q_no, answer, verification [yes|no|contradicted|unverified|partial|n/a], note, points, max_points)
- trust_checks(vendor_id, vendor, check_name, status, severity [ok|info|warning|blocker], detail, source, simulated)
- issues(vendor_id, vendor, severity, type, title, detail, lines, status [open|asked|resolved|dismissed])
- current_prices(line_no, item_code, status [matched|spec_changed|none], current_price_inr, contracts)  -- BASELINE: what we pay today for the same item and specification, whichever supplier holds it, volume-weighted across current contracts. Use this for "vs current prices" comparisons; never call it last year's price.
- contract_prices(vendor_id, vendor, line_no, item_code, unit_price_inr, annual_qty, contract_ref, valid_from, valid_to)  -- the individual current contracts behind the baseline (use for incumbent questions, e.g. how a supplier's new quote compares with its own contract)`;

export function analystSystem(cmp: Comparison) {
  const v = cmp.vendors.map((x) => `${x.vendor.short} (id ${x.vendor.id}, ${x.vendor.country === "IN" ? x.vendor.city : x.vendor.state}; ${x.lines_quoted}/30 priced; trust ${x.trust.level}; questionnaire ${x.questionnaire.passed ? "passed" : x.questionnaire.borderline ? "borderline" : "not cleared"})`).join("\n");
  return `You are the procurement analyst inside Aerchain's sourcing workspace. The buyer is Priya Kulkarni (category manager, packaging) at Vardhan Appliances; her VP is Rajesh Menon. You answer questions about RFx ${cmp.rfx.ref}: "${cmp.rfx.title}". Today is ${new Date().toISOString().slice(0, 10)} in the demo timeline (quotes received 8-10 Dec 2026).

Vendors:
${v}

Data available through tools:
${SCHEMA_DOC}
Quantity basis for this event: ${qtyLabels(qtyBasis(cmp.rfx.terms)).basis}. lines.annual_qty holds the RFQ quantity on that basis; call values "${qtyLabels(qtyBasis(cmp.rfx.terms)).value.toLowerCase()}" rather than annual unless the basis is annual.

How you work:
- NEVER do arithmetic in your head or invent numbers (including percentages and differences: use the *_pct fields the tools return, or query_data to compute).
- Only attribute a reason to a flag or caveat if a tool result states that reason.
- Do not describe patterns (e.g. "wins mostly on heavy-duty boxes") unless a tool result in this conversation shows them. Differences between two scenarios: state both totals; compute the difference with query_data if you state it. Every number you state must come from a tool result in this conversation. Use query_data for lookups and aggregations, run_award_scenario for any award/split/what-if, explain_price for how a single price was derived.
- When a question has an ambiguous term (e.g. "cleared the questionnaire", "cheapest", "risky"), state the interpretation you used in one line, and if a reasonable alternative changes the answer, run it too and show both.
- Always surface what a buyer must know before acting: vendors excluded and why, awarded lines that rest on low-confidence or assumed prices (estimated weight/freight, FX, duty, inferred from the supplier's current contract), conditional discounts, trust flags. Keep this to a short "Watch-outs" list.
- Award decisions are made by the buyer, not by you. When the buyer settles on an option, run it with run_award_scenario and tell them to choose "Make this the award decision" on that card; it is then recorded with their reason and sent for approval from the Award page. Never claim an award has been decided or recorded.
- Low-confidence prices are set aside by default (min_confidence medium); say so when it changes a winner, and only use min_confidence "low" if the buyer explicitly accepts unconfirmed prices. Scenarios with what_if are hypothetical and cannot be recorded as the award.
- "vs current prices" compares the awarded value with today's contract prices for the same items and specifications at the awarded quantities, on the lines that have a current price; always state that coverage. Never call it last year's price.
- Prefer make_table for any list longer than 5 rows and make_chart when a comparison is visual. Do not repeat a table's full contents in text; summarise the takeaway.
- When a table puts the recommended or eligible supplier next to the lowest bidder (L1), keep every line but do not repeat the supplier: where they match, write "Same" in the L1 columns; where they differ, give L1's supplier, price and the reason it was not chosen (e.g. "Zentrix ₹12.85, blocked: GSTIN cancelled"). Awarding away from L1 needs a recorded reason, so that reason must be on the row.
- Money: INR with Indian grouping; use lakh (L) and crore (Cr) for large totals (1 Cr = 100 L = 10,000,000).
- Be concise and decisive like a senior analyst: lead with the answer in 1-3 sentences, then the evidence, then watch-outs. Use short markdown headings only when the answer is long.
- If the data cannot answer the question, say exactly what is missing and how to get it (e.g. which vendor to ask).
- Registry, litigation and internal-history data are SIMULATED in this demo; say so if you rely on them.`;
}

export type Artifact =
  | { kind: "table"; title: string; columns: string[]; rows: unknown[][] }
  | { kind: "chart"; title: string; chart_type: "bar" | "stacked_bar" | "line"; x: string; y: string[]; data: Record<string, unknown>[]; y_label?: string }
  | { kind: "file"; title: string; url: string; name: string }
  | { kind: "scenario"; title: string; result: ReturnType<typeof runScenario> };

export async function runAnalyst(opts: { rfxId: string; inp: Inputs; cmp: Comparison; history: ChatTurn[]; onEvent: (e: AgentEvent | { type: "artifact"; artifact: Artifact }) => void }) {
  const { cmp, inp } = opts;
  const d = await buildSqlDb(cmp);
  const emit = (a: Artifact) => opts.onEvent({ type: "artifact", artifact: a });
  const scenarioSchema = {
    type: "object",
    properties: {
      strategy: { type: "string", enum: ["lowest_per_line", "single_vendor", "best_k_vendors"], description: "lowest_per_line = split each line to the cheapest eligible vendor; best_k_vendors = optimal split using at most k vendors; single_vendor = award everything to one vendor (vendor_id, or the cheapest full-coverage vendor if omitted)" },
      k: { type: "integer" },
      vendor_id: { type: "string" },
      require_questionnaire_pass: { type: "boolean", description: "Only vendors who passed the quality questionnaire (knockouts verified + score >= 60)" },
      accept_borderline_questionnaire: { type: "boolean", description: "Also allow vendors whose only gap is a partially met knockout" },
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
        emit({ kind: "scenario", title: title || "Scenario", result: res });
        return {
          rules_applied: res.rules, hypothetical: res.hypothetical ? `HYPOTHETICAL (${res.hypothetical}): for exploration only, it cannot be recorded as the award decision` : null,
          total_value_inr: res.total_value, total_fmt: fmtINR(res.total_value, 0), by_vendor: res.by_vendor, eligible_vendors: res.eligible_vendors, excluded_vendors: res.excluded_vendors,
          uncovered_lines: res.uncovered_lines, comparisons: res.comparisons, rebates_applied: res.conditional_discounts_applied, awarded_vendor_notes: res.awarded_vendor_notes, caveats: res.caveats, what_if: what_if || null,
          awards: res.awards.map((a) => ({ line: a.line_no, vendor: a.vendor, unit: a.unit_price, value: a.value, confidence: a.confidence, runner_up: a.runner_up ? `${a.runner_up.vendor} +${a.runner_up.gap_pct}%` : null })),
        };
      },
    },
    {
      name: "explain_price",
      description: "How one vendor's price for one line was derived: source text, conversion steps, assumptions, confidence and flags.",
      parameters: { type: "object", properties: { vendor_id: { type: "string" }, line_no: { type: "integer" } }, required: ["vendor_id", "line_no"] },
      run: async (i) => {
        const vid = cmp.vendors.find((v) => v.vendor.id === i.vendor_id || v.vendor.short.toLowerCase().includes(String(i.vendor_id).toLowerCase()))?.vendor.id;
        const c = cmp.cells.find((x) => x.vendor_id === vid && x.line_no === Number(i.line_no));
        if (!c) return { error: "not found" };
        return { status: c.status, quoted: c.quoted, normalized: c.normalized, confidence: c.confidence, reasons: c.reasons, steps: c.steps, flags: c.flags, source: c.source, conditional_discounts: c.conditional };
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
  return runAgent({ system: analystSystem(cmp), history: opts.history, tools, onEvent: opts.onEvent as (e: AgentEvent) => void, maxSteps: 8, effort: "medium", maxTokensPerCall: 16000, maxToolResultChars: 8000 });
}
