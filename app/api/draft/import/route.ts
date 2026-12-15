import { NextResponse } from "next/server";
import { importRfq } from "@/lib/rfqImport";
import { friendlyError } from "@/lib/errors";
import { stagedResponse } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const form = await req.formData();
  const files: { name: string; mime: string; data: Buffer }[] = [];
  for (const f of form.getAll("files")) {
    if (!(f instanceof File) || !f.size) continue;
    if (f.size > 15 * 1024 * 1024) return NextResponse.json({ error: `${f.name} is larger than 15 MB.` }, { status: 400 });
    files.push({ name: f.name, mime: f.type, data: Buffer.from(await f.arrayBuffer()) });
  }
  if (!files.length) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  return stagedResponse((stage) => importRfq(files, stage), (e) => friendlyError(e, "AI assistant"));
}
