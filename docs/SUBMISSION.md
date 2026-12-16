# Devpost text

Replace every _italic_ part. Delete a line rather than guess.

**Name:** CrumbCycle
**Tagline:** How much of today's crumbs can safely go back to work? Counted only when the scale says so.
**Track:** Theme, Rethinking Waste

## The waste problem and how we measure success (required paragraph)

Small rusk and bread bakeries make crumbs and broken pieces every time they slice and pack. Much of it is clean, dry and already paid for, but owners have no quick way to tell whether a lot is safe, where each kilo should go, or whether the reuse worked. CrumbCycle measures one thing: kilos weighed into a finished use, divided by kilos recorded. Plans, estimates and failed trials do not count. In a pilot, success is a higher share in weeks 3 and 4 than in weeks 1 and 2 at the same bakery.

## What it does

A worker types a note in English or Roman Urdu and answers nine safety checks. The safety gate closes every use that is not safe. A planner then splits all waiting crumbs between rusk dough, biscuits, dessert crumb, coating, feed and compost, within the bakery's own time, demand and recipe limits. The worker gets a card in English or Urdu, does the job and weighs the result. Only then does the total move.

## How we built it

TypeScript, React and Vite with Vercel Functions. The planner is a linear programme with our own small solver, checked against SciPy on 300 problems. AI reads notes and photos and suggests extra ideas, under one rule: it can raise an alarm but never clear one. A test covers all 19,683 sets of answers to prove that a worse answer never opens a use. Planned and coded with Claude, an AI assistant.

## What was hard

The first planner was mathematically right and useless: it asked a small bakery to test four new products in one day. Now it allows two trials at once, chooses the best pair and opens a route only after one good weighed result.

## What is next

_A two-week weigh-in at a named bakery._ Local prices from real buyers. A fluent baker's review of the Urdu cards.

**Links:** https://crumbcycle-omega.vercel.app, https://github.com/maxbizztrading-png/crumbcycle, _video_
