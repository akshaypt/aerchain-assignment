import { loadComparison, audit } from "@/lib/db";
import { runAnalyst } from "@/lib/analyst";
import type { ChatTurn } from "@/lib/llm";
import { friendlyError } from "@/lib/errors";
import { logUsage } from "@/lib/cost";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { history } = (await req.json()) as { history: ChatTurn[] };
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      try {
        const { inp, cmp } = await loadComparison(id);
        // Nothing to analyse until a quotation arrives: answer without calling the model.
        if (!cmp.vendors.some((v) => v.responded)) {
          send({ type: "text", text: `No quotations have been received for this event yet (0 of ${cmp.vendors.length} suppliers), so there is nothing to analyse. Track invitations and send reminders from the Overview.` });
          send({ type: "done", model: null, usage: null });
          controller.close();
          return;
        }
        await runAnalyst({ rfxId: id, inp, cmp, history, onEvent: (e) => { send(e); if (e.type === "done") void logUsage(id, "ai_analyst", e.model, e.usage); } });
        await audit(id, "analyst_question", { q: history.at(-1)?.content?.slice(0, 300) });
      } catch (e) {
        send({ type: "error", message: friendlyError(e) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
