"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Attachment, Comparison, Message } from "@/lib/types";

export type UIMessage = Omit<Message, "attachments"> & { attachments: (Attachment & { url: string | null })[] };
export type RfxState = {
  cmp: Comparison;
  messages: UIMessage[];
  extractions: { id: string; message_id: string; provider: string; model: string; duration_ms: number; usage: { input: number; output: number }; created_at: string }[];
  audit: { id: number; ts: string; actor: string; action: string; detail: Record<string, unknown> }[];
  overrides: { vendor_id: string; line_no: number | null; field: string; value: unknown; reason: string; actor: string; created_at: string }[];
  ai: { provider: string; extract: string; agent: string };
};
type Ctx = {
  id: string;
  state: RfxState | null;
  error: string | null;
  refresh: () => Promise<void>;
  drawer: { vendor_id: string; line_no: number } | null;
  openCell: (vendor_id: string, line_no: number) => void;
  closeCell: () => void;
  toast: (msg: string) => void;
  toastMsg: string | null;
  changed: Set<string>;
};
const C = createContext<Ctx | null>(null);
export const useRfx = () => useContext(C)!;

export function RfxProvider({ id, children }: { id: string; children: React.ReactNode }) {
  const [state, setState] = useState<RfxState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<Ctx["drawer"]>(null);
  const [toastMsg, setToast] = useState<string | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const refresh = useCallback(async () => {
    const r = await fetch(`/api/rfx/${id}/state`, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) return setError(j.error || "Could not load");
    setError(null);
    setState((prev) => {
      if (prev) {
        const diff = new Set<string>();
        for (const c of j.cmp.cells as Comparison["cells"]) {
          const p = prev.cmp.cells.find((x) => x.vendor_id === c.vendor_id && x.line_no === c.line_no);
          if (p && (p.normalized !== c.normalized || p.confidence !== c.confidence || p.status !== c.status)) diff.add(`${c.vendor_id}:${c.line_no}`);
        }
        if (diff.size) {
          setChanged(diff);
          setTimeout(() => setChanged(new Set()), 6000);
        }
      }
      return j;
    });
  }, [id]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  // While any supplier response is still being read (on the server, even if this tab lost its live connection or
  // was opened later), check every few seconds and update as soon as it is done. Gives up after about 6 minutes.
  const reading = !!state?.messages.some((m) => m.direction === "in" && m.status === "processing");
  useEffect(() => {
    if (!reading) return;
    let n = 0;
    const t = setInterval(() => { if (++n > 120) return clearInterval(t); refresh(); }, 3000);
    return () => clearInterval(t);
  }, [reading, refresh]);
  const toast = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 3500);
  }, []);
  return (
    <C.Provider value={{ id, state, error, refresh, drawer, openCell: (vendor_id, line_no) => setDrawer({ vendor_id, line_no }), closeCell: () => setDrawer(null), toast, toastMsg, changed }}>
      {children}
    </C.Provider>
  );
}

export async function post<T = unknown>(url: string, body: unknown, method = "POST"): Promise<T> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}
