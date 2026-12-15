/**
 * Provider-agnostic LLM layer.
 *  - LLM_PROVIDER=gemini : Gemini via its OpenAI-compatible endpoint (free tier, used while building)
 *  - LLM_PROVIDER=claude : Claude via the official Anthropic SDK (used for the demo)
 * Two capabilities only: structured extraction (generateJSON) and a tool-using agent loop (runAgent).
 */
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

export type Part =
  | { type: "text"; text: string }
  | { type: "image"; mime: string; base64: string }
  | { type: "pdf"; base64: string };

export type Provider = "gemini" | "claude";
export const provider = (): Provider => (process.env.LLM_PROVIDER === "claude" ? "claude" : "gemini");

// Free-tier Gemini models have small per-model daily quotas and frequent 503s, so we walk a fallback chain.
const GEMINI_CHAIN = {
  extract: (process.env.GEMINI_EXTRACT_MODELS || "gemini-4-hydrogen,gemini-3-flash-preview,gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash").split(","),
  agent: (process.env.GEMINI_AGENT_MODELS || "gemini-3-flash-preview,gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite").split(","),
};
const MODELS = {
  gemini: { extract: GEMINI_CHAIN.extract[0], agent: GEMINI_CHAIN.agent[0] },
  claude: { extract: process.env.CLAUDE_EXTRACT_MODEL || "claude-opus-5-5", agent: process.env.CLAUDE_AGENT_MODEL || "claude-sonnet-5-5" },
};
export const modelFor = (task: "extract" | "agent") => MODELS[provider()][task];

function assertConfigured() {
  if (provider() === "gemini" && !process.env.GEMINI_API_KEY) throw new Error("The AI service is not configured for this environment. Add an API key in the deployment settings.");
  if (provider() === "claude" && !process.env.ANTHROPIC_API_KEY) throw new Error("The AI service is not configured for this environment. Add an API key in the deployment settings.");
}

let _gemini: OpenAI | null = null;
const gemini = () =>
  (_gemini ??= new OpenAI({
    apiKey: process.env.GEMINI_API_KEY || "proxy-injected",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    maxRetries: 0, // retries and model fallback are handled by geminiChain
    timeout: 150_000,
  }));
let _claude: Anthropic | null = null;
const claude = () => (_claude ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 }));

export type Usage = { input: number; output: number; reasoning?: number; calls?: number };
export type Effort = "low" | "medium" | "high";

// ------------------------------------------------------------------ structured output
export async function generateJSON<T>(opts: {
  system: string;
  parts: Part[];
  schema: Record<string, unknown>;
  schemaName: string;
  task?: "extract" | "agent";
  maxTokens?: number;
  effort?: Effort;
}): Promise<{ data: T; usage: Usage; model: string; provider: Provider }> {
  assertConfigured();
  const model = modelFor(opts.task || "extract");
  if (provider() === "gemini") {
    const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = opts.parts.map((p) =>
      p.type === "text"
        ? { type: "text", text: p.text }
        : p.type === "image"
          ? { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.base64}` } }
          : { type: "image_url", image_url: { url: `data:application/pdf;base64,${p.base64}` } },
    );
    const r = await geminiChain(opts.task || "extract", (m) =>
      gemini().chat.completions.create({
        model: m,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content },
        ],
        response_format: { type: "json_schema", json_schema: { name: opts.schemaName, schema: opts.schema, strict: true } },
        ...(opts.effort ? { reasoning_effort: opts.effort } : {}),
        ...(opts.maxTokens ? { max_completion_tokens: opts.maxTokens } : {}),
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming),
    );
    const text = r.choices[0]?.message?.content || "";
    return { data: parseJSON<T>(text), usage: usageOf(r.usage), model: r.model || model, provider: "gemini" };
  }
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = opts.parts.map((p) =>
    p.type === "text"
      ? { type: "text", text: p.text }
      : p.type === "image"
        ? { type: "image", source: { type: "base64", media_type: p.mime as "image/jpeg", data: p.base64 } }
        : { type: "document", source: { type: "base64", media_type: "application/pdf", data: p.base64 } },
  );
  const stream = claude().beta.messages.stream({
    model,
    max_tokens: opts.maxTokens || 32000,
    system: opts.system,
    messages: [{ role: "user", content }],
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: opts.schema } },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming);
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Model declined the request");
  const text = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return { data: parseJSON<T>(text), usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens }, model, provider: "claude" };
}

function usageOf(u: OpenAI.Completions.CompletionUsage | undefined): Usage {
  // Gemini bills thinking tokens as output but leaves them out of completion_tokens; total - prompt is what is billed.
  const input = u?.prompt_tokens || 0;
  const visible = u?.completion_tokens || 0;
  const billedOut = Math.max(visible, (u?.total_tokens || 0) - input);
  return { input, output: billedOut, reasoning: billedOut - visible, calls: 1 };
}

function parseJSON<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?/, "").replace(/```$/, "").trim();
  return JSON.parse(t) as T;
}

/** Try each Gemini model in the chain; on quota (429) or overload (503) move to the next. Within a conversation, stick to one model. */
async function geminiChain<T extends { model?: string }>(task: "extract" | "agent", call: (model: string) => Promise<T>, pinned?: string): Promise<T> {
  const chain = pinned ? [pinned, ...GEMINI_CHAIN[task].filter((m) => m !== pinned)] : GEMINI_CHAIN[task];
  let last: unknown;
  for (const m of chain) {
    try {
      const r = await withRetry(() => call(m), 1);
      if (!r.model) r.model = m;
      return r;
    } catch (e) {
      last = e;
      const status = (e as { status?: number }).status;
      // quota, overload, not-available and timeouts all move on to the next model
      if (status && status !== 429 && status !== 503 && status !== 500 && status !== 504 && status !== 404) throw e;
    }
  }
  throw last;
}

async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e: unknown) {
      last = e;
      const status = (e as { status?: number }).status;
      if (status && status < 500) throw e; // 429 handled by the model chain
      await new Promise((r) => setTimeout(r, 1500 * (i + 1) ** 2));
    }
  }
  throw last;
}

// ------------------------------------------------------------------ agent loop
export type ToolDef = {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema (object)
  run: (input: Record<string, unknown>) => Promise<unknown>;
};

export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; name: string; output: unknown; error?: string }
  | { type: "done"; usage: Usage; model: string };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export async function runAgent(opts: {
  system: string;
  history: ChatTurn[];
  tools: ToolDef[];
  onEvent: (e: AgentEvent) => void;
  maxSteps?: number;
  effort?: Effort;
  maxTokensPerCall?: number;
  maxToolResultChars?: number;
}): Promise<string> {
  // Development only: replay a scripted model so the full flow (tools, streaming, UI) runs without an AI provider.
  if (process.env.ANALYST_SCRIPT && process.env.NODE_ENV !== "production") return runScripted(opts);
  assertConfigured();
  const model = modelFor("agent");
  const usage: Usage = { input: 0, output: 0, reasoning: 0, calls: 0 };
  const resultCap = opts.maxToolResultChars || 12000;
  const maxSteps = opts.maxSteps || 12;
  const toolMap = new Map(opts.tools.map((t) => [t.name, t]));
  const exec = async (name: string, input: Record<string, unknown>) => {
    const t = toolMap.get(name);
    if (!t) return { error: `Unknown tool ${name}` };
    try {
      return await t.run(input);
    } catch (e) {
      return { error: (e as Error).message };
    }
  };

  if (provider() === "gemini") {
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: opts.system },
      ...opts.history.map((h) => ({ role: h.role, content: h.content }) as OpenAI.Chat.Completions.ChatCompletionMessageParam),
    ];
    const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = opts.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    let finalText = "";
    let usedModel: string | undefined;
    for (let step = 0; step < maxSteps; step++) {
      const lastStep = step === maxSteps - 1;
      const r = await geminiChain("agent", (m) => gemini().chat.completions.create({
        model: m, messages, tools,
        // on the final allowed step, force a written answer instead of more tool calls
        ...(lastStep ? { tool_choice: "none" as const } : {}),
        ...(opts.effort ? { reasoning_effort: opts.effort } : {}),
        ...(opts.maxTokensPerCall ? { max_completion_tokens: opts.maxTokensPerCall } : {}),
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming), step === 0 ? undefined : usedModel);
      usedModel = r.model || usedModel;
      const u = usageOf(r.usage);
      usage.input += u.input; usage.output += u.output; usage.reasoning! += u.reasoning || 0; usage.calls! += 1;
      const m = r.choices[0].message;
      messages.push(m as OpenAI.Chat.Completions.ChatCompletionMessageParam); // keep thought signatures intact
      if (m.content) {
        finalText = m.content;
        opts.onEvent({ type: "text", text: m.content });
      }
      const calls = (m.tool_calls || []).filter((c) => c.type === "function");
      if (!calls.length) break;
      const results = await Promise.all(
        calls.map(async (c) => {
          let input: Record<string, unknown> = {};
          try {
            input = JSON.parse(c.function.arguments || "{}");
          } catch {
            input = {};
          }
          opts.onEvent({ type: "tool_call", id: c.id, name: c.function.name, input });
          const out = await exec(c.function.name, input);
          opts.onEvent({ type: "tool_result", id: c.id, name: c.function.name, output: out });
          return { id: c.id, out };
        }),
      );
      for (const res of results) messages.push({ role: "tool", tool_call_id: res.id, content: JSON.stringify(res.out).slice(0, resultCap) });
    }
    opts.onEvent({ type: "done", usage, model: usedModel || model });
    return finalText;
  }

  // Claude manual loop (we need to stream tool events to the UI and cap steps)
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = opts.history.map((h) => ({ role: h.role, content: h.content }));
  const tools = opts.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Beta.Messages.BetaTool.InputSchema }));
  let finalText = "";
  for (let step = 0; step < maxSteps; step++) {
    const stream = claude().beta.messages.stream({
      model,
      max_tokens: 16000,
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      messages,
      tools,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort || "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming);
    const msg = await stream.finalMessage();
    usage.input += msg.usage.input_tokens;
    usage.output += msg.usage.output_tokens;
    usage.calls! += 1;
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
    const text = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    if (text) {
      finalText = text;
      opts.onEvent({ type: "text", text });
    }
    if (msg.stop_reason === "refusal") break;
    const calls = msg.content.filter((b) => b.type === "tool_use") as Anthropic.Beta.Messages.BetaToolUseBlock[];
    if (!calls.length) break;
    const results = await Promise.all(
      calls.map(async (c) => {
        opts.onEvent({ type: "tool_call", id: c.id, name: c.name, input: c.input });
        const out = await exec(c.name, (c.input || {}) as Record<string, unknown>);
        opts.onEvent({ type: "tool_result", id: c.id, name: c.name, output: out });
        return { type: "tool_result" as const, tool_use_id: c.id, content: JSON.stringify(out).slice(0, resultCap) };
      }),
    );
    messages.push({ role: "user", content: results });
  }
  opts.onEvent({ type: "done", usage, model });
  return finalText;
}

// ------------------------------------------------------------------ scripted model (development only)
type ScriptTurn = { text?: string; calls?: { name: string; input: Record<string, unknown> }[] };
type ScriptEntry = { q: string; turns: ScriptTurn[] };
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9₹%.]+/g, " ").trim();

async function runScripted(opts: { history: ChatTurn[]; tools: ToolDef[]; onEvent: (e: AgentEvent) => void }): Promise<string> {
  const fs = await import("fs");
  const entries = JSON.parse(fs.readFileSync(process.env.ANALYST_SCRIPT!, "utf8")) as ScriptEntry[];
  const q = norm(opts.history.filter((h) => h.role === "user").at(-1)?.content || "");
  const hit = entries.find((e) => norm(e.q) === q) || entries.find((e) => q.includes(norm(e.q)) || norm(e.q).includes(q));
  const toolMap = new Map(opts.tools.map((t) => [t.name, t]));
  let finalText = "";
  let n = 0;
  for (const turn of hit?.turns || [{ text: `No scripted answer for: "${q}"` }]) {
    for (const c of turn.calls || []) {
      const id = `s${++n}`;
      opts.onEvent({ type: "tool_call", id, name: c.name, input: c.input });
      await new Promise((r) => setTimeout(r, 400));
      let out: unknown;
      try { out = await toolMap.get(c.name)!.run(c.input); } catch (e) { out = { error: (e as Error).message }; }
      opts.onEvent({ type: "tool_result", id, name: c.name, output: out });
    }
    if (turn.text) { finalText = turn.text; opts.onEvent({ type: "text", text: turn.text }); }
  }
  opts.onEvent({ type: "done", usage: { input: 0, output: 0, calls: 0 }, model: "scripted" });
  return finalText;
}
