// One-off: stamp each contract price with the specification of the item it was contracted for.
import fs from "fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) if (l.includes("=")) process.env[l.slice(0, l.indexOf("="))] = l.slice(l.indexOf("=") + 1);
const { db } = await import("../lib/db");
const { specKey } = await import("../lib/baseline");
const lines = (await db().from("rfx_lines").select("code, spec").eq("rfx_id", "rfq-2026-031")).data!;
for (const l of lines) {
  const r = await db().from("price_history").update({ spec_key: specKey(l as never) }).eq("line_code", l.code);
  if (r.error) throw r.error;
}
console.log("stamped", lines.length, "item codes; sample:", specKey(lines[0] as never));
