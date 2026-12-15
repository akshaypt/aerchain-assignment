"use client";
import { AlertTriangle, CheckCircle2, CircleHelp, FileSpreadsheet, FileText, FileType2, Image as ImageIcon, Mail, ShieldAlert, ShieldCheck, ShieldQuestion, XCircle } from "lucide-react";
import clsx from "clsx";
import type { Cell, VendorSummary } from "@/lib/types";

export function FormatIcon({ name, className = "size-4" }: { name: string; className?: string }) {
  const n = name.toLowerCase();
  if (/\.xlsx?$/.test(n)) return <FileSpreadsheet className={clsx(className, "text-green")} aria-label="Excel" />;
  if (/\.pdf$/.test(n)) return <FileText className={clsx(className, "text-red")} aria-label="PDF" />;
  if (/\.docx?$/.test(n)) return <FileType2 className={clsx(className, "text-blue")} aria-label="Word" />;
  if (/\.(jpe?g|png|heic|webp)$/.test(n)) return <ImageIcon className={clsx(className, "text-orange")} aria-label="Photo" />;
  return <Mail className={clsx(className, "text-ink-3")} aria-label="Email" />;
}

/** What the vendor actually sent, in one glance. */
export function vendorFormat(v: VendorSummary, files: string[]) {
  const main = files.find((f) => !/certificate/i.test(f));
  if (!main) return { label: "Email only", icon: "email.txt" };
  if (/\.xlsx?$/i.test(main)) return { label: "Excel, own layout", icon: main };
  if (/\.pdf$/i.test(main)) return { label: "PDF letterhead", icon: main };
  if (/\.docx?$/i.test(main)) return { label: `Word letter${v.terms.currency === "USD" ? ", USD" : ""}`, icon: main };
  if (/\.(jpe?g|png)$/i.test(main)) return { label: "Phone photo", icon: main };
  return { label: "Attachment", icon: main };
}

export function TrustBadge({ level, compact }: { level: VendorSummary["trust"]["level"]; compact?: boolean }) {
  const m = {
    blocked: { c: "bg-red-soft text-red", i: <ShieldAlert className="size-3.5" />, t: "Blocked" },
    caution: { c: "bg-orange-soft text-[#b4530f]", i: <ShieldQuestion className="size-3.5" />, t: "Caution" },
    clear: { c: "bg-green-soft text-green", i: <ShieldCheck className="size-3.5" />, t: "Clear" },
    unknown: { c: "bg-line-2 text-ink-2", i: <ShieldQuestion className="size-3.5" />, t: "Unknown" },
  }[level];
  return (
    <span className={clsx("chip", m.c)} title={`Vendor trust: ${m.t}`}>
      {m.i}
      {!compact && m.t}
    </span>
  );
}

export function QBadge({ q }: { q: VendorSummary["questionnaire"] }) {
  if (q.passed) return <span className="chip bg-green-soft text-green"><CheckCircle2 className="size-3.5" />Qualified {q.score}</span>;
  if (q.borderline) return <span className="chip bg-orange-soft text-[#b4530f]"><CircleHelp className="size-3.5" />Borderline {q.score}</span>;
  if (!q.submitted) return <span className="chip bg-line-2 text-ink-2"><CircleHelp className="size-3.5" />No questionnaire</span>;
  return <span className="chip bg-red-soft text-red"><XCircle className="size-3.5" />Not qualified</span>;
}

/** Confidence is shown quietly: solid = high, dashed underline = assumptions, orange dot = needs a human. */
export function ConfMark({ c }: { c: Cell["confidence"] }) {
  if (c === "high") return null;
  return <span aria-label={`${c} confidence`} className={clsx("inline-block size-1.5 rounded-full align-middle", c === "low" ? "bg-orange" : "bg-[#b9b6e6]")} />;
}

export function SevIcon({ s, className = "size-4" }: { s: "blocker" | "warning" | "info"; className?: string }) {
  if (s === "blocker") return <ShieldAlert className={clsx(className, "text-red")} />;
  if (s === "warning") return <AlertTriangle className={clsx(className, "text-orange")} />;
  return <CircleHelp className={clsx(className, "text-indigo")} />;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel p-10 text-center">
      <div className="text-[15px] font-bold text-indigo">{title}</div>
      <div className="mt-1 text-ink-2">{children}</div>
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-6">
      <div>
        <h1 className="text-[26px] font-black leading-tight">{title}</h1>
        {sub && <div className="mt-1 max-w-[760px] text-ink-2">{sub}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
