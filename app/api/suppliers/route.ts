import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kybSummary } from "@/lib/kyb";
import { gstinValid, STATE_CODES } from "@/lib/normalize";

export const dynamic = "force-dynamic";

/** Supplier directory with event participation and current KYB status. */
export async function GET() {
  const [v, rv, reg] = await Promise.all([
    db().from("vendors").select("*").order("name"),
    db().from("rfx_vendors").select("rfx_id, vendor_id, invited_at"),
    db().from("registry_records").select("vendor_id, data"),
  ]);
  const suppliers = (v.data || []).map((x) => {
    const events = (rv.data || []).filter((r) => r.vendor_id === x.id);
    const data = (reg.data || []).find((r) => r.vendor_id === x.id)?.data as Record<string, unknown> | undefined;
    return { ...x, events: events.length, last_event: events.map((e) => e.rfx_id).at(-1) || null, kyb_summary: kybSummary(x, data) };
  });
  return NextResponse.json({ suppliers });
}

/**
 * Invite a new supplier. Registry checks run immediately (GST portal and MCA are simulated in this
 * prototype; the GSTIN checksum, PAN and state derivation are real). The supplier starts as KYB pending:
 * bank verification and documents come from the supplier after the invitation.
 */
export async function POST(req: Request) {
  const b = await req.json();
  const name = String(b.name || "").trim();
  const email = String(b.email || "").trim();
  const overseas = b.country && b.country !== "IN";
  const gstin = String(b.gstin || "").replace(/\s/g, "").toUpperCase();
  if (!name) return NextResponse.json({ error: "Enter the supplier's legal name." }, { status: 400 });
  if (!overseas && !gstin) return NextResponse.json({ error: "Enter the supplier's GSTIN." }, { status: 400 });
  if (!overseas && !gstinValid(gstin)) return NextResponse.json({ error: "This GSTIN is not valid. Check it for typos: it is 15 characters and the last one is a check digit." }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const d = db();
  if (gstin) {
    const dup = await d.from("vendors").select("name").eq("gstin", gstin).maybeSingle();
    if (dup.data) return NextResponse.json({ error: `This GSTIN already belongs to ${dup.data.name} in the directory.` }, { status: 409 });
  }
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || `supplier-${Date.now()}`;
  const exists = await d.from("vendors").select("id").eq("id", id).maybeSingle();
  if (exists.data) return NextResponse.json({ error: "A supplier with this name already exists in the directory." }, { status: 409 });
  const short = name.replace(/\s+(pvt\.?|private)?\s*(ltd\.?|limited|llp|co\.?)\.?$/i, "").trim();
  const pan = gstin ? gstin.slice(2, 12) : null;
  const state = gstin ? STATE_CODES[gstin.slice(0, 2)] || "Other" : null;
  const today = new Date().toISOString().slice(0, 10);
  const kyb = { invited_on: today, docs: [] as string[] };
  const r = await d.from("vendors").insert({
    id, name, short, contact: String(b.contact || "").trim() || null, email, city: String(b.city || "").trim() || null,
    state: state || String(b.country_name || "Overseas"), country: overseas ? String(b.country) : "IN", gstin: gstin || null, pan, tax_id: overseas ? String(b.tax_id || "").trim() || null : null, kyb,
  }).select("*").single();
  if (r.error) return NextResponse.json({ error: "The supplier could not be added. Please try again." }, { status: 500 });

  // simulated registry lookup (a real build would call the GST and MCA APIs through a KYC provider)
  let registry: Record<string, unknown> | undefined;
  if (gstin) {
    registry = {
      gst: { gstin, legal_name: name.toUpperCase(), status: "Active", registered_on: "2019-07-01", returns_filed_last_12m: 12, state },
      mca: pan![3] === "C" ? { cin: `U21000${gstin.slice(0, 2) === "27" ? "MH" : "XX"}2015PTC${String(parseInt(gstin.slice(7, 11), 10) * 37).padStart(6, "0").slice(0, 6)}`, status: "Active", incorporated_on: "2015-06-12", paid_up_capital_inr: 1000000, director_disqualified: false } : null,
      udyam: null, litigation: [], debarment: [],
    };
    await d.from("registry_records").upsert({ vendor_id: id, data: registry, simulated: true });
  }
  return NextResponse.json({ supplier: { ...r.data, events: 0, last_event: null, kyb_summary: kybSummary(r.data, registry) } });
}
