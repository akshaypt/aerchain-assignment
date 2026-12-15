"use client";
import { useEffect, useState } from "react";
import { labelsFor } from "@/lib/qty";
import { useRouter } from "next/navigation";
import { Gavel } from "lucide-react";
import { useRfx } from "./store";
import { Button, Dialog, Field, Input, Textarea } from "./ui";
import { money, pct } from "./format";
import type { ScenarioParams, ScenarioResult } from "@/lib/scenario";

/**
 * Records an award option as the award decision. The server recomputes it from current data and freezes
 * the result with the buyer's reason; later data changes do not silently alter what was decided.
 */
export function DecisionDialog({ open, onOpenChange, title, params, preview, source, onDone }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; params: ScenarioParams; preview: ScenarioResult; source: "analyst" | "manual"; onDone?: () => void;
}) {
  const { id, toast, state } = useRfx();
  const router = useRouter();
  const [name, setName] = useState(title);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setName(title); setWhy(""); setErr(""); } }, [open, title]);
  const base = preview.comparisons[0];

  async function record() {
    setBusy(true); setErr("");
    const r = await fetch(`/api/rfx/${id}/decision`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "decide", title: name, params: { ...params, what_if: null }, rationale: why, source }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || "The decision could not be saved. Please try again.");
    onOpenChange(false);
    toast(`Award decision recorded as version ${j.decision.version}.`);
    onDone?.();
    router.push(`/events/${id}/award`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Record award decision" width={600}
      description="The numbers are recalculated from current data and frozen with your reason. You can submit it for approval on the Award page."
      footer={<><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" icon={<Gavel className="size-4" />} loading={busy} disabled={why.trim().length < 10 || !name.trim()} onClick={record}>Record decision</Button></>}>
      <div className="space-y-4">
        <dl className="grid grid-cols-3 gap-3 rounded-[10px] bg-subtle p-3.5 text-[13px]">
          <div><dt className="text-fg-3">{labelsFor(state!.cmp).value}</dt><dd className="tnum mt-0.5 font-bold text-fg">{money(preview.total_value)}</dd></div>
          <div><dt className="text-fg-3">Lines awarded</dt><dd className="tnum mt-0.5 font-bold text-fg">{preview.awards.length}{preview.uncovered_lines.length ? ` (${preview.uncovered_lines.length} open)` : ""}</dd></div>
          <div><dt className="text-fg-3">vs current prices</dt><dd className="tnum mt-0.5 font-bold text-fg">{base?.scenario_vs_this_pct != null ? pct(base.scenario_vs_this_pct) : "No baseline"}</dd></div>
          <div className="col-span-3"><dt className="text-fg-3">Suppliers</dt><dd className="mt-0.5 text-fg">{preview.by_vendor.map((b) => `${b.vendor} ${b.share_pct}%`).join(", ")}</dd></div>
          <div className="col-span-3"><dt className="text-fg-3">Rules</dt><dd className="mt-0.5 text-fg-2">{preview.rules.join("; ")}</dd></div>
        </dl>
        <Field label="Title" htmlFor="dname"><Input id="dname" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Why this option" htmlFor="dwhy" hint="Shown on the award memo for the approver. At least a sentence.">
          <Textarea id="dwhy" rows={4} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Example: Lowest cost among qualified suppliers with no supplier above 60%. Kesarwadi's share is conditional on KYB; Deccan covers it if KYB fails." />
        </Field>
        {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
      </div>
    </Dialog>
  );
}
