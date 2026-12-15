"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Download } from "lucide-react";
import { PageSkeleton } from "./loading";
import { deadline } from "./ResponseTracker";
import { useRfx } from "./store";
import { groupIssues } from "./domain";
import { AppShell } from "./AppShell";
import { Badge, Button, ButtonLink, Skeleton, Tip } from "./ui";
import { EvidenceSheet } from "./EvidenceDrawer";

export function EventShell({ children }: { children: React.ReactNode }) {
  const { id, state, error, toastMsg } = useRfx();
  const path = usePathname();
  const base = `/events/${id}`;
  const cmp = state?.cmp;
  const anyIn = cmp?.vendors.some((v) => v.responded) ?? false;
  // same count as the Overview's "Needs attention": grouped items that block the award or affect the comparison
  const open = !anyIn || !cmp ? 0 : groupIssues(cmp.issues.filter((i) => i.status === "open" && i.severity !== "info")).length;
  const unread = state?.messages.filter((m) => m.direction === "in" && (m.status === "received" || m.status === "processing")).length ?? 0;
  const tabs = [
    { href: "", label: "Overview" },
    { href: "/rfq", label: "RFQ" },
    { href: "/responses", label: "Responses", count: unread || undefined },
    { href: "/analysis", label: "Bid analysis" },
    { href: "/clarifications", label: "Clarifications", count: open || undefined },
    { href: "/suppliers", label: "Suppliers" },
    { href: "/analyst", label: "AI analyst" },
    { href: "/award", label: "Award" },
  ];
  const active = tabs.slice().reverse().find((t) => (t.href === "" ? path === base : path.startsWith(base + t.href)));
  // data-heavy tabs get a slim header so the grid has room
  const slim = active?.href === "/analysis";
  return (
    <AppShell crumbs={[{ label: "Sourcing events", href: "/events" }, { label: cmp?.rfx.ref || "…" }]}>
      <div className={clsx("no-print border-b border-border bg-white px-8", slim ? "pt-3" : "pt-5")}>
        {cmp ? (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className={clsx("truncate", slim ? "text-[16px] font-bold leading-6 text-fg" : "t-page")}>{cmp.rfx.title.replace(" (Chakan plant)", "")}</h1>
                  {cmp.vendors.some((v) => v.responded) ? <Badge tone="brand">Evaluation</Badge> : <Badge tone="info">Published, awaiting responses</Badge>}
                </div>
                <dl className={clsx("mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px]", slim && "hidden")}>
                  {[
                    ["Event ID", cmp.rfx.ref],
                    ["Type", "RFQ"],
                    ["Responses due", cmp.rfx.due_on ? <>{new Date(cmp.rfx.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{deadline(cmp.rfx.due_on).overdue && cmp.vendors.some((v) => !v.responded) && <span className="ml-1.5 font-semibold text-warning">(passed)</span>}</> : "Not set"],
                    ["Responses", `${cmp.vendors.filter((v) => v.responded).length} of ${cmp.vendors.length} suppliers`],
                    ["Owner", "Priya Kulkarni"],
                  ].map(([k, v]) => (
                    <div key={k as string} className="flex gap-1.5"><dt className="text-fg-3">{k}</dt><dd className="font-medium text-fg">{v}</dd></div>
                  ))}
                </dl>
              </div>
              <div className="flex gap-2">
                {anyIn
                  ? <Tip content="Excel workbook with every price, the supplier summary, questionnaire, risk and KYB checks, and assumptions"><a href={`/api/rfx/${id}/export`} className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-border-strong bg-white px-3.5 font-semibold text-fg hover:bg-subtle", slim ? "h-8 text-[13px]" : "h-9 text-[14px]")}><Download className="size-4" />Comparison pack</a></Tip>
                  : <Tip content="Available once quotations arrive"><span><Button icon={<Download className="size-4" />} disabled>Comparison pack</Button></span></Tip>}
                {anyIn && <ButtonLink href={`${base}/award`} variant="primary" size={slim ? "sm" : "md"}>Award decision</ButtonLink>}
              </div>
            </div>
            <nav className={clsx("flex gap-1 overflow-x-auto overflow-y-hidden", slim ? "mt-1" : "mt-4")} aria-label="Event sections">
              {tabs.map((t) => (
                <Link key={t.href} href={base + t.href} prefetch aria-current={active === t ? "page" : undefined}
                  className={clsx("relative flex h-10 items-center gap-1.5 whitespace-nowrap px-3 text-[13.5px] font-semibold transition-colors", active === t ? "text-brand" : "text-fg-3 hover:text-fg")}>
                  {t.label}
                  {t.count != null && <span className={clsx("tnum rounded-full px-1.5 text-[11px] leading-[18px]", active === t ? "bg-brand-100 text-brand" : "bg-muted text-fg-2")}>{t.count}</span>}
                  {active === t && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
                </Link>
              ))}
            </nav>
          </>
        ) : (
          <div className="pb-0" aria-busy="true">
            <div className="flex items-center gap-3"><Skeleton className="h-7 w-[min(420px,60%)]" /><Skeleton className="h-5 w-24 rounded-full" /></div>
            <div className="mt-3 flex flex-wrap gap-6">{["w-36", "w-16", "w-32", "w-40", "w-28"].map((w) => <Skeleton key={w} className={`h-3.5 ${w}`} />)}</div>
            <div className="mt-6 flex gap-6 pb-3.5">{["w-16", "w-10", "w-20", "w-20", "w-24", "w-16", "w-20", "w-12"].map((w, i) => <Skeleton key={i} className={`h-3 ${w}`} />)}</div>
          </div>
        )}
      </div>
      <main className={clsx("px-8", slim ? "py-4" : "py-6")}>
        {error && <div className="mb-4 rounded-[10px] border border-danger-bd bg-danger-bg px-4 py-3 text-[13px] text-danger">{error}</div>}
        {state ? children : <PageSkeleton />}
      </main>
      <EvidenceSheet />
      {toastMsg && <div role="status" className="fade-in fixed bottom-6 right-6 z-[70] max-w-[420px] rounded-[10px] bg-fg px-4 py-3 text-[13.5px] font-medium text-white shadow-lg">{toastMsg}</div>}
    </AppShell>
  );
}
