"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Dialog as RDialog } from "radix-ui";
import { AlertTriangle, Check, History, Plus, Search, ShieldAlert, X } from "lucide-react";
import { Badge, Button, Checkbox, Field, IconButton, Input, Textarea } from "./ui";
import { lintDraft, type Draft } from "@/lib/draft";

type Supplier = { id: string; name: string; short: string; city: string | null; country: string | null; contact: string | null; email: string | null; events: number; last_event: string | null; gst_status: string | null };
const LAST_EVENT = "rfq-2026-031";

function template(d: Draft) {
  const due = d.due_on ? new Date(d.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "[due date]";
  return `Dear {contact},

Vardhan Appliances Ltd invites {supplier} to quote for: ${d.title || "[RFQ title]"}.

The attached RFQ lists ${d.lines.length} line item${d.lines.length === 1 ? "" : "s"}${d.questionnaire.length ? ` and a supplier questionnaire of ${d.questionnaire.length} questions` : ""}. Please quote ${d.quote_unit ? d.quote_unit.toLowerCase() : "per piece"}${d.price_basis ? `, ${d.price_basis.toLowerCase()}` : ""}${d.delivery_terms ? `, ${d.delivery_terms}` : ""}.${d.questionnaire.length ? " Please also return the completed questionnaire with copies of the requested certificates." : ""}

Responses are due by ${due}. Reply to this email with your quotation in any format.

Regards,
Priya Kulkarni
Category Manager - Packaging, Vardhan Appliances Ltd`;
}

export function PublishDialog({ open, onOpenChange, draft, onPublished }: { open: boolean; onOpenChange: (v: boolean) => void; draft: Draft; onPublished: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", contact: "", email: "", city: "", gstin: "" });
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStep(1); setAck(false); setError(""); setMessage(template(draft));
    fetch("/api/suppliers").then((r) => r.json()).then((j) => setSuppliers(j.suppliers || []));
  }, [open, draft]);

  const shown = useMemo(() => (suppliers || []).filter((s) => !q || `${s.name} ${s.city || ""} ${s.contact || ""}`.toLowerCase().includes(q.toLowerCase())), [suppliers, q]);
  const chosen = (suppliers || []).filter((s) => selected.has(s.id));
  const lint = lintDraft(draft).filter((l) => !l.ok && l.key !== "due");
  const blockers = [
    !draft.title.trim() && "Add an RFQ title.",
    !draft.due_on && "Set a response deadline.",
    !draft.lines.length && "Add at least one line item.",
    !selected.size && "Select at least one supplier.",
  ].filter(Boolean) as string[];
  const risky = chosen.filter((s) => s.gst_status && s.gst_status !== "Active");
  const warnings = lint.length + risky.length;
  const toggle = (id: string, on: boolean) => setSelected((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });

  async function addSupplier() {
    setFormError("");
    const r = await fetch("/api/suppliers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json();
    if (!r.ok) return setFormError(j.error);
    setSuppliers((s) => [...(s || []), j.supplier]);
    toggle(j.supplier.id, true);
    setAdding(false); setForm({ name: "", contact: "", email: "", city: "", gstin: "" });
  }

  async function publish() {
    setBusy(true); setError("");
    const r = await fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft, supplier_ids: [...selected], message }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setError(j.error || "The event could not be published.");
    onPublished();
    router.push(`/events/${j.id}?published=${selected.size}`);
  }

  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade-in fixed inset-0 z-50 bg-navy/30" />
        <RDialog.Content className="fade-in fixed left-1/2 top-[6vh] z-50 flex max-h-[88vh] w-[760px] max-w-[calc(100vw-32px)] -translate-x-1/2 flex-col overflow-hidden rounded-[12px] bg-white shadow-lg">
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <RDialog.Title className="text-[17px] font-bold text-fg">Publish to suppliers</RDialog.Title>
              <RDialog.Description className="mt-0.5 text-[13px] text-fg-3">{draft.title || "Untitled RFQ"}</RDialog.Description>
            </div>
            <RDialog.Close asChild><IconButton label="Close"><X className="size-4" /></IconButton></RDialog.Close>
          </div>
          <ol className="flex items-center gap-3 border-b border-border bg-subtle px-6 py-3 text-[13px]" aria-label="Steps">
            {[[1, "Select suppliers"], [2, "Review and publish"]].map(([n, label], i) => (
              <li key={n} className="flex items-center gap-3">
                {i > 0 && <span className="h-px w-10 bg-border-strong" />}
                <span className={clsx("flex items-center gap-2 font-semibold", step === n ? "text-brand" : step > (n as number) ? "text-fg" : "text-fg-3")}>
                  <span className={clsx("grid size-6 place-items-center rounded-full text-[12px]", step === n ? "bg-brand text-white" : step > (n as number) ? "bg-success text-white" : "bg-border text-fg-2")}>{step > (n as number) ? <Check className="size-3.5" /> : n}</span>
                  {label}
                </span>
              </li>
            ))}
          </ol>

          <div className="scroll-thin flex-1 overflow-y-auto px-6 py-5">
            {step === 1 ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-fg-4" />
                    <Input aria-label="Search suppliers" placeholder="Search by name, city or contact" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
                  </div>
                  <Button icon={<History className="size-4" />} onClick={() => setSelected(new Set((suppliers || []).filter((s) => s.last_event === LAST_EVENT || s.events > 0).map((s) => s.id)))}>Suppliers from last event</Button>
                  <Button icon={<Plus className="size-4" />} onClick={() => setAdding(!adding)}>Add supplier</Button>
                </div>

                {adding && (
                  <div className="rounded-[10px] border border-border bg-subtle p-4">
                    <div className="mb-3 text-[13.5px] font-semibold text-fg">New supplier</div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Company name" htmlFor="s-name"><Input id="s-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                      <Field label="Contact person" htmlFor="s-contact"><Input id="s-contact" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
                      <Field label="Email" htmlFor="s-email"><Input id="s-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
                      <Field label="City" htmlFor="s-city"><Input id="s-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
                      <Field label="GSTIN (optional)" htmlFor="s-gstin"><Input id="s-gstin" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></Field>
                    </div>
                    {formError && <p className="mt-2 text-[13px] text-danger">{formError}</p>}
                    <div className="mt-3 flex justify-end gap-2"><Button size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button size="sm" variant="primary" disabled={!form.name.trim() || !form.email.trim()} onClick={addSupplier}>Add and select</Button></div>
                  </div>
                )}

                <div className="overflow-hidden rounded-[10px] border border-border">
                  <table className="dt">
                    <thead>
                      <tr>
                        <th className="w-10"><Checkbox label="Select all" checked={shown.length > 0 && shown.every((s) => selected.has(s.id)) ? true : shown.some((s) => selected.has(s.id)) ? "indeterminate" : false} onChange={(on) => setSelected((p) => { const n = new Set(p); shown.forEach((s) => (on ? n.add(s.id) : n.delete(s.id))); return n; })} /></th>
                        <th>Supplier</th><th>Contact</th><th className="num">Past events</th><th>GST status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!suppliers && <tr><td colSpan={5} className="py-6 text-center text-fg-3">Loading suppliers</td></tr>}
                      {suppliers && !shown.length && <tr><td colSpan={5} className="py-6 text-center text-fg-3">No suppliers match your search.</td></tr>}
                      {shown.map((s) => (
                        <tr key={s.id} className="cursor-pointer hover:bg-subtle" onClick={() => toggle(s.id, !selected.has(s.id))}>
                          <td onClick={(e) => e.stopPropagation()}><Checkbox label={`Select ${s.name}`} checked={selected.has(s.id)} onChange={(on) => toggle(s.id, on)} /></td>
                          <td><div className="font-semibold text-fg">{s.name}</div><div className="text-[12px] text-fg-3">{[s.city, s.country && s.country !== "IN" ? "Overseas" : null].filter(Boolean).join(", ")}</div></td>
                          <td className="text-fg-2"><div>{s.contact || "Not set"}</div><div className="text-[12px] text-fg-3">{s.email}</div></td>
                          <td className="num">{s.events}</td>
                          <td className="whitespace-nowrap">{s.gst_status === "Active" ? <Badge tone="success">Active</Badge> : s.gst_status ? <Badge tone="danger">{s.gst_status}</Badge> : <Badge tone="neutral">{s.country && s.country !== "IN" ? "Not applicable" : "Not verified"}</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <dl className="grid grid-cols-3 gap-4 rounded-[10px] border border-border p-4 text-[13px]">
                  {[["Responses due", draft.due_on ? new Date(draft.due_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not set"], ["Line items", String(draft.lines.length)], ["Questionnaire", `${draft.questionnaire.length} questions`], ["Suppliers invited", String(chosen.length)], ["Currency", draft.currency || "Not set"], ["Price basis", draft.price_basis || "Not set"]].map(([k, v]) => (
                    <div key={k}><dt className="text-fg-3">{k}</dt><dd className="mt-0.5 font-semibold text-fg">{v}</dd></div>
                  ))}
                </dl>

                {blockers.length > 0 && (
                  <div className="rounded-[10px] border border-danger-bd bg-danger-bg px-4 py-3 text-[13px]">
                    <div className="flex items-center gap-2 font-semibold text-danger"><ShieldAlert className="size-4" />Resolve before publishing</div>
                    <ul className="mt-1 list-disc pl-6 text-fg">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                  </div>
                )}

                {!blockers.length && warnings > 0 && (
                  <div className="rounded-[10px] border border-warning-bd bg-warning-bg px-4 py-3 text-[13px]">
                    <div className="flex items-center gap-2 font-semibold text-warning"><AlertTriangle className="size-4" />{warnings} item{warnings > 1 ? "s" : ""} may make quotes harder to compare</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-6 text-fg">
                      {lint.map((l) => <li key={l.key}>{l.label.replace(/ \(\d+ of \d+\)/, "")} is incomplete. {l.why}</li>)}
                      {risky.map((s) => <li key={s.id}>{s.name}: GST registration {s.gst_status?.toLowerCase()}.</li>)}
                    </ul>
                    <label className="mt-3 flex items-center gap-2 font-medium text-fg"><Checkbox checked={ack} onChange={setAck} label="Acknowledge" />Publish with these items unresolved</label>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 text-[13px] font-semibold text-fg">Invited suppliers</div>
                  <div className="flex flex-wrap gap-1.5">{chosen.map((s) => <Badge key={s.id} tone="neutral">{s.short || s.name}</Badge>)}</div>
                </div>

                <Field label="Invitation email" htmlFor="invite" hint="{contact} and {supplier} are replaced for each supplier. Email delivery is simulated in this prototype; the invitations are recorded on the event.">
                  <Textarea id="invite" rows={12} value={message} onChange={(e) => setMessage(e.target.value)} />
                </Field>
                {error && <p className="text-[13px] text-danger">{error}</p>}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-border bg-subtle px-6 py-3">
            <span className="text-[13px] text-fg-3">{selected.size} supplier{selected.size === 1 ? "" : "s"} selected</span>
            <div className="ml-auto flex gap-2">
              {step === 1 ? (
                <>
                  <Button onClick={() => onOpenChange(false)}>Cancel</Button>
                  <Button variant="primary" disabled={!selected.size} onClick={() => setStep(2)}>Continue</Button>
                </>
              ) : (
                <>
                  <Button onClick={() => setStep(1)}>Back</Button>
                  <Button variant="primary" loading={busy} disabled={blockers.length > 0 || (warnings > 0 && !ack)} onClick={publish}>Publish event</Button>
                </>
              )}
            </div>
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
