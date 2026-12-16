"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { labelsFor } from "@/lib/qty";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Gavel, History, MessageSquareText, Printer, Send, SlidersHorizontal } from "lucide-react";
import { downloadWorkbook } from "@/components/download";
import { fileSlug, scenarioSheets } from "@/lib/exportSheets";
import { useRfx } from "@/components/store";
import { PALETTE, excludedReason } from "@/components/Artifacts";
import { DecisionDialog } from "@/components/DecisionDialog";
import { Badge, Button, ButtonLink, Callout, Card, Empty, Field, Input, Select, Skeleton, Switch } from "@/components/ui";
import { inr, money, pct, when } from "@/components/format";
import { runScenario, type ScenarioParams, type ScenarioResult } from "@/lib/scenario";
import type { Decision, DecisionState } from "@/lib/decision";
import type { Artifact } from "@/lib/analyst";

const STRATEGY: Record<string, string> = { lowest_per_line: "Lowest price per line", best_k_vendors: "Lowest total with a supplier limit", single_vendor: "Single supplier" };
const DEFAULT: ScenarioParams = { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true, exclude_trust_blocked: true };
const STATUS: Record<string, { label: string; tone: "warning" | "brand" | "success" | "neutral" }> = {
  preview: { label: "Not recorded", tone: "neutral" }, draft: { label: "Decision recorded, not submitted", tone: "warning" },
  submitted: { label: "Awaiting approval", tone: "brand" }, approved: { label: "Approved", tone: "success" }, superseded: { label: "Superseded", tone: "neutral" },
};
type Cmp = NonNullable<ReturnType<typeof useRfx>["state"]>["cmp"];

export default function AwardPage() {
  const { state, id, toast } = useRfx();
  const cmp = state!.cmp;
  const [ds, setDs] = useState<DecisionState | null>(null);
  const [manual, setManual] = useState(false);
  const [p, setP] = useState<ScenarioParams>(DEFAULT);
  const [kText, setKText] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ title: string; params: ScenarioParams; source: "analyst" | "manual" } | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => { setDs(await (await fetch(`/api/rfx/${id}/decision`)).json()); }, [id]);
  useEffect(() => { load(); }, [load, state]);

  const draftR = useMemo(() => runScenario(cmp, p), [cmp, p]);
  const set = <K extends keyof ScenarioParams>(k: K, v: ScenarioParams[K]) => setP({ ...p, [k]: v });
  const cur = ds?.current || null;

  // award options the buyer explored with the AI analyst in this browser
  const explored = useMemo(() => {
    try {
      const turns = JSON.parse(localStorage.getItem(`analyst:${id}`) || "[]") as { artifacts?: Artifact[] }[];
      const seen = new Set<string>();
      return turns.flatMap((t) => t.artifacts || []).filter((a): a is Extract<Artifact, { kind: "scenario" }> => a.kind === "scenario" && !a.result.hypothetical && !runScenario(cmp, a.result.params).reference_only)
        .filter((a) => { const k = JSON.stringify(a.result.params); if (seen.has(k)) return false; seen.add(k); return true; }).reverse().slice(0, 6);
    } catch { return []; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ds]);

  async function act(action: "submit" | "approve") {
    setBusy(action);
    const r = await fetch(`/api/rfx/${id}/decision`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) return toast(j.error || "The decision could not be updated.");
    toast(action === "submit" ? "Submitted for approval." : "Marked as approved (simulated).");
    load();
  }

  if (!cmp.vendors.some((v) => v.responded))
    return <Card><Empty title="No quotations to award yet" description="Award options appear once supplier quotations have been added and read." action={<ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink>} /></Card>;
  if (!ds) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-96 w-full" /></div>;

  const r: ScenarioResult = manual || !cur ? draftR : cur.snapshot;

  if (!cur && !manual) {
    return (
      <div className="space-y-6">
        <Card>
          <div className="flex flex-wrap items-start gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand"><Gavel className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-bold text-fg">No award decision yet</h2>
              <p className="mt-1 max-w-[720px] text-[13.5px] text-fg-2">Work out the award with the AI analyst: ask for splits, caps, exclusions and what-ifs in plain language. When an option is right, choose <b>Make this the award decision</b> on it. The decision is recorded here with your reason, then submitted for approval.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <ButtonLink href={`/events/${id}/analyst`} variant="primary" icon={<MessageSquareText className="size-4" />}>Work it out with the AI analyst</ButtonLink>
                <Button icon={<SlidersHorizontal className="size-4" />} onClick={() => setManual(true)}>Set rules manually</Button>
              </div>
            </div>
          </div>
        </Card>
        {explored.length > 0 && (
          <Card title="Options you explored with the AI analyst" description="Recalculated on current data. Recording one freezes it with your reason." flush>
            <ul className="divide-y divide-border">
              {explored.map((a, i) => {
                const now = runScenario(cmp, a.result.params);
                return (
                  <li key={i} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-fg">{a.title}</div>
                      <div className="mt-0.5 line-clamp-2 text-[12.5px] text-fg-3">{now.rules.join("; ")}</div>
                    </div>
                    <div className="text-right"><div className="tnum font-bold text-fg">{money(now.total_value)}</div><div className="text-[12px] text-fg-3">{now.by_vendor.map((b) => `${b.vendor} ${Math.round(b.share_pct)}%`).join(", ")}</div></div>
                    <Button size="sm" onClick={() => setRecording({ title: a.title, params: a.result.params, source: "analyst" })}>Make this the award decision</Button>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        {recording && <DecisionDialog open onOpenChange={(o) => !o && setRecording(null)} title={recording.title} params={recording.params} preview={runScenario(cmp, recording.params)} source={recording.source} onDone={load} />}
      </div>
    );
  }

  const drift = cur && !manual && ds.changes && (ds.changes.changed.length > 0 || Math.abs(ds.changes.total_now - ds.changes.total_then) > 1) ? ds.changes : null;
  const status = manual ? "preview" : cur!.status;

  return (
    <div className="grid items-start gap-6 [&>*]:min-w-0 xl:grid-cols-[300px_minmax(0,1fr)]">
      <div className="no-print space-y-4 xl:sticky xl:top-20">
        {manual ? (
          <RulesCard cmp={cmp} p={p} set={set} kText={kText} setKText={setKText}
            footer={<div className="space-y-2">
              {draftR.reference_only && <p className="text-[12.5px] leading-[18px] text-warning">For reference only: {draftR.reference_only}. Turn on &ldquo;Qualified suppliers only&rdquo; to record a decision.</p>}
              <Button variant="primary" className="w-full" icon={<Gavel className="size-4" />} disabled={!draftR.awards.length || !!draftR.reference_only} onClick={() => setRecording({ title: "Award decision", params: p, source: "manual" })}>Record as award decision</Button>
              <Button variant="ghost" className="w-full" onClick={() => setManual(false)}>{cur ? "Back to recorded decision" : "Cancel"}</Button>
            </div>} />
        ) : (
          <DecisionCard d={cur!} busy={busy} onSubmit={() => act("submit")} onApprove={() => act("approve")}
            onChange={() => { setP({ ...DEFAULT, ...cur!.params }); setKText(null); setManual(true); }}
            onExcel={async () => { try { await downloadWorkbook({ filename: `Award ${fileSlug(cmp.rfx.ref)} v${cur!.version}`, sheets: scenarioSheets(cmp, cur!.snapshot, `Award decision v${cur!.version}: ${cur!.title}`, cur!.snapshot.rules.join("; ")) }); } catch (e) { toast((e as Error).message); } }} />
        )}
        {ds.decisions.length > 1 && !manual && (
          <Card title="Versions" flush>
            <ul className="divide-y divide-border text-[13px]">
              {ds.decisions.map((d) => (
                <li key={d.id} className="px-4 py-2.5"><div className="flex items-center justify-between gap-2"><span className="font-semibold text-fg">v{d.version} {d.title}</span><Badge tone={STATUS[d.status].tone}>{d.status === "superseded" ? "Superseded" : d.status === "draft" ? "Draft" : STATUS[d.status].label}</Badge></div><div className="text-[12px] text-fg-3">{money(d.snapshot.total_value)}, {when(d.decided_at)}</div></li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        {manual && <Callout tone="info" title="Preview, not recorded">This memo updates as you change the rules. Record it as the award decision to freeze the numbers and submit them for approval.</Callout>}
        {drift && (
          <Callout tone="warning" title="Data changed since this decision was recorded">
            Recalculated on today&apos;s data, the same rules give {money(drift.total_now)} instead of {money(drift.total_then)}{drift.changed.length ? `, with ${drift.changed.length} line${drift.changed.length === 1 ? "" : "s"} changing: ${drift.changed.slice(0, 4).map((c) => `L${c.line_no} ${c.then} → ${c.now}`).join("; ")}${drift.changed.length > 4 ? "; and more" : ""}` : ""}. Record a new version if the change matters.
          </Callout>
        )}
        <Memo cmp={cmp} r={r} status={status} decision={manual ? null : cur} />
      </div>
      {recording && <DecisionDialog open onOpenChange={(o) => !o && setRecording(null)} title={recording.title} params={recording.params} preview={runScenario(cmp, recording.params)} source={recording.source} onDone={() => { setManual(false); load(); }} />}
    </div>
  );
}

function DecisionCard({ d, busy, onSubmit, onApprove, onChange, onExcel }: { d: Decision; busy: string; onSubmit: () => void; onApprove: () => void; onChange: () => void; onExcel: () => void }) {
  return (
    <Card title={`Award decision v${d.version}`} actions={<Badge tone={STATUS[d.status].tone}>{d.status === "draft" ? "Draft" : STATUS[d.status].label}</Badge>}>
      <div className="space-y-4 text-[13px]">
        <div>
          <div className="font-semibold text-fg">{d.title}</div>
          <div className="mt-0.5 text-fg-3">Recorded by {d.decided_by}, {when(d.decided_at)}{d.source === "analyst" ? ", from an AI analyst option" : ""}</div>
          {d.status_note && <div className="mt-1 text-fg-3">{d.status_note}{d.status_changed_at ? `, ${when(d.status_changed_at)}` : ""}</div>}
        </div>
        <div className="space-y-2">
          {d.status === "draft" && <Button variant="primary" className="w-full" icon={<Send className="size-4" />} loading={busy === "submit"} onClick={onSubmit}>Submit for approval</Button>}
          {d.status === "submitted" && <Button className="w-full" icon={<CheckCircle2 className="size-4" />} loading={busy === "approve"} onClick={onApprove}>Simulate approval</Button>}
          <Button className="w-full" icon={<FileSpreadsheet className="size-4" />} onClick={onExcel}>Download award (Excel)</Button>
          <Button className="w-full" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print or save memo as PDF</Button>
          {d.status !== "approved" && <Button variant="ghost" className="w-full" icon={<History className="size-4" />} onClick={onChange}>Change decision</Button>}
        </div>
        {d.status === "submitted" && <p className="text-[12px] text-fg-3">Approval routing is simulated in this prototype.</p>}
      </div>
    </Card>
  );
}

function RulesCard({ cmp, p, set, kText, setKText, footer }: { cmp: Cmp; p: ScenarioParams; set: <K extends keyof ScenarioParams>(k: K, v: ScenarioParams[K]) => void; kText: string | null; setKText: (v: string | null) => void; footer: React.ReactNode }) {
  const numField = (key: "max_share_pct" | "max_lead_time_days" | "min_payment_days", label: string, unit: string, min: number, max: number) => (
    <Field label={label} htmlFor={key} hint={`Leave empty for no limit. ${unit}`}>
      <Input id={key} type="number" min={min} max={max} defaultValue={p[key] ?? ""} placeholder="No limit"
        onChange={(e) => { const v = e.target.value; const n = Number(v); set(key, v.trim() === "" || !Number.isFinite(n) || n < min || n > max ? undefined : n); }} />
    </Field>
  );
  return (
    <Card title="Award rules">
      <div className="space-y-4">
        <Field label="Method"><Select label="Method" value={p.strategy} onChange={(v) => set("strategy", v as ScenarioParams["strategy"])} options={Object.entries(STRATEGY).map(([value, label]) => ({ value, label }))} /></Field>
        {p.strategy === "best_k_vendors" && (() => {
          const maxK = Math.max(1, cmp.vendors.filter((v) => v.responded).length);
          const text = kText ?? String(p.k ?? 2);
          const n = Number(text);
          const bad = text.trim() === "" || !Number.isInteger(n) || n < 1 || n > maxK;
          return (
            <Field label="Maximum suppliers" htmlFor="k" hint={bad ? undefined : `Between 1 and ${maxK}`} error={bad ? `Enter a whole number from 1 to ${maxK}.` : undefined}>
              <Input id="k" type="number" inputMode="numeric" min={1} max={maxK} step={1} value={text} aria-invalid={bad}
                onChange={(e) => { const v = e.target.value; setKText(v); const x = Number(v); if (v.trim() !== "" && Number.isInteger(x) && x >= 1 && x <= maxK) set("k", x); }}
                onBlur={() => { if (bad) setKText(null); }} />
            </Field>
          );
        })()}
        {p.strategy === "single_vendor" && <Field label="Supplier"><Select label="Supplier" value={p.vendor_id || ""} onChange={(v) => set("vendor_id", v)} placeholder="Lowest total" options={cmp.vendors.filter((v) => v.responded).map((v) => ({ value: v.vendor.id, label: v.vendor.short }))} /></Field>}
        <div className="space-y-3 border-t border-border pt-4">
          <Switch id="q" checked={!!p.require_questionnaire_pass} onChange={(v) => set("require_questionnaire_pass", v)} label="Qualified suppliers only" />
          <div className="pl-4"><Switch id="b" checked={!!p.require_questionnaire_pass && !!p.accept_borderline_questionnaire} disabled={!p.require_questionnaire_pass} onChange={(v) => set("accept_borderline_questionnaire", v)} label="Include conditionally qualified" /></div>
          <Switch id="t" checked={p.exclude_trust_blocked !== false} onChange={(v) => set("exclude_trust_blocked", v)} label="Exclude high-risk suppliers" />
          <Switch id="kyb" checked={!!p.require_kyb_verified} onChange={(v) => set("require_kyb_verified", v)} label="KYB-verified suppliers only" />
          <Switch id="lc" checked={p.min_confidence === "low"} onChange={(v) => set("min_confidence", v ? "low" : undefined)} label="Allow low-confidence prices" />
        </div>
        <details className="group border-t border-border pt-3" open={p.max_share_pct != null || p.max_lead_time_days != null || p.min_payment_days != null}>
          <summary className="cursor-pointer list-none text-[13px] font-semibold text-brand"><span className="group-open:hidden">More rules</span><span className="hidden group-open:inline">Fewer rules</span></summary>
          <div className="mt-3 space-y-3">
            {p.strategy !== "single_vendor" && numField("max_share_pct", "Maximum share per supplier (%)", "Example: 60.", 10, 100)}
            {numField("max_lead_time_days", "Maximum lead time (days)", "Suppliers quoting longer are excluded.", 1, 120)}
            {numField("min_payment_days", "Minimum payment terms (days)", "Shorter credit or any advance is excluded.", 0, 180)}
          </div>
        </details>
        {footer}
      </div>
    </Card>
  );
}

function Memo({ cmp, r, status, decision }: { cmp: Cmp; r: ScenarioResult; status: string; decision: Decision | null }) {
  const { state } = useRfx();
  const base = r.comparisons[0];
  const single = r.comparisons.find((c) => c.label.startsWith("Best single"));
  const awarded = [...new Set(r.awards.map((a) => a.vendor_id))];
  const kybPending = cmp.vendors.filter((v) => awarded.includes(v.vendor.id) && v.kyb.status === "pending");
  const openItems = cmp.issues.filter((i) => i.vendor_id && awarded.includes(i.vendor_id) && (i.status === "open" || i.status === "asked") && i.severity !== "info");
  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const A = cmp.rfx.assumptions;
  const trail = state!.audit.filter((a) => ["override", "issue_dismissed", "issue_resolved", "clarification_sent", "assumptions_changed", "reply_received", "award_decided", "award_submitted", "award_approved"].includes(a.action));
  const actionLabel: Record<string, string> = { override: "Price corrected", issue_dismissed: "Item accepted as is", issue_resolved: "Item resolved outside the app", clarification_sent: "Clarification requested", assumptions_changed: "Assumptions changed", reply_received: "Supplier reply received", award_decided: "Award decision recorded", award_submitted: "Submitted for approval", award_approved: "Approved (simulated)" };
  const date = new Date(decision?.decided_at || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="print-memo rounded-[12px] border border-border bg-white shadow-sm print:border-0 print:shadow-none">
      <header className="border-b border-border px-8 py-6">
        <div className="flex items-start justify-between gap-6">
          <div>
            <div className="text-[12px] font-medium text-fg-3">{decision ? `Award decision, version ${decision.version}` : "Award recommendation (preview)"}</div>
            <h2 className="mt-1 text-[20px] font-bold text-fg">{cmp.rfx.title.replace(" (Chakan plant)", "")}</h2>
          </div>
          <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 text-[13px] md:grid-cols-4">
          {[["Event ID", cmp.rfx.ref], ["Prepared by", "Priya Kulkarni"], ["Approver", "Rajesh Menon, VP Procurement"], ["Date", date]].map(([k, v]) => <div key={k}><dt className="text-fg-3">{k}</dt><dd className="font-medium text-fg">{v}</dd></div>)}
        </dl>
      </header>

      <section className="grid gap-8 border-b border-border px-8 py-6 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <h3 className="t-section">Recommendation</h3>
          <p className="mt-2 text-[14px] leading-6 text-fg">
            Award {r.awards.length} of {cmp.lines.length} line items with {labelsFor(cmp).valueOf} of <strong>{money(r.total_value)}</strong>
            {r.by_vendor.length > 0 && <> to {r.by_vendor.map((b, i) => <span key={b.vendor}>{i > 0 && (i === r.by_vendor.length - 1 ? " and " : ", ")}<strong>{b.vendor}</strong> ({b.lines} lines)</span>)}</>}.
            {kybPending.length > 0 && <> The award to {kybPending.map((v) => v.vendor.short).join(" and ")} is conditional on completing supplier onboarding (KYB) before the first purchase order.</>}
          </p>
          {r.uncovered_lines.length > 0 && <p className="mt-2 text-[13px] text-warning">{r.uncovered_lines.length} line items are not awarded under these rules: {r.uncovered_lines.map((u) => `${u.line_no} (${u.reason})`).join("; ")}.</p>}
          {decision && (
            <div className="mt-4 rounded-[10px] border border-border bg-subtle p-4">
              <div className="text-[12px] font-semibold text-fg-3">Why this option</div>
              <p className="mt-1 whitespace-pre-line text-[13.5px] text-fg">{decision.rationale}</p>
            </div>
          )}
          <div className="mt-4 text-[12.5px] text-fg-3"><span className="font-semibold text-fg-2">Rules applied: </span>{r.rules.join("; ")}.</div>
        </div>
        <dl className="grid grid-cols-2 content-start gap-4">
          <div className="rounded-[10px] bg-subtle p-4"><dt className="text-[12px] text-fg-3">{labelsFor(cmp).value}</dt><dd className="tnum mt-1 text-[20px] font-bold text-fg">{money(r.total_value)}</dd></div>
          <div className="rounded-[10px] bg-subtle p-4">
            <dt className="text-[12px] text-fg-3">vs current prices</dt>
            <dd className={clsx("tnum mt-1 text-[20px] font-bold", base?.scenario_vs_this_pct == null ? "text-fg-3" : base.scenario_vs_this_pct <= 0 ? "text-success" : "text-warning")}>{base?.scenario_vs_this_pct != null ? pct(base.scenario_vs_this_pct) : "No baseline"}</dd>
          </div>
          <div className="col-span-2 text-[12px] leading-[17px] text-fg-3">{base?.value != null ? `${money(base.compared_value ?? 0)} awarded vs ${money(base.value)} at today's contract prices for the same items and quantities. ` : ""}{base?.note}</div>
          {single?.value != null && <div className="col-span-2 rounded-[10px] bg-subtle p-4"><dt className="text-[12px] text-fg-3">{single.label.replace(/Best single eligible (vendor|supplier) covering all lines/, "Best single supplier")}</dt><dd className="tnum mt-1 text-[15px] font-semibold text-fg">{money(single.value)}</dd></div>}
        </dl>
      </section>

      <section className="border-b border-border px-8 py-6">
        <h3 className="t-section">Supplier split</h3>
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted">{r.by_vendor.map((b, i) => <div key={b.vendor} style={{ width: `${b.share_pct}%`, background: PALETTE[i] }} />)}</div>
        <table className="dt mt-4">
          <thead><tr><th>Supplier</th><th>Qualification</th><th>KYB</th><th>Risk</th><th className="num">Lines</th><th className="num">Share</th><th className="num">{labelsFor(cmp).value}</th></tr></thead>
          <tbody>
            {r.by_vendor.map((b, i) => {
              const n = r.awarded_vendor_notes.find((x) => x.vendor === b.vendor);
              return (
                <tr key={b.vendor}>
                  <td><span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: PALETTE[i] }} /><span className="font-semibold">{b.vendor}</span></td>
                  <td className="text-fg-2">{n?.questionnaire.startsWith("passed") ? `Qualified ${n.questionnaire.replace("passed ", "")}` : n?.questionnaire.startsWith("borderline") ? "Conditionally qualified" : "Not qualified"}</td>
                  <td className="text-fg-2">{n?.kyb.startsWith("Verified") ? "Verified" : n?.kyb.startsWith("Blocked") ? "Blocked" : "Pending (conditional)"}</td>
                  <td className="text-fg-2">{({ clear: "Low", caution: "Medium", blocked: "High", unknown: "Not assessed" } as Record<string, string>)[n?.trust.split(":")[0] || "unknown"]}</td>
                  <td className="num">{b.lines}</td>
                  <td className="num">{b.share_pct}%</td>
                  <td className="num font-semibold">{money(b.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="grid gap-8 border-b border-border px-8 py-6 lg:grid-cols-2">
        <div>
          <h3 className="t-section">Excluded suppliers</h3>
          {r.excluded_vendors.length ? <ul className="mt-2 space-y-2 text-[13px]">{r.excluded_vendors.map((e) => <li key={e.vendor}><div className="font-semibold text-fg">{e.vendor}</div>{e.reasons.map((x, k) => { const rr = excludedReason(x); return <div key={k} className="mt-0.5 flex items-baseline gap-2 text-fg-2"><span className={rr.hard ? "shrink-0 rounded-[4px] bg-danger-bg px-1.5 text-[11px] font-semibold leading-[18px] text-danger" : "shrink-0 rounded-[4px] bg-muted px-1.5 text-[11px] font-semibold leading-[18px] text-fg-2"}>{rr.tag}</span><span className="min-w-0">{rr.text}</span></div>; })}</li>)}</ul> : <p className="mt-2 text-[13px] text-fg-3">None.</p>}
        </div>
        <div>
          <h3 className="t-section">Risks and considerations</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] text-fg-2">
            {r.awarded_vendor_notes.filter((n) => !n.trust.startsWith("clear")).map((n) => <li key={n.vendor}><span className="font-semibold text-fg">{n.vendor}:</span> {n.trust.replace(/^\w+: /, "")}</li>)}
            {r.caveats.map((c, i) => <li key={i}>{c}</li>)}
            {r.conditional_discounts_applied.map((d) => <li key={d.vendor}>{d.vendor} rebate of {d.percent}% included ({money(d.saving)}), conditional on {d.condition}.</li>)}
            {!r.caveats.length && !r.conditional_discounts_applied.length && r.awarded_vendor_notes.every((n) => n.trust.startsWith("clear")) && <li>None identified.</li>}
          </ul>
        </div>
      </section>

      <section className="grid gap-8 border-b border-border px-8 py-6 lg:grid-cols-2">
        <div>
          <h3 className="t-section">Open items before purchase orders</h3>
          {openItems.length || kybPending.length ? <ul className="mt-2 space-y-1.5 text-[13px] text-fg-2">{kybPending.map((v) => <li key={`kyb-${v.vendor.id}`} className="flex items-start gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />Complete KYB for {v.vendor.short}: {v.kyb.pending.join(", ").toLowerCase()}</li>)}{openItems.map((i) => <li key={i.key} className="flex items-start gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />{cmp.vendors.find((v) => v.vendor.id === i.vendor_id)?.vendor.short}: {i.title}{i.status === "asked" && <Badge tone="brand" className="ml-1">Requested</Badge>}</li>)}</ul> : <p className="mt-2 text-[13px] text-fg-3">None for the recommended suppliers.</p>}
        </div>
        <div>
          <h3 className="t-section">Basis of comparison</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] text-fg-2">
            <li>Unit prices excl. GST, delivered to Chakan, after unconditional discounts.</li>
            {usd && <li>USD converted at {usd.rate} ({usd.source}, {usd.as_of}). CIF quotes include {Math.round(A.import_duty_rate * 100)}% import duty and {Math.round(A.import_clearing_rate * 100)}% clearing.</li>}
            <li>Freight of ₹{A.freight_inr_per_kg_default} per kg applied where a supplier quoted ex-works without a rate.</li>
            <li>Current prices: what we pay today for the same item and specification, whichever supplier holds it, volume-weighted across current contracts.</li>
            <li>Registry, litigation and supplier history checks use simulated data in this prototype.</li>
          </ul>
        </div>
      </section>

      <section className="border-b border-border px-8 py-6">
        <h3 className="t-section">Line item award</h3>
        <div className="overflow-x-auto overflow-y-hidden">
          <table className="dt mt-3 min-w-[760px] text-[12.5px] [&_td]:px-2.5 [&_th]:px-2.5">
            <thead><tr><th className="num">#</th><th>Item</th><th className="num">{labelsFor(cmp).qty}</th><th>Supplier</th><th className="num">Unit price</th><th className="num">Current price</th><th className="num">Annual value</th><th>Next best</th></tr></thead>
            <tbody>
              {r.awards.map((a) => {
                const b = cmp.baseline.find((x) => x.line_no === a.line_no);
                return (
                  <tr key={a.line_no}>
                    <td className="num text-fg-3">{a.line_no}</td>
                    <td className="min-w-[210px]">{a.description.replace("Corrugated box ", "")}{a.confidence === "low" && <AlertTriangle className="ml-1 inline size-3.5 text-warning" />}</td>
                    <td className="num">{a.qty.toLocaleString("en-IN")}</td>
                    <td className="whitespace-nowrap font-semibold">{a.vendor}</td>
                    <td className="num">{inr(a.unit_price)}</td>
                    <td className="num text-fg-3">{b?.status === "matched" ? inr(b.price) : b?.status === "spec_changed" ? "Spec changed" : "None"}</td>
                    <td className="num">{money(a.value)}</td>
                    <td className="text-fg-3">{a.runner_up ? <><div className="whitespace-nowrap">{a.runner_up.vendor}</div><div className="tnum text-[11.5px]">+{a.runner_up.gap_pct}%</div></> : "None"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="px-8 py-6">
        <h3 className="t-section">Audit trail</h3>
        {trail.length ? (
          <ul className="mt-2 space-y-1 text-[13px] text-fg-2">
            {trail.map((d) => {
              const det = d.detail as { reason?: string; note?: string; version?: number; title?: string };
              return <li key={d.id}><span className="tnum text-fg-3">{when(d.ts)}</span> {actionLabel[d.action] || d.action}{det?.version ? ` (v${det.version}${det.title ? `: ${det.title}` : ""})` : ""}{det?.reason ? `: ${det.reason}` : det?.note ? `: ${det.note}` : ""}</li>;
            })}
          </ul>
        ) : <p className="mt-2 text-[13px] text-fg-3">No manual corrections or exceptions recorded.</p>}
      </section>
    </article>
  );
}
