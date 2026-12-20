# CrumbCycle

**Tells a small bakery how much of today's crumbs can safely go back to work, and counts it only when the scale says so.**

Built for [Arbiter Hacks V1](https://arbiter-hacks-v1.devpost.com/), Theme Track: Rethinking Waste.

- Live app: https://crumbcycle-omega.vercel.app
- Video (2:58): https://youtu.be/gC8fJdaQOsQ

![Today screen](docs/today.png)

## The waste problem

A rusk bakery slices and packs all day, and every slice drops crumbs. They are clean, dry and already paid for, yet a small bakery has no quick way to answer three questions: is this lot safe, where should each kilo go, and did it really work? The bakery that inspired this already sells its clean crumbs as animal feed, so the real losses are crumbs that fall on the floor, and clean crumbs that could safely earn more.

**How we measure success:** kilos weighed into a finished use, divided by kilos recorded. Plans and failed trials never count. A pilot would compare weeks 3 and 4 with weeks 1 and 2 in the same bakery.

## Try it in two minutes

No account or key is needed. The app opens with invented records for a sample bakery in Karachi.

1. **Plan.** 10 kg of elaichi rusk crumbs are waiting. Move the time slider and watch the split change.
2. **Accept the plan** and open a job. Switch the worker card to Urdu.
3. **Finish the job** with a weight. Only now does the Today total move.
4. **Record** a lot. Tap _Use the example_, then _Fill in from note_. Answer _Yes_ to mould and see every use for people and animals close.

## How it works

```
note or photo ──► keyword reader, or AI if a key is set ──► draft form
                                                              │  a person answers nine checks
                                                              ▼
                                           safety gate: rules can only close uses
                                                              ▼
                    planner: best split of every lot within time, demand and recipe limits
                                                              ▼
                        worker card (English, Urdu) ──► scale ──► ledger ──► next plan
```

- **AI can raise an alarm but never clear one.** AI output can turn a check to "yes". It has no way to turn one to "no". The server repeats the gate before it asks AI for ideas, and drops any idea the gate forbids.
- **The planner is an optimiser, not a prompt.** A linear programme splits all open lots at once. Its solver is about 35 lines and matches SciPy on 300 random problems.
- **It learns from results.** A new route starts as a small trial, with two at most at a time. One good weighed result opens the full amount. A failure shrinks it back.
- **The money is conservative.** Crumbs that replace flour earn only the price of the flour, never the price of the biscuit.

| What | Where |
|---|---|
| Safety gate | `src/core/gate.ts` |
| Planner and solver | `src/core/plan.ts`, `src/core/simplex.ts` |
| Routes, money and score | `src/core/pathways.ts` |
| Ledger and export | `src/core/ledger.ts` |
| AI shapes and limits | `src/core/ai.ts`, `api/_lib/ai.ts` |
| Sources | `src/core/sources.ts` |

## What we tested

- 75 automated tests, run on every build; the build stops if any fails, and the live [How it is built](https://crumbcycle-omega.vercel.app/#/about) page shows the results of the build being served. The gate test covers all 19,683 sets of answers in three crumb conditions and confirms that a worse answer never opens a use.
- [Evaluation](eval/RESULTS.md): over 1,000 invented bakery days, the planner kept 26% more crumbs as food than filling routes by hand. Rerun it with `npm run eval`.
- `npm run eval:ai` measures the live AI reader, including notes that try to trick it. It needs a key, and we publish no AI accuracy figure until it has been run.

## Limits

- No bakery has used this yet. There is no measured waste reduction to report.
- Sample records, selling prices and demand are invented. Flour price and study limits have named sources in the app.
- The reuse studies tested bread, not rusk. That is why routes start as trials.
- It is a screening step, not a lab test. Check local food rules before selling a new product.
- The climate figure uses a US landfill factor, so treat it as a rough guide in Pakistan.
- The Urdu worker cards need a check by a fluent reader who bakes.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173, including the server functions
npm test
npm run build
```

### Turn on AI and cloud copy (optional)

Copy `.env.example` to `.env`.

| Variable | Use |
|---|---|
| `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` | Reads notes and photos, and suggests extra ideas |
| `AI_PROVIDER`, `AI_MODEL` | Choose the provider or model yourself |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Cloud copy of records. Run `supabase/schema.sql` first |

Keys are read only by the functions in `/api` and never reach the browser.

### Deploy on Vercel

1. Push this folder to a public GitHub repository.
2. In Vercel, import the repository and keep the detected settings.
3. Add the variables above under Settings, Environment Variables, then redeploy.
4. Set a spending limit with your AI provider. The built-in request limit is basic.

## Built with

TypeScript, React, Vite, Vercel Functions, Zod, and optionally Supabase. Planned and coded with Claude, an AI assistant.

MIT licence.
