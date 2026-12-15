/** Turns technical failures into plain messages for users. The raw error is logged on the server only. */
export function friendlyError(e: unknown, context = "AI assistant"): string {
  const raw = e instanceof Error ? e.message : String(e);
  const status = (e as { status?: number })?.status;
  console.error(`[${context}]`, raw);
  if (/not configured|api key|api_key|unauthori|permission|invalid.*key/i.test(raw) || status === 401 || status === 403 || status === 400 && /key/i.test(raw))
    return `The ${context} isn't available right now. Please try again later.`;
  if (status === 429 || /quota|rate limit|resource_exhausted|too many/i.test(raw))
    return `The ${context} is busy right now. Please try again in a few minutes.`;
  if (status === 503 || status === 504 || /overload|high demand|unavailable|timed out|timeout|ETIMEDOUT|ECONNRESET/i.test(raw))
    return `The ${context} isn't responding right now. Please try again in a few minutes.`;
  if (/declined/i.test(raw)) return `The ${context} couldn't complete this request. Try rephrasing it.`;
  return `Something went wrong while the ${context} was working. Please try again.`;
}
