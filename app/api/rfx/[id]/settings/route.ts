import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  const cur = (await db().from("rfx").select("assumptions").eq("id", id).single()).data?.assumptions || {};
  const next = { ...cur, ...b.assumptions };
  await db().from("rfx").update({ assumptions: next }).eq("id", id);
  if (b.fx_usd_inr) await db().from("fx_rates").update({ rate: b.fx_usd_inr, source: "Buyer-set rate", as_of: new Date().toISOString().slice(0, 10) }).eq("pair", "USD/INR");
  await audit(id, "assumptions_changed", b);
  return NextResponse.json({ ok: true });
}
