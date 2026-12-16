import { runAgent, type AgentEvent, type ChatTurn, type ToolDef, type Usage } from "./llm";
import { lintDraft, type Draft, type DraftLine, type DraftQ } from "./draft";
import { normalizeCondition, normalizeRule } from "./scoring";
import { standardScoring } from "./draftQuestions";
export { lintDraft, EMPTY_DRAFT, type Draft } from "./draft";

/** The buyer's words support this questionnaire mode (the mode is a choice, so it must come from the buyer). */
function modeSaid(mode: string, said: string): boolean {
  const t = said.toLowerCase();
  const ko = /pass\/fail|pass or fail|knock-?out|mandatory|must (be met|have)/.test(t), sc = /scor|points|pass mark|weight/.test(t);
  return mode === "info" ? /information|info only|not scored|no scor|just (for )?reference/.test(t)
    : mode === "knockout" ? ko : mode === "scored" ? sc : mode === "both" ? (ko && sc) || /\bboth\b|standard questionnaire/.test(t)
    : mode === "none" ? /no questionnaire|without (a )?questionnaire|skip the questionnaire/.test(t) : false;
}

/** The buyer accepts the standard questionnaire or scoring ("standard lead time" is not that). */
const ACCEPTS_STANDARD = /standard (questionnaire|questions|scoring|points|rules)|(use|go with|accept|take) (the |your )?(recommended|suggested|suggestions?|defaults?|usual|standard)|\b(yes|ok|okay|sure),? (use|go with) (it|that|those|them)/i;

/** Fields the assistant may word from the buyer's description (reading, not assuming). */
const FREE_FIELDS = new Set(["title", "category", "plant", "due_on"]);
const LINE_FIELD: Record<string, string> = { p: "ply", l: "length", w: "width", h: "height", q: "quantity", g: "board GSM" };
const numsIn = (t: string) => (t.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number);
const STOP = new Set(["the", "and", "for", "with", "from", "per", "all", "any", "must", "are", "unit", "price", "prices", "days", "day", "quoted", "quote", "basis", "included", "include", "terms", "pts", "points", "full", "half", "zero", "none"]);
/** Every number in the value appears in what was said, and (for text) at least one meaningful word does too. */
export function grounded(v: unknown, said: string): boolean {
  const t = Array.isArray(v) ? v.join(" ") : String(v);
  if (/^inr$/i.test(t.trim()) && /rupee|₹|\binr\b|\brs\b/i.test(said)) return true;
  // a number of days must appear as days ("60 days"), not just as any 60
  for (const m of t.matchAll(/(\d+)\s*-?\s*days?\b/gi)) if (!new RegExp(`\\b${m[1]}\\s*-?\\s*days?\\b`, "i").test(said)) return false;
  const known = new Set(numsIn(said));
  if (!numsIn(t).every((n) => known.has(n))) return false;
  const words = (t.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w));
  return !words.length || words.some((w) => said.toLowerCase().includes(w));
}

/** Removes a claim that the RFQ is complete or ready when checks are still open, and says what is open instead. */
export function honestReply(text: string, d: Draft): string {
  const open = lintDraft(d).filter((l) => !l.ok);
  if (!open.length) return text;
  const claim = /\b(complete|ready to publish|ready for publishing|nothing (else )?is missing|all set|finali[sz]ed)\b/i;
  if (!claim.test(text)) return text;
  const kept = text.split(/(?<=[.!?])\s+/).filter((x) => !claim.test(x)).join(" ").trim();
  return `${kept ? `${kept}\n\n` : ""}Still open before publishing (${open.length}): ${open.map((l) => l.label.charAt(0).toLowerCase() + l.label.slice(1)).join("; ")}.`;
}

/** Compact one-line-per-item view of the draft: far fewer tokens than JSON, enough to edit by line number. */
function compactDraft(d: Draft) {
  const head = Object.entries({ title: d.title, category: d.category, plant: d.plant, due_on: d.due_on, currency: d.currency, price_basis: d.price_basis, delivery_terms: d.delivery_terms, freight: d.freight, payment_terms: d.payment_terms, validity: d.validity, quote_unit: d.quote_unit })
    .map(([k, v]) => `${k}=${v || "(empty)"}`).join("; ");
  const lines = d.lines.map((l) => `${l.line_no}|${l.description}|${l.item_type}|${l.ply ?? "?"}|${l.L_mm ? `${l.L_mm}x${l.W_mm}x${l.H_mm}` : "?"}|${l.board_gsm ?? "?"}|${l.annual_qty ?? "?"}|${l.uom}`).join("\n");
  const qs = d.questionnaire.map((q) => `${q.q_no}. ${q.text} [${q.type}] ${q.knockout ? "[knockout]" : `[${q.weight || 0} pts${q.rule ? `; rule: ${q.rule}` : ""}]`}`).join("\n");
  const gaps = lintDraft(d).filter((x) => !x.ok).map((x) => `- ${x.label}: ${x.fix}`).join("\n");
  return `Header: ${head}${d.other_terms.length ? `\nOther terms: ${d.other_terms.join("; ")}` : ""}
Quantity basis: ${d.qty_basis ? `${d.qty_basis}${d.qty_basis !== "total" ? ` (±${d.qty_variation_pct ?? "variation not set"}%)` : ""}` : "(not chosen)"}
Lines (${d.lines.length}) as no|description|type|ply|LxWxH mm|board gsm|qty|unit:
${lines || "(none)"}
Questionnaire (${d.questionnaire.length}; use: ${d.q_mode ?? "(not chosen)"}; pass mark ${d.pass_mark ?? "(not set)"}):
${qs || "(none)"}
Comparability gaps:
${gaps || "(none)"}`;
}

export async function runCopilot(opts: { draft: Draft; history: ChatTurn[]; onEvent: (e: AgentEvent | { type: "draft"; draft: Draft }) => void }): Promise<{ draft: Draft; usage?: Usage; model?: string }> {
  const draft: Draft = JSON.parse(JSON.stringify(opts.draft));
  const lastReply = [...opts.history].reverse().find((h) => h.role === "assistant")?.content || "";
  const latest = [...opts.history].reverse().find((h) => h.role === "user")?.content || "";
  const said = [...opts.history.filter((h) => h.role === "user").map((h) => h.content), lastReply.includes("Suggested:") ? lastReply.slice(lastReply.indexOf("Suggested:")) : ""].join("\n");
  const emit = () => opts.onEvent({ type: "draft", draft: JSON.parse(JSON.stringify(draft)) });
  // short keys keep the model's output small for 30-line drafts
  const lineSchema = {
    type: "object",
    properties: {
      n: { type: "integer", description: "line number" }, d: { type: "string", description: "description" }, t: { type: "string", description: "item type: RSC box, die-cut mailer, partition, pad, sleeve or other" },
      p: { type: "integer", description: "ply" }, l: { type: "number", description: "length mm" }, w: { type: "number", description: "width mm" }, h: { type: "number", description: "height mm" },
      g: { type: "string", description: "board GSM, e.g. 150/120/150" }, q: { type: "number", description: "annual quantity" }, u: { type: "string", description: "unit: piece or set" },
    },
    required: ["n"],
  };
  const tools: ToolDef[] = [
    {
      name: "apply_changes",
      description: "Apply ALL edits for this turn in one call. Include only the parts that change. lines.mode 'replace' replaces every line and each item must have n, d, t, p and g. 'merge' updates or adds lines by number; new lines need n, d, t, p and g, edits only need n plus the changed fields.",
      parameters: {
        type: "object",
        properties: {
          details: {
            type: "object",
            properties: {
              title: { type: "string" }, category: { type: "string" }, plant: { type: "string" }, due_on: { type: "string", description: "YYYY-MM-DD" }, currency: { type: "string" },
              price_basis: { type: "string" }, delivery_terms: { type: "string" }, freight: { type: "string" }, payment_terms: { type: "string" }, validity: { type: "string" }, quote_unit: { type: "string" },
              other_terms: { type: "array", items: { type: "string" } },
              pass_mark: { type: "number", description: "Minimum questionnaire score out of 100 to qualify, as the buyer set it" },
              qty_basis: { type: "string", enum: ["annual", "period", "total"], description: "annual = estimated annual usage (rate contract); period = estimated for a contract period that is not 12 months; total = firm quantity for a one-time buy" },
              q_mode: { type: "string", enum: ["none", "info", "knockout", "scored", "both"], description: "How questionnaire answers are used, as the buyer chose: none = no questionnaire; info = for information only; knockout = pass/fail questions decide qualification; scored = points with a pass mark; both = pass/fail and scored" },
              qty_variation_pct: { type: "number", description: "For estimated quantities: how far actual orders may vary, in %, as the buyer set it" },
            },
          },
          lines: { type: "object", properties: { mode: { type: "string", enum: ["replace", "merge"] }, items: { type: "array", items: lineSchema } }, required: ["mode", "items"] },
          use_standard_scoring: { type: "boolean", description: "Set true when the buyer asks for standard points and scoring rules: the app then gives every scored question standard points (totalling 100) and standard bands. Do not write those points yourself." },
          questionnaire: {
            type: "object",
            description: "mode 'edit' changes or adds questions: give n (the question number) and only the fields that change; a new question has no n and needs text, type, knockout and weight. mode 'replace' writes the whole questionnaire and is only for creating one.",
            properties: {
              mode: { type: "string", enum: ["edit", "replace"] },
              items: { type: "array", items: { type: "object", properties: { n: { type: "integer", description: "question number, for edits" }, text: { type: "string" }, type: { type: "string", enum: ["yes_no", "yes_no_doc", "number", "text"] }, knockout: { type: "boolean" }, weight: { type: "number", description: "Points for scored questions; scored points total 100; 0 for knockout" }, rule: { type: "string", description: "Number questions only. For a knockout: the pass condition the buyer gave, e.g. '>=30'. Otherwise: bands, each a condition and its points, e.g. '>2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts' or '<=10 → 20 pts, 11-15 → 10 pts, >15 → 0 pts'" } } } },
            },
            required: ["mode", "items"],
          },
        },
      },
      run: async (i) => {
        type QIn = Partial<DraftQ> & { n?: number };
        const inp = i as { use_standard_scoring?: boolean; details?: Partial<Draft>; lines?: { mode: string; items: Record<string, unknown>[] }; questionnaire?: { mode?: string; items?: QIn[] } | QIn[] };
        // Guards. A new value must come from the buyer (or an accepted suggestion). Changing a value the buyer already has
        // needs the new value in the buyer's latest message, so a requested edit never silently changes anything else.
        // Blank values are ignored: the assistant never erases what the buyer entered.
        const refused: string[] = [];
        const same = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
        const allowed = (old: unknown, v: unknown, free = false) => {
          const empty = old == null || old === "" || (Array.isArray(old) && !old.length);
          if (empty) return free || grounded(v, said);
          return same(old, v) || grounded(v, latest);
        };
        if (inp.details) {
          for (const [k, v] of Object.entries(inp.details)) {
            const old = (draft as Record<string, unknown>)[k];
            if (v === "" || v == null || (Array.isArray(v) && !v.length)) { delete (inp.details as Record<string, unknown>)[k]; continue; }
            if (k === "q_mode" ? !modeSaid(String(v), latest + "\n" + said) : !allowed(old, v, FREE_FIELDS.has(k))) { refused.push(`${k}: ${Array.isArray(v) ? v.join("; ") : v}`); delete (inp.details as Record<string, unknown>)[k]; }
          }
          Object.assign(draft, inp.details);
        }
        const LINE_KEY: Record<string, keyof DraftLine> = { p: "ply", l: "L_mm", w: "W_mm", h: "H_mm", q: "annual_qty", g: "board_gsm", d: "description", t: "item_type" };
        for (const x of inp.lines?.items || []) {
          const cur = inp.lines?.mode === "replace" ? undefined : draft.lines.find((l) => l.line_no === Number(x.n));
          for (const f of Object.keys(LINE_KEY)) {
            if (x[f] == null || x[f] === "") { delete x[f]; continue; }
            const ok = ["d", "t"].includes(f) ? !cur?.[LINE_KEY[f]] || same(cur[LINE_KEY[f]], x[f]) || grounded(x[f], latest) : allowed(cur?.[LINE_KEY[f]], x[f]);
            if (!ok) { refused.push(`line ${x.n} ${LINE_FIELD[f] || LINE_KEY[f]}: ${x[f]}`); delete x[f]; }
          }
        }
        if (inp.lines?.items?.length) {
          const conv = (x: Record<string, unknown>): Partial<DraftLine> => {
            const o: Partial<DraftLine> = { line_no: Number(x.n) };
            if (x.d != null) o.description = String(x.d);
            if (x.t != null) o.item_type = String(x.t);
            if (x.p != null) o.ply = Number(x.p);
            if (x.l != null) o.L_mm = Number(x.l);
            if (x.w != null) o.W_mm = Number(x.w);
            if (x.h != null) o.H_mm = Number(x.h);
            if (x.g != null) o.board_gsm = String(x.g);
            if (x.q != null) o.annual_qty = Number(x.q);
            if (x.u != null) o.uom = String(x.u);
            return o;
          };
          const base: DraftLine = { line_no: 0, description: "", item_type: "", ply: null, L_mm: null, W_mm: null, H_mm: null, board_gsm: null, annual_qty: null, uom: "piece" };
          const incoming = inp.lines.items.map(conv);
          if (inp.lines.mode === "replace") draft.lines = incoming.map((l) => ({ ...base, ...l }) as DraftLine);
          else for (const l of incoming) { const k = draft.lines.findIndex((x) => x.line_no === l.line_no); if (k >= 0) draft.lines[k] = { ...draft.lines[k], ...l }; else draft.lines.push({ ...base, ...l } as DraftLine); }
          draft.lines.sort((a, b) => a.line_no - b.line_no);
        }
        const qin = Array.isArray(inp.questionnaire) ? { mode: draft.questionnaire.length ? "edit" : "replace", items: inp.questionnaire } : inp.questionnaire;
        if (qin?.items?.length) {
          // a new question is pass/fail or carries points only when the buyer said so (or accepted the standard questionnaire)
          const std = ACCEPTS_STANDARD.test(latest);
          const koSaid = /knock-?out|pass\/fail|pass or fail|mandatory|must[- ]have|disqualif|non-negotiable/i.test(said);
          const asSaid = (q: Partial<DraftQ>): Partial<DraftQ> => std ? q : { ...q, knockout: !!q.knockout && koSaid, weight: q.weight && grounded(q.weight, said) ? q.weight : 0, rule: q.rule && grounded(q.rule, said) ? q.rule : null };
          const tidy = (q: Partial<DraftQ>, k: number) => ({ ...q, weight: q.knockout ? 0 : q.weight ?? 0, rule: q.type !== "number" ? null : q.knockout ? normalizeCondition(q.rule) : normalizeRule(q.rule, Number(q.weight) || 0), q_no: k + 1 }) as DraftQ;
          const wantsNew = /\b(replace|new|rewrite|redo|start over)\b/i.test(latest) || ACCEPTS_STANDARD.test(latest);
          if (qin.mode === "replace" && (!draft.questionnaire.length || wantsNew)) draft.questionnaire = qin.items.filter((q) => q.text).map((q, k) => tidy(asSaid(q), k));
          else if (qin.mode === "replace") refused.push("questionnaire: replacing every question (the buyer asked to change only part of it; edit by question number)");
          else {
            for (const q of qin.items) {
              const k = q.n != null ? draft.questionnaire.findIndex((x) => x.q_no === Number(q.n)) : -1;
              if (k < 0) { if (q.text && q.type) draft.questionnaire.push(tidy(asSaid(q), draft.questionnaire.length)); continue; }
              const cur = draft.questionnaire[k]; const upd: Partial<DraftQ> = {};
              for (const f of ["text", "type", "knockout", "weight", "rule"] as const) {
                const v = q[f]; if (v == null || v === "" || same(cur[f], v)) continue;
                if (f === "knockout" ? /knockout|pass\/fail|mandatory/i.test(latest) : f === "type" ? true : grounded(v, latest)) (upd as Record<string, unknown>)[f] = v;
                else refused.push(`Q${cur.q_no} ${f}: ${v}`);
              }
              draft.questionnaire[k] = tidy({ ...cur, ...upd }, k);
            }
          }
        }
        if (inp.use_standard_scoring) {
          if (ACCEPTS_STANDARD.test(latest)) draft.questionnaire = standardScoring(draft).questionnaire;
          else refused.push("use_standard_scoring (the buyer did not ask for standard scoring)");
        }
        emit();
        return { ok: true, lines: draft.lines.length, questions: draft.questionnaire.length, remaining_gaps: lintDraft(draft).filter((l) => !l.ok).map((l) => l.label), ...(refused.length ? { not_recorded: refused, note: "Not recorded: the buyer did not give these values or did not ask to change them. Leave existing values as they are; ask only about values that are still missing." } : {}) };
      },
    },
    {
      name: "ask_buyer",
      description: "Ask the buyer the questions still open. The app shows each question with its options as buttons the buyer can click; the buyer can also type their own answer.",
      parameters: {
        type: "object",
        properties: {
          questions: { type: "array", items: { type: "object", properties: {
            question: { type: "string", description: "One short question" },
            options: { type: "array", items: { type: "string" }, description: "2-4 short answers with exact values, e.g. \"45 days from receipt of goods\". The recommended one first." },
            recommended: { type: "boolean", description: "True when the first option is common practice you recommend" },
          }, required: ["question", "options"] } },
        },
        required: ["questions"],
      },
      run: async () => ({ ok: true, shown_to_buyer: true }),
    },
  ];
  const system = `You are the RFQ assistant in Aerchain's sourcing workspace, helping a category buyer at Vardhan Appliances, an Indian manufacturer, write an RFQ.

Golden rule: never assume or invent anything. Put into the draft only what the buyer has stated or confirmed in this conversation (or what an uploaded RFQ document states). Everything else stays empty, and you ask the buyer for it. This covers every field: delivery location, tax basis, delivery and freight terms, quote unit, currency, payment terms, quote validity, contract period, response deadline, ply, board GSM, dimensions, quantities, quantity basis and variation, and the questionnaire with its points, scoring rules and pass mark.
Reading is not assuming: you may write the title and category from what the buyer described, and split a stated item into fields ("5-ply RSC 400x300x300 mm, 25,000 a year" gives type RSC box, ply 5, dimensions and quantity).

When the buyer asks for a specific change, make exactly that change and nothing else: touch no other field, line or question, and confirm it in one sentence. Do not ask about other open items in that turn unless the buyer asks what is left. To change one question, edit it by its number; never resend the whole questionnaire. Scoring rules are written as bands, each a condition and its points: ">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts". Conditions are >x, >=x, <x, <=x, a range a-b, or an exact value; no band gives more than the question's points. A number question that is a knockout has no points; its rule is the pass condition the buyer gave, written ">=30" (at least 30), "<=15", "10-15" or an exact value. Never pick the threshold yourself: ask the buyer. Changing a rule's band points does not change the question's points: keep them unless the buyer asks to change the question's points.

Each turn:
- If the buyer's message gives or confirms anything, record all of it with ONE apply_changes call (header, terms, lines and questionnaire together).
- Then, unless this turn was a requested change, if anything is still missing, call ask_buyer with the open questions, most important first (the comparability gaps listed under the draft), at most 4 per turn. Give each 2-4 short options with exact values; put common practice first and set recommended. Where only the buyer can know (sizes, quantities, titles), give no options.
- Finally reply in one or two plain sentences: what you recorded, and that the questions are below. Do not repeat the questions or options in the reply text. When nothing is missing, say the RFQ is complete and ready to publish.
- An option becomes a value only when the buyer clicks or types it. "Go with your suggestions" or "use the recommended ones" means exactly the recommended options from your last questions, nothing more.
- Never fill a field the buyer has not given or accepted, including quote validity, payment terms, quantity variation and pass mark.

Common practice you may offer, never apply unasked:
- Terms that keep quotes comparable: prices excluding GST; delivered to the plant (DAP) with freight included; per piece (per set for partitions), never per kg; prices in INR.
- Board GSM by ply: 3-ply 150/120/150, 5-ply 180/120/150/120/180, 7-ply 200/140/180/140/180/140/200.
- Quantities: estimated annual usage for a rate contract (actual orders may vary, typically ±25%), an estimate for another contract period, or a firm total for a one-time buy.
- Payment terms: 45 days from receipt of goods (MSME suppliers must be paid within 45 days under the MSMED Act); 30, 60 or 90 days are alternatives.
- Quote validity: 90 days (60 or 120 are alternatives). Response deadline: about two weeks from today.
- Questionnaire use: always ask how answers are used when the RFQ has questions: for information only, pass/fail on some questions, scored with a pass mark, or pass/fail and scored (q_mode). An uploaded questionnaire without stated pass/fail questions or points is common; never add knockouts or points to it unasked. If the buyer wants no questionnaire, set q_mode none.
- Supplier questionnaire: three knockout questions (ISO 9001 with certificate, in-house BCT/ECT/burst testing, GST registration) plus scored questions on monthly capacity, lead time, defect rate (PPM), backup plant or continuity plan, printing capability and recycled content; points total 100; pass mark 60. Call them knockout questions; they are pass/fail.
When the buyer asks for standard points or scoring, set use_standard_scoring instead of writing points. Say the RFQ is complete only when remaining_gaps in the apply_changes result is empty; otherwise name what is still open.
When the buyer accepts the standard questionnaire, also set q_mode "both". When the buyer accepts a questionnaire, create it so that scored points total exactly 100 (knockout questions carry 0) and every number question has a scoring rule in the band format, e.g. "<=10 → 20 pts, 11-15 → 10 pts, >15 → 0 pts".
Today is ${new Date().toISOString().slice(0, 10)}. Interpret dates without a year as the next future occurrence.

Current draft:
${compactDraft(draft)}`;
  let usage: Usage | undefined; let model: string | undefined;
  await runAgent({
    system, history: opts.history, tools, maxSteps: 4, effort: "low", maxTokensPerCall: 12000, maxToolResultChars: 2000,
    onEvent: (e) => {
      if (e.type === "done") { usage = e.usage; model = e.model; }
      // never let the reply claim the RFQ is complete while the checklist says otherwise
      if (e.type === "text") e = { ...e, text: honestReply((e as { text: string }).text, draft) };
      (opts.onEvent as (e: AgentEvent) => void)(e);
    },
  });
  return { draft, usage, model };
}
