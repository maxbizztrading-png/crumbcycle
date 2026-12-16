export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const hits = new Map<string, number[]>();
/** Best-effort limit per visitor. Memory is per server instance, so also set a spending cap with the AI provider. */
export function limited(req: Request, max = 12, windowMs = 10 * 60_000): boolean {
  const who = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now(), recent = (hits.get(who) ?? []).filter(t => now - t < windowMs);
  if (hits.size > 5000) hits.clear();
  hits.set(who, [...recent, now]);
  return recent.length >= max;
}

export async function body(req: Request, maxBytes: number): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Response(JSON.stringify({ error: "That is too large." }), { status: 413, headers: { "content-type": "application/json" } });
  try { return JSON.parse(text); } catch { throw json({ error: "The request was not valid JSON." }, 400); }
}

export function fail(e: unknown, message: string): Response {
  if (e instanceof Response) return e;
  console.error(message, e instanceof Error ? e.message : e);
  return json({ error: message }, 502);
}
