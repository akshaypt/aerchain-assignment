import type { ScenarioParams, ScenarioResult } from "./scenario";

/** A recorded award decision: a frozen snapshot of the rules and numbers, with the buyer's reason. */
export type Decision = {
  id: number; rfx_id: string; version: number; status: "draft" | "submitted" | "approved" | "superseded"; title: string; source: string;
  params: ScenarioParams; snapshot: ScenarioResult; rationale: string; decided_by: string; decided_at: string; status_changed_at: string | null; status_note: string | null;
};
export type DecisionState = { decisions: Decision[]; current: Decision | null; changes: { changed: { line_no: number; then: string; now: string }[]; total_then: number; total_now: number } | null };
