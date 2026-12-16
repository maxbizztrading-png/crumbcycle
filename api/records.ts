/** Optional cloud copy in Supabase. The service key stays here. The workspace code works like a password. */
import { z } from "zod";
import { body, fail, json, limited } from "./_lib/http.js";

const Row = z.object({ kind: z.enum(["lot", "run", "settings"]), id: z.string().min(1).max(60), updatedAt: z.iso.datetime(), deleted: z.boolean().default(false), data: z.record(z.string(), z.unknown()) });
const Input = z.object({ rows: z.array(Row).min(1).max(200) });
const workspace = (req: Request) => z.uuid().safeParse(req.headers.get("x-workspace"));

const db = (path: string, init: RequestInit = {}) => fetch(`${process.env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/${path}`, {
  ...init, signal: AbortSignal.timeout(10000),
  headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json", ...init.headers }
});
const off = () => !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function GET(req: Request) {
  if (off()) return json({ error: "Cloud storage is not set up." }, 503);
  if (limited(req, 300)) return json({ error: "Too many requests." }, 429);
  const ws = workspace(req);
  if (!ws.success) return json({ error: "Missing workspace code." }, 401);
  try {
    const r = await db(`records?workspace=eq.${ws.data}&select=kind,id,updatedAt:updated_at,deleted,data&order=updated_at.desc&limit=1000`);
    if (!r.ok) throw new Error(`database answered ${r.status}`);
    return json({ rows: await r.json() });
  } catch (e) { return fail(e, "Could not load the cloud copy."); }
}

export async function PUT(req: Request) {
  if (off()) return json({ error: "Cloud storage is not set up." }, 503);
  if (limited(req, 300)) return json({ error: "Too many requests." }, 429);
  const ws = workspace(req);
  if (!ws.success) return json({ error: "Missing workspace code." }, 401);
  try {
    const input = Input.safeParse(await body(req, 4_000_000));
    if (!input.success) return json({ error: "Those records are not valid." }, 400);
    const rows = input.data.rows.map(({ updatedAt, ...r }) => ({ ...r, workspace: ws.data, updated_at: updatedAt }));
    const r = await db("records?on_conflict=workspace,kind,id", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
    if (!r.ok) throw new Error(`database answered ${r.status}`);
    return json({ saved: rows.length });
  } catch (e) { return fail(e, "Could not save the cloud copy. Your records are still on this device."); }
}
