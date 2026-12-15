"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { ChevronRight, FileStack, LogOut, Plus, Scale } from "lucide-react";
import { Avatar, Menu } from "./ui";

export function Wordmark({ light }: { light?: boolean }) {
  return (
    <span className={clsx("text-[19px] font-extrabold tracking-[0.08em]", light ? "text-white" : "text-navy")}>
      AERCH<span className="text-accent">A</span>IN
    </span>
  );
}

export function AppShell({ children, crumbs }: { children: React.ReactNode; crumbs?: { label: string; href?: string }[] }) {
  const path = usePathname();
  const router = useRouter();
  const nav = [{ href: "/events", label: "Sourcing events", icon: FileStack }, { href: "/method", label: "How decisions are made", icon: Scale }];
  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 flex h-screen w-[232px] shrink-0 flex-col border-r border-border bg-white">
        <div className="flex h-14 items-center border-b border-border px-5"><Wordmark /></div>
        <div className="p-3">
          <Link href="/events/new" className="flex h-9 w-full items-center justify-center gap-1.5 rounded-[8px] bg-brand text-[13.5px] font-semibold text-white hover:bg-brand-hover"><Plus className="size-4" />New sourcing event</Link>
        </div>
        <nav className="flex flex-col gap-0.5 px-3">
          {nav.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={clsx("flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] font-semibold", active ? "bg-brand-50 text-brand" : "text-fg-2 hover:bg-muted hover:text-fg")}>
                <n.icon className="size-4" />{n.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-border p-3">
          <Menu
            trigger={
              <button className="flex w-full items-center gap-2.5 rounded-[8px] p-2 text-left hover:bg-muted">
                <Avatar name="Priya Kulkarni" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-fg">Priya Kulkarni</span>
                  <span className="block truncate text-[12px] text-fg-3">Category Manager</span>
                </span>
              </button>
            }
            items={[{ label: "Sign out", icon: <LogOut className="size-4" />, onSelect: async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); router.refresh(); } }]}
          />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center border-b border-border bg-white/95 px-8 backdrop-blur">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px]">
            {(crumbs || []).map((c, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <ChevronRight className="size-3.5 text-fg-4" />}
                {c.href ? <Link href={c.href} className="font-medium text-fg-3 hover:text-fg">{c.label}</Link> : <span className="font-semibold text-fg">{c.label}</span>}
              </span>
            ))}
          </nav>
          <div className="ml-auto text-[12px] text-fg-3">Vardhan Appliances Ltd</div>
        </header>
        {children}
      </div>
    </div>
  );
}
