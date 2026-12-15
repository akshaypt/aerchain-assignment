/**
 * Run the analyst's tools directly, without a model.
 *   npx tsx --env-file=.env.local scripts/analyst-cli.mts <rfxId> system
 *   npx tsx --env-file=.env.local scripts/analyst-cli.mts <rfxId> <tool> '<json input>'
 *   npx tsx --env-file=.env.local scripts/analyst-cli.mts <rfxId> multi '[{"name":"<tool>","input":{...}}, ...]'   (one session, like one answer)
 */
import { loadComparison } from "../lib/db";
import { analystSystem, analystTools } from "../lib/analyst";

const [rfxId, tool, json] = process.argv.slice(2);
const { inp, cmp } = await loadComparison(rfxId);
if (tool === "system") {
  console.log(analystSystem(cmp));
} else {
  const tools = await analystTools({ rfxId, inp, cmp, emit: (a) => console.error(`[artifact ${a.kind}] ${a.title}`) });
  const calls = tool === "multi" ? (JSON.parse(json) as { name: string; input: Record<string, unknown> }[]) : [{ name: tool, input: JSON.parse(json || "{}") }];
  for (const c of calls) {
    const t = tools.find((x) => x.name === c.name);
    if (!t) throw new Error(`No tool ${c.name}`);
    console.log(JSON.stringify(await t.run(c.input), null, 1));
  }
}
