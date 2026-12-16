/** Turns an RFQ draft into a published sourcing event: event, line items, questionnaire, invited suppliers and invitations. */
import { db, audit } from "./db";
import type { Draft, DraftLine } from "./draft";
import { normalizeCondition, normalizeRule } from "./scoring";
import { usesKnockouts, usesScore } from "./types";

const LINER_TAKE_UP = 1.45;

function boardGsm(build: string | null, ply: number | null): number {
  const n = (build || "").split(/[^0-9]+/).filter(Boolean).map(Number);
  if (!n.length) return ply === 7 ? 1369 : ply === 5 ? 858 : 474;
  return Math.round(n.reduce((s, v, i) => s + (i % 2 === 0 ? v : v * LINER_TAKE_UP), 0) * 10) / 10;
}

function lineType(l: DraftLine) {
  const t = `${l.item_type} ${l.description}`.toLowerCase();
  if (/mailer|die.?cut/.test(t)) return "MAILER";
  if (/partition|divider/.test(t)) return "PARTITION";
  if (/pad|sheet/.test(t)) return "PAD";
  if (/sleeve/.test(t)) return "SLEEVE";
  return "RSC";
}

function spec(l: DraftLine) {
  const type = lineType(l);
  const s: Record<string, unknown> = { type, ply: l.ply || 3, board_build_gsm: l.board_gsm || undefined, board_gsm: boardGsm(l.board_gsm, l.ply) };
  if (type === "PAD" && l.L_mm && l.W_mm) s.sheet_mm = [l.L_mm, l.W_mm];
  else if (l.L_mm && l.W_mm && l.H_mm) Object.assign(s, { L_mm: l.L_mm, W_mm: l.W_mm, H_mm: l.H_mm });
  return s;
}

export async function publishDraft(draft: Draft, supplierIds: string[], message: string) {
  const d = db();
  const now = new Date();
  const id = `rfq-${now.getTime().toString(36)}`;
  const year = now.getFullYear();
  const count = ((await d.from("rfx").select("id", { count: "exact", head: true })).count || 0) + 31;
  // keep the reference printed on the buyer's own RFQ document, so suppliers' replies match it; otherwise number it
  const own = (draft.ref || "").trim();
  const taken = own ? (await d.from("rfx").select("id", { count: "exact", head: true }).eq("ref", own)).count : 1;
  const ref = own && !taken ? own : `VAL/RFQ/PKG/${year}-${String(count).padStart(3, "0")}`;
  const base = (await d.from("rfx").select("assumptions, buyer").eq("id", "rfq-2026-031").single()).data;
  // the questionnaire is published exactly as the buyer chose to use it: pass/fail flags and points only where they count
  const mode = draft.q_mode || (draft.questionnaire.length ? "both" : "none");
  const koOn = usesKnockouts(mode), scoreOn = usesScore(mode);
  const qs = draft.questionnaire.map((q, i) => {
    const ko = koOn && q.knockout;
    return { ...q, q_no: i + 1, knockout: ko, weight: ko || !scoreOn ? 0 : q.weight || 0,
      rule: q.type !== "number" ? (ko || !scoreOn ? null : q.rule?.trim() || null) : ko ? normalizeCondition(q.rule) : scoreOn ? normalizeRule(q.rule?.trim() || null, q.weight || 0) : null };
  });
  const maxScore = qs.reduce((s, q) => s + q.weight, 0);

  const ins = await d.from("rfx").insert({
    id, ref, title: draft.title || "Untitled RFQ", category: draft.category || "Corrugated packaging", currency: draft.currency || "INR", status: "published",
    buyer: base?.buyer || {}, assumptions: base?.assumptions || {},
    terms: { delivery: draft.delivery_terms, price_basis: draft.price_basis, payment: draft.payment_terms, validity: draft.validity, quality: draft.other_terms.join("; "), freight: draft.freight, quote_unit: draft.quote_unit, qty_basis: draft.qty_basis || "annual", qty_variation_pct: String(draft.qty_variation_pct ?? 25) },
    pass_rule: { min_score: scoreOn ? Math.round(maxScore * ((draft.pass_mark ?? 0) / 100)) : 0, max_score: maxScore, knockouts_must_be_verified_yes: koOn, mode },
    issued_on: now.toISOString().slice(0, 10), due_on: draft.due_on || null,
  });
  if (ins.error) throw new Error(ins.error.message);
  if (draft.lines.length) {
    const r = await d.from("rfx_lines").insert(draft.lines.map((l, i) => ({ rfx_id: id, line_no: l.line_no || i + 1, code: `PKG-${2000 + (l.line_no || i + 1)}`, description: l.description || `Item ${i + 1}`, uom: /set/i.test(l.uom) ? "set" : "piece", annual_qty: l.annual_qty || 0, spec: spec(l) })));
    if (r.error) throw new Error(r.error.message);
  }
  if (qs.length) {
    const r = await d.from("questionnaire").insert(qs.map((q) => ({ rfx_id: id, q_no: q.q_no, text: q.text, type: q.type, knockout: q.knockout, weight: q.weight, rule: q.rule })));
    if (r.error) throw new Error(r.error.message);
  }
  const vendors = (await d.from("vendors").select("*").in("id", supplierIds)).data || [];
  await d.from("rfx_vendors").insert(vendors.map((v) => ({ rfx_id: id, vendor_id: v.id, status: "invited", invited_at: now.toISOString() })));
  await d.from("messages").insert(vendors.map((v) => ({
    rfx_id: id, vendor_id: v.id, direction: "out", kind: "invite", from_addr: "Priya Kulkarni <priya.kulkarni@vardhanappliances.example>", to_addr: `${v.contact} <${v.email}>`,
    subject: `RFQ ${ref}: ${draft.title}`, body: withOnboarding(message.replace(/\{contact\}/g, v.contact || "Sir/Madam").replace(/\{supplier\}/g, v.name), v), sent_at: now.toISOString(), status: "sent",
    attachments: [{ name: `${ref.replace(/\//g, "-")}.xlsx`, path: "", mime: "", size: 0 }],
  })));
  await audit(id, "event_published", { ref, suppliers: vendors.map((v) => v.id), lines: draft.lines.length, questions: qs.length });
  return { id, ref };
}

/** New suppliers get an onboarding (KYB) request with their invitation. Quoting does not wait for it; a PO does. */
function withOnboarding(body: string, v: { country: string; kyb?: { onboarded_on?: string } | null }) {
  if (v.kyb?.onboarded_on) return body;
  const docs = v.country === "IN" ? "PAN card, GST certificate, a cancelled cheque and the signed vendor registration form" : "your business registration certificate, a bank reference letter and the signed vendor registration form";
  const note = `\n\nAs you are new to our supplier base, please also complete supplier onboarding by sharing ${docs}. You can quote before onboarding is complete; purchase orders are issued only after it is.`;
  const i = body.lastIndexOf("\n\nRegards");
  return i > 0 ? body.slice(0, i) + note + body.slice(i) : body + note;
}
