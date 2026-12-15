"use client";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { FileSpreadsheet, Printer } from "lucide-react";
import { downloadWorkbook } from "@/components/download";
import { fileSlug, scenarioSheets } from "@/lib/exportSheets";
import { useRfx } from "@/components/store";
import { PALETTE } from "@/components/Artifacts";
import { Badge, Button, ButtonLink, Card, Empty, Field, Input, Select, Switch } from "@/components/ui";
import { inr, money, pct, when } from "@/components/format";
import { runScenario, type ScenarioParams } from "@/lib/scenario";

const DEFAULT: ScenarioParams = { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true, exclude_trust_blocked: true };
const STRATEGY: Record<string, string> = { lowest_per_line: "Lowest price per line", best_k_vendors: "Lowest total with a supplier limit", single_vendor: "Single supplier" };

export default function AwardPage() {
  const { state, id, toast } = useRfx();
  const cmp = state!.cmp;
  const [p, setP] = useState<ScenarioParams>(DEFAULT);
  // the field keeps what the buyer types (including empty); the scenario only takes a valid number
  const [kText, setKText] = useState<string | null>(null);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(`award:${id}`) || "null"); if (s?.params) setP({ ...DEFAULT, ...s.params }); } catch { /* ignore */ } }, [id]);
  useEffect(() => { localStorage.setItem(`award:${id}`, JSON.stringify({ params: p })); }, [p, id]);
  const r = useMemo(() => runScenario(cmp, p), [cmp, p]);
  const set = <K extends keyof ScenarioParams>(k: K, v: ScenarioParams[K]) => setP({ ...p, [k]: v });
  const ly = r.comparisons[0];
  const single = r.comparisons[1];
  const awarded = [...new Set(r.awards.map((a) => a.vendor_id))];
  const kybPending = cmp.vendors.filter((v) => awarded.includes(v.vendor.id) && v.kyb.status === "pending");
  const openItems = cmp.issues.filter((i) => i.vendor_id && awarded.includes(i.vendor_id) && (i.status === "open" || i.status === "asked") && i.severity !== "info");
  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const A = cmp.rfx.assumptions;
  const decisions = state!.audit.filter((a) => ["override", "issue_dismissed", "clarification_sent", "assumptions_changed", "reply_received"].includes(a.action));
  const actionLabel: Record<string, string> = { override: "Price corrected", issue_dismissed: "Item accepted as is", clarification_sent: "Clarification requested", assumptions_changed: "Assumptions changed", reply_received: "Supplier reply received" };
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const rules = [STRATEGY[p.strategy] + (p.strategy === "best_k_vendors" ? ` (at most ${p.k ?? 2})` : p.strategy === "single_vendor" && p.vendor_id ? ` (${cmp.vendors.find((v) => v.vendor.id === p.vendor_id)?.vendor.short})` : ""),
    p.require_questionnaire_pass ? (p.accept_borderline_questionnaire ? "qualified suppliers, including conditionally qualified" : "qualified suppliers only") : "questionnaire not required",
    p.exclude_trust_blocked !== false ? "high-risk suppliers excluded" : "high-risk suppliers allowed",
    p.require_kyb_verified ? "KYB-verified suppliers only" : "KYB-pending suppliers allowed (conditional)"].join("; ");
  const [exporting, setExporting] = useState(false);
  async function exportAward() {
    setExporting(true);
    try { await downloadWorkbook({ filename: `Award ${fileSlug(cmp.rfx.ref)}`, sheets: scenarioSheets(cmp, r, `Award recommendation: ${cmp.rfx.title}`, rules) }); } catch (e) { toast((e as Error).message); }
    setExporting(false);
  }

  if (!cmp.vendors.some((v) => v.responded))
    return <Card><Empty title="No responses to award yet" description="Award options appear once supplier quotations have been added and processed." action={<ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink>} /></Card>;
  return (
    <div className="grid items-start gap-6 [&>*]:min-w-0 xl:grid-cols-[300px_minmax(0,1fr)]">
      <Card title="Award rules" className="no-print sticky top-20">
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
          {p.strategy === "single_vendor" && <Field label="Supplier"><Select label="Supplier" value={p.vendor_id || ""} onChange={(v) => set("vendor_id", v)} placeholder="Lowest total" options={cmp.vendors.map((v) => ({ value: v.vendor.id, label: v.vendor.short }))} /></Field>}
          <div className="space-y-3 border-t border-border pt-4">
            <Switch id="q" checked={!!p.require_questionnaire_pass} onChange={(v) => set("require_questionnaire_pass", v)} label="Qualified suppliers only" />
            <div className="pl-4"><Switch id="b" checked={!!p.require_questionnaire_pass && !!p.accept_borderline_questionnaire} disabled={!p.require_questionnaire_pass} onChange={(v) => set("accept_borderline_questionnaire", v)} label="Include conditionally qualified" /></div>
            <Switch id="t" checked={p.exclude_trust_blocked !== false} onChange={(v) => set("exclude_trust_blocked", v)} label="Exclude high-risk suppliers" />
            <Switch id="kyb" checked={!!p.require_kyb_verified} onChange={(v) => set("require_kyb_verified", v)} label="KYB-verified suppliers only" />
          </div>
          <div className="space-y-2">
            <Button className="w-full" icon={<FileSpreadsheet className="size-4" />} loading={exporting} disabled={!r.awards.length} onClick={exportAward}>Download award (Excel)</Button>
            <Button className="w-full" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print or save memo as PDF</Button>
          </div>
        </div>
      </Card>

      <article className="rounded-[12px] border border-border bg-white shadow-sm print:border-0 print:shadow-none">
        <header className="border-b border-border px-8 py-6">
          <div className="flex items-start justify-between gap-6">
            <div>
              <div className="text-[12px] font-medium text-fg-3">Award recommendation</div>
              <h2 className="mt-1 text-[20px] font-bold text-fg">{cmp.rfx.title.replace(" (Chakan plant)", "")}</h2>
            </div>
            <Badge tone="warning">Draft for approval</Badge>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 text-[13px] md:grid-cols-4">
            {[["Event ID", cmp.rfx.ref], ["Prepared by", "Priya Kulkarni"], ["Approver", "Rajesh Menon, VP Procurement"], ["Date", today]].map(([k, v]) => <div key={k}><dt className="text-fg-3">{k}</dt><dd className="font-medium text-fg">{v}</dd></div>)}
          </dl>
        </header>

        <section className="grid gap-8 border-b border-border px-8 py-6 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <h3 className="t-section">Recommendation</h3>
            <p className="mt-2 text-[14px] leading-6 text-fg">
              Award {r.awards.length} of {cmp.lines.length} line items with an annual value of <strong>{money(r.total_value)}</strong>
              {r.by_vendor.length > 0 && <> to {r.by_vendor.map((b, i) => <span key={b.vendor}>{i > 0 && (i === r.by_vendor.length - 1 ? " and " : ", ")}<strong>{b.vendor}</strong> ({b.lines} lines)</span>)}</>}.
              {" "}Method: {STRATEGY[p.strategy].toLowerCase()}{p.require_questionnaire_pass ? ", qualified suppliers only" : ""}{p.accept_borderline_questionnaire && p.require_questionnaire_pass ? " (including conditionally qualified)" : ""}{p.require_kyb_verified ? ", KYB-verified suppliers only" : ""}.
              {kybPending.length > 0 && <> The award to {kybPending.map((v) => v.vendor.short).join(" and ")} is conditional on completing supplier onboarding (KYB) before the first purchase order.</>}
            </p>
            {r.uncovered_lines.length > 0 && <p className="mt-2 text-[13px] text-warning">{r.uncovered_lines.length} line items cannot be awarded under these rules: {r.uncovered_lines.map((u) => u.line_no).join(", ")}.</p>}
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <div className="rounded-[10px] bg-subtle p-4"><dt className="text-[12px] text-fg-3">Annual value</dt><dd className="tnum mt-1 text-[20px] font-bold text-fg">{money(r.total_value)}</dd></div>
            <div className="rounded-[10px] bg-subtle p-4"><dt className="text-[12px] text-fg-3">vs last year&apos;s prices</dt><dd className={clsx("tnum mt-1 text-[20px] font-bold", (ly?.scenario_vs_this_pct ?? 0) <= 0 ? "text-success" : "text-warning")}>{pct(ly?.scenario_vs_this_pct)}</dd></div>
            {single?.value != null && <div className="col-span-2 rounded-[10px] bg-subtle p-4"><dt className="text-[12px] text-fg-3">{single.label.replace("Best single eligible vendor covering all lines", "Best single supplier")}</dt><dd className="tnum mt-1 text-[15px] font-semibold text-fg">{money(single.value)}</dd></div>}
          </dl>
        </section>

        <section className="border-b border-border px-8 py-6">
          <h3 className="t-section">Supplier split</h3>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted">{r.by_vendor.map((b, i) => <div key={b.vendor} style={{ width: `${b.share_pct}%`, background: PALETTE[i] }} />)}</div>
          <table className="dt mt-4">
            <thead><tr><th>Supplier</th><th>Qualification</th><th>KYB</th><th>Risk</th><th className="num">Lines</th><th className="num">Share</th><th className="num">Annual value</th></tr></thead>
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
            {r.excluded_vendors.length ? <ul className="mt-2 space-y-2 text-[13px]">{r.excluded_vendors.map((e) => <li key={e.vendor}><span className="font-semibold text-fg">{e.vendor}.</span> <span className="text-fg-2">{e.reasons.join("; ")}</span></li>)}</ul> : <p className="mt-2 text-[13px] text-fg-3">None.</p>}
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
            {openItems.length || kybPending.length ? <ul className="mt-2 space-y-1.5 text-[13px] text-fg-2">{kybPending.map((v) => <li key={`kyb-${v.vendor.id}`} className="flex items-start gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />Complete KYB for {v.vendor.short}: {v.kyb.pending.join(", ").toLowerCase()}</li>)}{openItems.map((i) => <li key={i.key} className="flex items-start gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />{i.title}{i.status === "asked" && <Badge tone="brand" className="ml-1">Requested</Badge>}</li>)}</ul> : <p className="mt-2 text-[13px] text-fg-3">None for the recommended suppliers.</p>}
          </div>
          <div>
            <h3 className="t-section">Basis of comparison</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] text-fg-2">
              <li>Unit prices excl. GST, delivered to Chakan, after unconditional discounts.</li>
              <li>USD converted at {usd?.rate} ({usd?.source}, {usd?.as_of}). CIF quotes include {Math.round(A.import_duty_rate * 100)}% import duty and {Math.round(A.import_clearing_rate * 100)}% clearing.</li>
              <li>Freight of ₹{A.freight_inr_per_kg_default} per kg applied where a supplier quoted ex-works without a rate.</li>
              <li>Registry, litigation and supplier history checks use simulated data in this prototype.</li>
            </ul>
          </div>
        </section>

        <section className="border-b border-border px-8 py-6">
          <h3 className="t-section">Line item award</h3>
          <table className="dt mt-3">
            <thead><tr><th className="num">#</th><th>Item</th><th className="num">Annual qty</th><th>Supplier</th><th className="num">Unit price</th><th className="num">Annual value</th><th>Next best</th></tr></thead>
            <tbody>
              {r.awards.map((a) => (
                <tr key={a.line_no}>
                  <td className="num text-fg-3">{a.line_no}</td>
                  <td>{a.description.replace("Corrugated box ", "")}</td>
                  <td className="num">{a.qty.toLocaleString("en-IN")}</td>
                  <td className="font-semibold">{a.vendor}</td>
                  <td className="num">{inr(a.unit_price)}</td>
                  <td className="num">{money(a.value)}</td>
                  <td className="text-fg-3">{a.runner_up ? `${a.runner_up.vendor}, +${a.runner_up.gap_pct}%` : "None"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="px-8 py-6">
          <h3 className="t-section">Audit trail</h3>
          {decisions.length ? (
            <ul className="mt-2 space-y-1 text-[13px] text-fg-2">
              {decisions.map((d) => {
                const det = d.detail as { reason?: string; note?: string };
                return <li key={d.id}><span className="tnum text-fg-3">{when(d.ts)}</span> {actionLabel[d.action] || d.action}{det?.reason ? `: ${det.reason}` : det?.note ? `: ${det.note}` : ""}</li>;
              })}
            </ul>
          ) : <p className="mt-2 text-[13px] text-fg-3">No manual corrections or exceptions recorded.</p>}
        </section>
      </article>
    </div>
  );
}
