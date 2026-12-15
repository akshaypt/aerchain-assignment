/** Streams real progress as newline-delimited JSON: {stage} lines, then {done} or {error}. */
export function stagedResponse<T>(work: (stage: (s: string) => void) => Promise<T>, onError: (e: unknown) => string) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(c) {
      let open = true;
      const send = (o: unknown) => { if (!open) return; try { c.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { open = false; } };
      try {
        send({ done: await work((s) => send({ stage: s })) });
      } catch (e) {
        send({ error: onError(e) });
      }
      if (open) try { c.close(); } catch {}
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
