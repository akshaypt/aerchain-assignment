import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Inputs, StoredExtraction } from "./normalize";
import type { Message, Rfx, RfxLine, Question, Vendor } from "./types";
import { buildComparison } from "./normalize";

let _db: SupabaseClient | null = null;
export const db = () =>
  (_db ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } }));

export const DEMO_TODAY = process.env.DEMO_TODAY || "2026-12-15";

function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

export async function loadInputs(rfxId: string, extraOverrides: Inputs["overrides"] = []): Promise<Inputs> {
  const d = db();
  const [rfx, lines, qs, rv, msgs, exs, ovs, iss, reg, hist, ph, fx] = await Promise.all([
    d.from("rfx").select("*").eq("id", rfxId).single(),
    d.from("rfx_lines").select("*").eq("rfx_id", rfxId).order("line_no"),
    d.from("questionnaire").select("*").eq("rfx_id", rfxId).order("q_no"),
    d.from("rfx_vendors").select("vendor_id, vendors(*)").eq("rfx_id", rfxId),
    d.from("messages").select("*").eq("rfx_id", rfxId).order("sent_at"),
    d.from("extractions").select("id, message_id, created_at, result, status").eq("rfx_id", rfxId).eq("status", "done").order("created_at"),
    d.from("overrides").select("*").eq("rfx_id", rfxId).order("created_at"),
    d.from("issue_state").select("*").eq("rfx_id", rfxId),
    d.from("registry_records").select("*"),
    d.from("internal_history").select("*"),
    d.from("price_history").select("*"),
    d.from("fx_rates").select("*"),
  ]);
  const vendors = (must(rv, "vendors") as unknown as { vendors: Vendor }[]).map((x) => x.vendors).sort((a, b) => a.id.localeCompare(b.id));
  const order = ["deccan", "zentrix", "mekong", "kesarwadi", "indrayani"];
  vendors.sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
  const codes = new Set((must(lines, "lines") as RfxLine[]).map((l) => l.code));
  const registry: Inputs["registry"] = {};
  for (const r of must(reg, "registry") as { vendor_id: string; data: Record<string, unknown> }[]) registry[r.vendor_id] = r.data;
  const internal: Inputs["internal"] = {};
  for (const r of must(hist, "internal") as { vendor_id: string; data: Record<string, unknown> | null; bank_account_name: string | null }[]) internal[r.vendor_id] = r;
  return {
    rfx: must(rfx, "rfx") as Rfx,
    lines: (must(lines, "lines") as RfxLine[]).map((l) => ({ ...l, annual_qty: Number(l.annual_qty) })),
    questions: must(qs, "questionnaire") as Question[],
    vendors,
    messages: must(msgs, "messages") as Message[],
    extractions: must(exs, "extractions") as StoredExtraction[],
    overrides: [...(must(ovs, "overrides") as Inputs["overrides"]), ...extraOverrides],
    issueState: must(iss, "issues") as Inputs["issueState"],
    registry,
    internal,
    history: (must(ph, "history") as Inputs["history"]).filter((h) => codes.has(h.line_code)).map((h) => ({ ...h, unit_price_inr: Number(h.unit_price_inr), annual_qty_awarded: Number(h.annual_qty_awarded) })),
    fx: (must(fx, "fx") as Inputs["fx"]).map((f) => ({ ...f, rate: Number(f.rate) })),
    today: DEMO_TODAY,
  };
}

export async function loadComparison(rfxId: string, extraOverrides: Inputs["overrides"] = []) {
  const inp = await loadInputs(rfxId, extraOverrides);
  return { inp, cmp: buildComparison(inp) };
}

export async function audit(rfx_id: string, action: string, detail: Record<string, unknown> = {}, actor = "Priya Kulkarni") {
  await db().from("audit_log").insert({ rfx_id, action, detail, actor });
}

export function publicUrl(path: string) {
  return db().storage.from("files").getPublicUrl(path).data.publicUrl;
}
