import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [r, rv, m] = await Promise.all([
    db().from("rfx").select("id, ref, title, category, status, due_on, issued_on").order("created_at", { ascending: false }),
    db().from("rfx_vendors").select("rfx_id, vendor_id"),
    db().from("messages").select("rfx_id, vendor_id, direction, kind"),
  ]);
  const events = (r.data || []).map((e) => ({
    ...e,
    suppliers: (rv.data || []).filter((x) => x.rfx_id === e.id).length,
    responded: new Set((m.data || []).filter((x) => x.rfx_id === e.id && x.direction === "in" && x.kind === "response").map((x) => x.vendor_id)).size,
  }));
  return NextResponse.json({ events });
}
