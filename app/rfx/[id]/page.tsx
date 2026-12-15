"use client";
import Link from "next/link";
import { useMemo } from "react";
import clsx from "clsx";
import { ArrowRight, Check } from "lucide-react";
import { useRfx } from "@/components/store";
import { FormatIcon, QBadge, SevIcon, TrustBadge, vendorFormat } from "@/components/bits";
import { money, pct } from "@/components/format";
import { runScenario } from "@/lib/scenario";

export default function Overview() {
  const { state, id } = useRfx();
  const cmp = state!.cmp;
  const base = `/rfx/${id}`;
  const s = useMemo(() => {
    const open = runScenario(cmp, { strategy: "lowest_per_line" });
    const qual = runScenario(cmp, { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true });
    const strict = runScenario(cmp, { strategy: "lowest_per_line", require_questionnaire_pass: true });
    return { open, qual, strict };
  }, [cmp]);
  const files = state!.messages.filter((m) => m.direction === "in").flatMap((m) => m.attachments).filter((a) => a.path);
  const priced = cmp.cells.filter((c) => c.normalized != null).length;
  const assumed = cmp.cells.filter((c) => c.confidence === "medium").length;
  const human = cmp.cells.filter((c) => c.confidence === "low" && c.normalized != null).length;
  const openIssues = cmp.issues.filter((i) => i.status === "open" && i.severity !== "info");
  const asks = cmp.vendors.map((v) => ({ v, n: cmp.issues.filter((i) => i.vendor_id === v.vendor.id && i.ask && i.status === "open").length })).filter((x) => x.n);
  const blockers = cmp.issues.filter((i) => i.severity === "blocker" && i.status === "open");
  const stages = [
    { t: "Drafted", d: "28 Nov", done: true },
    { t: "Sent to 5 vendors", d: "1 Dec", done: true },
    { t: `${cmp.vendors.filter((v) => v.responded).length} of 5 responded`, d: "by 10 Dec", done: true },
    { t: `${openIssues.length} questions open`, d: "now", done: false, current: true },
    { t: "Award", d: "", done: false },
  ];
  const ly = (r: typeof s.open) => r.comparisons[0];

  return (
    <div>
      <div className="relative -mx-8 -mt-7 mb-6 overflow-hidden bg-[radial-gradient(60%_120%_at_20%_0%,#f2dcfb_0%,transparent_60%),radial-gradient(50%_120%_at_90%_10%,#e6e3ff_0%,transparent_60%)] px-8 pb-6 pt-8">
        <div className="text-[13px] font-semibold text-ink-2">{cmp.rfx.ref}, due {new Date(cmp.rfx.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</div>
        <h1 className="mt-1 max-w-[860px] text-[34px] font-black leading-[1.1]">Five vendors answered in five formats. Here is where you stand.</h1>
        <ol className="mt-6 flex max-w-[900px] items-center gap-0">
          {stages.map((st, i) => (
            <li key={i} className="flex flex-1 items-center">
              <div className="flex items-center gap-2">
                <span className={clsx("grid size-6 place-items-center rounded-full text-[11px] font-black", st.done ? "bg-indigo text-white" : st.current ? "bg-orange text-white" : "bg-white text-ink-3 ring-1 ring-line")}>{st.done ? <Check className="size-3.5" /> : i + 1}</span>
                <span className="leading-tight"><span className="block text-[13px] font-bold text-ink">{st.t}</span><span className="text-[11.5px] text-ink-3">{st.d}</span></span>
              </div>
              {i < stages.length - 1 && <span className={clsx("mx-3 h-px flex-1", st.done ? "bg-indigo" : "bg-line")} />}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section className="panel p-5">
          <h2 className="text-[16px] font-extrabold">What the numbers say so far</h2>
          <p className="mt-1 text-[13.5px] text-ink-2">Annual value at this year&apos;s volumes, lowest landed price per line under three rule sets. Last year&apos;s contract would cost {money(ly(s.open)?.value)}.</p>
          <div className="mt-4 divide-y divide-line-2">
            {[
              { k: "Open market", sub: "Any vendor except trust-blocked", r: s.open },
              { k: "Qualified, incl. borderline", sub: "Questionnaire cleared or only partly short on a knockout", r: s.qual },
              { k: "Strictly qualified", sub: "Questionnaire fully cleared", r: s.strict },
            ].map((x) => (
              <div key={x.k} className="flex items-center gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-bold text-ink">{x.k}</div>
                  <div className="text-[12.5px] text-ink-3">{x.sub}. {x.r.by_vendor.map((b) => `${b.vendor} ${b.share_pct}%`).join(", ")}</div>
                </div>
                <div className="text-right">
                  <div className="num text-[18px] font-black text-ink">{money(x.r.total_value)}</div>
                  <div className={clsx("num text-[12.5px] font-bold", (ly(x.r)?.scenario_vs_this_pct ?? 0) <= 0 ? "text-green" : "text-[#b4530f]")}>{pct(ly(x.r)?.scenario_vs_this_pct)} vs last year</div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Link href={`${base}/analyst`} className="btn btn-primary">Ask the analyst</Link>
            <Link href={`${base}/compare`} className="btn btn-ghost">Open the comparison</Link>
          </div>
        </section>

        <section className="panel p-5">
          <h2 className="text-[16px] font-extrabold">Needs you</h2>
          <ul className="mt-3 space-y-3">
            {blockers.map((b) => (
              <li key={b.key} className="flex gap-2.5"><SevIcon s="blocker" className="mt-0.5 size-4 shrink-0" /><div><div className="text-[13.5px] font-bold text-ink">{b.title}</div><div className="line-clamp-2 text-[12.5px] text-ink-2">{b.detail}</div></div></li>
            ))}
            {asks.map(({ v, n }) => (
              <li key={v.vendor.id} className="flex gap-2.5"><SevIcon s="warning" className="mt-0.5 size-4 shrink-0" /><div className="flex-1"><div className="text-[13.5px] font-bold text-ink">{n} question{n > 1 ? "s" : ""} for {v.vendor.short}</div><Link href={`${base}/review?vendor=${v.vendor.id}`} className="inline-flex items-center gap-1 text-[12.5px] font-bold text-blue">Draft one email <ArrowRight className="size-3" /></Link></div></li>
            ))}
            {!blockers.length && !asks.length && <li className="text-[13.5px] text-ink-2">Nothing waiting. Ready to award.</li>}
          </ul>
        </section>
      </div>

      <section className="panel mt-5 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-[16px] font-extrabold">What came in, and what the system did with it</h2>
          <div className="text-[12.5px] text-ink-2"><b className="num text-ink">{files.length}</b> files and {cmp.vendors.filter((v) => v.responded).length} emails read; <b className="num text-ink">{priced}</b> prices on one basis; <b className="num text-ink">{assumed}</b> rest on a stated assumption; <b className="num text-ink">{human}</b> need a human</div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-5">
          {cmp.vendors.map((v) => {
            const f = vendorFormat(v, state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in").flatMap((m) => m.attachments.map((a) => a.name)));
            const issues = cmp.issues.filter((i) => i.vendor_id === v.vendor.id && i.status === "open" && i.severity !== "info").length;
            return (
              <Link key={v.vendor.id} href={`${base}/vendors`} className="rounded-xl border border-line p-3 hover:border-indigo">
                <div className="flex items-center gap-1.5 text-[12px] text-ink-2"><FormatIcon name={f.icon} className="size-3.5" />{f.label}</div>
                <div className="mt-1 text-[14px] font-extrabold text-indigo">{v.vendor.short}</div>
                <div className="num text-[12.5px] text-ink-2">{v.lines_quoted}/30 priced, {issues} open</div>
                <div className="mt-2 flex flex-wrap gap-1"><TrustBadge level={v.trust.level} /><QBadge q={v.questionnaire} /></div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
