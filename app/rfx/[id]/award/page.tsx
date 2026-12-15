"use client";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Printer } from "lucide-react";
import { useRfx } from "@/components/store";
import { PALETTE } from "@/components/Artifacts";
import { inr, money, pct, when } from "@/components/format";
import { runScenario, type ScenarioParams } from "@/lib/scenario";

const DEFAULT: ScenarioParams = { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true, exclude_trust_blocked: true };

export default function AwardPage() {
  const { state, id } = useRfx();
  const cmp = state!.cmp;
  const [p, setP] = useState<ScenarioParams>(DEFAULT);
  const [title, setTitle] = useState("Qualified vendors, lowest landed price per line");
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(`award:${id}`) || "null");
      if (s) { setP(s.params); setTitle(s.title); }
    } catch { /* ignore */ }
  }, [id]);
  const r = useMemo(() => runScenario(cmp, p), [cmp, p]);
  const ly = r.comparisons[0];
  const single = r.comparisons[1];
  const awardedIds = [...new Set(r.awards.map((a) => a.vendor_id))];
  const openItems = cmp.issues.filter((i) => i.vendor_id && awardedIds.includes(i.vendor_id) && (i.status === "open" || i.status === "asked") && i.severity !== "info");
  const usd = cmp.fx.find((f) => f.pair === "USD/INR");
  const A = cmp.rfx.assumptions;
  const set = (k: keyof ScenarioParams, v: unknown) => setP({ ...p, [k]: v });
  const decisions = state!.audit.filter((a) => ["override", "issue_dismissed", "clarification_sent", "assumptions_changed", "reply_received"].includes(a.action));

  return (
    <div className="mx-auto max-w-[1040px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-[26px] font-black leading-tight">Award recommendation</h1>
          <div className="mt-1 max-w-[700px] text-ink-2">A memo the VP can sign. Change the rules and it recalculates with the same deterministic engine the analyst uses.</div>
        </div>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer className="size-4" />Print or save PDF</button>
      </div>

      <div className="panel mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 p-4 text-[13px] print:hidden">
        <label className="flex items-center gap-2 font-bold text-ink-2">Strategy
          <select className="h-8 rounded-lg border border-line bg-white px-2 font-semibold text-ink" value={p.strategy} onChange={(e) => set("strategy", e.target.value)}>
            <option value="lowest_per_line">Lowest price per line</option>
            <option value="best_k_vendors">Best split, capped vendors</option>
            <option value="single_vendor">Single vendor</option>
          </select>
        </label>
        {p.strategy === "best_k_vendors" && <label className="flex items-center gap-2 font-bold text-ink-2">Max vendors<input type="number" min={1} max={5} className="h-8 w-14 rounded-lg border border-line px-2" value={p.k || 2} onChange={(e) => set("k", Number(e.target.value))} /></label>}
        {[["require_questionnaire_pass", "Only vendors who cleared the questionnaire"], ["accept_borderline_questionnaire", "Count borderline as cleared"], ["exclude_trust_blocked", "Exclude trust-blocked vendors"]].map(([k, l]) => (
          <label key={k} className="inline-flex items-center gap-2 text-ink-2"><input type="checkbox" className="accent-[#3b03c5]" checked={!!p[k as keyof ScenarioParams]} onChange={(e) => set(k as keyof ScenarioParams, e.target.checked)} />{l}</label>
        ))}
      </div>

      <article className="panel p-8 print:border-0 print:p-0">
        <header className="border-b border-line pb-5">
          <div className="text-[12.5px] text-ink-3">{cmp.rfx.ref}. Prepared by Priya Kulkarni for Rajesh Menon, VP Procurement. {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.</div>
          <h2 className="mt-1 text-[22px] font-black">{cmp.rfx.title}</h2>
          <div className="mt-1 text-[14px] text-ink-2">Basis: {title}.</div>
        </header>

        <section className="grid gap-6 border-b border-line py-6 md:grid-cols-[1.2fr_1fr]">
          <div>
            <h3 className="text-[14px] font-extrabold">Recommendation</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-ink">
              Award {r.awards.length} of {cmp.lines.length} lines for an annual value of <b>{money(r.total_value)}</b>
              {r.by_vendor.length ? <> to {r.by_vendor.map((b, i) => <span key={b.vendor}>{i > 0 && (i === r.by_vendor.length - 1 ? " and " : ", ")}<b>{b.vendor}</b> ({b.lines} lines, {b.share_pct}%)</span>)}</> : null}.
              {ly?.value != null && <> That is <b className={(ly.scenario_vs_this_pct ?? 0) <= 0 ? "text-green" : "text-[#b4530f]"}>{pct(ly.scenario_vs_this_pct)}</b> against last year&apos;s contract prices at this year&apos;s volumes ({money(ly.value)}).</>}
              {single?.value != null && <> The best single vendor would cost {money(single.value)}.</>}
            </p>
            {r.uncovered_lines.length > 0 && <p className="mt-2 text-[13.5px] text-[#b4530f]">{r.uncovered_lines.length} line(s) cannot be awarded under these rules: {r.uncovered_lines.map((u) => `L${u.line_no}`).join(", ")}.</p>}
          </div>
          <div>
            <div className="flex h-3.5 overflow-hidden rounded-full bg-line-2">{r.by_vendor.map((b, i) => <div key={b.vendor} style={{ width: `${b.share_pct}%`, background: PALETTE[i] }} />)}</div>
            <table className="mt-3 w-full text-[13px]">
              <tbody>
                {r.by_vendor.map((b, i) => {
                  const note = r.awarded_vendor_notes.find((n) => n.vendor === b.vendor);
                  return (
                    <tr key={b.vendor} className="border-b border-line-2 align-top">
                      <td className="py-2"><span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: PALETTE[i] }} /><b>{b.vendor}</b><div className="pl-[18px] text-[12px] text-ink-3">{note?.questionnaire.split(":")[0]}; trust {note?.trust.split(":")[0]}</div></td>
                      <td className="num py-2 text-right">{b.lines} lines</td>
                      <td className="num py-2 text-right font-bold">{money(b.value)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-6 border-b border-line py-6 md:grid-cols-2">
          <div>
            <h3 className="text-[14px] font-extrabold">Vendors not considered</h3>
            {r.excluded_vendors.length ? <ul className="mt-1 space-y-1.5 text-[13px] text-ink-2">{r.excluded_vendors.map((e) => <li key={e.vendor}><b className="text-ink">{e.vendor}:</b> {e.reasons.join("; ")}</li>)}</ul> : <p className="mt-1 text-[13px] text-ink-2">None.</p>}
          </div>
          <div>
            <h3 className="text-[14px] font-extrabold">Risks and watch-outs</h3>
            <ul className="mt-1 space-y-1.5 text-[13px] text-ink-2">
              {r.caveats.map((c, i) => <li key={i}>{c}</li>)}
              {r.awarded_vendor_notes.filter((n) => !n.trust.startsWith("clear")).map((n) => <li key={n.vendor}><b className="text-ink">{n.vendor}:</b> {n.trust.replace(/^\w+: /, "")}</li>)}
              {r.conditional_discounts_applied.map((d) => <li key={d.vendor}>{d.vendor}&apos;s {d.percent}% rebate is included ({money(d.saving)}): it depends on {d.condition}.</li>)}
              {!r.caveats.length && !r.conditional_discounts_applied.length && <li>None material.</li>}
            </ul>
          </div>
        </section>

        <section className="grid gap-6 border-b border-line py-6 md:grid-cols-2">
          <div>
            <h3 className="text-[14px] font-extrabold">To close before purchase orders</h3>
            {openItems.length ? <ul className="mt-1 space-y-1.5 text-[13px] text-ink-2">{openItems.map((i) => <li key={i.key}>{i.title}{i.status === "asked" && <span className="ml-1.5 chip h-[18px] bg-lav px-1.5 text-[11px] text-indigo">asked</span>}</li>)}</ul> : <p className="mt-1 text-[13px] text-ink-2">Nothing open for the awarded vendors.</p>}
          </div>
          <div>
            <h3 className="text-[14px] font-extrabold">Assumptions used</h3>
            <ul className="mt-1 space-y-1 text-[13px] text-ink-2">
              <li>Prices compared ex-GST, delivered Chakan, after unconditional discounts.</li>
              <li>USD/INR {usd?.rate} ({usd?.source}, {usd?.as_of}); import duty {Math.round(A.import_duty_rate * 100)}% and clearing {Math.round(A.import_clearing_rate * 100)}% on CIF quotes.</li>
              <li>Freight ₹{A.freight_inr_per_kg_default}/kg where quoted ex-works without a rate; box weights estimated from spec where quoted per kg.</li>
              <li>Registry, court and internal-history checks are simulated in this prototype.</li>
            </ul>
          </div>
        </section>

        <section className="py-6">
          <h3 className="mb-2 text-[14px] font-extrabold">Line-by-line award</h3>
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-line text-left text-ink-2">{["Line", "Item", "Qty", "Vendor", "₹/unit", "Annual value", "Next best", "Confidence"].map((h) => <th key={h} className="py-1.5 pr-2 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {r.awards.map((a) => (
                <tr key={a.line_no} className="border-b border-line-2">
                  <td className="num py-1.5 pr-2 text-ink-3">{a.line_no}</td>
                  <td className="py-1.5 pr-2">{a.description.replace("Corrugated box ", "")}</td>
                  <td className="num py-1.5 pr-2">{a.qty.toLocaleString("en-IN")}</td>
                  <td className="py-1.5 pr-2 font-bold">{a.vendor}</td>
                  <td className="num py-1.5 pr-2">{inr(a.unit_price)}</td>
                  <td className="num py-1.5 pr-2">{money(a.value)}</td>
                  <td className="py-1.5 pr-2 text-ink-2">{a.runner_up ? `${a.runner_up.vendor} +${a.runner_up.gap_pct}%` : "none"}</td>
                  <td className={clsx("py-1.5", a.confidence === "low" ? "font-bold text-[#b4530f]" : a.confidence === "medium" ? "text-indigo" : "text-green")}>{a.confidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {decisions.length > 0 && (
          <section className="border-t border-line pt-6">
            <h3 className="mb-2 text-[14px] font-extrabold">Decisions on record</h3>
            <ul className="space-y-1 text-[12.5px] text-ink-2">
              {decisions.map((d) => <li key={d.id}><span className="num text-ink-3">{when(d.ts)}</span> {d.actor}: {d.action.replace(/_/g, " ")}{(d.detail as { reason?: string; note?: string })?.reason ? `: ${(d.detail as { reason: string }).reason}` : (d.detail as { note?: string })?.note ? `: ${(d.detail as { note: string }).note}` : ""}</li>)}
            </ul>
          </section>
        )}
      </article>
      <style>{`@media print { aside, nav { display: none !important } main { padding: 0 !important } body { background: white } }`}</style>
    </div>
  );
}
