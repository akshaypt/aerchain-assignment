/**
 * Loads one test-suite RFQ (testsuite/out/<event>) into Supabase as its own event, with the fixture extractions
 * (the readings a model would return) and the pipeline's own checks, so the whole journey can be walked in the app
 * without an AI call. Touches only its own rows.
 *   npx tsx scripts/seed-test-event.mts T09
 *   npx tsx scripts/seed-test-event.mts T09 --remove
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { loadDocs, groundingCheck, pdfNeedsVision, type VerificationResult } from "../lib/extract";
import { specKey } from "../lib/baseline";
import type { Extraction } from "../lib/types";

const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const [ev, flag] = process.argv.slice(2);
const RFX = `test-${ev.toLowerCase()}`;
const base = path.join("testsuite/out", ev);
const world = JSON.parse(fs.readFileSync(path.join(base, "world.json"), "utf8"));
const vid = (k: string) => `${ev.toLowerCase()}-${k.toLowerCase()}`;
const ids = world.vendors.map((v: { key: string }) => vid(v.key));
const ok = (r: { error: unknown }, what: string) => { if (r.error) { console.error(what, r.error); process.exit(1); } };
const mime = (n: string) => (n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : n.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : n.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/octet-stream");

async function remove() {
  for (const t of ["award_decisions", "audit_log", "extractions", "messages", "overrides", "issue_state", "rfx_vendors", "questionnaire", "rfx_lines"]) await db.from(t).delete().eq("rfx_id", RFX);
  await db.from("rfx").delete().eq("id", RFX);
  for (const t of ["price_history", "registry_records", "internal_history"]) await db.from(t).delete().in("vendor_id", ids);
  await db.from("vendors").delete().in("id", ids);
  const files: string[] = [];
  for (const k of world.vendors.map((v: { key: string }) => vid(v.key))) {
    const l = await db.storage.from("files").list(`rfx/${RFX}/${k}/response`);
    for (const f of l.data || []) files.push(`rfx/${RFX}/${k}/response/${f.name}`);
  }
  if (files.length) await db.storage.from("files").remove(files);
  console.log("removed", RFX, `${files.length} files`);
}

if (flag === "--remove") { await remove(); process.exit(0); }
await remove();
const r = world.rfx;
ok(await db.from("rfx").insert({ id: RFX, ref: r.ref, title: r.title, category: r.category, currency: r.currency, status: "evaluating", buyer: world.buyer, terms: r.terms, pass_rule: r.pass_rule, assumptions: world.assumptions, issued_on: r.issued_on, due_on: r.due_on }), "rfx");
ok(await db.from("rfx_lines").insert(r.lines.map((l: any) => ({ rfx_id: RFX, line_no: l.line_no, code: l.code, description: l.description, uom: l.uom, annual_qty: l.annual_qty, spec: l.spec }))), "lines");
ok(await db.from("questionnaire").insert(r.questionnaire.map((q: any) => ({ rfx_id: RFX, q_no: q.q_no, text: q.text, type: q.type, knockout: q.knockout, weight: q.weight, rule: q.rule || null }))), "q");
ok(await db.from("vendors").insert(world.vendors.map((v: any) => ({ id: vid(v.key), name: v.name, short: v.short, city: v.city, state: v.state, country: v.country, pan: v.pan, gstin: v.gstin, tax_id: v.tax_id || null, contact: v.contact, email: v.email, kyb: { invited_on: "2026-12-01", docs: [] } }))), "vendors");
ok(await db.from("rfx_vendors").insert(world.vendors.map((v: any) => ({ rfx_id: RFX, vendor_id: vid(v.key), status: "responded", invited_at: "2026-12-01T10:00:00+05:30" }))), "rv");
if (Object.keys(world.registry_simulated).length) ok(await db.from("registry_records").insert(Object.entries(world.registry_simulated).map(([k, d]) => ({ vendor_id: vid(k), data: d, simulated: true }))), "reg");
ok(await db.from("internal_history").insert(world.vendors.map((v: any) => ({ vendor_id: vid(v.key), data: world.internal_history[v.key] ?? null, bank_account_name: world.vendor_master_bank_account_name[v.key] ?? null }))), "hist");
ok(await db.from("price_history").insert(world.price_history.map((h: any) => ({ vendor_id: vid(h.vendor_key), line_no: h.line_no, line_code: h.line_code, spec_key: specKey(r.lines.find((l: any) => l.line_no === h.line_no)), unit_price_inr: h.unit_price_inr, uom: h.uom, basis: h.basis, contract_ref: h.contract_ref, valid_from: h.valid_from, valid_to: h.valid_to, annual_qty_awarded: h.annual_qty_awarded }))), "ph");

for (const v of world.vendors) {
  const dir = path.join(base, "vendors", v.key);
  const em = JSON.parse(fs.readFileSync(path.join(dir, "email.json"), "utf8"));
  ok(await db.from("messages").insert({ rfx_id: RFX, vendor_id: vid(v.key), direction: "out", kind: "invite", from_addr: "Priya Kulkarni <priya.kulkarni@vardhanappliances.example>", to_addr: `${v.contact} <${v.email}>`, subject: `RFQ ${r.ref}: ${r.title}`, body: `Dear ${v.contact},\n\nPlease quote for the ${r.lines.length} items in the attached RFQ by ${r.due_on}.\n\nRegards,\nPriya Kulkarni`, sent_at: "2026-12-01T10:00:00+05:30", status: "sent", attachments: [] }), "invite");
  const atts = [], files = [];
  for (const n of em.attachments) {
    const p = `rfx/${RFX}/${vid(v.key)}/response/${n}`, data = fs.readFileSync(path.join(dir, n));
    ok(await db.storage.from("files").upload(p, data, { contentType: mime(n), upsert: true }), "upload " + n);
    atts.push({ name: n, path: p, mime: mime(n), size: data.length }); files.push({ name: n, mime: mime(n), data });
  }
  const ins = await db.from("messages").insert({ rfx_id: RFX, vendor_id: vid(v.key), direction: "in", kind: "response", from_addr: em.from, to_addr: em.to, subject: em.subject, body: em.body, sent_at: em.date, attachments: atts, status: "processed" }).select("id").single();
  ok(ins, "msg");
  // the fixture reading plus the pipeline's own checks (grounding against the text layer, second reads for visual pages)
  const fx = JSON.parse(fs.readFileSync(path.join("testsuite/fixtures", ev, `${v.key}.json`), "utf8")) as { extraction: Extraction; second_reads: Record<string, number | null> };
  const docs = await loadDocs({ subject: em.subject, body: em.body, from_addr: em.from, sent_at: em.date }, files);
  const checks: VerificationResult[] = [];
  for (const it of fx.extraction.items) {
    const d = docs.find((x) => x.name === it.source?.doc);
    const g = d && pdfNeedsVision(d, fx.extraction.items) ? null : groundingCheck(it, docs);
    if (g) checks.push(g);
    if (d && (d.kind === "image" || pdfNeedsVision(d, fx.extraction.items)) && it.rfx_line_no != null && it.status === "quoted") {
      const sv = fx.second_reads[String(it.rfx_line_no)];
      const agree = sv != null && it.price_value != null && Math.abs(sv - it.price_value) < 0.011;
      checks.push({ rfx_line_no: it.rfx_line_no, doc: d.name, method: "second_read", ok: agree, second_value: sv ?? null, detail: sv == null ? "Second independent read could not read this value" : agree ? `Second independent read agrees (${sv})` : `Second independent read saw ${sv}, first read ${it.price_value}` });
    }
  }
  ok(await db.from("extractions").insert({ rfx_id: RFX, vendor_id: vid(v.key), message_id: ins.data!.id, provider: "test-fixture", model: "fixture", status: "done", result: { ...fx.extraction, checks }, duration_ms: 0, usage: null }), "ex");
  console.log("seeded", vid(v.key), atts.length, "attachments");
}
await db.from("audit_log").insert({ rfx_id: RFX, actor: "System", action: "seeded", detail: { test_event: ev } });
console.log("done:", RFX);
