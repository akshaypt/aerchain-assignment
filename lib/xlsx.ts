import ExcelJS from "exceljs";
import type { SheetSpec } from "./sheets";

const FMT = { text: "@", int: "#,##0", num: "General", inr: "₹#,##0.00", inr0: "₹#,##0", pct: "0.0%" } as const;
const TONE = { good: { fg: "FF0F7A4F", bg: "FFE7F6EF" }, bad: { fg: "FFC0362C", bg: "FFFDECEA" }, warn: { fg: "FF9A5B00", bg: "FFFFF4E0" }, muted: { fg: "FF7C7C93", bg: undefined } };
const BRAND = "FF4316D8";

export async function buildWorkbook(sheets: SheetSpec[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Quote Desk";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
    let r0 = 1;
    if (s.title) { const c = ws.getCell(r0, 1); c.value = s.title; c.font = { bold: true, size: 13 }; r0++; }
    for (const n of s.notes || []) { const c = ws.getCell(r0, 1); c.value = n; c.font = { color: { argb: "FF7C7C93" }, size: 10 }; r0++; }
    if (s.title || s.notes?.length) r0++;
    const hr = ws.getRow(r0);
    s.columns.forEach((col, i) => {
      const c = hr.getCell(i + 1);
      c.value = col.header;
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
      c.alignment = { vertical: "middle", wrapText: true, horizontal: col.fmt && col.fmt !== "text" ? "right" : "left" };
      ws.getColumn(i + 1).width = col.width || Math.min(40, Math.max(10, col.header.length + 4));
    });
    hr.height = 20;
    ws.views = [{ state: "frozen", ySplit: r0, xSplit: 1 }];
    const groups = new Set(s.groupRows || []);
    s.rows.forEach((row, ri) => {
      const xr = ws.getRow(r0 + 1 + ri);
      row.forEach((v, ci) => {
        const c = xr.getCell(ci + 1);
        c.value = v;
        const f = s.columns[ci]?.fmt;
        if (typeof v === "number" && f && f !== "text") c.numFmt = FMT[f];
        c.alignment = { vertical: "top", wrapText: typeof v === "string" && v.length > 40 };
      });
      if (groups.has(ri)) { xr.font = { bold: true }; xr.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F2F7" } })); }
    });
    for (const t of s.tones || []) {
      const c = ws.getRow(r0 + 1 + t.r).getCell(t.c + 1);
      const tone = TONE[t.tone];
      c.font = { ...(c.font || {}), bold: t.tone === "good", color: { argb: tone.fg } };
      if (tone.bg) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.bg } };
    }
    if (s.totalRow) {
      const tr = ws.getRow(r0 + 1 + s.rows.length);
      s.totalRow.forEach((v, ci) => {
        const c = tr.getCell(ci + 1);
        c.value = v;
        const f = s.columns[ci]?.fmt;
        if (typeof v === "number" && f && f !== "text") c.numFmt = FMT[f];
      });
      tr.font = { bold: true };
      tr.eachCell((c) => (c.border = { top: { style: "thin" } }));
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function xlsxResponse(buf: Buffer, filename: string) {
  const safe = filename.replace(/[^\w.\- ]+/g, "-").slice(0, 120) || "export.xlsx";
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${safe}"`, "Cache-Control": "no-store" } });
}
