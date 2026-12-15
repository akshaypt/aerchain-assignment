import { gstinValid } from "./normalize";

/**
 * Supplier KYB (know your business). Inviting a supplier to quote does not need KYB;
 * awarding and raising a PO does. Registry checks are re-run on every load (continuous
 * monitoring), so a supplier verified years ago still turns Blocked if its GST is cancelled today.
 */
export type KybRecord = { onboarded_on?: string; bank_verified_on?: string; docs?: string[]; invited_on?: string; last_review?: string };
export type KybItem = { label: string; status: "done" | "pending" | "fail" | "n/a"; detail: string; source: string };
export type KybSummary = { status: "verified" | "pending" | "blocked"; label: string; detail: string; items: KybItem[]; pending: string[]; onboarded_on: string | null };

type Reg = {
  gst?: { legal_name: string; status: string; cancelled_on?: string; cancellation_reason?: string; registered_on?: string };
  mca?: { cin: string; status: string; incorporated_on: string };
  udyam?: { udyam_no: string; category: string } | null;
  debarment?: { list: string; detail: string }[];
};

const IN_DOCS = ["PAN card", "GST certificate", "Cancelled cheque", "Vendor registration form"];
const OVERSEAS_DOCS = ["Business registration certificate", "Bank reference letter", "Vendor registration form"];

export function kybSummary(v: { country: string; gstin: string | null; pan: string | null; kyb?: KybRecord | null }, regIn: Record<string, unknown> | undefined): KybSummary {
  const k = v.kyb || {};
  const reg = (regIn || {}) as Reg;
  const docs = new Set(k.docs || []);
  const items: KybItem[] = [];
  const overseas = v.country !== "IN";

  if (!overseas) {
    if (!v.gstin) items.push({ label: "GST registration", status: "pending", detail: "GSTIN not provided", source: "Supplier" });
    else if (!gstinValid(v.gstin)) items.push({ label: "GST registration", status: "fail", detail: `${v.gstin} fails the GSTIN checksum`, source: "Computed" });
    else if (!reg.gst) items.push({ label: "GST registration", status: "pending", detail: "Not yet checked on the GST portal", source: "GST portal (simulated)" });
    else if (reg.gst.status === "Active") items.push({ label: "GST registration", status: "done", detail: `Active. Registered to ${reg.gst.legal_name}`, source: "GST portal (simulated)" });
    else items.push({ label: "GST registration", status: "fail", detail: `${reg.gst.status}${reg.gst.cancelled_on ? ` on ${reg.gst.cancelled_on}` : ""}${reg.gst.cancellation_reason ? `: ${reg.gst.cancellation_reason}` : ""}`, source: "GST portal (simulated)" });

    const pan = v.gstin && gstinValid(v.gstin) ? v.gstin.slice(2, 12) : v.pan;
    if (pan) items.push({ label: "PAN", status: "done", detail: `${pan}, taken from the GSTIN${pan[3] === "P" ? " (individual: proprietorship)" : pan[3] === "C" ? " (company)" : ""}`, source: "Computed" });
    else items.push({ label: "PAN", status: "pending", detail: "Not provided", source: "Supplier" });

    if (reg.mca) items.push({ label: "Company registration", status: reg.mca.status === "Active" ? "done" : "fail", detail: `${reg.mca.status} on MCA. CIN ${reg.mca.cin}, incorporated ${reg.mca.incorporated_on}`, source: "MCA21 (simulated)" });
    else if (pan?.[3] === "P" || pan?.[3] === "F") items.push({ label: "Company registration", status: "n/a", detail: pan[3] === "P" ? "Proprietorship. Not registered with MCA" : "Partnership firm. Not registered with MCA", source: "Computed" });
    else items.push({ label: "Company registration", status: "pending", detail: "Not yet checked on MCA", source: "MCA21 (simulated)" });

    items.push(reg.udyam
      ? { label: "MSME (Udyam)", status: "done", detail: `${reg.udyam.category} enterprise, ${reg.udyam.udyam_no}. Payment within 45 days applies`, source: "Udyam (simulated)" }
      : { label: "MSME (Udyam)", status: "n/a", detail: "Not registered as MSME", source: "Udyam (simulated)" });
  } else {
    items.push({ label: "Business registration", status: docs.has("Business registration certificate") ? "done" : "pending", detail: docs.has("Business registration certificate") ? "Certificate received. Indian registries do not apply" : "Home-country registration certificate not received", source: "Supplier documents" });
    items.push({ label: "Credit report", status: k.onboarded_on ? "done" : "pending", detail: k.onboarded_on ? "Reviewed at onboarding" : "D&B or equivalent report not yet obtained", source: "Third party" });
  }

  for (const d of reg.debarment || []) items.push({ label: "Debarment", status: "fail", detail: `${d.list}: ${d.detail}`, source: "Debarment lists (simulated)" });

  items.push(k.bank_verified_on
    ? { label: "Bank account", status: "done", detail: `Verified on ${k.bank_verified_on}. Account name matches the legal name`, source: "Penny-drop check (simulated)" }
    : { label: "Bank account", status: "pending", detail: "Awaiting cancelled cheque or bank letter for verification", source: "Penny-drop check (simulated)" });

  const need = overseas ? OVERSEAS_DOCS : IN_DOCS;
  const missing = need.filter((d) => !docs.has(d));
  items.push({ label: "Documents", status: missing.length ? "pending" : "done", detail: missing.length ? `Missing: ${missing.join(", ")}` : `${need.length} of ${need.length} received`, source: "Supplier documents" });

  const fails = items.filter((i) => i.status === "fail");
  const pending = items.filter((i) => i.status === "pending").map((i) => i.label);
  if (fails.length) return { status: "blocked", label: "Blocked", detail: fails.map((f) => `${f.label}: ${f.detail}`).join("; "), items, pending, onboarded_on: k.onboarded_on || null };
  if (k.onboarded_on && !pending.length) return { status: "verified", label: "Verified", detail: `Onboarded ${k.onboarded_on}. Registry checks re-run today`, items, pending, onboarded_on: k.onboarded_on };
  return { status: "pending", label: "KYB pending", detail: pending.length ? `Pending: ${pending.join(", ")}` : "Awaiting approval", items, pending, onboarded_on: k.onboarded_on || null };
}
