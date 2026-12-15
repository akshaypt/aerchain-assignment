"use client";
import { useRef, useState } from "react";
import clsx from "clsx";
import { ArrowDownLeft, ArrowUpRight, Loader2, Paperclip, RefreshCw, Upload } from "lucide-react";
import { post, useRfx, type UIMessage } from "@/components/store";
import { FormatIcon, PageHead } from "@/components/bits";
import { when } from "@/components/format";

const KIND: Record<string, string> = { invite: "RFx sent", response: "Quotation", clarification_request: "Clarification asked", clarification_reply: "Clarification reply" };

export default function InboxPage() {
  const { state, id, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [showOut, setShowOut] = useState(false);
  const msgs = [...state!.messages].filter((m) => showOut || m.direction === "in").sort((a, b) => +new Date(b.sent_at) - +new Date(a.sent_at));
  const ex = (mid: string) => state!.extractions.filter((e) => e.message_id === mid).at(-1);
  const name = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;

  async function run(m: UIMessage) {
    setRunning((s) => new Set(s).add(m.id));
    try {
      const r = await post<{ items: number; ms: number; model: string }>(`/api/rfx/${id}/process`, { message_id: m.id });
      toast(`${name(m.vendor_id)}: ${r.items} lines read by ${r.model} in ${(r.ms / 1000).toFixed(0)}s`);
    } catch (e) {
      toast(`Could not read ${name(m.vendor_id)}'s message: ${(e as Error).message.slice(0, 120)}`);
    }
    setRunning((s) => { const n = new Set(s); n.delete(m.id); return n; });
    await refresh();
  }

  return (
    <div>
      <PageHead
        title="Responses"
        sub="Vendors reply however they like. Every email and attachment is read by AI into raw facts with their source, then priced on one basis by rules you can inspect. Drop in any vendor file to see it handled live."
        actions={<label className="inline-flex items-center gap-2 text-[12.5px] text-ink-2"><input type="checkbox" className="accent-[#3b03c5]" checked={showOut} onChange={(e) => setShowOut(e.target.checked)} />Show sent emails</label>}
      />
      <AddResponse onAdded={async (mid) => { await refresh(); const m = (await (await fetch(`/api/rfx/${id}/state`)).json()).messages.find((x: UIMessage) => x.id === mid); if (m) run(m); }} />
      <div className="mt-5 space-y-2.5">
        {msgs.map((m) => {
          const e = ex(m.id);
          const busy = running.has(m.id) || m.status === "processing";
          return (
            <div key={m.id} className="panel p-4">
              <div className="flex items-start gap-3">
                <span className={clsx("mt-0.5 grid size-8 shrink-0 place-items-center rounded-full", m.direction === "in" ? "bg-lav text-indigo" : "bg-line-2 text-ink-2")}>{m.direction === "in" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-extrabold text-ink">{name(m.vendor_id)}</span>
                    <span className="chip bg-line-2 text-ink-2">{KIND[m.kind] || m.kind}</span>
                    <span className="text-[12.5px] text-ink-3">{when(m.sent_at)}</span>
                    {m.direction === "in" && (
                      <span className={clsx("chip ml-auto", busy ? "bg-lav text-indigo" : m.status === "processed" ? "bg-green-soft text-green" : m.status === "failed" ? "bg-red-soft text-red" : "bg-orange-soft text-[#b4530f]")}>
                        {busy ? <><Loader2 className="size-3 animate-spin" />Reading</> : m.status === "processed" ? "Read" : m.status === "failed" ? "Could not read" : "Not read yet"}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-ink-2">{m.subject}</div>
                  <p className="mt-1 line-clamp-3 whitespace-pre-line text-[13px] text-ink-2">{m.body}</p>
                  {m.attachments.filter((a) => a.path).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {m.attachments.filter((a) => a.path).map((a) => (
                        <a key={a.path} href={a.url || "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[12.5px] font-semibold text-ink hover:border-indigo"><FormatIcon name={a.name} className="size-3.5" />{a.name}</a>
                      ))}
                    </div>
                  )}
                  {m.direction === "in" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-[12.5px] text-ink-3">
                      {e ? <span>Read by {e.model}{e.duration_ms ? ` in ${(e.duration_ms / 1000).toFixed(0)}s` : ""}{e.usage ? `, ${(e.usage.input + e.usage.output).toLocaleString("en-IN")} tokens` : ""}</span> : <span>Not read yet</span>}
                      {m.status === "failed" && <span className="text-red">{String((m.meta as { error?: string })?.error || "").slice(0, 160)}</span>}
                      <button className="btn btn-quiet btn-sm ml-auto" disabled={busy} onClick={() => run(m)}><RefreshCw className="size-3.5" />{e ? "Read again with AI" : "Read with AI"}</button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddResponse({ onAdded }: { onAdded: (id: string) => Promise<void> }) {
  const { state, id, toast } = useRfx();
  const [open, setOpen] = useState(false);
  const [vendor, setVendor] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-lav-2 bg-white py-5 text-[14px] font-bold text-indigo hover:bg-lav">
        <Upload className="size-4" />Add a vendor response: paste an email or drop any file (Excel, PDF, Word, photo)
      </button>
    );
  return (
    <div className="panel p-5"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); setFiles([...files, ...Array.from(e.dataTransfer.files)]); }}>
      <div className="grid grid-cols-[240px_1fr] gap-4">
        <label className="block text-[12.5px] font-bold text-ink-2">From vendor
          <select className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-[13.5px]" value={vendor} onChange={(e) => setVendor(e.target.value)}>
            <option value="">Choose…</option>
            {state!.cmp.vendors.map((v) => <option key={v.vendor.id} value={v.vendor.id}>{v.vendor.short}</option>)}
          </select>
        </label>
        <label className="block text-[12.5px] font-bold text-ink-2">Email text
          <textarea className="mt-1 h-24 w-full rounded-lg border border-line p-2.5 text-[13px]" placeholder="Paste the vendor's email, e.g. “₹44/kg for 5-ply, freight ₹3/kg”" value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={ref} type="file" multiple hidden onChange={(e) => setFiles([...files, ...Array.from(e.target.files || [])])} />
        <button className="btn btn-quiet btn-sm" onClick={() => ref.current?.click()}><Paperclip className="size-3.5" />Attach files</button>
        {files.map((f) => <span key={f.name} className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2 py-1 text-[12.5px]"><FormatIcon name={f.name} className="size-3.5" />{f.name}</span>)}
        <div className="ml-auto flex gap-2">
          <button className="btn btn-quiet" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !vendor || (!body.trim() && !files.length)} onClick={async () => {
            setBusy(true);
            const fd = new FormData();
            fd.set("vendor_id", vendor); fd.set("body", body); fd.set("subject", "Revised quotation"); fd.set("kind", "response");
            files.forEach((f) => fd.append("files", f));
            const r = await fetch(`/api/rfx/${id}/upload`, { method: "POST", body: fd });
            const j = await r.json();
            setBusy(false);
            if (!r.ok) return toast(j.error);
            setOpen(false); setBody(""); setFiles([]);
            toast("Added. Reading it now…");
            await onAdded(j.message_id);
          }}>Add and read</button>
        </div>
      </div>
    </div>
  );
}
