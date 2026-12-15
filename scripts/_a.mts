import fs from "fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) if (l.includes("=")) process.env[l.slice(0, l.indexOf("="))] = l.slice(l.indexOf("=") + 1);
const { loadComparison } = await import("../lib/db");
const { runAnalyst } = await import("../lib/analyst");
const { inp, cmp } = await loadComparison("rfq-2026-031");
const q = process.argv[2] || "What if we split it, cheapest per line, but only among vendors who cleared the quality questionnaire?";
const t0 = Date.now();
const out = await runAnalyst({ rfxId: "rfq-2026-031", inp, cmp, history: [{ role: "user", content: q }], onEvent: (e: any) => {
  if (e.type === "tool_call") console.log("CALL", e.name, JSON.stringify(e.input).slice(0, 300));
  else if (e.type === "artifact") console.log("ARTIFACT", e.artifact.kind, e.artifact.title);
  else if (e.type === "done") { console.log("DONE", e.model, JSON.stringify(e.usage), Date.now() - t0, "ms"); import("../lib/cost").then((c) => console.log("COST ₹", c.costInr(e.model, e.usage))); }
}});
console.log("\n" + out);
