import type { WorkbookSpec } from "@/lib/sheets";

/** Sends a workbook description to the server and saves the returned .xlsx file. */
export async function downloadWorkbook(spec: WorkbookSpec) {
  const r = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(spec) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The file could not be created. Please try again.");
  saveBlob(await r.blob(), spec.filename.endsWith(".xlsx") ? spec.filename : `${spec.filename}.xlsx`);
}
export function saveBlob(b: Blob, name: string) {
  const url = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
