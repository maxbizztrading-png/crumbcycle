# CrumbCycle defect audit

Every defect found in the two independent audits, how to reproduce it, the fix, the test that guards it, and the result.

- All tests live in [`tests/audit.test.ts`](../tests/audit.test.ts) (the B2 change also updated one test in `tests/api.test.ts`).
- Run them with `npx vitest run tests/audit.test.ts`.
- Every fixture is invented. No bakery's records are used in any test.
- **Old-code check:** each test was also run against the release before its fix. Each fails there and passes now. That shows the test really catches the defect.
  - A1–A6 and F2–F3 fail on `bf9b788`.
  - B1, B2 and C1–C6 fail on `8176555`.
  - F1, F4 and F5 are guards for properties that were already correct.

**Feature freeze:** after these corrections, no new features are added before judging. Only fixes to defects in this file are allowed.

## Release blockers (independent test of production commit 8176555)

### B1 · Parser · A note with several weights filled in the wrong one (P0)

- **Reproduce:** Record crumbs → enter the note "60 kg production, 3 kg total rusk crumbs, 2.6 kg clean dry and 0.4 kg fell on floor." → *Fill in from note*.
- **Defect:** the weight box was filled with 60 kg, which is the day's baking, not the lot.
- **Fix:** the note reader now collects every weight in the note.
  - With exactly one weight, it fills that weight in.
  - With more than one, it fills in **none**. The screen lists all of them and asks the person to weigh the lot and type its weight.
  - Other details (type, condition, hazards) are still filled in for the person to check.
- **Test:** `B1 reader: a note with several weights fills in none, and asks a person`
- **Result:** passes. In the app, the weight stays empty and the message reads "Your note gives 4 weights: 60 kg, 3 kg, 2.6 kg, 0.4 kg. Weigh this lot and enter its weight yourself."

### B2 · Safety · Floor-contact crumbs could still go to animal feed (P0)

- **Reproduce:** record a 0.4 kg lot, answer "Yes" to *Did it touch the floor?* and "No" to every other check, then save.
- **Defect:** the lot was classed *Feed only*.
- **Fix:** conservative pilot policy. Floor contact now closes food, rework into dough **and** animal feed, so only compost stays open.
  - The planner, the routes on the lot page and the AI-idea filter all apply this same rule.
  - The existing API test now expects the model's food *and* feed ideas both to be blocked.
- **Test:** `B2 safety: anything that touched the floor goes to compost only, never food, rework or feed`
- **Result:** passes. In the app, the lot shows "For compost only", gives the policy as the reason and rules out 6 routes.

## Second-audit checks

| ID | Check | Reproduce on 8176555 | Fix | Test |
|---|---|---|---|---|
| C1 | A lot on HOLD cannot be planned or sent to a job | A lot with one check "Not sure" still got routes the open question did not touch: the planner sent it to biscuit, dessert and feed | A held lot gets **no** route until every check is answered. Both the planner and the *Start a job* buttons depend on this | `C1 hold` |
| C2 | Finished jobs use up the day's capacity and time | Finish a 1.2 kg rusk-dough job, then plan again: the full 1.2 kg limit was offered again, and minutes were never deducted | Open jobs **and** jobs finished today both count against each route's daily kg and the day's minutes. A test plans, finishes and replans three times without going over the limits | `C2 limits` |
| C3 | AI cannot weaken safety conditions or age | AI or note-reader output simply overwrote what a person had entered: "dry", age 0 replaced "damp", age 5 | Readings can only make condition and age **more** cautious. Hazards could already only be added, never removed | `C3 AI and the note reader` |
| C4 | A missing quality result is not a recovery | A finished job with no pass/fail result counted as recovered | Only a job marked good counts as recovered. Anything else counts as binned, costs the work and earns nothing | `C4 a finished job with no quality result` |
| C5 | Simulated and real records stay apart | With both simulated and real lots stored, Today and Plan added them together | Screens use one set only: the simulated set in the demo, otherwise the bakery's own. Lots recorded during the demo are marked simulated. A banner says simulated records are kept apart | `C5 simulated and real records` |
| C6 | An advance forecast uses only what is known in advance | The "advance forecast" used the day's **recorded** baking, which is not known the evening before | Renamed to *forecast given the day's baking*. The limits now say every method is conditional on recorded baking, and that it becomes an advance forecast only if a plan is fixed the evening before and followed | `C6 no estimate is called an advance forecast` |

## First audit (fixed in 8176555)

| ID | Area | Defect | Fix | Test |
|---|---|---|---|---|
| A1 | Safety | Crumbs with nuts or egg could go back into a rusk recipe that does not declare them | Rework into the same rusk now checks the rusk's declared allergens, as biscuits already did | `A1 safety` |
| A2 | Ledger | A failed sale job was credited with the disposal it did not avoid | A failed job costs the work and earns no disposal saving | `A2 ledger` |
| A3 | Ledger | Changing a price later changed the money of finished jobs | The money is fixed on the job when it is finished | `A3 ledger` |
| A4 | Planner | A blank setting (NaN) removed the limit, so 9 kg went into rusk dough as a "trial" | Broken or blank settings shrink the limit to zero | `A4 planner` |
| A5 | Parser | "1,000 g" was read as 0.001 kg | A thousands comma is read as thousands, a decimal comma as a decimal | `A5 reader` |
| A6 | Import | 2026-02-30 was accepted and became 2 March | Dates that do not exist are refused | `A6 import` |
| F1 | Estimates | Guard: changing test-day outcomes must never change a prediction | Already true; kept as a guard | `F1 holdout` |
| F2 | Estimates | The rolling test could use the day being predicted | Each day is predicted only from earlier days | `F2 rolling` |
| F3 | Estimates | Same-day humidity was presented as a forecast | Only the humidity known before the day is used in the forecast. The same-day method is labelled a conditional estimate | `F3 advance forecast` |
| F4 | Estimates | Guard: every method is labelled, and both baselines are present | — | `F4 every method` |
| F5 | Estimates | Guard: the bootstrap range contains the point estimate and is repeatable | — | `F5 uncertainty` |

## Effect on the benchmark

Closing feed for floor-contact crumbs and counting finished jobs against daily limits changed the 1,000-day invented benchmark ([`eval/RESULTS.md`](../eval/RESULTS.md)):

- Money: the planner's gain over hand allocation went from +15.0% to **+16.3%**.
- Food: crumbs kept as food went from +27.1% to **+26.1%**.

## Full suite and build

- `npx vitest run`: **64 of 64 tests pass.**
- `npm run build`: type check, test report, then the production bundle.
  - The build fails if any test fails, so a defect cannot reach the public site.
  - The site's *How it is built* page (`#/about`) shows the test results of the exact build being served.

## Verified on the public site

The production checks of B1, B2 and the judge demo are recorded in the commit that publishes this file, and in the final readiness report.

## Still open (not defects, limits)

- There are no measured CrumbCycle outcomes yet. Every recovered-kilogram figure in the public demo is simulated.
- The floor-contact rule is a conservative pilot policy, not a legal standard. A bakery with a food-safety officer may set its own policy.
- The note reader uses keyword rules. It refuses to guess a weight but can still misread other details, which is why every filled detail must be checked by a person.
