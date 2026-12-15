import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Simulates the supplier finishing onboarding: documents uploaded and the bank account
 * verified by a penny-drop check. Registry checks still decide the final status, so a
 * supplier with a cancelled GST stays Blocked.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ vid: string }> }) {
  const { vid } = await ctx.params;
  const d = db();
  const v = await d.from("vendors").select("country, kyb").eq("id", vid).single();
  if (v.error) return NextResponse.json({ error: "Supplier not found." }, { status: 404 });
  const today = new Date().toISOString().slice(0, 10);
  const docs = v.data.country === "IN" ? ["PAN card", "GST certificate", "Cancelled cheque", "Vendor registration form"] : ["Business registration certificate", "Bank reference letter", "Vendor registration form"];
  const kyb = { ...(v.data.kyb || {}), docs, bank_verified_on: today, onboarded_on: today };
  await d.from("vendors").update({ kyb }).eq("id", vid);
  await d.from("audit_log").insert({ rfx_id: null, action: "kyb_completed", actor: "Priya Kulkarni", detail: { vendor_id: vid, simulated: true } });
  return NextResponse.json({ ok: true });
}
