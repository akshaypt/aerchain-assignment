"use client";
import clsx from "clsx";
import { CheckCircle2, CircleDashed, CircleHelp, MinusCircle, ShieldAlert, XCircle } from "lucide-react";
import { useRfx } from "@/components/store";
import { PageHead, QBadge, TrustBadge } from "@/components/bits";
import type { TrustCheck, VendorQuestionnaire } from "@/lib/types";

const VER: Record<VendorQuestionnaire["answers"][number]["verified"], { t: string; c: string }> = {
  yes: { t: "Verified", c: "bg-green-soft text-green" },
  unverified: { t: "Self-declared", c: "bg-line-2 text-ink-2" },
  partial: { t: "Partly met", c: "bg-orange-soft text-[#b4530f]" },
  contradicted: { t: "Contradicted", c: "bg-red-soft text-red" },
  no: { t: "No", c: "bg-red-soft text-red" },
  "n/a": { t: "Not applicable", c: "bg-line-2 text-ink-3" },
};

function CheckIcon({ c }: { c: TrustCheck }) {
  if (c.severity === "blocker") return <ShieldAlert className="size-4 text-red" />;
  if (c.severity === "warning") return <XCircle className="size-4 text-orange" />;
  if (c.status === "pass") return <CheckCircle2 className="size-4 text-green" />;
  if (c.status === "n/a") return <MinusCircle className="size-4 text-ink-3" />;
  return <CircleHelp className="size-4 text-indigo" />;
}

export default function VendorsPage() {
  const { state } = useRfx();
  const cmp = state!.cmp;
  const qs = new Map(cmp.rfx && state!.cmp ? [] : []);
  void qs;
  return (
    <div>
      <PageHead
        title="Vendor trust"
        sub="A good price from a vendor who cannot deliver is the most expensive line in the sheet. Identity is checked from the documents themselves; registry, court and history lookups are simulated in this prototype and labelled as such. No record means unknown, not risky."
      />
      <div className="space-y-5">
        {cmp.vendors.map((v) => {
          const bad = v.trust.checks.filter((c) => c.severity === "blocker" || c.severity === "warning");
          return (
            <section key={v.vendor.id} className={clsx("panel overflow-hidden", v.trust.level === "blocked" && "border-red/40")}>
              <div className={clsx("flex flex-wrap items-start gap-4 border-b border-line px-5 py-4", v.trust.level === "blocked" ? "bg-red-soft/50" : v.trust.level === "caution" ? "bg-orange-soft/40" : "bg-white")}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[18px] font-black">{v.vendor.short}</h2>
                    <TrustBadge level={v.trust.level} />
                    <QBadge q={v.questionnaire} />
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-ink-3">{v.vendor.name}, {v.vendor.city}{v.vendor.country !== "IN" ? `, ${v.vendor.state}` : ""}{v.vendor.gstin ? `. GSTIN ${v.vendor.gstin}` : v.vendor.tax_id ? `. Tax ID ${v.vendor.tax_id}` : ""}</div>
                  <div className="mt-2 text-[13.5px] font-semibold text-ink">{v.trust.summary}</div>
                </div>
                <div className="text-right text-[12.5px] text-ink-2">
                  <div><b className="text-ink">{bad.length}</b> finding{bad.length === 1 ? "" : "s"} to act on</div>
                  <div>{v.trust.checks.length} checks run</div>
                </div>
              </div>
              <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-0">
                <div className="border-r border-line p-5">
                  <h3 className="mb-2 text-[13px] font-extrabold">Checks</h3>
                  <ul className="divide-y divide-line-2">
                    {[...v.trust.checks].sort((a, b) => rank(a) - rank(b)).map((c, i) => (
                      <li key={i} className="flex gap-2.5 py-2">
                        <span className="pt-0.5"><CheckIcon c={c} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-ink">{c.label}<span className={clsx("chip h-[18px] px-1.5 text-[10.5px]", c.simulated ? "bg-line-2 text-ink-3" : "bg-lav text-indigo")}>{c.source}</span></div>
                          <div className="text-[13px] text-ink-2">{c.detail}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="p-5">
                  <h3 className="mb-2 flex items-center justify-between text-[13px] font-extrabold">Questionnaire <span className="num font-bold text-ink-2">{v.questionnaire.submitted ? `${v.questionnaire.score}/100, pass mark ${cmp.rfx.pass_rule.min_score}` : "not submitted"}</span></h3>
                  {v.questionnaire.reasons.length > 0 && <div className="mb-2 rounded-lg bg-canvas p-2.5 text-[12.5px] text-ink-2">{v.questionnaire.reasons.join(". ")}</div>}
                  {v.questionnaire.submitted ? (
                    <ul className="divide-y divide-line-2">
                      {v.questionnaire.answers.map((a) => (
                        <li key={a.q_no} className="flex items-start gap-2 py-1.5 text-[12.5px]">
                          <span className="num w-7 shrink-0 font-bold text-ink-3">Q{a.q_no}</span>
                          <span className="min-w-0 flex-1 text-ink" title={a.note || undefined}>{a.answer}{a.note && a.verified !== "unverified" && <span className="block text-ink-3">{a.note}</span>}</span>
                          <span className={clsx("chip h-[20px] shrink-0 px-1.5 text-[11px]", VER[a.verified].c)}>{VER[a.verified].t}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center gap-2 text-[13px] text-ink-2"><CircleDashed className="size-4" />Ask for it from Review and ask.</div>
                  )}
                  <h3 className="mb-1 mt-4 text-[13px] font-extrabold">Commercial terms they stated</h3>
                  <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-0.5 text-[12.5px]">
                    {[["Basis", v.terms.incoterm], ["Freight", v.terms.freight], ["GST", v.terms.tax], ["Payment", v.terms.payment_terms], ["Lead time", v.terms.lead_time_days != null ? `${v.terms.lead_time_days} days` : null], ["Validity", v.terms.validity], ["Price variation", v.terms.price_variation_clause], ["Discounts", v.terms.discounts.join("; ") || null]].map(([k, val]) => (
                      <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="text-ink">{val || <span className="text-ink-3">Not stated</span>}</dd></div>
                    ))}
                  </dl>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const rank = (c: TrustCheck) => ({ blocker: 0, warning: 1, info: 2, ok: 3 })[c.severity];
