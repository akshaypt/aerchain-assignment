import { NextResponse } from "next/server";
import { processMessage } from "@/lib/process";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { message_id } = await req.json();
  try {
    return NextResponse.json(await processMessage(id, message_id));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
