import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";
import { fmtDate, todayIST } from "@/lib/dates";

export const dynamic = "force-dynamic";

const FROM = "Priya Kulkarni <priya.kulkarni@vardhanappliances.example>";
const SIGN = "\n\nRegards,\nPriya Kulkarni\nCategory Manager - Packaging, Vardhan Appliances Ltd";

/**
 * Invitation follow-ups. Email delivery is simulated; each message is recorded on the event.
 * remind: nudge suppliers who have not quoted. extend: move the deadline and tell the suppliers still quoting.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json();
  const d = db();
  const rfx = (await d.from("rfx").select("ref, title, due_on").eq("id", id).single()).data;
  if (!rfx) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  const [rv, msgs] = await Promise.all([
    d.from("rfx_vendors").select("vendor_id, vendors(id, name, contact, email)").eq("rfx_id", id),
    d.from("messages").select("vendor_id, direction, kind").eq("rfx_id", id),
  ]);
  const responded = new Set((msgs.data || []).filter((m) => m.direction === "in" && m.kind === "response").map((m) => m.vendor_id));
  type V = { id: string; name: string; contact: string | null; email: string };
  const pending = (rv.data || []).map((r) => r.vendors as unknown as V).filter((v) => v && !responded.has(v.id));
  const now = new Date().toISOString();

  if (b.action === "remind") {
    const ids = new Set<string>(b.vendor_ids || pending.map((v) => v.id));
    const to = pending.filter((v) => ids.has(v.id));
    if (!to.length) return NextResponse.json({ error: "Everyone selected has already responded." }, { status: 400 });
    const overdue = rfx.due_on && rfx.due_on < todayIST();
    await d.from("messages").insert(to.map((v) => ({
      rfx_id: id, vendor_id: v.id, direction: "out", kind: "reminder", from_addr: FROM, to_addr: `${v.contact || v.name} <${v.email}>`,
      subject: `Reminder: RFQ ${rfx.ref}`, sent_at: now, status: "sent", attachments: [], meta: { simulated: true },
      body: `Dear ${v.contact || "Sir/Madam"},\n\n${overdue ? `We have not yet received your quotation for ${rfx.title}, which was due on ${fmtDate(rfx.due_on)}. Please share it at the earliest, or let us know if you will not be quoting.` : `This is a reminder that quotations for ${rfx.title} are due by ${fmtDate(rfx.due_on)}. Please reply with your quotation in any format, or let us know if you will not be quoting.`}${SIGN}`,
    })));
    await audit(id, "reminder_sent", { vendor_ids: to.map((v) => v.id) }, "Priya Kulkarni");
    return NextResponse.json({ sent: to.length });
  }

  if (b.action === "extend") {
    const due = String(b.due_on || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due <= todayIST()) return NextResponse.json({ error: "Choose a new deadline after today." }, { status: 400 });
    if (rfx.due_on && due <= rfx.due_on && rfx.due_on > todayIST()) return NextResponse.json({ error: "The new deadline must be later than the current one." }, { status: 400 });
    await d.from("rfx").update({ due_on: due }).eq("id", id);
    if (b.notify !== false && pending.length) {
      await d.from("messages").insert(pending.map((v) => ({
        rfx_id: id, vendor_id: v.id, direction: "out", kind: "deadline_change", from_addr: FROM, to_addr: `${v.contact || v.name} <${v.email}>`,
        subject: `Deadline extended: RFQ ${rfx.ref}`, sent_at: now, status: "sent", attachments: [], meta: { simulated: true },
        body: `Dear ${v.contact || "Sir/Madam"},\n\nThe deadline for quotations for ${rfx.title} has been extended to ${fmtDate(due)}.${b.reason ? ` ${String(b.reason).trim()}` : ""} Please reply with your quotation in any format by then.${SIGN}`,
      })));
    }
    await audit(id, "deadline_extended", { from: rfx.due_on, to: due, notified: b.notify !== false ? pending.length : 0, reason: b.reason || null }, "Priya Kulkarni");
    return NextResponse.json({ due_on: due, notified: b.notify !== false ? pending.length : 0 });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
