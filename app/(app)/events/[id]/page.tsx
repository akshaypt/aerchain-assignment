"use client";
import { Suspense, useMemo } from "react";
import { labelsFor } from "@/lib/qty";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { qMode } from "@/lib/types";
import { useRfx } from "@/components/store";
import { Badge, ButtonLink, Callout, Card, Stat } from "@/components/ui";
import { KybBadge, FileIcon, QualBadge, RiskBadge, SeverityBadge, groupIssues, responseFormat } from "@/components/domain";
import { money, pct, when } from "@/components/format";
import { runScenario, type ScenarioParams } from "@/lib/scenario";
import { ResponseTracker } from "@/components/ResponseTracker";

const OPTIONS: { key: string; title: string; desc: string; params: ScenarioParams }[] = [
  { key: "strict", title: "Qualified suppliers only", desc: "Lowest price per line among suppliers that passed the questionnaire", params: { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: false } },
  { key: "borderline", title: "Qualified, including conditional", desc: "Also allows suppliers that partly meet one knockout question (the RFQ's rules)", params: { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true } },
  { key: "open", title: "Ignoring the questionnaire", desc: "For reference: what the qualification rules cost. Cannot be recorded as the award", params: { strategy: "lowest_per_line", require_questionnaire_pass: false } },
];

export default function Page() {
  return <Suspense><Overview /></Suspense>;
}

function Published() {
  const sp = useSearchParams();
  const n = sp.get("published");
  if (!n) return null;
  return <Callout tone="success" title="Event published">Invitations were sent to {n} supplier{n === "1" ? "" : "s"}. Add their quotations under Responses as they arrive.</Callout>;
}

function Awaiting() {
  return (
    <div className="space-y-6">
      <Published />
      <ResponseTracker />
    </div>
  );
}

function Overview() {
  const { state, id } = useRfx();
  const router = useRouter();
  const cmp = state!.cmp;
  const base = `/events/${id}`;
  const awaiting = !cmp.vendors.some((v) => v.responded);
  const opts = useMemo(() => OPTIONS.map((o) => ({ ...o, r: runScenario(cmp, o.params) })), [cmp]);
  const priced = cmp.cells.filter((c) => c.normalized != null).length;
  const review = cmp.cells.filter((c) => c.normalized != null && c.confidence === "low").length;
  const open = cmp.issues.filter((i) => i.status === "open" && i.severity !== "info");

  const best = opts[1].r;
  // only the options the RFQ's questionnaire rules make different from each other
  const qm = qMode(cmp.rfx.pass_rule.mode);
  const shown = qm === "none" || qm === "info"
    ? [{ ...opts[1], title: "Lowest price per line", desc: qm === "none" ? "No supplier questionnaire, so there is no qualification step" : "The questionnaire is for information, so there is no qualification step" }]
    : qm === "scored" ? [{ ...opts[1], title: "Qualified suppliers", desc: "Lowest price per line among suppliers that reached the pass mark" }, opts[2]] : opts;
  const bestLy = best.comparisons[0];
  const name = (vid: string | null) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || "";
  const grouped = groupIssues(open);
  const critical = grouped.filter((i) => i.severity === "blocker");
  const attention = grouped.slice(0, 7);
  const ql = labelsFor(cmp);

  if (awaiting) return <Awaiting />;


  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Responses received" value={`${cmp.vendors.filter((v) => v.responded).length} of ${cmp.vendors.length}`} sub={cmp.rfx.due_on ? `Due ${new Date(cmp.rfx.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : undefined} />
        <Stat label="Prices compared" value={`${priced} of ${cmp.lines.length * cmp.vendors.length}`} sub={review ? `${review} need review` : "All verified"} tone={review ? "warning" : undefined} />
        <Stat label="Needs attention" value={grouped.length} sub={critical.length ? `${critical.length} block${critical.length === 1 ? "s" : ""} the award` : "Nothing blocks the award"} tone={critical.length ? "danger" : undefined} />
        <Stat label="Lowest qualified total" value={money(best.total_value)} sub={bestLy?.value != null ? `${pct(bestLy.scenario_vs_this_pct)} vs current contract prices` : undefined} tone={(bestLy?.scenario_vs_this_pct ?? 0) <= 0 ? "success" : "warning"} />
      </div>

      <div className="grid gap-6 [&>*]:min-w-0 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Award options" description={`${ql.value} at the RFQ's ${ql.short} quantities. Prices excl. GST, delivered to Chakan.`} flush
            actions={<Link href={`${base}/analyst`} className="whitespace-nowrap text-[13px] font-semibold text-brand hover:underline">Decide with the AI analyst</Link>}>
            <table className="dt">
              <thead><tr><th>Option</th><th>Suppliers</th><th className="num">{ql.value}</th><th className="num">vs current prices</th></tr></thead>
              <tbody>
                {shown.map((o) => {
                  const ly = o.r.comparisons[0];
                  return (
                    <tr key={o.key} className={o.r.reference_only ? "bg-subtle/60" : undefined}>
                      <td><div className="font-semibold text-fg">{o.title}{o.r.reference_only && <> <Badge tone="neutral" className="ml-1 align-[1px]">Reference only</Badge></>}</div><div className="text-[12px] text-fg-3">{o.desc}</div></td>
                      <td className="text-fg-2">{o.r.by_vendor.map((b) => `${b.vendor} (${Math.round(b.share_pct)}%)`).join(", ") || "None"}{(() => { const p = o.r.by_vendor.filter((b) => cmp.vendors.find((v) => v.vendor.short === b.vendor)?.kyb.status === "pending").map((b) => b.vendor); return p.length ? <div className="text-[12px] text-warning">Conditional on KYB: {p.join(", ")}</div> : null; })()}</td>
                      <td className="num font-semibold">{money(o.r.total_value)}</td>
                      <td className={clsx("num font-semibold", (ly?.scenario_vs_this_pct ?? 0) <= 0 ? "text-success" : "text-warning")}>{pct(ly?.scenario_vs_this_pct)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card title="Supplier responses" actions={<Link href={`${base}/suppliers`} className="text-[13px] font-semibold text-brand hover:underline">View suppliers</Link>} flush>
            <table className="dt">
              <thead><tr><th>Supplier</th><th>Reply</th><th className="num">Lines</th><th>KYB</th><th>Qualification</th><th>Risk</th></tr></thead>
              <tbody>
                {cmp.vendors.map((v) => {
                  const msgs = state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in");
                  const f = responseFormat(msgs.flatMap((m) => m.attachments.map((a) => a.name)));
                  const first = msgs.find((m) => m.kind === "response");
                  return (
                    <tr key={v.vendor.id} className="row-link" onClick={() => router.push(`${base}/suppliers/${v.vendor.id}`)}>
                      <td className="whitespace-nowrap font-semibold text-fg">{v.vendor.short}</td>
                      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-fg-2"><FileIcon name={f.file} className="size-3.5" />{f.label}</span><div className="text-[12px] text-fg-3">{first ? when(first.sent_at) : "Not received"}</div></td>
                      <td className="num whitespace-nowrap">{v.lines_quoted} / {cmp.lines.length}</td>
                      <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}><KybBadge kyb={v.kyb} /></td>
                      <td className="whitespace-nowrap"><QualBadge q={v.questionnaire} /></td>
                      <td className="whitespace-nowrap"><RiskBadge level={v.trust.level} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>

        <Card title="Needs attention" description={`${grouped.length} open items`} actions={<Link href={`${base}/clarifications`} className="text-[13px] font-semibold text-brand hover:underline">View all</Link>} flush>
          <ul className="divide-y divide-border">
            {attention.map((i) => (
              <li key={i.key}>
                <Link href={`${base}/clarifications?supplier=${i.vendor_id || ""}`} className="flex items-start gap-3 px-5 py-3.5 hover:bg-subtle">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold leading-5 text-fg">{i.title}</div>
                    <div className="mt-0.5 text-[12.5px] text-fg-3">{name(i.vendor_id)}</div>
                  </div>
                  <SeverityBadge s={i.severity} />
                </Link>
              </li>
            ))}
            {!attention.length && <li className="px-5 py-8 text-center text-[13px] text-fg-3">No open items.</li>}
          </ul>
        </Card>
      </div>
      <p className="text-[12px] text-fg-4">Registry, litigation and supplier history checks use simulated data in this prototype. <Badge tone="neutral">Prototype</Badge></p>
    </div>
  );
}
