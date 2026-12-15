import type { RfxLine } from "./types";

/**
 * Current-price baseline per item, whichever supplier held it.
 * - Matched by item code AND specification, never by line number: a changed size, ply or GSM has no baseline.
 * - Period-agnostic: uses the contracts in force at the latest contracted date for the item, whatever their length.
 * - Several suppliers on the same item: volume-weighted by their awarded quantities (what was actually paid on average).
 * - A supplier with a mid-term price revision: only its latest row counts.
 */
export type HistoryRow = { vendor_id: string; line_code: string; spec_key: string | null; unit_price_inr: number; contract_ref: string; annual_qty_awarded: number; valid_from: string; valid_to: string };
export type BaselineContract = { vendor_id: string; contract_ref: string; price: number; qty: number; valid_from: string; valid_to: string };
export type Baseline = { line_no: number; status: "matched" | "spec_changed" | "none"; price: number | null; contracts: BaselineContract[] };

export function specKey(l: Pick<RfxLine, "spec">): string {
  const s = l.spec || ({} as RfxLine["spec"]);
  const dims = [s.L_mm, s.W_mm, s.H_mm].filter((x) => x != null).join("x") || (s.sheet_mm || s.blank_mm || []).join("x");
  return [String(s.type || "").toUpperCase(), s.ply || "", dims, s.board_build_gsm || s.board_gsm || "", s.cells || ""].join("|");
}

export function computeBaseline(lines: RfxLine[], history: HistoryRow[]): Baseline[] {
  return lines.map((l) => {
    const rows = history.filter((h) => h.line_code === l.code);
    if (!rows.length) return { line_no: l.line_no, status: "none", price: null, contracts: [] };
    const key = specKey(l);
    const same = rows.filter((h) => !h.spec_key || h.spec_key === key);
    if (!same.length) return { line_no: l.line_no, status: "spec_changed", price: null, contracts: [] };
    // contracts in force at the most recent contracted date for this item
    const asOf = same.reduce((m, h) => (h.valid_to > m ? h.valid_to : m), "");
    const active = same.filter((h) => h.valid_from <= asOf && h.valid_to >= asOf);
    const latestPerVendor = new Map<string, HistoryRow>();
    for (const h of active) { const cur = latestPerVendor.get(h.vendor_id); if (!cur || h.valid_from > cur.valid_from) latestPerVendor.set(h.vendor_id, h); }
    const cs = [...latestPerVendor.values()];
    const qty = cs.reduce((s, h) => s + (h.annual_qty_awarded || 0), 0);
    const price = qty > 0 ? cs.reduce((s, h) => s + h.unit_price_inr * (h.annual_qty_awarded || 0), 0) / qty : cs.reduce((s, h) => s + h.unit_price_inr, 0) / cs.length;
    return {
      line_no: l.line_no, status: "matched", price: Math.round(price * 100) / 100,
      contracts: cs.map((h) => ({ vendor_id: h.vendor_id, contract_ref: h.contract_ref, price: h.unit_price_inr, qty: h.annual_qty_awarded, valid_from: h.valid_from, valid_to: h.valid_to })),
    };
  });
}
