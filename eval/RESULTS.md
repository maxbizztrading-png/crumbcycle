# Evaluation results

Reproduce with `npm run eval`.

## 1. Offline note reader (keyword rules, not AI)

30 short notes in English and Roman Urdu, written by the project's authors. They are not real bakery notes. The same authors wrote the notes and the rules, so a perfect score is expected. Treat this as a regression check and not as proof of field accuracy.

| Field | Correct |
|---|---|
| kg | 30 of 30 |
| type | 30 of 30 |
| condition | 15 of 15 |
| ageDays | 11 of 11 |
| hazards caught | 12 of 12 |

False alarms: 0. Values filled in that the note did not state: 0.

## 2. Planner against planning by hand

1000 invented bakery days with 1 to 4 lots each and limited work time. "By hand" takes lots in order and gives each one the best safe route for the same goal.

| | By hand | Planner | Difference |
|---|---|---|---|
| Estimated gain, "most money" goal | Rs 1781 a day | Rs 2048 a day | +15.0% |
| Crumbs kept as food, "food first" goal | 7.13 kg a day | 9.07 kg a day | +27.1% |

Days where the planner earned clearly less than by hand (over 3%, after rounding to 0.1 kg): 0.

The days, prices and demand are invented. This shows the planner is solving the stated problem well. It does not show what a real bakery would earn.
