/**
 * Scoring rules for numeric questionnaire answers: comma-separated bands, each a comparison or range
 * followed by full, half or zero. Example: "<=10 full, 11-15 half, >15 zero".
 */
const BAND = /^(?:(>=|<=|>|<)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?))\s+(full|half|zero)\b[\w\s]*$/i;

export function ruleValid(rule: string | null | undefined): boolean {
  if (!rule || !rule.trim()) return false;
  return rule.split(",").map((s) => s.trim()).filter(Boolean).every((p) => BAND.test(p));
}

export function ruleScore(rule: string | null, n: number | null, weight: number): number {
  if (n == null) return 0;
  if (!rule) return weight;
  for (const part of rule.split(",").map((s) => s.trim())) {
    const m = part.match(BAND);
    if (!m) continue;
    const pts = m[5].toLowerCase() === "full" ? weight : m[5].toLowerCase() === "half" ? weight / 2 : 0;
    if (m[1]) {
      const x = Number(m[2]);
      if (m[1] === ">=" ? n >= x : m[1] === "<=" ? n <= x : m[1] === ">" ? n > x : n < x) return pts;
    } else if (n >= Number(m[3]) && n <= Number(m[4])) return pts;
  }
  return 0;
}

/** How a scored question earns its points, in words. */
export function describeScoring(q: { type: string; knockout: boolean; weight: number; rule?: string | null }): string {
  if (q.knockout) return "Pass/fail";
  if (q.type === "number") return q.rule ? `${q.weight} points: ${q.rule}` : `${q.weight} points (no rule set)`;
  if (/either way|any disclosed/i.test(q.rule || "")) return `${q.weight} points if answered`;
  if (q.type.startsWith("yes_no")) return `${q.weight} points for yes`;
  return `${q.weight} points if answered`;
}
