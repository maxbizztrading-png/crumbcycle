import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

/** Runs the Vercel functions in /api during `npm run dev`, so one command starts everything. */
const localApi = (): Plugin => ({
  name: "local-api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const name = req.url?.match(/^\/api\/([a-z]+)(?:\?|$)/)?.[1];
      if (!name) return next();
      try {
        const mod = await server.ssrLoadModule(`/api/${name}.ts`);
        const handler = mod[req.method ?? "GET"];
        if (!handler) { res.statusCode = 405; return res.end(); }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const out: Response = await handler(new Request(`http://localhost${req.url}`, {
          method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined
        }));
        res.statusCode = out.status; out.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await out.text());
      } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: String(e) })); }
    });
  }
});

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ["AI_", "ANTHROPIC_", "GEMINI_", "SUPABASE_"]));
  return {
    plugins: [react(), localApi(), ...(process.env.SINGLE ? [viteSingleFile()] : [])],
    define: { __SINGLE__: JSON.stringify(Boolean(process.env.SINGLE)) },
    test: { include: ["tests/**/*.test.ts"] }
  };
});
