"use client";
import { useRef, useState } from "react";
import { MoreHorizontal, Paperclip, Plus, Upload, X } from "lucide-react";
import { post, useRfx, type UIMessage } from "@/components/store";
import { Badge, Button, Card, Dialog, Field, IconButton, Menu, Segmented, Select, Sheet, Textarea } from "@/components/ui";
import { FileIcon } from "@/components/domain";
import { when } from "@/components/format";

const TYPE: Record<string, string> = { invite: "RFQ invitation", response: "Quotation", clarification_request: "Clarification request", clarification_reply: "Clarification reply" };

function StatusBadge({ m, busy }: { m: UIMessage; busy: boolean }) {
  if (m.direction === "out") return <Badge tone="neutral">Sent</Badge>;
  if (busy || m.status === "processing") return <Badge tone="info" dot>Processing</Badge>;
  if (m.status === "processed") return <Badge tone="success">Processed</Badge>;
  if (m.status === "failed") return <Badge tone="danger">Failed</Badge>;
  return <Badge tone="warning">Not processed</Badge>;
}

export default function ResponsesPage() {
  const { state, id, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const [filter, setFilter] = useState<"in" | "all">("in");
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const msgs = [...state!.messages].filter((m) => filter === "all" || m.direction === "in").sort((a, b) => +new Date(b.sent_at) - +new Date(a.sent_at));
  const ex = (mid: string) => state!.extractions.filter((e) => e.message_id === mid).at(-1);
  const name = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.name || vid;
  const sel = state!.messages.find((m) => m.id === selected);

  async function run(m: { id: string; vendor_id: string }) {
    setRunning((s) => new Set(s).add(m.id));
    try {
      const r = await post<{ items: number; ms: number }>(`/api/rfx/${id}/process`, { message_id: m.id });
      toast(`${name(m.vendor_id)}: ${r.items} line items extracted in ${Math.round(r.ms / 1000)} s.`);
    } catch (e) {
      toast(`Processing failed for ${name(m.vendor_id)}. ${(e as Error).message.slice(0, 120)}`);
    }
    setRunning((s) => { const n = new Set(s); n.delete(m.id); return n; });
    await refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <Segmented label="Show" value={filter} onChange={setFilter} options={[{ value: "in", label: "Received" }, { value: "all", label: "All messages" }]} />
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add response</Button>
      </div>
      <Card flush>
        <table className="dt">
          <thead><tr><th>Supplier</th><th>Type</th><th>Subject</th><th>Attachments</th><th>Received</th><th>Status</th><th className="w-10" /></tr></thead>
          <tbody>
            {msgs.map((m) => {
              const busy = running.has(m.id);
              return (
                <tr key={m.id} className="row-link" onClick={() => setSelected(m.id)}>
                  <td className="font-semibold text-fg">{name(m.vendor_id)}</td>
                  <td className="text-fg-2">{TYPE[m.kind] || m.kind}</td>
                  <td className="max-w-[320px] truncate text-fg-2">{m.subject}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {m.attachments.filter((a) => a.path).map((a) => <span key={a.path} title={a.name} className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-[6px] bg-muted px-1.5 py-0.5 text-[12px] text-fg-2"><FileIcon name={a.name} className="size-3.5 shrink-0" /><span className="truncate">{a.name}</span></span>)}
                      {!m.attachments.some((a) => a.path) && <span className="text-[12px] text-fg-4">None</span>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-fg-2">{when(m.sent_at)}</td>
                  <td><StatusBadge m={m} busy={busy} /></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {m.direction === "in" && (
                      <Menu trigger={<IconButton label="Actions"><MoreHorizontal className="size-4" /></IconButton>} items={[{ label: ex(m.id) ? "Reprocess with AI" : "Process with AI", onSelect: () => run(m) }, { label: "View details", onSelect: () => setSelected(m.id) }]} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Sheet open={!!sel} onOpenChange={(o) => !o && setSelected(null)} title={sel?.subject || ""} subtitle={sel ? `${name(sel.vendor_id)}, ${TYPE[sel.kind]}` : ""} width={620}>
        {sel && (
          <div className="space-y-6 px-6 py-5">
            <dl className="grid grid-cols-2 gap-4 text-[13px]">
              <div><dt className="text-fg-3">From</dt><dd className="mt-0.5 text-fg">{sel.from_addr}</dd></div>
              <div><dt className="text-fg-3">Received</dt><dd className="mt-0.5 text-fg">{when(sel.sent_at)}</dd></div>
            </dl>
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-fg-3">Message</div>
              <pre className="whitespace-pre-wrap rounded-[8px] border border-border bg-subtle p-4 font-sans text-[13.5px] leading-[21px] text-fg">{sel.body}</pre>
            </div>
            {sel.attachments.some((a) => a.path) && (
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-fg-3">Attachments</div>
                <ul className="divide-y divide-border rounded-[8px] border border-border">
                  {sel.attachments.filter((a) => a.path).map((a) => (
                    <li key={a.path} className="flex items-center gap-2.5 px-3 py-2.5 text-[13px]"><FileIcon name={a.name} /><span className="min-w-0 flex-1 truncate text-fg">{a.name}</span>{a.url && <a href={a.url} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">Open</a>}</li>
                  ))}
                </ul>
              </div>
            )}
            {sel.direction === "in" && (
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-fg-3">AI extraction</div>
                {ex(sel.id) ? (
                  <dl className="grid grid-cols-3 gap-4 rounded-[8px] border border-border p-4 text-[13px]">
                    <div><dt className="text-fg-3">Model</dt><dd className="mt-0.5 text-fg">{ex(sel.id)!.model}</dd></div>
                    <div><dt className="text-fg-3">Duration</dt><dd className="mt-0.5 text-fg">{Math.round((ex(sel.id)!.duration_ms || 0) / 1000)} s</dd></div>
                    <div><dt className="text-fg-3">Tokens</dt><dd className="tnum mt-0.5 text-fg">{((ex(sel.id)!.usage?.input || 0) + (ex(sel.id)!.usage?.output || 0)).toLocaleString("en-IN")}</dd></div>
                  </dl>
                ) : <p className="text-[13px] text-fg-3">Not processed yet.</p>}
                {sel.status === "failed" && <p className="mt-2 text-[13px] text-danger">{String((sel.meta as { error?: string })?.error || "").slice(0, 240)}</p>}
                <Button className="mt-3" loading={running.has(sel.id)} onClick={() => run(sel)}>{ex(sel.id) ? "Reprocess with AI" : "Process with AI"}</Button>
              </div>
            )}
          </div>
        )}
      </Sheet>

      <AddResponse open={adding} onOpenChange={setAdding} onAdded={async (mid, vid) => { await refresh(); run({ id: mid, vendor_id: vid }); }} />
    </div>
  );
}

function AddResponse({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (v: boolean) => void; onAdded: (mid: string, vid: string) => Promise<void> }) {
  const { state, id, toast } = useRfx();
  const [vendor, setVendor] = useState("");
  const [kind, setKind] = useState<"response" | "clarification_reply">("response");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  async function submit() {
    setBusy(true);
    const fd = new FormData();
    fd.set("vendor_id", vendor); fd.set("body", body); fd.set("subject", kind === "response" ? "Revised quotation" : "Clarification reply"); fd.set("kind", kind);
    files.forEach((f) => fd.append("files", f));
    const r = await fetch(`/api/rfx/${id}/upload`, { method: "POST", body: fd });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return toast(j.error);
    onOpenChange(false); setBody(""); setFiles([]); setVendor("");
    toast("Response added. Processing with AI.");
    await onAdded(j.message_id, vendor);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add response" description="Paste an email from a supplier, attach their files, or both. Any format is accepted." width={560}
      footer={<><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!vendor || (!body.trim() && !files.length)} onClick={submit}>Add and process</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Supplier"><Select label="Supplier" value={vendor} onChange={setVendor} placeholder="Select supplier" options={state!.cmp.vendors.map((v) => ({ value: v.vendor.id, label: v.vendor.name }))} /></Field>
          <Field label="Type"><Select label="Type" value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: "response", label: "Quotation" }, { value: "clarification_reply", label: "Clarification reply" }]} /></Field>
        </div>
        <Field label="Email text" htmlFor="body" hint="Optional if you attach files."><Textarea id="body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Paste the supplier's email" /></Field>
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-fg">Attachments</div>
          <input ref={ref} type="file" multiple hidden onChange={(e) => setFiles([...files, ...Array.from(e.target.files || [])])} />
          <button type="button" onClick={() => ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); setFiles([...files, ...Array.from(e.dataTransfer.files)]); }}
            className={`flex w-full flex-col items-center gap-1 rounded-[10px] border border-dashed px-4 py-6 text-center transition-colors ${drag ? "border-brand bg-brand-50" : "border-border-strong hover:bg-subtle"}`}>
            <Upload className="size-5 text-fg-3" />
            <span className="text-[13.5px] font-semibold text-fg">Drop files or browse</span>
            <span className="text-[12px] text-fg-3">Excel, PDF, Word, images or text</span>
          </button>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.map((f, i) => (
                <li key={i} className="flex items-center gap-2 rounded-[6px] bg-muted px-2.5 py-1.5 text-[13px]"><Paperclip className="size-3.5 text-fg-3" /><span className="min-w-0 flex-1 truncate">{f.name}</span><button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-fg-3 hover:text-fg"><X className="size-3.5" /></button></li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
