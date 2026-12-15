"use client";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useRfx } from "@/components/store";
import { Card, Tip } from "@/components/ui";
import { FileIcon, KybBadge, QualBadge, RiskBadge, questionnaireScore, responseFormat } from "@/components/domain";
import { money } from "@/components/format";

export default function SuppliersPage() {
  const { state, id } = useRfx();
  const router = useRouter();
  const cmp = state!.cmp;
  return (
    <div className="space-y-4">
      <Card flush>
        <table className="dt">
          <thead><tr><th>Supplier</th><th>KYB</th><th>Format</th><th className="num">Lines priced</th><th className="num"><Tip content="Out of 100, from self-declared answers to the scored questions. Shown only when every knockout question is met."><span className="cursor-help border-b border-dotted border-fg-4">Questionnaire</span></Tip></th><th>Qualification</th><th>Risk</th><th>Key finding</th><th className="w-8" /></tr></thead>
          <tbody>
            {cmp.vendors.map((v) => {
              const f = responseFormat(state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in").flatMap((m) => m.attachments.map((a) => a.name)));
              const top = v.trust.checks.find((c) => c.severity === "blocker") || v.trust.checks.find((c) => c.severity === "warning") || (!v.questionnaire.passed ? { label: v.questionnaire.reasons[0] || "", detail: "" } : null);
              return (
                <tr key={v.vendor.id} className="row-link" onClick={() => router.push(`/events/${id}/suppliers/${v.vendor.id}`)}>
                  <td><div className="whitespace-nowrap font-semibold text-fg">{v.vendor.short}</div><div className="whitespace-nowrap text-[12px] text-fg-3">{v.vendor.city.split(",")[0]}{v.vendor.country !== "IN" ? `, ${v.vendor.state}` : ""}</div></td>
                  <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}><KybBadge kyb={v.kyb} /></td>
                  <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-fg-2"><FileIcon name={f.file} className="size-3.5" />{f.label}</span></td>
                  <td className="num">{v.lines_quoted} / {cmp.lines.length}</td>
                  <td className="num whitespace-nowrap">{(() => { const qs = questionnaireScore(v.questionnaire, cmp.rfx.pass_rule.min_score); const el = <span className={qs.tone === "danger" ? "text-danger" : qs.tone === "warning" ? "text-warning" : qs.tone === "muted" ? "text-fg-3" : "text-fg"}>{qs.text}</span>; return qs.why ? <Tip content={qs.why}><span className="cursor-help">{el}</span></Tip> : el; })()}</td>
                  <td className="whitespace-nowrap"><QualBadge q={v.questionnaire} /></td>
                  <td className="whitespace-nowrap"><RiskBadge level={v.trust.level} /></td>
                  <td className="min-w-[200px] max-w-[300px] text-[12.5px] text-fg-2"><span className="line-clamp-2">{top ? (top.detail ? <><span className="font-semibold text-fg">{top.label}:</span> {top.detail.split(/[.:]\s/)[0].replace(/\(simulated source\)/, "").trim()}</> : top.label) : "None"}</span></td>
                  <td className="text-fg-4"><ChevronRight className="size-4" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="text-[12px] text-fg-3">KYB is required before a purchase order, not before quoting: suppliers with KYB pending can win, but their award stays conditional. Identity checks are computed from the supplier&apos;s documents. GST, MCA, court and purchase history lookups use simulated data in this prototype. A supplier with no history is shown as unknown, not as a risk.</p>
    </div>
  );
}
