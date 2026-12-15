import ExcelJS from "exceljs";
import { loadComparison } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { cmp } = await loadComparison(id);
  const wb = new ExcelJS.Workbook();
  const vs = cmp.vendors;
  const head = ["Line", "Code", "Description", "Annual qty", ...vs.map((v) => v.vendor.short), "Best", "Best vendor"];
  const mk = (name: string, val: (c: (typeof cmp.cells)[number]) => string | number | null) => {
    const ws = wb.addWorksheet(name);
    ws.addRow(head).font = { bold: true };
    for (const l of cmp.lines) {
      const row = vs.map((v) => cmp.cells.find((c) => c.vendor_id === v.vendor.id && c.line_no === l.line_no)!);
      const best = row.filter((c) => c.normalized != null).sort((a, b) => a.normalized! - b.normalized!)[0];
      ws.addRow([l.line_no, l.code, l.description, l.annual_qty, ...row.map(val), best?.normalized ?? null, best ? vs.find((v) => v.vendor.id === best.vendor_id)!.vendor.short : null]);
    }
    ws.columns.forEach((c, i) => (c.width = i === 2 ? 44 : 16));
  };
  mk("Normalized INR", (c) => c.normalized);
  mk("As quoted", (c) => c.quoted || c.status);
  mk("Confidence", (c) => c.confidence);
  mk("Flags", (c) => c.flags.map((f) => f.message).join(" | ") || null);
  const s = wb.addWorksheet("Read me");
  s.addRow(["Normalized basis: INR per piece/set, ex-GST, delivered Chakan, after unconditional discounts."]);
  s.addRow([`Generated ${new Date().toISOString()} from ${cmp.rfx.ref}. Every number traces to a source document in the Quote Desk.`]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new Response(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="comparison-${cmp.rfx.ref.replace(/\W+/g, "-")}.xlsx"` } });
}
