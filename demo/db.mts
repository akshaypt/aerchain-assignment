import fs from "fs";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const cmd = process.argv[2];
const d = await db.from("award_decisions").select("id, version, status, decided_at").eq("rfx_id", "rfq-2026-031");
console.log("decisions", d.data);
if (cmd === "clean") {
  await db.from("award_decisions").delete().eq("rfx_id", "rfq-2026-031");
  await db.from("audit_log").delete().eq("rfx_id", "rfq-2026-031").in("action", ["award_decided", "award_submitted", "award_approved", "analyst_question"]);
  console.log("cleaned");
}
