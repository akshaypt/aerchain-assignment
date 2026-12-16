"use client";
import { use, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, ArrowLeft, CheckCircle2, CircleDashed, Info, MinusCircle, ShieldAlert } from "lucide-react";
import { post, useRfx } from "@/components/store";
import { Badge, Button, Callout, Card, KV, Stat, type Tone } from "@/components/ui";
import { FileIcon, KybBadge, KybChecklist, QualBadge, RiskBadge, questionnaireScore } from "@/components/domain";
import { money } from "@/components/format";
import type { TrustCheck, VendorQuestionnaire } from "@/lib/types";

const VER: Record<VendorQuestionnaire["answers"][number]["verified"], { t: string; tone: Tone }> = {
  yes: { t: "Verified", tone: "success" },
  unverified: { t: "Self-declared", tone: "neutral" },
  partial: { t: "Partly met", tone: "warning" },
  contradicted: { t: "Contradicted", tone: "danger" },
  no: { t: "Not met", tone: "danger" },
  "n/a": { t: "Not applicable", tone: "neutral" },
};

function Icon({ c }: { c: TrustCheck }) {
  if (c.severity === "blocker") return <ShieldAlert className="size-4 text-danger" />;
  if (c.severity === "warning") return <AlertTriangle className="size-4 text-warning" />;
  if (c.status === "pass") return <CheckCircle2 className="size-4 text-success" />;
  if (c.status === "n/a") return <MinusCircle className="size-4 text-fg-4" />;
  return <Info className="size-4 text-info" />;
}

export default function SupplierDetail({ params }: { params: Promise<{ vid: string }> }) {
  const { vid } = use(params);
  const { state, id, refresh, toast } = useRfx();
  const [completing, setCompleting] = useState(false);
  const cmp = state!.cmp;
  const v = cmp.vendors.find((x) => x.vendor.id === vid);
  async function completeKyb() {
    setCompleting(true);
    try { await post(`/api/suppliers/${vid}/kyb`, {}); await refresh(); toast(`${v!.vendor.short}: onboarding marked complete.`); } catch (e) { toast((e as Error).message); }
    setCompleting(false);
  }
  if (!v) return <p className="text-fg-3">Supplier not found.</p>;
  const checks = [...v.trust.checks].sort((a, b) => ({ blocker: 0, warning: 1, info: 2, ok: 3 })[a.severity] - ({ blocker: 0, warning: 1, info: 2, ok: 3 })[b.severity]);
  const findings = checks.filter((c) => c.severity === "blocker" || c.severity === "warning");
  const docs = state!.messages.filter((m) => m.vendor_id === vid && m.direction === "in").flatMap((m) => m.attachments.filter((a) => a.path));
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/events/${id}/suppliers`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-fg-3 hover:text-fg"><ArrowLeft className="size-4" />All suppliers</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-[20px] font-bold text-fg">{v.vendor.name}</h2>
          <KybBadge kyb={v.kyb} />
          <RiskBadge level={v.trust.level} />
          <QualBadge q={v.questionnaire} />
        </div>
        <p className="mt-1 text-[13px] text-fg-3">{v.vendor.city}{v.vendor.country !== "IN" ? `, ${v.vendor.state}` : ", Maharashtra"}. Contact {v.vendor.contact}, {v.vendor.email}</p>
      </div>

      {v.kyb.status === "pending" && v.trust.level !== "blocked" && <Callout tone="warning" title="Award would be conditional">KYB is pending ({v.kyb.pending.join(", ").toLowerCase()}). This supplier can win lines, but no purchase order can be issued until onboarding is complete.</Callout>}
      {v.trust.level === "blocked" && <Callout tone="danger" title="Do not award until resolved">{findings.find((f) => f.severity === "blocker")?.detail}</Callout>}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Lines priced" value={`${v.lines_quoted} of ${cmp.lines.length}`} />
        <Stat label="Value of priced lines" value={money(v.total_normalized_quoted_lines)} sub="Annual, normalized" />
        {(() => { const qs = questionnaireScore(v.questionnaire, cmp.rfx.pass_rule.min_score); const m = v.questionnaire.mode; return <Stat label={m === "knockout" ? "Questionnaire (pass/fail)" : m === "info" || m === "none" ? "Questionnaire" : "Questionnaire score"} value={qs.text === String(v.questionnaire.score) ? `${v.questionnaire.score} / ${cmp.rfx.pass_rule.max_score || 100}` : qs.text} sub={m === "none" ? "This RFQ has no questionnaire" : m === "info" ? "For information only; does not decide qualification" : m === "knockout" ? "Pass/fail questions decide qualification" : qs.failed ? "A knockout question was not met, so the score does not count" : `Self-declared answers. Pass mark ${cmp.rfx.pass_rule.min_score}`} tone={qs.tone === "danger" ? "danger" : qs.tone === "warning" ? "warning" : undefined} />; })()}
        <Stat label="Risk findings" value={findings.length} sub={`${v.trust.checks.length} checks run`} tone={findings.length ? "warning" : undefined} />
      </div>

      <div className="grid gap-6 [&>*]:min-w-0 xl:grid-cols-2">
        <div className="space-y-6">
        <Card title="Supplier onboarding (KYB)" description={v.kyb.status === "verified" ? `${v.kyb.detail}.` : v.kyb.status === "blocked" ? "A registry check failed. The supplier cannot be awarded or onboarded." : "Required before a purchase order. The supplier can quote and be shortlisted meanwhile."} actions={<KybBadge kyb={v.kyb} tip={false} />}>
          <KybChecklist items={v.kyb.items} />
          {v.kyb.status === "pending" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[8px] bg-subtle px-3 py-2.5 text-[12.5px] text-fg-3">
              <span>Documents and bank verification come from the supplier. In this prototype you can simulate their completion.</span>
              <Button size="sm" loading={completing} onClick={completeKyb}>Simulate onboarding complete</Button>
            </div>
          )}
        </Card>
        <Card title="Risk checks" description="Identity, registration, legal and history checks." flush>
          <ul className="divide-y divide-border">
            {checks.map((c, i) => (
              <li key={i} className="flex gap-3 px-5 py-3">
                <span className="mt-0.5"><Icon c={c} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[13.5px] font-semibold text-fg">{c.label}</span><span className="text-[12px] text-fg-3">{c.source}</span></div>
                  <p className="mt-0.5 text-[13px] text-fg-2">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        </div>

        <div className="space-y-6">
          <Card title="Questionnaire" description={!v.questionnaire.submitted ? "Not submitted." : v.questionnaire.mode === "info" ? "Answers are for information only; they do not decide qualification." : v.questionnaire.reasons.join(". ") || (v.questionnaire.mode === "scored" ? `Score ${v.questionnaire.score}, at or above the pass mark.` : "All pass/fail questions met.")} flush>
            {v.questionnaire.submitted ? (
              <table className="dt">
                <thead><tr><th>Question</th><th>Answer</th><th>Status</th><th className="num">Points</th></tr></thead>
                <tbody>
                  {v.questionnaire.answers.map((a) => (
                    <tr key={a.q_no}>
                      <td className="text-fg-2">{cmp.questions.find((q) => q.q_no === a.q_no)?.text || `Q${a.q_no}`}</td>
                      <td className="max-w-[220px] text-fg"><div className="line-clamp-2">{a.answer}</div>{a.note && !["Self-declared", "Disclosed"].includes(a.note) && <div className="mt-0.5 text-[12px] text-fg-3">{a.note}</div>}</td>
                      <td><Badge tone={VER[a.verified].tone}>{VER[a.verified].t}</Badge></td>
                      <td className="num text-fg-2">{a.max && (v.questionnaire.mode === "scored" || v.questionnaire.mode === "both") ? `${a.points} / ${a.max}` : cmp.questions.find((q) => q.q_no === a.q_no)?.knockout && (v.questionnaire.mode === "knockout" || v.questionnaire.mode === "both") ? "Pass/fail" : "Information"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex items-center gap-2 px-5 py-6 text-[13px] text-fg-3"><CircleDashed className="size-4" />Request it from Clarifications.</div>
            )}
          </Card>

          <Card title="Commercial terms">
            <KV items={[["Delivery basis", v.terms.incoterm], ["Freight", v.terms.freight], ["GST", v.terms.tax], ["Payment terms", v.terms.payment_terms], ["Lead time", v.terms.lead_time_days != null ? `${v.terms.lead_time_days} days` : null], ["Validity", v.terms.validity], ["Price variation", v.terms.price_variation_clause], ["Discounts", v.terms.discounts.join("; ") || null]]} />
          </Card>

          <Card title="Documents" flush>
            <ul className="divide-y divide-border">
              {docs.map((a) => (
                <li key={a.path} className="flex items-center gap-2.5 px-5 py-3 text-[13px]">
                  <FileIcon name={a.name} />
                  <span className="min-w-0 flex-1 truncate text-fg">{a.name}</span>
                  {a.url && <a href={a.url} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">Open</a>}
                </li>
              ))}
              {v.documents.map((d, i) => (
                <li key={`c${i}`} className={clsx("px-5 py-3 text-[13px]")}>
                  <div className="font-semibold text-fg">{d.standard || "Certificate"} {d.cert_no}</div>
                  <div className="text-fg-3">{d.holder}. Issued {d.issued_on}, valid until {d.valid_until}. {d.issuer}</div>
                </li>
              ))}
              {!docs.length && !v.documents.length && <li className="px-5 py-6 text-[13px] text-fg-3">No documents received.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
