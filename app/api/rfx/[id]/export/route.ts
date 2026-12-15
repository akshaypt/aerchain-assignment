import { NextResponse } from "next/server";
import { loadComparison } from "@/lib/db";
import { comparisonPack, fileSlug } from "@/lib/exportSheets";
import { buildWorkbook, xlsxResponse } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** The full comparison pack: everything about the event in one workbook, for the record. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { cmp } = await loadComparison(id);
  if (!cmp.vendors.some((v) => v.responded)) return NextResponse.json({ error: "No quotations have been received yet, so there is nothing to export." }, { status: 409 });
  return xlsxResponse(await buildWorkbook(comparisonPack(cmp)), `Comparison pack ${fileSlug(cmp.rfx.ref)}.xlsx`);
}
