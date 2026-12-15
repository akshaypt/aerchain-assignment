/**
 * What the RFQ quantities mean. Rate contracts quote against an estimated annual usage; other contracts
 * may run for a different period, and one-time buys state a firm total. Labels and RFQ wording follow it.
 */
export type QtyBasis = "annual" | "period" | "total";

export function qtyBasis(terms?: Record<string, unknown> | null): QtyBasis {
  const b = terms?.qty_basis;
  return b === "period" || b === "total" ? b : "annual";
}

export function qtyLabels(b: QtyBasis) {
  return {
    annual: { qty: "Est. annual qty", value: "Annual value", valueOf: "an annual value", basis: "Estimated annual quantity (rate contract)", short: "estimated annual" },
    period: { qty: "Qty for contract period", value: "Contract value", valueOf: "a contract value", basis: "Estimated quantity for the contract period", short: "estimated for the contract period" },
    total: { qty: "Total qty", value: "Total value", valueOf: "a total value", basis: "Firm total quantity (one-time purchase)", short: "firm total" },
  }[b];
}

/** Sentence for the invitation and RFQ so suppliers price on the right volume assumption. */
export function qtyClause(b: QtyBasis, variationPct = 25, period?: string) {
  if (b === "total") return "Quantities are firm totals for this purchase.";
  const what = b === "annual" ? "estimated annual requirements" : `estimated requirements for the contract period${period ? ` (${period})` : ""}`;
  return `Quantities are ${what}, given for pricing only and not a commitment; actual orders may vary by up to ±${variationPct}%.`;
}

export const labelsFor = (cmp: { rfx: { terms: Record<string, unknown> } }) => qtyLabels(qtyBasis(cmp.rfx.terms));
