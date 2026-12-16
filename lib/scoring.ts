/**
 * Scoring rules for numeric questionnaire answers.
 *
 * Stored and shown in one explicit format: bands, each a condition and the points it earns, e.g.
 *   ">2 → 13 pts, 1-2 → 10 pts, 0 → 0 pts"      "<=10 → 20 pts, 11-15 → 10 pts, >15 → 0 pts"
 * Conditions: >x, >=x, <x, <=x, a range a-b, or an exact value. Bands are checked in order; no match scores 0.
 *
 * Buyers can type shorthand, which normalizeRule() rewrites into that format using the question's points:
 * "full" / "half" / "zero" as outcomes, "10 pts" or "10 points", and ":", "=", "->" or "→" between condition and points.
 */
export type Band = { op: ">" | ">=" | "<" | "<=" | "=" | "range"; a: number; b?: number; pts: number };

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const COND = new RegExp(String.raw`^(?:(>=|<=|>|<|=)\s*${NUM}|${NUM}\s*(?:-|–|to)\s*${NUM}|${NUM})`, "i");
const OUT = new RegExp(String.raw`^(?:[:=]|->|→)?\s*(?:(full|half|zero|none)|${NUM}\s*(?:pts?|points?)?)\b[\w\s]*$`, "i");

/** Parses a rule into bands. Returns null if any part is unreadable, or (with weight) gives more than the question's points. */
export function parseRule(rule: string | null | undefined, weight?: number): Band[] | null {
  if (!rule || !rule.trim()) return null;
  const bands: Band[] = [];
  for (const raw of rule.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) {
    const c = raw.match(COND); if (!c) return null;
    const o = raw.slice(c[0].length).trim().match(OUT); if (!o) return null;
    let pts: number;
    if (o[1]) { const w = o[1].toLowerCase(); if (w !== "zero" && w !== "none" && weight == null) return null; pts = w === "full" ? weight! : w === "half" ? weight! / 2 : 0; }
    else pts = Number(o[2]);
    if (weight != null && pts > weight) return null;
    bands.push(c[1] ? { op: c[1] as Band["op"], a: Number(c[2]), pts } : c[3] != null ? { op: "range", a: Number(c[3]), b: Number(c[4]), pts } : { op: "=", a: Number(c[5]), pts });
  }
  return bands.length ? bands : null;
}

const n2 = (x: number) => String(Math.round(x * 100) / 100);
/** The one stored and displayed format. */
export function formatRule(bands: Band[]): string {
  return bands.map((b) => `${b.op === "range" ? `${n2(b.a)}-${n2(b.b!)}` : b.op === "=" ? n2(b.a) : `${b.op}${n2(b.a)}`} → ${n2(b.pts)} pts`).join(", ");
}

/** Rewrites what a buyer or the assistant typed into the stored format; returns the input unchanged if it cannot be read. */
export function normalizeRule(rule: string | null | undefined, weight: number): string | null {
  if (!rule) return rule ?? null;
  const b = parseRule(rule, weight);
  return b ? formatRule(b) : rule;
}

export function ruleValid(rule: string | null | undefined, weight?: number): boolean {
  return !!parseRule(rule, weight ?? Number.MAX_SAFE_INTEGER);
}

export function ruleScore(rule: string | null, n: number | null, weight: number): number {
  if (n == null) return 0;
  if (!rule) return weight;
  for (const b of parseRule(rule, weight) || []) {
    const hit = b.op === "range" ? n >= b.a && n <= b.b! : b.op === ">=" ? n >= b.a : b.op === "<=" ? n <= b.a : b.op === ">" ? n > b.a : b.op === "<" ? n < b.a : n === b.a;
    if (hit) return Math.min(b.pts, weight);
  }
  return 0;
}

/** How a scored question earns its points, in words. */
export function describeScoring(q: { type: string; knockout: boolean; weight: number; rule?: string | null }): string {
  if (q.knockout) return "Pass/fail";
  if (q.type === "number") return q.rule ? `${q.weight} points: ${normalizeRule(q.rule, q.weight)}` : `${q.weight} points (no rule set)`;
  if (/either way|any disclosed/i.test(q.rule || "")) return `${q.weight} points if answered`;
  if (q.type.startsWith("yes_no")) return `${q.weight} points for yes`;
  return `${q.weight} points if answered`;
}
