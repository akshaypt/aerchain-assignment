import fs from "fs";
import { buildComparison, fmtINR } from "../lib/normalize";
const world = JSON.parse(fs.readFileSync("dataset/out/world.json", "utf8"));
const key = JSON.parse(fs.readFileSync("dataset/out/answer_key.json", "utf8"));
const DIR = process.env.OUT || "/tmp/claude-0/s/639152577142/scratchpad/extract";
const vendors = world.vendors.map((v: any) => ({ ...v, id: v.key }));
const messages: any[] = [], extractions: any[] = [];
for (const v of vendors) {
  const f = `${DIR}/${v.key}.json`;
  if (!fs.existsSync(f)) continue;
  const r = JSON.parse(fs.readFileSync(f, "utf8"));
  const em = JSON.parse(fs.readFileSync(`dataset/out/vendors/${v.key}/email.json`, "utf8"));
  messages.push({ id: `m-${v.key}`, vendor_id: v.key, direction: "in", kind: "response", sent_at: em.date, subject: em.subject, body: em.body, attachments: [] });
  extractions.push({ id: `x-${v.key}`, message_id: `m-${v.key}`, created_at: "2026-12-11", result: { ...r.extraction, checks: r.checks } });
}
const rfx = { ...world.rfx, id: "R1", assumptions: world.assumptions, pass_rule: world.rfx.pass_rule };
const registry: any = {}; const internal: any = {};
for (const v of vendors) { registry[v.key] = world.registry_simulated[v.key]; internal[v.key] = { data: world.internal_history[v.key], bank_account_name: null }; }
const history = world.price_history.map((h: any) => ({ ...h, vendor_id: h.vendor_key }));
const cmp = buildComparison({ rfx, lines: world.rfx.lines, questions: world.rfx.questionnaire, vendors, messages, extractions, overrides: [], issueState: [], registry, internal, history, fx: world.fx, today: world.today });
let tot = 0, ok = 0;
for (const v of vendors) {
  const bad: string[] = [];
  for (const l of world.rfx.lines) {
    const c = cmp.cells.find((c) => c.vendor_id === v.key && c.line_no === l.line_no)!;
    const t = key.prices[v.key][l.line_no];
    const want = t.unit_price_inr ?? null;
    const got = c.normalized;
    tot++;
    const good = want == null ? got == null : got != null && Math.abs(got - want) / want < 0.01;
    if (good) ok++; else bad.push(`L${l.line_no} want ${want} got ${got} [${c.status}/${c.confidence}]`);
  }
  const s = cmp.vendors.find((x) => x.vendor.id === v.key)!;
  console.log(`\n${v.key} ${v.short}: quoted ${s.lines_quoted}, Q ${s.questionnaire.passed ? "PASS" : "FAIL"} score ${s.questionnaire.score} (${s.questionnaire.reasons.join("; ")}), trust ${s.trust.level}: ${s.trust.summary}`);
  if (bad.length) console.log("  mismatches:", bad.join("; "));
  const conf = cmp.cells.filter((c) => c.vendor_id === v.key).reduce((a: any, c) => ((a[c.confidence] = (a[c.confidence] || 0) + 1), a), {});
  console.log("  confidence:", JSON.stringify(conf));
}
console.log(`\nnormalized accuracy ${ok}/${tot}`);
console.log("\nISSUES:"); for (const i of cmp.issues) console.log(` [${i.severity}] ${i.title}${i.ask ? "  -> ASK" : ""}`);
const c = cmp.cells.find((c) => c.vendor_id === "E" && c.line_no === 15)!; console.log("\nE L15 steps:"); c.steps.forEach((s) => console.log("  ", s.label, "=>", s.value));
const c2 = cmp.cells.find((c) => c.vendor_id === "C" && c.line_no === 2)!; console.log("C L2 steps:"); c2.steps.forEach((s) => console.log("  ", s.label, "=>", s.value));

import { runScenario } from "../lib/scenario";
const show = (label: string, r: any) => { console.log(`\n== ${label}: total ₹${(r.total_value/1e7).toFixed(3)} cr`, JSON.stringify(r.by_vendor), "uncovered", r.uncovered_lines.map((u: any) => u.line_no).join(","), "\n excluded:", r.excluded_vendors.map((e: any) => `${e.vendor} (${e.reasons[0].slice(0,60)})`).join(" | "), "\n cmp:", JSON.stringify(r.comparisons), "\n disc:", JSON.stringify(r.conditional_discounts_applied), "\n caveats:", r.caveats.join(" / ")); };
show("VP strict", runScenario(cmp, { strategy: "lowest_per_line", require_questionnaire_pass: true }));
show("VP borderline ok", runScenario(cmp, { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true }));
show("open lowest", runScenario(cmp, { strategy: "lowest_per_line" }));
show("k=2", runScenario(cmp, { strategy: "best_k_vendors", k: 2 }));
