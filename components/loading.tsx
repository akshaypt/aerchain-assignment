"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/** Shimmer block. All blocks share one sweep (fixed background), so a page of them moves as one wave. */
export function Sk({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={clsx("sk", className)} style={style} />;
}

export function Spinner({ className, light }: { className?: string; light?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={clsx("ld-spin size-4 shrink-0", className)}>
      <circle cx="12" cy="12" r="9" stroke={light ? "rgba(255,255,255,.3)" : "var(--color-brand-100)"} strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke={light ? "#fff" : "var(--color-brand)"} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function ThinkingDots({ label }: { label?: string }) {
  return (
    <div role="status" className="ld-fade">
      <div className="ld-dots"><i /><i /><i /></div>
      {label && <div className="mt-1.5 text-[12px] text-fg-3">{label}</div>}
    </div>
  );
}

/** A small "working" badge for table rows. */
export function WorkingBadge({ children }: { children: React.ReactNode }) {
  return (
    <span role="status" className="inline-flex h-[22px] items-center gap-[7px] whitespace-nowrap rounded-full bg-brand-50 px-2.5 text-[12px] font-semibold text-brand">
      <span className="ld-pulse" />{children}
    </span>
  );
}

export function useElapsed(running: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    setS(0);
    const t = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(t);
  }, [running]);
  return s;
}

export type StageDef = { key: string; label: string };

/** Step list driven by real stages reported by the server. */
export function StageList({ stages, current, done, title, subtitle, icon }: { stages: StageDef[]; current: string | null; done?: boolean; title?: React.ReactNode; subtitle?: React.ReactNode; icon?: React.ReactNode }) {
  const idx = done ? stages.length : Math.max(0, stages.findIndex((s) => s.key === current));
  const secs = useElapsed(!done);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  const pct = done ? 100 : Math.max(6, (idx / stages.length) * 100 + 100 / stages.length / 3);
  return (
    <div ref={ref} role="status" aria-live="polite" className="ld-fade scroll-mb-6">
      {(title || icon) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon}
            <div className="min-w-0">
              {title && <div className="truncate text-[13px] font-semibold text-fg">{title}</div>}
              {subtitle && <div className="truncate text-[12px] text-fg-3">{subtitle}</div>}
            </div>
          </div>
          {!done && <span className="tnum shrink-0 text-[12px] text-fg-3">{secs}s</span>}
        </div>
      )}
      <div className="ld-bar mb-3"><i style={{ width: `${pct}%` }} /></div>
      <ol className="ld-steps">
        {stages.map((s, i) => (
          <li key={s.key} className={i < idx ? "done" : i === idx ? "active" : ""}>
            <span className="ld-dot">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
            </span>
            <span className={i === idx ? "ld-text" : undefined}>{s.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Page-shaped skeleton: header line, stat cards, table. */
export function PageSkeleton({ stats = 4, rows = 6 }: { stats?: number; rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {stats > 0 && (
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${stats}, minmax(0, 1fr))` }}>
          {Array.from({ length: stats }, (_, i) => (
            <div key={i} className="space-y-3 rounded-[12px] border border-border bg-white p-5"><Sk className="h-3 w-1/2" /><Sk className="h-6 w-1/3" /></div>
          ))}
        </div>
      )}
      <TableSkeleton rows={rows} />
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  const w = ["72%", "56%", "40%", "64%", "48%", "36%"];
  return (
    <div className="overflow-hidden rounded-[12px] border border-border bg-white" aria-busy="true">
      <div className="grid gap-6 border-b border-border bg-subtle px-4 py-3" style={{ gridTemplateColumns: `1.6fr repeat(${cols - 1}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }, (_, i) => <Sk key={i} className="h-2.5" style={{ width: i ? "50%" : "35%" }} />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-6 border-b border-border px-4 py-3.5 last:border-0" style={{ gridTemplateColumns: `1.6fr repeat(${cols - 1}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }, (_, i) => <Sk key={i} className="h-3" style={{ width: w[(r + i) % w.length] }} />)}
        </div>
      ))}
    </div>
  );
}

/** Reads a newline-delimited JSON stream: {stage} lines, then {done} or {error}. */
export async function runStaged<T>(url: string, init: RequestInit, onStage: (s: string) => void): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || "Something went wrong. Please try again.");
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      if (ev.stage) onStage(ev.stage);
      else if (ev.error) throw new Error(ev.error);
      else if ("done" in ev) return ev.done as T;
    }
    if (done) break;
  }
  throw new Error("The connection closed before the work finished. Please try again.");
}

export const READ_STAGES: StageDef[] = [
  { key: "open", label: "Opening the files" },
  { key: "read", label: "Reading prices, terms and answers" },
  { key: "verify", label: "Double-checking values against the source" },
  { key: "save", label: "Adding to the comparison" },
];

export const IMPORT_STAGES: StageDef[] = [
  { key: "open", label: "Opening the document" },
  { key: "read", label: "Reading line items, terms and questions" },
  { key: "check", label: "Checking for gaps" },
];
