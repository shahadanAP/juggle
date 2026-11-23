# Juggle — Abdul Majid Parappathiyil's build plan (logic: workload model, schedulers, rebalance, pace, what-if)

**Owner:** Abdul Majid Parappathiyil · ENTI 333 Group 11 · Juggle

> **To the AI agent reading this:** this file is your instructions for the whole session. Read
> `PROJECT.md` first (the whole project), then this file fully, then `AGENTS.md` and `src/types/index.ts`. You are building **only Abdul's part**: the
> pure TypeScript engine in `src/logic/`. Work in plan mode: show a plan, wait for approval,
> build one task at a time, run the tests, then commit. Build every task in order. Don't start a
> phase until the previous phase's pull request is merged.

## Scope lock — read before anything else

- You may create and edit files **only in `src/logic/`**.
- Everything else is read-only. Read any file you need, but don't change it.
- **No front end.** Don't create or edit any React component, page, `.tsx` or `.css` file.
  Shahadan builds all UI and calls your functions.
- Pure functions only: no React, no Supabase, no `fetch`, no `Date.now()`, no `Math.random()`.
  The same input must always give exactly the same output.
- Don't build anything that isn't a task below. Test-only code goes in `src/logic/__tests__/`.
- Never edit `src/types/index.ts` or `package.json`. Need a type changed? Stop and write a
  "Request for Shahadan" note in your summary.
- Allowed imports: `luxon`, `zod`, `../types`.

## Step 0 — the human does this once

1. After Shahadan's starter repo is up: `git pull origin main`, then `git checkout -b abdul/load-model`.
2. Create `.claude/settings.local.json` in the repo root (git-ignored), then start Claude Code
   from the repo root:

```json
{
  "permissions": {
    "deny": [
      "Edit(/src/pages/**)",
      "Edit(/src/components/**)",
      "Edit(/src/lib/**)",
      "Edit(/src/types/**)",
      "Edit(/src/App.tsx)",
      "Edit(/src/main.tsx)",
      "Edit(/src/index.css)",
      "Edit(/index.html)",
      "Edit(/public/**)",
      "Edit(/supabase/**)",
      "Edit(/package.json)",
      "Edit(/package-lock.json)",
      "Edit(/vite.config.ts)",
      "Edit(/vitest.config.ts)",
      "Edit(/tsconfig*.json)",
      "Edit(/vercel.json)",
      "Edit(/.env.example)",
      "Edit(/.gitignore)",
      "Edit(/.github/**)",
      "Edit(/PROJECT.md)",
      "Edit(/AGENTS.md)",
      "Edit(/CLAUDE.md)",
      "Edit(/api/ai/**)",
      "Edit(/src/playbooks/**)",
      "Edit(/api/integrations/**)",
      "Edit(/tests/**)",
      "Edit(/seed/**)",
      "Edit(/README.md)",
      "Edit(/LICENSE)",
      "Edit(/docs/**)"
    ]
  }
}
```

## What you're building and why

Juggle's promise is "know about a crunch week 14+ days before it hits, and see your plan fix
itself when life changes." Your code is the engine behind it. The PRD's principle: **the AI
reads and explains; your code decides.** It must be correct, deterministic and tested. William
writes property tests against it; Shahadan's screens call it. All maths follow PRD Appendices A, B and F.

## Contract — export all of these from `src/logic/index.ts`

```ts
export function weeklyCapacity(input: PlannerInput, weekStart: ISODate): number;
export function computeWeeklyLoad(input: PlannerInput): WeekLoad[];
export function buildScheduleSimple(input: PlannerInput, opts: { from: ISODateTime; locked?: PlanBlock[] }): ScheduleResult; // Phase 1
export function buildSchedule(input: PlannerInput, opts: { from: ISODateTime; locked?: PlanBlock[] }): ScheduleResult;       // Phase 2 (full)
export function rebalance(input: PlannerInput, current: ScheduleResult, change: ChangeEvent, now: ISODateTime): { input: PlannerInput; result: RebalanceResult };
export function suggestFixes(input: PlannerInput, weeks: WeekLoad[]): FixSuggestion[];
export function updatePace(input: PlannerInput, review: WeeklyReview, schedule: ScheduleResult): PlannerInput;
export function whatIf(input: PlannerInput, current: ScheduleResult, change: ChangeEvent, now: ISODateTime): WhatIfResult;
```

Do date maths in the user's zone (`input.profile.timezone`) with `luxon`, and output UTC ISO
strings. Weeks run Monday 00:00 to Sunday 24:00 local. Week 1 starts on `semesterStart`. All times
must survive the daylight-saving change on Sun Nov 1, 2026 (23- and 25-hour days, nothing shifts by an hour).

---

## Phase 1 — core demo path (Mon Nov 23 – Wed Nov 25)

### Task 1 — workload model (Mon–Tue). Branch `abdul/load-model`

**Capacity per week:**
`capacity = (168 − sleep − classes − shifts − protected − commute − livingTime − socialReserve − oneOffEvents) × (1 − slack)`

- sleep = 7 × nightly hours (handle crossing midnight). classes = sum of `classMeetings` hours,
  counting `biweekly` slots only in odd weeks, and **0 in `breakWeeks`**.
- shifts = that week's `confirmed` shifts if any exist for that week, otherwise `shiftPatterns`.
  On-call shifts count `onCallPct`% of their hours (default 100).
- protected = sum of `protectedBlocks` hours (biweekly rule applies). oneOffEvents = hours inside that week.
- **Must reproduce the PRD example exactly:** sleep 56, classes 13, shifts 15, protected 6,
  commute 5, living 21, social 7, slack 0.10 → **40.5 h**.

**Demand per week** = course upkeep + deliverable prep + career work + carried-over hours.

| Piece | Formula | Constants |
| --- | --- | --- |
| Course upkeep (weekly) | `credits × 0.55 × D × T × P_upkeep` (× 0.3 in break weeks) | D: easy 0.8, normal 1.0, hard 1.3. T: A 1.2, B 1.0, C 0.8 |
| Deliverable prep | `B × W × D × T × P_type × userSharePct/100` over the lead window | B: quiz 1, assignment 2, case_report 4, project 6, midterm 4, final 5. `W = clamp(weightPct/15, 0.5, 3.0)` |
| Lead window (days) | | quiz 4, assignment 7, midterm 14, case_report 21, project 21, final 21 |
| Applications | `hours × P_application` over the 7 days before `deadline` (skip stage `applied`/`offer`/`rejected` or `submittedAt` set) | `softDeadline` deliverables or apps without a deadline: due 21 days out |
| Recruiting buffer | 3 h/week from `semesterStart` to the career goal's `endDate` | only if a `career` goal exists |

- `P_*` = `input.pace[key] ?? 1.0` (learned pace, Task 7).
- **Linear ramp:** in an L-day window, day i (1…L, day L = the day before due) gets `prep × i / (L(L+1)/2)`
  (L = 14 → ≈ 73% in the last 7 days). Hours before `semesterStart` go on the first day of term.
- `TBA` → due on `semesterEnd`, labelled "(TBA)". Skip `done` items and items with no due date
  and no TBA (e.g. participation).

**`WeekLoad` fields:** `load = demandH / capacityH`. Status: green ≤ 0.85, amber ≤ 1.0, red > 1.0
(capacity ≤ 0 → load 9.99 if any demand, red). `confidence`: `'confirmed'` if the week has a
confirmed shift or the user has no shift patterns, else `'estimated'`. `sameDayFlags`: dates with
2+ graded items due, or an item due on a day with a 6 h+ shift. `offCampusH`, plus
`overWorkCap = intlWorkCap && offCampusH > 24 && not a break week`. `topItems`: the 3 biggest
contributors. One `WeekLoad` per week through the week containing `semesterEnd`.

**Done when** `__tests__/load.test.ts` passes: capacity = 40.5; 3-credit normal B upkeep = 1.65;
W(30%) = 2.0, W(40%) ≈ 2.67, W(60%) = 3.0; the PRD reference course ≈ 25.3 h of prep; the 73% ramp;
biweekly and break-week rules; DST week has correct hours.

### Task 2 — simple scheduler (Wed). Branch `abdul/scheduler-simple`. `buildScheduleSimple`

PRD Appendix B.1, the safety net the demo runs on until Task 4 passes William's tests.

1. Tasks with stable ids: `prep:<deliverableId>`, `upkeep:<courseId>:<weekStart>`, `app:<applicationId>`,
   `buffer:<weekStart>`, `carry:<blockId>`. Round hours up to whole hours; 60-min chunks `<taskId>#<n>`.
2. Windows: prep [due − lead, due); upkeep and buffer: their week; app [deadline − 7 d, deadline).
   Never before `opts.from`.
3. Unavailable: sleep, classes, shifts, protected, one-off events, locked and already-placed blocks.
   Only inside preferred study hours (`profile.preferredStudyStart`–`End`).
4. Order: window end, then goal priority (course items: academic goal; apps and buffer: career
   goal; default 4), then id.
5. Place in the earliest free whole hour; ≤ `maxFlexHoursPerDay` per day; ≤ 2 chunks of one task
   per day; must end by due.
6. No room → extend the window back one lead window (not before `from`) → else `unplaced` with a
   plain reason. **Never** use sleep or protected time; never drop hours silently.
7. Chunks already in `opts.locked` count as placed. Return blocks sorted by start; `options: []`.

### Task 3 — rebalance (Wed). Branch `abdul/rebalance`

1. Apply the change to a copy: `add_event` / `remove_event`, `add_shift`, `confirm_week_shifts`
   (replace that week's shifts), `edit_deliverable` (replace by id; a deferred exam is just a new
   due date), `checkin` (Task 5).
2. Lock blocks that are `done`, `pinned`, start before `now`, or start more than 21 days after `now`.
3. Reschedule with `buildSchedule` (falls back to `buildScheduleSimple` until Task 4 is merged).
4. Diff by id → `moved` / `added` / `removed`. `protectedTouched` must be false.
5. Return `{ input: newInput, result }`. Undo is Shahadan's job: he keeps the old schedule.

---

## Phase 2 — rest of the MVP (Wed Nov 25 – Thu Nov 26)

### Task 4 — full scheduler (PRD Appendix B). Branch `abdul/scheduler-full`. `buildSchedule`

- **30-minute grid** in the user's zone (DST-aware).
- **Chunking:** default 60 min, allowed 30–120; midterm and final prep in 90-min chunks.
- **Least slack first:** sort chunks by *latest feasible start time*; ties by goal priority, then id.
- **Placement:** earliest feasible slot inside the window and preferred study hours;
  ≤ `maxFlexHoursPerDay`; a **15-minute break after 2 consecutive chunks**; no chunk ends after due.
- **Same-day collisions:** when 2+ deliverables are due on one day, front-load so at most one
  deliverable's final block falls on that day.
- **Infeasible:** pull forward up to 2× the lead window → `unplaced` (hours, what, why) → ranked
  `options`: (1) reduce the lowest-priority goal's tasks, (2) draft a shift-reduction message,
  (3) lower a course's target band, (4) use the social reserve (only if the student opts in).
  Each option states the hours it would free.
- Same guarantees as Task 2. **Done when** William's property tests pass on both schedulers.

### Task 5 — daily check-in carry-over (FR-24). Inside `rebalance` (`type: 'checkin'`)

Push the check-in to `input.checkins`. Mark `done` blocks done. For `not_done` blocks, add a
`carry:<blockId>` task with the block's full hours; for `partly`, half (rounded up to 30 min),
due at the original task's due. Then rebalance. Carried hours appear in the plan and are **never
dropped**. If they can't fit, they go to `unplaced`.

### Task 6 — "See fixes" (FR-05). `suggestFixes(input, weeks)`

For each red week, take prep hours from items due that week or the next and propose starting them in
the nearest earlier week whose load stays ≤ 0.85 after the move. One `FixSuggestion` per move, e.g.
`"Start FNCE 341 midterm prep in week 7 (moves 4 h)"`. If nothing fits, return one suggestion
pointing to the unplaced options.

---

## Phase 3 — version 1.1 (Thu Nov 26 – Sat Nov 28)

### Task 7 — learned pace (FR-10). `updatePace(input, review, schedule)`

For each task type in the review, `P ← P × (0.7 + 0.3 × actual ÷ planned)`, clamped 0.6–1.8.
If actual = planned, P is unchanged. Push the review to `input.weeklyReviews` and return the new
input. Test: after 3 reviews where actual = 1.5 × planned, estimates move toward actual.

### Task 8 — What-if simulator (FR-11). `whatIf(input, current, change, now)`

Run the same change as `rebalance` on copies and return `{ before, after, diff }` (before and after
are `computeWeeklyLoad` results). It **must not mutate** its inputs (test with `structuredClone` +
deep-equal). It must finish in < 500 ms for a 16-week, 6-course semester (performance test).

---

## Phase 4 — hardening (Sat Nov 28 – Sun Nov 29 noon)

### Task 9 — edge cases (PRD Appendix F) + speed

Tests for: TBA exams, group-project share %, rolling deadlines, two jobs, on-call shifts, biweekly
labs, reading week, deferred exam, course dropped (removing its deliverables removes their demand
and blocks), weights ≠ 100%, a shift posted with < 1 day's notice (immediate rebalance), DST.
`computeWeeklyLoad` + `buildSchedule` together < 300 ms on Priya's semester.

## After each task

`npm test` and `npm run typecheck` pass → commit → push → the human opens a pull request and posts
"PR ready: <title>" in the group chat. Send Bryan your best prompt and a screenshot.

## Merge and review

Shahadan merges daily after CI is green and `/code-review` has run. Ultrareview runs on your
rebalance PR and on the final `release/freeze` PR. Fix findings on `abdul/fix-*` branches.
**Freeze: Sun Nov 29, 6 pm.**
