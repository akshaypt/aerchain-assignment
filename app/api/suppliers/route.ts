import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Supplier directory, with each supplier's most recent event participation and risk level. */
export async function GET() {
  const [v, rv, reg] = await Promise.all([
    db().from("vendors").select("*").order("name"),
    db().from("rfx_vendors").select("rfx_id, vendor_id, invited_at"),
    db().from("registry_records").select("vendor_id, data"),
  ]);
  const suppliers = (v.data || []).map((x) => {
    const events = (rv.data || []).filter((r) => r.vendor_id === x.id);
    const g = (reg.data || []).find((r) => r.vendor_id === x.id)?.data as { gst?: { status?: string } } | undefined;
    return { ...x, events: events.length, last_event: events.map((e) => e.rfx_id).at(-1) || null, gst_status: g?.gst?.status || null };
  });
  return NextResponse.json({ suppliers });
}

export async function POST(req: Request) {
  const b = await req.json();
  const name = String(b.name || "").trim();
  const email = String(b.email || "").trim();
  if (!name) return NextResponse.json({ error: "Enter the company name." }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || `supplier-${Date.now()}`;
  const exists = await db().from("vendors").select("id").eq("id", id).maybeSingle();
  if (exists.data) return NextResponse.json({ error: "A supplier with this name already exists in the directory." }, { status: 409 });
  const short = name.replace(/\s+(pvt\.?|private)?\s*(ltd\.?|limited|llp|co\.?)\.?$/i, "").trim();
  const r = await db().from("vendors").insert({ id, name, short, contact: String(b.contact || "").trim() || null, email, city: String(b.city || "").trim() || null, state: "Maharashtra", country: "IN", gstin: String(b.gstin || "").trim().toUpperCase() || null, pan: null }).select("*").single();
  if (r.error) return NextResponse.json({ error: "The supplier could not be added. Please try again." }, { status: 500 });
  return NextResponse.json({ supplier: { ...r.data, events: 0, last_event: null, gst_status: null } });
}
