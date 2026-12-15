"use client";
import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { useRfx } from "@/components/store";
import { Badge, ButtonLink, Callout, Card, Stat } from "@/components/ui";
import { KybBadge, FileIcon, QualBadge, RiskBadge, SeverityBadge, groupIssues, responseFormat } from "@/components/domain";
import { money, pct, when } from "@/components/format";
import { runScenario, type ScenarioParams } from "@/lib/scenario";

const OPTIONS: { key: string; title: string; desc: string; params: ScenarioParams }[] = [
  { key: "strict", title: "Qualified suppliers only", desc: "Lowest price per line among suppliers that passed the questionnaire", params: { strategy: "lowest_per_line", require_questionnaire_pass: true } },
  { key: "borderline", title: "Qualified, including conditional", desc: "Also allows suppliers that partly meet one requirement", params: { strategy: "lowest_per_line", require_questionnaire_pass: true, accept_borderline_questionnaire: true } },
  { key: "open", title: "All eligible suppliers", desc: "Lowest price per line, excluding high-risk suppliers", params: { strategy: "lowest_per_line" } },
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
  const { state, id } = useRfx();
  const cmp = state!.cmp;
  const invites = state!.messages.filter((m) => m.kind === "invite");
  return (
    <div className="space-y-6">
      <Published />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Suppliers invited" value={cmp.vendors.length} />
        <Stat label="Responses received" value={`0 of ${cmp.vendors.length}`} />
        <Stat label="Line items" value={cmp.lines.length} />
        <Stat label="Responses due" value={cmp.rfx.due_on ? new Date(cmp.rfx.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "Not set"} />
      </div>
      <Card title="Invitations" description="Comparison, clarifications and award options appear here once responses arrive." actions={<ButtonLink href={`/events/${id}/responses`} variant="primary">Add response</ButtonLink>} flush>
        <table className="dt">
          <thead><tr><th>Supplier</th><th>Contact</th><th>Invited</th><th>KYB</th><th>Status</th></tr></thead>
          <tbody>
            {cmp.vendors.map((v) => {
              const inv = invites.find((m) => m.vendor_id === v.vendor.id);
              return (
                <tr key={v.vendor.id}>
                  <td className="whitespace-nowrap font-semibold text-fg">{v.vendor.name}</td>
                  <td className="text-fg-2">{v.vendor.contact}<div className="text-[12px] text-fg-3">{v.vendor.email}</div></td>
                  <td className="whitespace-nowrap text-fg-2">{inv ? when(inv.sent_at) : ""}</td>
                  <td className="whitespace-nowrap"><KybBadge kyb={v.kyb} /></td>
                  <td className="whitespace-nowrap"><Badge tone="neutral">Awaiting response</Badge></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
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
  const critical = open.filter((i) => i.severity === "blocker");
  const best = opts[1].r;
  const bestLy = best.comparisons[0];
  const name = (vid: string | null) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || "";
  const grouped = groupIssues(open);
  const attention = grouped.slice(0, 7);

  if (awaiting) return <Awaiting />;

  function chooseOption(o: (typeof opts)[number]) {
    localStorage.setItem(`award:${id}`, JSON.stringify({ title: o.title, params: o.params }));
    router.push(`${base}/award`);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Responses received" value={`${cmp.vendors.filter((v) => v.responded).length} of ${cmp.vendors.length}`} sub="Due 10 Dec 2026" />
        <Stat label="Prices compared" value={`${priced} of ${cmp.lines.length * cmp.vendors.length}`} sub={review ? `${review} need review` : "All verified"} tone={review ? "warning" : undefined} />
        <Stat label="Open items" value={grouped.length} sub={critical.length ? `${critical.length} critical` : "None critical"} tone={critical.length ? "danger" : undefined} />
        <Stat label="Lowest qualified total" value={money(best.total_value)} sub={bestLy?.value != null ? `${pct(bestLy.scenario_vs_this_pct)} vs last year's contract` : undefined} tone={(bestLy?.scenario_vs_this_pct ?? 0) <= 0 ? "success" : "warning"} />
      </div>

      <div className="grid gap-6 [&>*]:min-w-0 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Award options" description="Annual value at this year's volumes. Prices excl. GST, delivered to Chakan." flush>
            <table className="dt">
              <thead><tr><th>Option</th><th>Suppliers</th><th className="num">Annual value</th><th className="num">vs last year</th><th /></tr></thead>
              <tbody>
                {opts.map((o) => {
                  const ly = o.r.comparisons[0];
                  return (
                    <tr key={o.key} className="row-link" onClick={() => chooseOption(o)}>
                      <td><div className="font-semibold text-fg">{o.title}</div><div className="text-[12px] text-fg-3">{o.desc}</div></td>
                      <td className="text-fg-2">{o.r.by_vendor.map((b) => `${b.vendor} (${Math.round(b.share_pct)}%)`).join(", ") || "None"}{(() => { const p = o.r.by_vendor.filter((b) => cmp.vendors.find((v) => v.vendor.short === b.vendor)?.kyb.status === "pending").map((b) => b.vendor); return p.length ? <div className="text-[12px] text-warning">Conditional on KYB: {p.join(", ")}</div> : null; })()}</td>
                      <td className="num font-semibold">{money(o.r.total_value)}</td>
                      <td className={clsx("num font-semibold", (ly?.scenario_vs_this_pct ?? 0) <= 0 ? "text-success" : "text-warning")}>{pct(ly?.scenario_vs_this_pct)}</td>
                      <td className="w-8 text-fg-4"><ChevronRight className="size-4" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card title="Supplier responses" actions={<Link href={`${base}/suppliers`} className="text-[13px] font-semibold text-brand hover:underline">View suppliers</Link>} flush>
            <table className="dt">
              <thead><tr><th>Supplier</th><th>Format</th><th>Received</th><th className="num">Lines priced</th><th>KYB</th><th>Qualification</th><th>Risk</th></tr></thead>
              <tbody>
                {cmp.vendors.map((v) => {
                  const msgs = state!.messages.filter((m) => m.vendor_id === v.vendor.id && m.direction === "in");
                  const f = responseFormat(msgs.flatMap((m) => m.attachments.map((a) => a.name)));
                  const first = msgs.find((m) => m.kind === "response");
                  return (
                    <tr key={v.vendor.id} className="row-link" onClick={() => router.push(`${base}/suppliers/${v.vendor.id}`)}>
                      <td className="whitespace-nowrap font-semibold text-fg">{v.vendor.short}</td>
                      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-fg-2"><FileIcon name={f.file} className="size-3.5" />{f.label}</span></td>
                      <td className="whitespace-nowrap text-fg-2">{first ? when(first.sent_at) : "Not received"}</td>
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
