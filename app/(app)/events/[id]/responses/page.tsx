"use client";
import { useRef, useState } from "react";
import { MoreHorizontal, Paperclip, Plus, Upload, X } from "lucide-react";
import { useRfx, type UIMessage } from "@/components/store";
import { Badge, Button, Card, Dialog, Field, IconButton, Menu, Segmented, Select, Sheet, Textarea } from "@/components/ui";
import { FileIcon } from "@/components/domain";
import { when } from "@/components/format";
import { READ_STAGES, StageList, WorkingBadge, runStaged } from "@/components/loading";

const TYPE: Record<string, string> = { invite: "RFQ invitation", response: "Quotation", clarification_request: "Clarification request", clarification_reply: "Clarification reply", reminder: "Reminder", deadline_change: "Deadline change" };

function StatusBadge({ m, busy }: { m: UIMessage; busy: boolean }) {
  if (m.direction === "out") return <Badge tone="neutral">Sent</Badge>;
  if (busy || m.status === "processing") return <WorkingBadge>Reading</WorkingBadge>;
  if (m.status === "processed") return <Badge tone="success">Processed</Badge>;
  if (m.status === "failed") return <Badge tone="danger">Failed</Badge>;
  return <Badge tone="warning">Not processed</Badge>;
}

export default function ResponsesPage() {
  const { state, id, refresh, toast } = useRfx();
  const cmp = state!.cmp;
  const [filter, setFilter] = useState<"in" | "all">("in");
  const [running, setRunning] = useState<Map<string, string>>(new Map());
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const msgs = [...state!.messages].filter((m) => filter === "all" || m.direction === "in").sort((a, b) => +new Date(b.sent_at) - +new Date(a.sent_at));
  const ex = (mid: string) => state!.extractions.filter((e) => e.message_id === mid).at(-1);
  const name = (vid: string) => cmp.vendors.find((v) => v.vendor.id === vid)?.vendor.short || vid;
  const sel = state!.messages.find((m) => m.id === selected);

  async function run(m: { id: string; vendor_id: string }) {
    const setStage = (st: string) => setRunning((s) => new Map(s).set(m.id, st));
    setStage("open");
    try {
      const r = await runStaged<{ items: number }>(`/api/rfx/${id}/process`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message_id: m.id }) }, setStage);
      toast(`${name(m.vendor_id)}: ${r.items} line items extracted.`);
    } catch (e) {
      const msg = (e as Error).message;
      // the live progress connection dropped, but the server is still reading: the page updates by itself when it is done
      toast(/connection closed/i.test(msg) ? `${name(m.vendor_id)}: still reading in the background. This page updates when it is done.` : msg);
    }
    setRunning((s) => { const n = new Map(s); n.delete(m.id); return n; });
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
          <thead><tr><th>Supplier</th><th>Type</th><th>Subject</th><th>Files</th><th>Received</th><th>Status</th><th className="w-12" /></tr></thead>
          <tbody>
            {msgs.map((m) => {
              const busy = running.has(m.id);
              return (
                <tr key={m.id} className="row-link" onClick={() => setSelected(m.id)}>
                  <td className="whitespace-nowrap font-semibold text-fg">{name(m.vendor_id)}</td>
                  <td className="whitespace-nowrap text-fg-2">{TYPE[m.kind] || m.kind}</td>
                  <td className="max-w-[280px] text-fg-2"><div className="truncate" title={m.subject}>{m.subject}</div></td>
                  <td className="whitespace-nowrap">
                    {m.attachments.some((a) => a.path) ? (
                      <span className="inline-flex items-center gap-1.5 text-fg-2" title={m.attachments.filter((a) => a.path).map((a) => a.name).join("\n")}>
                        {m.attachments.filter((a) => a.path).map((a) => <FileIcon key={a.path} name={a.name} className="size-4" />)}
                        <span className="text-[12.5px]">{m.attachments.filter((a) => a.path).length} file{m.attachments.filter((a) => a.path).length > 1 ? "s" : ""}</span>
                      </span>
                    ) : <span className="text-[12.5px] text-fg-4">Email only</span>}
                  </td>
                  <td className="whitespace-nowrap text-fg-2">{when(m.sent_at)}</td>
                  <td className="whitespace-nowrap"><StatusBadge m={m} busy={busy} /></td>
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
                <div className="mb-1.5 text-[12px] font-medium text-fg-3">What was extracted</div>
                {running.has(sel.id) ? (
                  <div className="rounded-[8px] border border-border p-4">
                    <StageList stages={READ_STAGES} current={running.get(sel.id)!} icon={<FileIcon name={sel.attachments.find((a) => a.path)?.name || "email.txt"} />} title={sel.attachments.find((a) => a.path)?.name || "Email body"} subtitle={name(sel.vendor_id)} />
                  </div>
                ) : ex(sel.id) ? (() => {
                  const cells = cmp.cells.filter((c) => c.vendor_id === sel.vendor_id && c.source?.message_id === sel.id);
                  const priced = cells.filter((c) => c.normalized != null).length;
                  const declined = cells.filter((c) => c.status === "regret").length;
                  const review = cells.filter((c) => c.confidence === "low" && c.normalized != null).length;
                  const vs = cmp.vendors.find((x) => x.vendor.id === sel.vendor_id)!;
                  const items: [string, string][] = [
                    ["Line items found", String(cells.length)],
                    ["Priced", String(priced)],
                    ["Declined", String(declined)],
                    ["Need review", String(review)],
                    ["Questionnaire", vs.questionnaire.submitted ? "Received" : "Not received"],
                    ["Certificates", vs.documents.length ? `${vs.documents.length} received` : "None"],
                  ];
                  return (
                    <dl className="grid grid-cols-3 gap-4 rounded-[8px] border border-border p-4 text-[13px]">
                      {items.map(([k, val]) => <div key={k}><dt className="text-fg-3">{k}</dt><dd className="tnum mt-0.5 font-semibold text-fg">{val}</dd></div>)}
                    </dl>
                  );
                })() : <p className="text-[13px] text-fg-3">Not processed yet.</p>}
                {(sel.meta as { last_error?: string })?.last_error && <p className="mt-2 text-[13px] text-warning">The last processing attempt did not complete. {String((sel.meta as { last_error?: string }).last_error)}{ex(sel.id) ? " The previous result is still in use." : ""}</p>}
                {!running.has(sel.id) && <Button className="mt-3" onClick={() => run(sel)}>{ex(sel.id) ? "Reprocess with AI" : "Process with AI"}</Button>}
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
    fd.set("vendor_id", vendor); fd.set("body", body); fd.set("subject", kind === "response" ? (state!.messages.some((m) => m.direction === "in" && m.vendor_id === vendor && m.kind === "response") ? "Revised quotation" : "Quotation") : "Clarification reply"); fd.set("kind", kind);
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
