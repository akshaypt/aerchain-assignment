/**
 * Test suite runner: no AI calls. For every test quotation it runs the real pipeline around the model
 * (document parsing, grounding, second-read comparison, normalization, checks, comparison, award engine,
 * analyst tools) on a fixture extraction, and scores each layer against the hidden answer key.
 *
 *   npx tsx testsuite/run.mts            all events
 *   npx tsx testsuite/run.mts T03 T07    some events
 * Writes testsuite/report.md and testsuite/report.json.
 */
import fs from "fs";
import path from "path";
import { loadDocs, groundingCheck, pdfNeedsVision, type LoadedDoc, type VerificationResult } from "../lib/extract";
import { buildComparison, type Inputs } from "../lib/normalize";
import { specKey } from "../lib/baseline";
import { runScenario } from "../lib/scenario";
import { analystTools } from "../lib/analyst";
import { awardable } from "../lib/sensitivity";
import type { Extraction, Message, RfxLine, Vendor } from "../lib/types";

const ROOT = "testsuite";
const events = (process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(ROOT, "fixtures")).filter((x) => /^T\d+$/.test(x))).sort();
const mime = (n: string) => (n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream");
type Fail = { event: string; vendor: string; format: string; layer: string; line?: number; detail: string };
const fails: Fail[] = [];
const tally: Record<string, Record<string, { pass: number; total: number }>> = {};
const count = (fmt: string, layer: string, ok: boolean) => {
  tally[fmt] ||= {}; tally[fmt][layer] ||= { pass: 0, total: 0 };
  tally[fmt][layer].total++; if (ok) tally[fmt][layer].pass++;
};
const num = (s: string) => Number(s.replace(/,/g, ""));

for (const ev of events) {
  const base = path.join(ROOT, "out", ev);
  const world = JSON.parse(fs.readFileSync(path.join(base, "world.json"), "utf8"));
  const key = JSON.parse(fs.readFileSync(path.join(base, "answer_key.json"), "utf8"));
  const vid = (k: string) => `${ev.toLowerCase()}-${k.toLowerCase()}`;
  const lines: RfxLine[] = world.rfx.lines.map((l: RfxLine) => ({ ...l, annual_qty: Number(l.annual_qty) }));
  const vendors: Vendor[] = world.vendors.map((v: Record<string, string>) => ({ id: vid(v.key), name: v.name, short: v.short, city: v.city, state: v.state, country: v.country, pan: v.pan, gstin: v.gstin, tax_id: v.tax_id, contact: v.contact, email: v.email, kyb: null }));
  const messages: Message[] = [];
  const extractions: Inputs["extractions"] = [];
  const docsBy: Record<string, LoadedDoc[]> = {};

  for (const v of world.vendors) {
    const fxPath = path.join(ROOT, "fixtures", ev, `${v.key}.json`);
    if (!fs.existsSync(fxPath)) continue;
    const fmt = key[v.key].format;
    const dir = path.join(base, "vendors", v.key);
    const em = JSON.parse(fs.readFileSync(path.join(dir, "email.json"), "utf8"));
    const files = em.attachments.map((n: string) => ({ name: n, mime: mime(n), data: fs.readFileSync(path.join(dir, n)) }));
    const docs = await loadDocs({ subject: em.subject, body: em.body, from_addr: em.from, sent_at: em.date }, files);
    docsBy[v.key] = docs;
    const fx = JSON.parse(fs.readFileSync(fxPath, "utf8")) as { extraction: Extraction; second_reads: Record<string, number | null> };
    const E = fx.extraction;
    const exp = key[v.key].lines as Record<string, Record<string, unknown>>;

    // ---- layer 1: does every printed price reach the model? Pictures and PDFs reach it visually; for text-only
    // formats (email, Excel, Word body) the price must survive the document-to-text step.
    const quoteDocs = docs.filter((d) => d.name !== "ISO_9001_2015_Certificate.pdf" && (d.kind !== "email" || fmt === "email"));
    const quoteDoc = quoteDocs.find((d) => d.kind !== "image") || quoteDocs[0] || docs[0];
    const visual = quoteDocs.some((d) => d.kind === "image" || d.kind === "pdf");
    for (const [ln, e] of Object.entries(exp)) {
      if (e.status !== "quoted") continue;
      if (visual || quoteDoc.text == null) { count(fmt, "parse", true); continue; }
      // read numbers the way they are printed: 1,234.50 (thousands comma) and 0,051 (decimal comma) both count
      const raw = quoteDoc.text.replace(/[₹]/g, "");
      const nums = new Set([...(raw.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(num), ...(raw.match(/\d+,\d{1,3}(?![\d.,])/g) || []).map((x) => Number(x.replace(",", ".")))]);
      const want = Number(e.quoted);
      const ok = nums.has(want) || [...nums].some((n) => Math.abs(n - want) < 1e-6);
      count(fmt, "parse", ok);
      if (!ok) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "parse", line: Number(ln), detail: `printed price ${want} not found in the ${quoteDoc.kind} text layer of ${quoteDoc.name}` });
    }

    // ---- verification the pipeline runs after the model: grounding against the text layer + second read for photos
    const checks: VerificationResult[] = [];
    for (const it of E.items) {
      const doc = docs.find((d) => d.name === it.source?.doc);
      const g = doc && pdfNeedsVision(doc, E.items) ? null : groundingCheck(it, docs);
      if (g) checks.push(g);
      if (doc && (doc.kind === "image" || pdfNeedsVision(doc, E.items)) && it.rfx_line_no != null && it.status === "quoted") {
        const sv = fx.second_reads[String(it.rfx_line_no)];
        const agree = sv != null && it.price_value != null && Math.abs(sv - it.price_value) < 0.011;
        checks.push({ rfx_line_no: it.rfx_line_no, doc: doc.name, method: "second_read", ok: agree, second_value: sv ?? null, detail: sv == null ? "Second independent read could not read this value" : agree ? `Second independent read agrees (${sv})` : `Second independent read saw ${sv}, first read ${it.price_value}` });
      }
    }
    for (const c of checks.filter((c) => c.method === "grounding" && !c.ok)) {
      const e = exp[String(c.rfx_line_no)];
      count(fmt, "grounding_false_alarm", false);
      fails.push({ event: ev, vendor: v.key, format: fmt, layer: "grounding", line: c.rfx_line_no, detail: `grounding says price NOT found in ${c.doc}${e?.status === "quoted" ? " although it is printed there" : ""}` });
    }

    const mid = `m-${vid(v.key)}`;
    messages.push({ id: mid, rfx_id: ev, vendor_id: vid(v.key), direction: "in", kind: "response", from_addr: em.from, to_addr: em.to, subject: em.subject, body: em.body, sent_at: em.date, attachments: em.attachments.map((n: string) => ({ name: n, path: "", mime: mime(n), size: 0 })), status: "processed", meta: {} });
    extractions.push({ id: `x-${vid(v.key)}`, message_id: mid, created_at: em.date, result: { ...E, checks } });

    // ---- layer 2: reading. The fixture against the raw facts on the page.
    for (const [ln, e] of Object.entries(exp)) {
      const it = E.items.find((x) => x.rfx_line_no === Number(ln));
      let ok = true, why = "";
      if (e.status === "quoted") {
        const want = Number(e.quoted);
        ok = !!it && it.status === "quoted" && Math.abs((it.price_value ?? NaN) - want) < 0.006 && (it.price_per_qty || 1) === e.per_qty && (it.price_unit || "piece") === e.unit && (it.currency || "INR") === e.currency;
        if (!ok) why = `expected ${e.currency} ${want} per ${e.per_qty} ${e.unit}, read ${it ? `${it.status} ${it.currency} ${it.price_value} per ${it.price_per_qty} ${it.price_unit}` : "nothing"}`;
      } else if (e.status === "regret" || e.status === "included_free") {
        ok = it?.status === e.status; if (!ok) why = `expected ${e.status}, read ${it?.status ?? "nothing"}`;
      } else if (e.status === "not_mentioned") {
        ok = !it; if (!ok) why = `line is not in the quote, but an item was read (${it!.status})`;
      } else if (e.status === "inferred") {
        ok = (!it && E.previous_contract_reference.present) || it?.status === "refer_previous"; if (!ok) why = "reference to the current contract not captured";
      }
      count(fmt, "reading", ok);
      if (!ok) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "reading", line: Number(ln), detail: why });
    }
  }

  // ---- layer 3: normalization and checks, on the app's own comparison
  const registry: Inputs["registry"] = {};
  for (const [k, d] of Object.entries(world.registry_simulated)) registry[vid(k)] = d as Record<string, unknown>;
  const internal: Inputs["internal"] = {};
  for (const v of world.vendors) internal[vid(v.key)] = { data: world.internal_history[v.key] ?? null, bank_account_name: world.vendor_master_bank_account_name[v.key] ?? null };
  const inp: Inputs = {
    rfx: { id: ev, ref: world.rfx.ref, title: world.rfx.title, category: world.rfx.category, currency: "INR", status: "evaluating", buyer: world.buyer, terms: world.rfx.terms, pass_rule: world.rfx.pass_rule, assumptions: world.assumptions, issued_on: world.rfx.issued_on, due_on: world.rfx.due_on },
    lines, questions: world.rfx.questionnaire.map((q: Record<string, unknown>) => ({ rule: null, ...q })), vendors, messages, extractions, overrides: [], issueState: [], registry, internal,
    history: world.price_history.map((h: Record<string, unknown>) => ({ vendor_id: vid(String(h.vendor_key)), line_code: h.line_code, spec_key: specKey(lines.find((l) => l.line_no === h.line_no)!), unit_price_inr: Number(h.unit_price_inr), contract_ref: h.contract_ref, annual_qty_awarded: Number(h.annual_qty_awarded), valid_from: h.valid_from, valid_to: h.valid_to })),
    fx: world.fx, today: world.today,
  };
  const cmp = buildComparison(inp);
  for (const v of world.vendors) {
    if (!docsBy[v.key]) continue;
    const fmt = key[v.key].format;
    const exp = key[v.key].lines as Record<string, Record<string, unknown>>;
    for (const [ln, e] of Object.entries(exp)) {
      const c = cmp.cells.find((x) => x.vendor_id === vid(v.key) && x.line_no === Number(ln))!;
      const wantStatus = e.status === "not_mentioned" ? "not_quoted" : e.status;
      let ok = c.status === wantStatus, why = ok ? "" : `status ${c.status}, expected ${wantStatus}`;
      if (ok && e.status === "quoted") {
        const want = e.expected_inr as number | null;
        if (want == null) { ok = c.normalized == null; if (!ok) why = `expected no comparable price (unsupported currency), got ${c.normalized}`; }
        else { ok = c.normalized != null && Math.abs(c.normalized - want) <= Math.max(0.011, want * 0.005); if (!ok) why = `normalized ${c.normalized}, expected ${want}`; }
      }
      count(fmt, "normalized", ok);
      if (!ok) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "normalize", line: Number(ln), detail: why });
      const wantConf = e.expected_conf as string | undefined;
      if (wantConf && c.status !== "regret") {
        const okc = c.confidence === wantConf;
        count(fmt, "confidence", okc);
        if (!okc) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "confidence", line: Number(ln), detail: `confidence ${c.confidence}, expected ${wantConf}${c.reasons.length ? ` (${c.reasons.join("; ").slice(0, 120)})` : ""}` });
      }
    }
    // supplier-level risk must be caught
    const vs = cmp.vendors.find((x) => x.vendor.id === vid(v.key))!;
    const risk = key[v.key].risk as string | null;
    const riskOk: Record<string, boolean> = {
      gst_cancelled: vs.trust.level === "blocked",
      expired_cert: vs.questionnaire.answers.some((a) => a.q_no === 1 && a.verified === "contradicted"),
      bank_mismatch: vs.trust.checks.some((c) => /bank/i.test(c.label) && c.severity !== "ok"),
      partial_knockout: vs.questionnaire.borderline,
      no_questionnaire: !vs.questionnaire.submitted,
      new_company_claim: vs.trust.checks.some((c) => /age|incorporat/i.test(c.label + c.detail) && c.severity !== "ok"),
    };
    // a quotation whose own totals do not add up should reach the buyer as an issue
    if ((key[v.key].edges as string[]).includes("totals_wrong")) {
      const ok = cmp.issues.some((i) => i.vendor_id === vid(v.key) && /total/i.test(`${i.title} ${i.detail}`));
      count(fmt, "doc_inconsistency_flagged", ok);
      if (!ok) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "issues", detail: "grand total that does not match the line amounts is not raised as an issue" });
    }
    if (risk) {
      count(fmt, "risk_caught", riskOk[risk]);
      if (!riskOk[risk]) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "risk", detail: `${risk} not caught (trust ${vs.trust.level}; questionnaire ${vs.questionnaire.reasons.join("; ") || "passed"})` });
    } else {
      // a score below the pass mark is a legitimate outcome of the supplier's own answers, not a false alarm
      const false_alarm = vs.trust.level === "blocked" || (!vs.questionnaire.passed && !vs.questionnaire.borderline && vs.questionnaire.submitted && !vs.questionnaire.reasons.every((r) => /below pass mark/.test(r)));
      count(fmt, "no_false_risk", !false_alarm);
      if (false_alarm) fails.push({ event: ev, vendor: v.key, format: fmt, layer: "risk", detail: `flagged without a planted risk: trust ${vs.trust.level}; ${vs.questionnaire.reasons.join("; ")}` });
    }
  }

  // ---- layer 3b: would the app catch a misreading? Inject the mistakes an extraction model typically makes into one
  // price per supplier and check the result is flagged (low confidence or a warning), never shown as a clean price.
  const MUT: Record<string, (it: Extraction["items"][number]) => boolean> = {
    "per-100 read as per piece": (it) => { if ((it.price_per_qty || 1) <= 1) return false; it.price_per_qty = 1; return true; },
    "digits transposed": (it) => { const t = String(it.price_value); const m = t.match(/(\d)(\d)/); if (!m || m[1] === m[2]) return false; it.price_value = Number(t.replace(/(\d)(\d)/, "$2$1")); return true; },
    "USD read as INR": (it) => { if ((it.currency || "INR") === "INR") return false; it.currency = "INR"; it.delivery_basis = "delivered"; return true; },
    "rows misaligned (two prices swapped)": () => false, // handled below: needs two items
    "decimal point dropped": (it) => { const t = String(it.price_value); if (!t.includes(".")) return false; it.price_value = Number(t.replace(".", "")); return true; },
  };
  for (const [mname, mutate] of Object.entries(MUT)) {
    for (const ex of extractions) {
      const E2 = JSON.parse(JSON.stringify(ex.result)) as Extraction & { checks?: VerificationResult[] };
      let targets: Extraction["items"] = [];
      if (mname.startsWith("rows misaligned")) {
        // swap the prices of the first two adjacent quoted lines (what an angled photo or a shifted column does)
        const q = E2.items.filter((it) => it.status === "quoted" && it.price_value != null && it.rfx_line_no != null).sort((a, b) => a.rfx_line_no! - b.rfx_line_no!);
        const i = q.findIndex((it, k) => k + 1 < q.length && q[k + 1].rfx_line_no === it.rfx_line_no! + 1 && q[k + 1].price_value !== it.price_value);
        if (i < 0) continue;
        [q[i].price_value, q[i + 1].price_value] = [q[i + 1].price_value, q[i].price_value];
        targets = [q[i], q[i + 1]];
      } else {
        const t = E2.items.find((it) => it.status === "quoted" && it.price_value != null && mutate(it));
        if (!t) continue;
        targets = [t];
      }
      const target = targets[0];
      // the pipeline's own checks run again on the misread extraction (grounding against the text; second reads keep the true value)
      const vkey = ex.message_id.split("-").pop()!.toUpperCase();
      const docs = docsBy[vkey] || [];
      const truthChecks = (ex.result.checks || []).filter((c) => c.method === "second_read");
      // an independent second read sees what is really printed on each row; compare it with the (mis)read first value
      E2.checks = truthChecks.map((c) => {
        const it = E2.items.find((x) => x.rfx_line_no === c.rfx_line_no && x.status === "quoted");
        if (!it || c.second_value == null) return c;
        const ok = Math.abs(c.second_value - (it.price_value ?? NaN)) < 0.011;
        return { ...c, ok, detail: ok ? c.detail : `Second independent read saw ${c.second_value}, first read ${it.price_value}` };
      });
      for (const it of E2.items) { const d = docs.find((x) => x.name === it.source?.doc); const g = d && pdfNeedsVision(d, E2.items) ? null : groundingCheck(it, docs); if (g) E2.checks.push(g); }
      const cmp2 = buildComparison({ ...inp, extractions: inp.extractions.map((x) => (x.id === ex.id ? { ...x, result: E2 } : x)) });
      for (const tg of targets) {
        const c = cmp2.cells.find((x) => x.vendor_id === ex.message_id.slice(2) && x.line_no === tg.rfx_line_no)!;
        const caught = c.confidence === "low" || c.flags.some((f) => f.severity !== "info");
        const fmt = key[vkey]?.format || "?";
        count("mutation", mname, caught);
        if (!caught) fails.push({ event: ev, vendor: vkey, format: fmt, layer: "misread not caught", line: tg.rfx_line_no!, detail: `${mname}: shown as ${c.normalized} (${c.confidence}) with no warning` });
      }
    }
  }

  // ---- layer 4: award engine invariants and analyst tools on this event
  const r = runScenario(cmp, { strategy: "lowest_per_line" });
  const inv: [string, boolean][] = [
    ["awards only to awardable suppliers", r.awards.every((a) => awardable(cmp.vendors.find((v) => v.vendor.id === a.vendor_id)!))],
    ["no low-confidence price wins by default", r.awards.every((a) => a.confidence !== "low")],
    ["total equals the sum of line values", Math.abs(r.total_value - r.awards.reduce((s, a) => s + a.value, 0)) <= r.awards.length],
    ["shares add up to 100%", !r.by_vendor.length || Math.abs(r.by_vendor.reduce((s, b) => s + b.share_pct, 0) - 100) < 0.6],
    ["every line awarded or explained", r.awards.length + r.uncovered_lines.length === lines.length],
    ["default option is recordable", !r.reference_only],
  ];
  const capped = runScenario(cmp, { strategy: "lowest_per_line", max_share_pct: 60 });
  inv.push(["60% cap respected or explained", capped.by_vendor.every((b) => b.share_pct <= 60.5) || capped.caveats.some((c) => /cap/.test(c))]);
  const tools = await analystTools({ rfxId: ev, inp, cmp, emit: () => {} });
  const t = (n: string) => tools.find((x) => x.name === n)!;
  const lf = (await t("query_data").run({ sql: "select vendor, value_common_lines, value_gap_filled from vendor_totals order by value_gap_filled" })) as { rows: unknown[][] };
  inv.push(["like-for-like totals available", lf.rows.length === Object.keys(docsBy).length]);
  await t("run_award_scenario").run({ strategy: "lowest_per_line", title: "default" });
  const sa = (await t("query_data").run({ sql: "select count(*) from scenario_awards" })) as { rows: number[][] };
  inv.push(["scenario awards queryable", sa.rows[0][0] === r.awards.length]);
  for (const [name, ok] of inv) {
    count("event", name, ok);
    if (!ok) fails.push({ event: ev, vendor: "-", format: "event", layer: "award", detail: name });
  }
  console.log(`${ev}: ${r.awards.length}/${lines.length} lines awarded, ${r.by_vendor.map((b) => `${b.vendor} ${b.share_pct}%`).join(", ")}${r.opportunities.length ? `; ${r.opportunities.length} savings to confirm` : ""}`);
}

// ---- report
const pct = (x: { pass: number; total: number }) => `${x.pass}/${x.total}`;
const layers = ["parse", "reading", "normalized", "confidence", "risk_caught", "no_false_risk", "grounding_false_alarm", "doc_inconsistency_flagged"];
let md = `# Test suite report\n\n${events.length} events, ${Object.values(tally).filter((x, i) => Object.keys(tally)[i] !== "event").length} formats. No AI calls.\n\n| Format | ${layers.join(" | ")} |\n|---|${layers.map(() => "---").join("|")}|\n`;
for (const f of ["email", "xlsx", "pdf", "docx", "photo"]) if (tally[f]) md += `| ${f} | ${layers.map((l) => (tally[f][l] ? pct(tally[f][l]) : "-")).join(" | ")} |\n`;
md += `\n## Misreadings caught (an extraction mistake must never look like a clean price)\n\n${Object.entries(tally.mutation || {}).map(([k, v]) => `- ${k}: ${pct(v)}`).join("\n")}\n`;
md += `\n## Award engine and analyst checks\n\n${Object.entries(tally.event || {}).map(([k, v]) => `- ${k}: ${pct(v)}`).join("\n")}\n\n## Failures (${fails.length})\n\n`;
for (const f of fails) md += `- ${f.event} ${f.vendor} (${f.format}) [${f.layer}]${f.line ? ` line ${f.line}` : ""}: ${f.detail}\n`;
fs.writeFileSync(path.join(ROOT, "report.md"), md);
fs.writeFileSync(path.join(ROOT, "report.json"), JSON.stringify({ tally, fails }, null, 1));
console.log("\n" + md.split("## Failures")[0]);
console.log(`Failures: ${fails.length} (see testsuite/report.md)`);
