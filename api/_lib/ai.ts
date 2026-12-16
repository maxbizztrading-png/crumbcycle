import type { z } from "zod";
import { parseReply } from "../../src/core/ai.js";

type Image = { mime: string; data: string };
const env = process.env;

/** Which provider is set up. The key itself never leaves the server. */
export function provider(): "anthropic" | "gemini" | null {
  const want = env.AI_PROVIDER?.toLowerCase();
  if (want === "gemini") return env.GEMINI_API_KEY ? "gemini" : null;
  if (want === "anthropic") return env.ANTHROPIC_API_KEY ? "anthropic" : null;
  return env.ANTHROPIC_API_KEY ? "anthropic" : env.GEMINI_API_KEY ? "gemini" : null;
}
export const modelName = () => env.AI_MODEL || (provider() === "gemini" ? "gemini-flash-latest" : "claude-haiku-5-5");

async function call(system: string, text: string, image?: Image): Promise<string> {
  const signal = AbortSignal.timeout(25000);
  if (provider() === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal,
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: modelName(), max_tokens: 3000, system,
        messages: [{ role: "user", content: [
          ...(image ? [{ type: "image", source: { type: "base64", media_type: image.mime, data: image.data } }] : []),
          { type: "text", text }
        ] }]
      })
    });
    if (!r.ok) throw new Error(`AI provider answered ${r.status}`);
    const j = await r.json() as { content?: { type: string; text?: string }[] };
    return (j.content ?? []).filter(c => c.type === "text").map(c => c.text).join("");
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName())}:generateContent`, {
    method: "POST", signal,
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [...(image ? [{ inlineData: { mimeType: image.mime, data: image.data } }] : []), { text }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });
  if (!r.ok) throw new Error(`AI provider answered ${r.status}`);
  const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (j.candidates?.[0]?.content?.parts ?? []).map(p => p.text ?? "").join("");
}

/** Ask, validate, and retry once if the reply has the wrong shape. */
export async function ask<S extends z.ZodType>(schema: S, system: string, text: string, image?: Image): Promise<z.output<S>> {
  try { return parseReply(schema, await call(system, text, image)); }
  catch (e) {
    if (e instanceof Error && /provider answered|timeout|aborted/i.test(e.message)) throw e;
    return parseReply(schema, await call(system, `${text}\n\nReply with one valid JSON object in exactly the requested shape and nothing else.`, image));
  }
}
