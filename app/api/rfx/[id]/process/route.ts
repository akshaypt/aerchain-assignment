import { processMessage } from "@/lib/process";
import { stagedResponse } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { message_id } = await req.json();
  return stagedResponse((stage) => processMessage(id, message_id, stage), (e) => (e as Error).message);
}
