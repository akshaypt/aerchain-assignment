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

// ------------------------------------------------------------------ band checks
type Iv = { lo: number; loIn: boolean; hi: number; hiIn: boolean };
const toIv = (b: Omit<Band, "pts">): Iv =>
  b.op === ">=" ? { lo: b.a, loIn: true, hi: Infinity, hiIn: false } : b.op === ">" ? { lo: b.a, loIn: false, hi: Infinity, hiIn: false }
  : b.op === "<=" ? { lo: -Infinity, loIn: false, hi: b.a, hiIn: true } : b.op === "<" ? { lo: -Infinity, loIn: false, hi: b.a, hiIn: false }
  : b.op === "range" ? { lo: b.a, loIn: true, hi: b.b!, hiIn: true } : { lo: b.a, loIn: true, hi: b.a, hiIn: true };
function intersect(x: Iv, y: Iv): Iv | null {
  const lo = Math.max(x.lo, y.lo), hi = Math.min(x.hi, y.hi);
  const loIn = x.lo === y.lo ? x.loIn && y.loIn : lo === x.lo ? x.loIn : y.loIn;
  const hiIn = x.hi === y.hi ? x.hiIn && y.hiIn : hi === x.hi ? x.hiIn : y.hiIn;
  return lo < hi || (lo === hi && loIn && hiIn) ? { lo, loIn, hi, hiIn } : null;
}
const hasInt = (v: Iv) => { const n = v.loIn ? Math.ceil(v.lo) : Math.floor(v.lo) + 1; return v.hiIn ? n <= v.hi : n < v.hi; };
const sayIv = (v: Iv) => (v.lo === v.hi ? `exactly ${n2(v.lo)}` : v.hi === Infinity ? `${v.loIn ? "of" : "above"} ${n2(v.lo)}${v.loIn ? " or more" : ""}` : v.lo === -Infinity || v.lo <= 0 && v.loIn && v.lo === 0 ? `${v.hiIn ? "up to" : "below"} ${n2(v.hi)}` : `from ${n2(v.lo)} to ${n2(v.hi)}`);

/** Problems a buyer should fix (overlaps) or know about (answers that match no band and score 0). Answers are taken as 0 or more. */
export function bandIssues(bands: Omit<Band, "pts">[]): { overlaps: string[]; gaps: string[] } {
  const ivs = bands.map(toIv);
  const overlaps: string[] = [];
  for (let i = 0; i < ivs.length; i++) for (let j = i + 1; j < ivs.length; j++) {
    const x = intersect(ivs[i], ivs[j]);
    if (x && hasInt(x) || (x && x.lo === x.hi)) overlaps.push(`Bands ${i + 1} and ${j + 1} overlap: an answer ${sayIv(x)} matches both.`);
  }
  // sweep [0, ∞) for values no band covers
  const gaps: string[] = [];
  const sorted = ivs.map((v) => ({ ...v, lo: Math.max(v.lo, 0), loIn: v.lo < 0 ? true : v.loIn })).filter((v) => v.hi > 0 || (v.hi === 0 && v.hiIn)).sort((a, b) => a.lo - b.lo || Number(b.loIn) - Number(a.loIn));
  let cur = { v: 0, in: true };
  for (const v of sorted) {
    if (v.lo > cur.v || (v.lo === cur.v && cur.in && !v.loIn)) { const g = { lo: cur.v, loIn: cur.in, hi: v.lo, hiIn: !v.loIn }; if (hasInt(g)) gaps.push(sayIv(g)); }
    if (v.hi > cur.v || (v.hi === cur.v && v.hiIn && cur.in)) cur = { v: v.hi, in: !v.hiIn };
  }
  if (cur.v !== Infinity) { const g = { lo: cur.v, loIn: cur.in, hi: Infinity, hiIn: false }; if (hasInt(g)) gaps.push(sayIv(g)); }
  return { overlaps, gaps };
}

/** Readable, within the question's points, and no two bands overlap. */
export function ruleValid(rule: string | null | undefined, weight?: number): boolean {
  const b = parseRule(rule, weight ?? Number.MAX_SAFE_INTEGER);
  return !!b && !bandIssues(b).overlaps.length;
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

// ------------------------------------------------------------------ knockout conditions
/**
 * A number question that is a knockout needs a pass condition: one comparison, range or exact value, stored as ">=30", "10-15" or "=1".
 * Buyers can write "at least 30", "minimum 30 days", "30 or more", "max 15", "up to 15".
 */
export type Condition = Omit<Band, "pts">;
export function parseCondition(s: string | null | undefined): Condition | null {
  if (!s || !s.trim()) return null;
  let t = s.trim().toLowerCase().replace(/[,]/g, "");
  t = t.replace(/^(at least|minimum|min\.?|not less than|no less than)\s*/, ">=").replace(/^(at most|maximum|max\.?|up to|not more than|no more than)\s*/, "<=")
    .replace(/^(more than|greater than|over|above)\s*/, ">").replace(/^(less than|under|below)\s*/, "<").replace(/^(exactly|equal to)\s*/, "=")
    .replace(/^(\d+(?:\.\d+)?)\s*(?:\w+\s+)?(or more|and above|or above|\+)$/, ">=$1").replace(/^(\d+(?:\.\d+)?)\s*(?:\w+\s+)?(or less|and below|or below)$/, "<=$1")
    .replace(/^≥\s*/, ">=").replace(/^≤\s*/, "<=");
  const m = t.match(new RegExp(String.raw`^(?:(>=|<=|>|<|=)\s*${NUM}|${NUM}\s*(?:-|–|to)\s*${NUM}|${NUM})\s*[a-z%]*$`));
  if (!m) return null;
  return m[1] ? { op: m[1] as Band["op"], a: Number(m[2]) } : m[3] != null ? { op: "range", a: Number(m[3]), b: Number(m[4]) } : { op: "=", a: Number(m[5]) };
}
export const formatCondition = (c: Condition) => (c.op === "range" ? `${n2(c.a)}-${n2(c.b!)}` : c.op === "=" ? n2(c.a) : `${c.op}${n2(c.a)}`);
export function normalizeCondition(s: string | null | undefined): string | null { const c = parseCondition(s); return c ? formatCondition(c) : s?.trim() || null; }
export function describeCondition(s: string | null | undefined): string | null {
  const c = parseCondition(s); if (!c) return null;
  return c.op === ">=" ? `at least ${n2(c.a)}` : c.op === "<=" ? `at most ${n2(c.a)}` : c.op === ">" ? `more than ${n2(c.a)}` : c.op === "<" ? `less than ${n2(c.a)}` : c.op === "range" ? `between ${n2(c.a)} and ${n2(c.b!)}` : `exactly ${n2(c.a)}`;
}
export function conditionMet(s: string | null | undefined, n: number | null): boolean | null {
  const c = parseCondition(s); if (!c || n == null) return null;
  return c.op === "range" ? n >= c.a && n <= c.b! : c.op === ">=" ? n >= c.a : c.op === "<=" ? n <= c.a : c.op === ">" ? n > c.a : c.op === "<" ? n < c.a : n === c.a;
}

/** How a scored question earns its points, in words. */
export function describeScoring(q: { type: string; knockout: boolean; weight: number; rule?: string | null }): string {
  if (q.knockout) return q.type === "number" && describeCondition(q.rule) ? `Pass/fail: must be ${describeCondition(q.rule)}` : "Pass/fail";
  if (q.type === "number") return q.rule ? `${q.weight} points: ${normalizeRule(q.rule, q.weight)}` : `${q.weight} points (no rule set)`;
  if (/either way|any disclosed/i.test(q.rule || "")) return `${q.weight} points if answered`;
  if (q.type.startsWith("yes_no")) return `${q.weight} points for yes`;
  return `${q.weight} points if answered`;
}
