import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as health from "../api/health.js";
import * as read from "../api/read.js";
import * as ideas from "../api/ideas.js";
import * as records from "../api/records.js";
import { clean } from "../src/core/sample.js";

let calls: { url: string; init: RequestInit }[] = [], reply: (n: number) => Response;
const claude = (text: string) => new Response(JSON.stringify({ content: [{ type: "text", text }] }));
let visitor = 0;
const send = (body: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request("http://x/api", { method, headers: { "x-forwarded-for": `10.0.0.${visitor}`, ...headers }, body: method === "GET" ? undefined : JSON.stringify(body) });
const lot = { product: "Rusk", type: "rusk_crumbs", kg: 10, condition: "dry", ageDays: 0, flavour: "sweet", allergens: ["wheat"], location: "Karachi", currency: "Rs", flourPrice: 167, checks: clean(), known: [] };
const idea = (destination: string) => ({ name: "Crumb idea", destination, why: "x", steps: ["a", "b"], equipment: [], customer: "x", costPerKg: 1, pricePerKg: 2, biggestDoubt: "x" });

beforeEach(() => {
  calls = []; visitor++;
  for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "AI_PROVIDER", "AI_MODEL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) vi.stubEnv(k, "");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { calls.push({ url, init }); return reply(calls.length); });
  vi.spyOn(console, "error").mockImplementation(() => { });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("without keys", () => {
  it("says AI and cloud are off and makes no outside call", async () => {
    expect(await health.GET().json()).toEqual({ ai: null, cloud: false });
    expect((await read.POST(send({ note: "x" }))).status).toBe(503);
    expect((await ideas.POST(send(lot))).status).toBe(503);
    expect((await records.GET(send(null, {}, "GET"))).status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});

describe("with AI", () => {
  beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", "secret-key"));
  it("reads a note and never returns the key", async () => {
    reply = () => claude('{"isBakeryWaste":true,"kg":10,"hazards":["mould"],"summary":"Rusk crumbs."}');
    const r = await read.POST(send({ note: "10 kg" })), t = await r.text();
    expect(JSON.parse(t).reading.hazards).toEqual(["mould"]);
    expect(t + await health.GET().text()).not.toContain("secret-key");
  });
  it("retries one bad reply, then gives up with a plain message", async () => {
    reply = () => claude("I think it is fine!");
    const r = await read.POST(send({ note: "10 kg" }));
    expect(r.status).toBe(502); expect(calls).toHaveLength(2);
    expect((await r.json()).error).toMatch(/by hand/);
  });
  it("repeats the safety gate on the server: no ideas are requested for an uncleared lot", async () => {
    const r = await ideas.POST(send({ ...lot, checks: clean({ foreign: "yes" }) }));
    expect(r.status).toBe(409); expect(calls).toHaveLength(0);
  });
  it("blocks food and feed ideas the model returns for a floor sweeping (compost only)", async () => {
    reply = () => claude(JSON.stringify({ ideas: [idea("food"), idea("feed"), idea("compost")] }));
    const j = await (await ideas.POST(send({ ...lot, checks: clean({ floor: "yes" }) }))).json();
    expect(j.kept.map((i: { destination: string }) => i.destination)).toEqual(["compost"]); expect(j.blocked).toBe(2);
  });
  it("works with Gemini and limits heavy use", async () => {
    vi.stubEnv("AI_PROVIDER", "gemini"); vi.stubEnv("GEMINI_API_KEY", "g");
    reply = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"isBakeryWaste":true,"summary":"ok"}' }] } }] }));
    expect((await read.POST(send({ note: "a" }))).status).toBe(200);
    expect(calls[0].url).toContain("generativelanguage");
    let last = 200; for (let i = 0; i < 13; i++) last = (await read.POST(send({ note: "a" }))).status;
    expect(last).toBe(429);
  });
  it("rejects files that are not photos", async () => expect((await read.POST(send({ photo: "data:text/html;base64,AAAA" }))).status).toBe(400));
});

describe("with Supabase", () => {
  const ws = "3f2b8c1e-5d4a-4c3b-9a2f-1e0d9c8b7a65";
  beforeEach(() => { vi.stubEnv("SUPABASE_URL", "https://db.example"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service"); });
  it("needs a valid workspace code", async () => {
    expect((await records.GET(send(null, {}, "GET"))).status).toBe(401);
    expect((await records.GET(send(null, { "x-workspace": "x&select=*" }, "GET"))).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it("reads and writes only inside that workspace", async () => {
    reply = n => new Response(n === 1 ? "[]" : null, { status: n === 1 ? 200 : 201 });
    expect((await records.GET(send(null, { "x-workspace": ws }, "GET"))).status).toBe(200);
    expect(calls[0].url).toContain(`workspace=eq.${ws}`);
    const row = { kind: "lot", id: "L1", updatedAt: "2026-12-15T10:00:00.000Z", data: { workspace: "someone-else" } };
    expect((await records.PUT(send({ rows: [row] }, { "x-workspace": ws }, "PUT"))).status).toBe(200);
    expect(JSON.parse(calls[1].init.body as string)[0]).toMatchObject({ workspace: ws, id: "L1" });
  });
});
