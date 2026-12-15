import { runCopilot, type Draft } from "@/lib/copilot";
import type { ChatTurn } from "@/lib/llm";
import { friendlyError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const { history, draft } = (await req.json()) as { history: ChatTurn[]; draft: Draft };
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      try {
        await runCopilot({ draft, history, onEvent: send });
      } catch (e) {
        send({ type: "error", message: friendlyError(e) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}
