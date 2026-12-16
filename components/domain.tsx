"use client";
import { AlertTriangle, FileSpreadsheet, FileText, FileType2, Image as ImageIcon, Info, Mail, ShieldAlert } from "lucide-react";
import clsx from "clsx";
import { Badge, Tip } from "./ui";
import type { Cell, VendorSummary } from "@/lib/types";

export function FileIcon({ name, className = "size-4" }: { name: string; className?: string }) {
  const n = name.toLowerCase();
  if (/\.xlsx?$/.test(n)) return <FileSpreadsheet className={clsx(className, "text-success")} aria-hidden />;
  if (/\.pdf$/.test(n)) return <FileText className={clsx(className, "text-danger")} aria-hidden />;
  if (/\.docx?$/.test(n)) return <FileType2 className={clsx(className, "text-info")} aria-hidden />;
  if (/\.(jpe?g|png|heic|webp)$/.test(n)) return <ImageIcon className={clsx(className, "text-warning")} aria-hidden />;
  return <Mail className={clsx(className, "text-fg-3")} aria-hidden />;
}

/**
 * The format of a supplier's response, taken from its quotation document: a spreadsheet first, then PDF, Word, photo.
 * The email body and supporting documents (certificates and the like) do not count; with no document it is an email.
 */
export function responseFormat(files: string[]) {
  const support = /certificate|\bcert\b|iso[_\s-]?9001|gst[_\s-]?(reg|cert)|udyam|msme|pan[_\s-]?card|cancelled[_\s-]?cheque/i;
  const body = /^email\.(txt|eml|html?)$|\.(eml|msg)$/i;
  const docs = files.filter((f) => !body.test(f) && !support.test(f));
  const pick = (re: RegExp) => docs.find((f) => re.test(f));
  const xl = pick(/\.(xlsx?|xlsm|csv)$/i); if (xl) return { label: "Excel", file: xl };
  const pdf = pick(/\.pdf$/i); if (pdf) return { label: "PDF", file: pdf };
  const doc = pick(/\.docx?$/i); if (doc) return { label: "Word", file: doc };
  const img = pick(/\.(jpe?g|png|heic|webp)$/i); if (img) return { label: "Photo", file: img };
  if (docs[0]) return { label: "Document", file: docs[0] };
  // only supporting documents (or nothing) attached: the prices are in the email itself
  return { label: "Email text", file: "email" };
}

export const RISK: Record<VendorSummary["trust"]["level"], { label: string; tone: "danger" | "warning" | "success" | "neutral" }> = {
  blocked: { label: "High risk", tone: "danger" },
  caution: { label: "Medium risk", tone: "warning" },
  clear: { label: "Low risk", tone: "success" },
  unknown: { label: "Not assessed", tone: "neutral" },
};
export function RiskBadge({ level }: { level: VendorSummary["trust"]["level"] }) {
  const r = RISK[level];
  return <Badge tone={r.tone} dot>{r.label}</Badge>;
}

export function qualification(q: VendorSummary["questionnaire"]) {
  // no questionnaire, or answers for information only: nobody qualifies or fails on it
  if (q.mode === "none") return { label: "No questionnaire", tone: "neutral" as const };
  if (q.mode === "info") return { label: "Not required", tone: "neutral" as const };
  if (q.passed) return { label: "Qualified", tone: "success" as const };
  if (q.borderline) return { label: "Conditionally qualified", tone: "warning" as const };
  if (!q.submitted) return { label: "No questionnaire", tone: "danger" as const };
  return { label: "Not qualified", tone: "danger" as const };
}
/** The questionnaire result in a few words: a score when answers are scored, otherwise pass/fail or "for information". */
export function questionnaireScore(q: VendorSummary["questionnaire"], passMark: number): { text: string; tone: "fg" | "warning" | "danger" | "muted"; why?: string; failed?: boolean } {
  if (q.mode === "none") return { text: "None", tone: "muted" };
  if (!q.submitted) return { text: "Not received", tone: "muted" };
  if (q.mode === "info") return { text: "For information", tone: "muted", why: "Answers are for information only and do not decide qualification." };
  if (q.mode === "knockout") return q.passed ? { text: "Met", tone: "fg" } : q.borderline ? { text: "Partly met", tone: "warning", why: q.reasons.join("; ") } : { text: "Not met", tone: "muted", failed: true, why: q.reasons.join("; ") };
  if (q.borderline) return { text: `${q.score}, conditional`, tone: "warning", why: q.reasons.join("; ") };
  if (q.mode === "both" && !q.knockouts_ok) return { text: "Not scored", tone: "muted", failed: true, why: `Not scored because a knockout question was not met: ${q.reasons.join("; ")}` };
  if (q.score < passMark) return { text: `${q.score}, below ${passMark}`, tone: "warning", why: `Pass mark is ${passMark}` };
  return { text: String(q.score), tone: "fg" };
}

export function QualBadge({ q }: { q: VendorSummary["questionnaire"] }) {
  const x = qualification(q);
  return <Badge tone={x.tone}>{x.label}</Badge>;
}

/** Confidence marker for a price cell: nothing for high, info for assumption-based, warning for needs-review. */
export function ConfidenceIcon({ c, reasons }: { c: Cell["confidence"]; reasons?: string[] }) {
  if (c === "high") return null;
  const tip = (
    <div>
      <div className="font-semibold">{c === "low" ? "Needs review" : "Assumption applied"}</div>
      {reasons?.slice(0, 3).map((r, i) => <div key={i} className="text-white/80">{r}</div>)}
    </div>
  );
  return (
    <Tip content={tip}>
      <span className="inline-flex" aria-label={c === "low" ? "Needs review" : "Assumption applied"}>
        {c === "low" ? <AlertTriangle className="size-3.5 text-warning" /> : <Info className="size-3.5 text-info" />}
      </span>
    </Tip>
  );
}

export function SeverityBadge({ s }: { s: "blocker" | "warning" | "info" }) {
  if (s === "blocker") return <Badge tone="danger"><ShieldAlert className="size-3" />Blocks award</Badge>;
  if (s === "warning") return <Badge tone="warning">Affects comparison</Badge>;
  return <Badge tone="neutral">For review</Badge>;
}

import type { Issue } from "@/lib/types";
export type IssueRow = Issue & { keys: string[] };
/** Collapses a supplier's risk findings into one row so one risky supplier does not flood a list. */
export function groupIssues(issues: Issue[]): IssueRow[] {
  const out: IssueRow[] = [];
  for (const i of issues) {
    const risk = i.type === "TRUST" || (i.type === "QUESTIONNAIRE_CONTRADICTION" && !i.ask);
    if (!risk) { out.push({ ...i, keys: [i.key] }); continue; }
    const g = out.find((x) => x.type === "RISK_GROUP" && x.vendor_id === i.vendor_id && x.status === i.status);
    const line = `${i.title}: ${i.detail}`;
    if (g) { g.detail += "\n" + line; g.keys.push(i.key); if (i.severity === "blocker") g.severity = "blocker"; g.title = `Supplier risk findings (${g.keys.length})`; }
    else out.push({ ...i, type: "RISK_GROUP", key: `risk:${i.vendor_id}:${i.status}`, title: "Supplier risk finding", detail: line, keys: [i.key] });
  }
  return out.sort((a, b) => ({ blocker: 0, warning: 1, info: 2 })[a.severity] - ({ blocker: 0, warning: 1, info: 2 })[b.severity]);
}

import type { KybSummary } from "@/lib/kyb";
const KYB_TONE = { verified: "success", pending: "warning", blocked: "danger" } as const;
export function KybBadge({ kyb, tip = true }: { kyb: Pick<KybSummary, "status" | "label" | "detail">; tip?: boolean }) {
  const b = <Badge tone={KYB_TONE[kyb.status]} dot>{kyb.label}</Badge>;
  return tip ? <Tip content={kyb.detail}><span className="inline-flex">{b}</span></Tip> : b;
}

const ITEM_ICON = {
  done: <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-white"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg></span>,
  pending: <span className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-dashed border-warning" />,
  fail: <span className="grid size-5 shrink-0 place-items-center rounded-full bg-danger text-white"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></span>,
  "n/a": <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-bold text-fg-3">–</span>,
};
export function KybChecklist({ items, compact }: { items: KybSummary["items"]; compact?: boolean }) {
  return (
    <ul className={clsx("divide-y divide-border", compact && "text-[13px]")}>
      {items.map((i) => (
        <li key={i.label + i.detail} className={clsx("flex gap-3", compact ? "py-2" : "py-2.5")}>
          {ITEM_ICON[i.status]}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold text-fg">{i.label}</span>
              <span className="text-[11.5px] text-fg-4">{i.source}</span>
            </div>
            <div className={clsx("text-[12.5px]", i.status === "fail" ? "text-danger" : "text-fg-3")}>{i.detail}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
