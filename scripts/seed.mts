/**
 * Seeds the demo world into Supabase: RFx, lines, questionnaire, vendors, simulated registry data,
 * price history, FX, vendor emails + attachments (uploaded to storage).
 * --with-cached : also loads previously computed REAL AI extractions (dataset/cached) so the demo
 *                 starts populated without spending API quota. They can be re-run live from the UI.
 * --reset       : wipes the RFx first.
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const world = JSON.parse(fs.readFileSync("dataset/out/world.json", "utf8"));
const RFX = "rfq-2026-031";
export const VID: Record<string, string> = { A: "deccan", B: "zentrix", C: "mekong", D: "kesarwadi", E: "indrayani" };
const args = new Set(process.argv.slice(2));
const ok = (r: { error: unknown }, what: string) => { if (r.error) { console.error(what, r.error); process.exit(1); } };
const mime = (n: string) => (n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : n.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : n.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/octet-stream");

if (args.has("--reset")) {
  await db.from("audit_log").delete().eq("rfx_id", RFX);
  await db.from("rfx").delete().eq("id", RFX);
  for (const t of ["registry_records", "internal_history"]) await db.from(t).delete().neq("vendor_id", "");
  await db.from("price_history").delete().neq("id", 0);
  await db.from("vendors").delete().neq("id", "");
}

const r = world.rfx;
ok(await db.from("rfx").upsert({
  id: RFX, ref: r.ref, title: r.title, category: r.category, currency: r.currency, status: "evaluating", buyer: world.buyer, terms: { ...r.terms, qty_basis: "annual", qty_variation_pct: "25" },
  pass_rule: r.pass_rule, assumptions: world.assumptions, issued_on: r.issued_on, due_on: r.due_on,
}), "rfx");
ok(await db.from("rfx_lines").upsert(r.lines.map((l: any) => ({ rfx_id: RFX, line_no: l.line_no, code: l.code, description: l.description, uom: l.uom, annual_qty: l.annual_qty, spec: l.spec }))), "lines");
ok(await db.from("questionnaire").upsert(r.questionnaire.map((q: any) => ({ rfx_id: RFX, q_no: q.q_no, text: q.text, type: q.type, knockout: q.knockout, weight: q.weight, rule: q.rule || null }))), "q");
ok(await db.from("vendors").upsert(world.vendors.map((v: any) => ({ id: VID[v.key], name: v.name, short: v.short, city: v.city, state: v.state, country: v.country, pan: v.pan, gstin: v.gstin, tax_id: v.tax_id || null, contact: v.contact, email: v.email }))), "vendors");
// KYB: Deccan and Indrayani are onboarded suppliers; the other three are new and were invited for this event
const KYB: Record<string, object> = {
  deccan: { onboarded_on: "2023-03-20", bank_verified_on: "2023-03-18", docs: ["PAN card", "GST certificate", "Cancelled cheque", "Vendor registration form"], last_review: "2026-04-02" },
  indrayani: { onboarded_on: "2020-08-24", bank_verified_on: "2020-08-21", docs: ["PAN card", "GST certificate", "Cancelled cheque", "Vendor registration form"], last_review: "2026-04-02" },
  kesarwadi: { invited_on: "2026-12-01", docs: ["GST certificate"] },
  mekong: { invited_on: "2026-12-01", docs: ["Business registration certificate"] },
  zentrix: { invited_on: "2026-12-01", docs: [] },
};
for (const [id, kyb] of Object.entries(KYB)) await db.from("vendors").update({ kyb }).eq("id", id);
ok(await db.from("rfx_vendors").upsert(world.vendors.map((v: any) => ({ rfx_id: RFX, vendor_id: VID[v.key], status: "responded", invited_at: "2026-12-01T10:00:00+05:30" }))), "rv");
ok(await db.from("registry_records").upsert(Object.entries(world.registry_simulated).map(([k, d]) => ({ vendor_id: VID[k], data: d, simulated: true }))), "reg");
ok(await db.from("internal_history").upsert(Object.entries(world.internal_history).map(([k, d]) => ({ vendor_id: VID[k], data: d, bank_account_name: world.vendor_master_bank_account_name[k] || null }))), "hist");
await db.from("price_history").delete().neq("id", 0);
// Current contracts (FY 2026-27): Indrayani holds a full-year contract; Deccan a part-year one from October.
// Each price is stamped with the specification it was contracted for, so a changed item never matches.
const CONTRACT: Record<string, { ref: string; from: string; to: string }> = {
  indrayani: { ref: "VAL/PKG/RC-2026-014", from: "2026-04-01", to: "2027-03-31" },
  deccan: { ref: "VAL/PKG/RC-2026-047", from: "2026-10-01", to: "2027-03-31" },
};
const { specKey } = await import("../lib/baseline");
const specOf = (n: number) => specKey(r.lines.find((l: any) => l.line_no === n));
ok(await db.from("price_history").insert(world.price_history.map((h: any) => { const c = CONTRACT[VID[h.vendor_key]]; return { vendor_id: VID[h.vendor_key], line_no: h.line_no, line_code: `PKG-${1000 + h.line_no}`, spec_key: specOf(h.line_no), unit_price_inr: h.unit_price_inr, uom: h.uom, basis: h.basis, contract_ref: c?.ref ?? h.contract_ref, valid_from: c?.from ?? h.valid_from, valid_to: c?.to ?? h.valid_to, annual_qty_awarded: h.annual_qty_awarded }; })), "ph");
ok(await db.from("fx_rates").upsert(world.fx.map((f: any) => ({ pair: f.pair, rate: f.rate, as_of: f.as_of, source: f.source }))), "fx");

// outbound invitations (stubbed channel) so the timeline is complete
await db.from("messages").delete().eq("rfx_id", RFX);
const invites = world.vendors.map((v: any) => ({
  rfx_id: RFX, vendor_id: VID[v.key], direction: "out", kind: "invite", from_addr: "Priya Kulkarni <priya.kulkarni@vardhanappliances.example>", to_addr: `${v.contact} <${v.email}>`,
  subject: `RFQ ${r.ref}: ${r.title}`, body: `Dear ${v.contact},\n\nPlease find our enquiry for ${r.lines.length} corrugated packaging items with the supplier questionnaire. Kindly quote by ${r.due_on}.\n\nRegards,\nPriya Kulkarni`,
  sent_at: "2026-12-01T10:00:00+05:30", status: "sent", attachments: [{ name: "RFQ_VAL-RFQ-PKG-2026-031.xlsx", path: "", mime: "", size: 0 }],
}));
ok(await db.from("messages").insert(invites), "invites");

const cached = args.has("--with-cached");
for (const [k, vid] of Object.entries(VID)) {
  const dir = path.join("dataset/out/vendors", k);
  const em = JSON.parse(fs.readFileSync(path.join(dir, "email.json"), "utf8"));
  const atts = [];
  for (const n of em.attachments) {
    const p = `rfx/${RFX}/${vid}/response/${n}`;
    const data = fs.readFileSync(path.join(dir, n));
    ok(await db.storage.from("files").upload(p, data, { contentType: mime(n), upsert: true }), "upload " + n);
    atts.push({ name: n, path: p, mime: mime(n), size: data.length });
  }
  const ins = await db.from("messages").insert({ rfx_id: RFX, vendor_id: vid, direction: "in", kind: "response", from_addr: em.from, to_addr: em.to, subject: em.subject, body: em.body, sent_at: em.date, attachments: atts, status: cached ? "processed" : "received" }).select("id").single();
  ok(ins, "msg");
  if (cached && fs.existsSync(`dataset/cached/${k}.json`)) {
    const c = JSON.parse(fs.readFileSync(`dataset/cached/${k}.json`, "utf8"));
    ok(await db.from("extractions").insert({ rfx_id: RFX, vendor_id: vid, message_id: ins.data!.id, provider: c.provider, model: c.model, status: "done", result: { ...c.extraction, checks: c.checks }, duration_ms: c.ms, usage: c.usage }), "ex");
  }
  console.log("seeded", vid, atts.length, "attachments");
}
// prepared vendor replies for the clarification loop (delivered only when the buyer asks for them)
for (const k of fs.readdirSync("dataset/out/replies")) {
  const dir = path.join("dataset/out/replies", k);
  for (const n of fs.readdirSync(dir)) {
    const data = fs.readFileSync(path.join(dir, n));
    ok(await db.storage.from("files").upload(`demo-replies/${VID[k]}/${n}`, data, { contentType: n.endsWith(".json") ? "application/json" : mime(n), upsert: true }), "reply " + n);
  }
}
await db.from("audit_log").insert({ rfx_id: RFX, actor: "System", action: "seeded", detail: { cached } });
console.log("done");
