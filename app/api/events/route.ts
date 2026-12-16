import { NextResponse } from "next/server";
import { todayIST } from "@/lib/dates";
import { lintDraft } from "@/lib/draft";
import { db } from "@/lib/db";
import { publishDraft } from "@/lib/publish";
import type { Draft } from "@/lib/draft";

export const dynamic = "force-dynamic";

export async function GET() {
  const [r, rv, m] = await Promise.all([
    db().from("rfx").select("id, ref, title, category, status, due_on, issued_on, created_at").order("created_at", { ascending: false }),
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

export async function POST(req: Request) {
  const { draft, supplier_ids, message } = (await req.json()) as { draft: Draft; supplier_ids: string[]; message: string };
  if (!draft?.title?.trim()) return NextResponse.json({ error: "Add an RFQ title before publishing." }, { status: 400 });
  if (!draft.due_on) return NextResponse.json({ error: "Set a response deadline before publishing." }, { status: 400 });
  const scoring = lintDraft(draft).find((l) => l.key === "scoring" && !l.ok);
  if (scoring) return NextResponse.json({ error: `${scoring.label}. Set questionnaire points and scoring rules before publishing.` }, { status: 400 });
  if (draft.due_on <= todayIST()) return NextResponse.json({ error: "The response deadline has passed. Set a future date before publishing." }, { status: 400 });
  if (!draft.lines?.length) return NextResponse.json({ error: "Add at least one line item before publishing." }, { status: 400 });
  if (!draft.questionnaire?.length) return NextResponse.json({ error: "Add a supplier questionnaire before publishing." }, { status: 400 });
  // the RFQ must be complete: every comparability check passes, nothing left assumed or blank
  const open = lintDraft(draft).filter((l) => !l.ok);
  if (open.length) return NextResponse.json({ error: `The RFQ is not complete. Resolve before publishing: ${open.map((l) => l.label).join("; ")}.` }, { status: 400 });
  if (!supplier_ids?.length) return NextResponse.json({ error: "Select at least one supplier." }, { status: 400 });
  try {
    return NextResponse.json(await publishDraft(draft, supplier_ids, message || ""));
  } catch (e) {
    console.error("[publish]", e);
    return NextResponse.json({ error: "The event could not be published. Please try again." }, { status: 500 });
  }
}
