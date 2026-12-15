"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { BarChart3, ClipboardCheck, FileSignature, Inbox, LayoutGrid, MessageSquareText, PenLine, ShieldCheck, Sparkles } from "lucide-react";
import { useRfx } from "./store";
import { EvidenceDrawer } from "./EvidenceDrawer";

export function Shell({ children }: { children: React.ReactNode }) {
  const { id, state, error, toastMsg } = useRfx();
  const path = usePathname();
  const cmp = state?.cmp;
  const open = cmp?.issues.filter((i) => i.status === "open" && i.severity !== "info").length ?? 0;
  const blocked = cmp?.vendors.filter((v) => v.trust.level === "blocked").length ?? 0;
  const responded = cmp?.vendors.filter((v) => v.responded).length ?? 0;
  const pending = state?.messages.filter((m) => m.direction === "in" && (m.status === "received" || m.status === "processing")).length ?? 0;
  const nav = [
    { href: "", label: "Overview", icon: LayoutGrid },
    { href: "/draft", label: "Draft RFx", icon: PenLine },
    { href: "/inbox", label: "Responses", icon: Inbox, badge: pending ? `${pending} new` : cmp ? `${responded}/${cmp.vendors.length}` : null },
    { href: "/compare", label: "Compare", icon: BarChart3 },
    { href: "/review", label: "Review & ask", icon: ClipboardCheck, badge: open ? String(open) : null, hot: open > 0 },
    { href: "/vendors", label: "Vendor trust", icon: ShieldCheck, badge: blocked ? `${blocked} blocked` : null, hot: blocked > 0 },
    { href: "/analyst", label: "Ask the analyst", icon: MessageSquareText },
    { href: "/award", label: "Award", icon: FileSignature },
  ];
  const base = `/rfx/${id}`;
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col bg-gradient-to-b from-navy to-navy-2 px-3 py-5 text-white">
        <div className="px-3">
          <div className="text-[21px] font-black tracking-[0.06em]">AERCH<span className="text-orange">A</span>IN</div>
          <div className="mt-0.5 text-[12.5px] text-white/60">Quote Desk prototype</div>
        </div>
        <div className="mt-6 rounded-xl bg-white/8 px-3 py-2.5">
          <div className="text-[11.5px] text-white/55">Sourcing event</div>
          <div className="text-[13px] font-bold leading-snug">Corrugated packaging FY27-28</div>
          <div className="text-[12px] text-white/55">{cmp?.rfx.ref || "…"}</div>
        </div>
        <nav className="mt-4 flex flex-col gap-0.5">
          {nav.map((n) => {
            const href = base + n.href;
            const active = n.href === "" ? path === base : path.startsWith(href);
            return (
              <Link key={n.href} href={href} className={clsx("flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13.5px] font-semibold transition-colors", active ? "bg-white text-navy" : "text-white/80 hover:bg-white/10 hover:text-white")}>
                <n.icon className="size-4 shrink-0" />
                <span className="flex-1">{n.label}</span>
                {n.badge && <span className={clsx("rounded-full px-1.5 text-[11px] font-bold", n.hot ? "bg-orange text-white" : active ? "bg-lav text-indigo" : "bg-white/15")}>{n.badge}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-2 px-3 text-[11.5px] text-white/50">
          {state && (
            <div className="flex items-start gap-1.5">
              <Sparkles className="mt-0.5 size-3.5 shrink-0" />
              <span>
                AI: {state.ai.extract} reads quotes, {state.ai.agent} answers questions
              </span>
            </div>
          )}
          <div>Fictional companies and data. Registry checks simulated.</div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-7">
        {error && <div className="panel mb-4 border-red bg-red-soft p-3 text-red">{error}</div>}
        {!state && !error ? <div className="text-ink-3">Loading the sourcing event…</div> : children}
      </main>
      <EvidenceDrawer />
      {toastMsg && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-navy px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-lg">{toastMsg}</div>}
    </div>
  );
}
