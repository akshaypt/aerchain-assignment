import { NextResponse } from "next/server";
import { buildWorkbook, xlsxResponse } from "@/lib/xlsx";
import type { WorkbookSpec } from "@/lib/sheets";

export const dynamic = "force-dynamic";

/** Renders a workbook described by the page (what you see is what you export). */
export async function POST(req: Request) {
  const spec = (await req.json()) as WorkbookSpec;
  if (!spec?.sheets?.length || spec.sheets.length > 12) return NextResponse.json({ error: "Nothing to export." }, { status: 400 });
  if (spec.sheets.some((s) => !Array.isArray(s.rows) || s.rows.length > 5000 || s.columns.length > 60)) return NextResponse.json({ error: "This export is too large." }, { status: 400 });
  const name = spec.filename.endsWith(".xlsx") ? spec.filename : `${spec.filename}.xlsx`;
  return xlsxResponse(await buildWorkbook(spec.sheets), name);
}
