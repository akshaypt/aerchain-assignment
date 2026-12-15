/** Token pricing (USD per 1M tokens, paid tier) and cost logging for every AI call. */
import { db } from "./db";

const PRICES: Record<string, { in: number; out: number }> = {
  "gemini-3-flash-preview": { in: 0.5, out: 3.0 },
  "gemini-4-hydrogen": { in: 1.5, out: 7.5 },
  "gemini-3.8-flash": { in: 0.75, out: 3.75 },
  "gemini-3.6-flash": { in: 0.75, out: 3.75 },
  "gemini-3.5-flash": { in: 0.75, out: 3.75 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5 },
  "gemini-4-carbon": { in: 4, out: 20 },
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
};
const USD_INR = 88.4;

export type UsageLog = { input: number; output: number; reasoning?: number; calls?: number };

export function costInr(model: string, u: UsageLog) {
  const p = PRICES[model.replace(/^models\//, "")] || { in: 1.5, out: 7.5 };
  return Math.round(((u.input * p.in + u.output * p.out) / 1e6) * USD_INR * 100) / 100;
}

export async function logUsage(rfxId: string | null, feature: string, model: string, u: UsageLog) {
  const cost = costInr(model, u);
  console.log(`[ai-cost] ${feature} model=${model} calls=${u.calls ?? 1} in=${u.input} out=${u.output} reasoning=${u.reasoning ?? 0} cost=₹${cost}`);
  try {
    await db().from("audit_log").insert({ rfx_id: rfxId, actor: "AI", action: "ai_usage", detail: { feature, model, ...u, cost_inr: cost } });
  } catch { /* logging must never break the feature */ }
  return cost;
}
