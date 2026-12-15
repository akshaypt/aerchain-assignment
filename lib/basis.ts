import type { Cell } from "./types";

/** The one thing a buyer should know about how a price was arrived at, in a few words. */
export function priceBasis(c: Pick<Cell, "confidence" | "reasons">): string {
  const r = c.reasons.join(" | ");
  if (c.confidence === "high") return /override/i.test(r) ? "Verified by buyer" : "As quoted";
  if (c.confidence === "low") {
    if (/hard to read/i.test(r)) return "Unclear in source";
    if (/second read not available/i.test(r)) return "Single read of photo";
    return "Needs review";
  }
  if (/current contract/i.test(r)) return "From current contract";
  if (/Converted from USD/i.test(r)) return "Converted from USD";
  if (/Per-kg/i.test(r)) return "Converted from per-kg";
  if (/corrected by hand/i.test(r)) return "Hand-corrected figure";
  if (/second read not available/i.test(r)) return "Single read of photo";
  if (/Line match/i.test(r)) return "Item match inferred";
  if (/Freight not stated/i.test(r)) return "Freight estimated";
  if (/GST basis/i.test(r)) return "GST basis assumed";
  return "Includes an assumption";
}
