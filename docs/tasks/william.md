# Juggle — William Erickson's build plan (demo data, tests, quality)

**Owner:** William Erickson · ENTI 333 Group 11 · Juggle

> **To the AI agent reading this (Codex or Claude Code):** this file is your instructions for the
> whole session. Read `PROJECT.md` first (the whole project), then this file fully, then `AGENTS.md` and `src/types/index.ts`. You are building **only
> William's part**: the demo and test data in `seed/`, the automated tests in `tests/`, and the QA
> checklist. You find bugs and report them; you don't fix other people's code. Work plan-first:
> plan → approval → one task at a time → tests → commit. Build every task in order.

## Scope lock — read before anything else

- You may create and edit files **only in `seed/` and `tests/`**.
- Everything else is read-only. Import the code you test; never change it to make a test pass.
- **No front end.** No React components, pages, `.tsx` or `.css`.
- Build only the tasks below. Never edit `src/types/index.ts` or `package.json`.
- Every JSON file in `seed/` must match `src/types/index.ts` exactly.
- When a test fails because the *code* is wrong: keep the test, mark it `it.fails(...)` with a
  comment naming the GitHub issue, and open that issue for the owner.

## Step 0 — the human does this once

1. After Shahadan's starter repo is up: `git pull origin main`, then `git checkout -b william/seed`.
2. **Codex** reads `AGENTS.md` automatically, and these written rules are your lock. If you use Claude
   Code instead, create `.claude/settings.local.json` in the repo root (git-ignored):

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
      "Edit(/src/logic/**)",
      "Edit(/api/ai/**)",
      "Edit(/src/playbooks/**)",
      "Edit(/api/integrations/**)",
      "Edit(/README.md)",
      "Edit(/LICENSE)",
      "Edit(/docs/**)"
    ]
  }
}
```

## Why this matters

The PRD's promise is guarantees chatbots can't give: the plan **never** overlaps a shift, **never**
uses protected time, and **never** silently drops work. Your data makes the demo convincing, and your
tests prove the guarantees. Both go on the slides.

## Term dates (Fall 2026, UCalgary)

`semesterStart: "2026-08-31"` (classes start Tue Sep 1). Term break Nov 8–14 → `breakWeeks: ["2026-11-09"]`.
`semesterEnd`: the last day of the Fall 2026 exam period. The human checks
https://calendar.ucalgary.ca/acadsched and gives you the date; don't guess. Week 9 starts **2026-10-26**.
Calgary is UTC−6 until Nov 1, 2026 and UTC−7 after (6 pm Oct 21 = `2026-10-22T00:00:00Z`;
6 pm Nov 20 = `2026-11-21T01:00:00Z`).

---

## Phase 1 (Mon – Wed Nov 25): data + core tests

**Task 1 — real syllabi + labels.** `seed/syllabi/`: 10–20 real course outlines (PDF) that the human
collects, with any names, emails and IDs removed. `seed/syllabi/labels.json` holds the hand-checked
truth per file: `[{ "file", "deliverables": [{ "title", "type", "due", "weight_pct" }] }]` (TBA →
`"due": null`). The human checks every row against the PDF.

**Task 2 — demo students** (each a complete `PlannerInput`, with every array present):
- `seed/reference.json`: the PRD reference student. 5 × 3-credit normal-difficulty courses, B target,
  each with a 30% midterm, 40% final, 15% case report and 15% participation. Sleep 23–07, 13 h of
  classes, 15 h of shifts, 6 h protected, commute 5, living 21, social 7, slack 0.10, and a career goal
  of "10 applications by Nov 30".
- `seed/priya.json`: 3rd-year Finance, about 15 h/week at a café (pattern + confirmed weeks 1–8),
  Sunday family time protected, goals of 10 applications (priority 1) and 3.7+ GPA (priority 2).
  **Week 9: 3 midterms + a case report + 3 application deadlines.** Also one TBA final, 2 items due the
  same day (⚡), a group project at 50%, a few grades entered, applications at different pipeline
  stages, 3 past check-ins and 1 weekly review.
- `seed/sam.json`: 4th-year international student, `intlWorkCap: true`, two off-campus jobs of about
  22 h/week, and the week of Oct 19 confirmed at **26 h** (cap warning). Also an on-call shift and a biweekly lab.
- `seed/cohort.json`: 12 fake students' on-track flags and red weeks, for the career-centre demo.
- `seed/README.md`: what *should* happen for each file. Priya: week 9 red, ⚡ on <date>, average load
  0.55–0.80. Sam: the Oct 19 week over the cap. Reference: average 0.55–0.80 with 1–4 red weeks.
- `seed/__tests__/validate.test.ts`: import each JSON as `PlannerInput` (a wrong shape fails typecheck);
  check unique ids, a Monday `semesterStart`, and due dates inside the term.

**Task 3 — scheduler property tests.** `tests/schedule.property.test.ts`, using `fast-check` with
≥ 100 random valid inputs (1–6 courses, 0–3 jobs, 0–3 protected blocks, random deadlines), for
**both** `buildScheduleSimple` and `buildSchedule`:
(1) no overlap with sleep, classes, shifts, protected time, events or other blocks; (2) protected time
never used; (3) same input → deep-equal output; (4) placed + unplaced hours = total task hours;
(5) every block ends by its due time; (6) the daily cap holds; (7) blocks sit inside preferred study
hours; (8) full scheduler only: a 15-min break after every 2 consecutive chunks.

**Task 4 — calibration.** `tests/calibration.test.ts`: the capacity example = **40.5**; reference
average 0.55–0.80 with 1–4 red weeks; Priya week 9 red with the ⚡ flag; Sam's Oct 19 week
`overWorkCap` (and never in a break week).

## Phase 2 (Wed – Thu Nov 26)

**Task 5 — rebalance + check-in.** `tests/rebalance.test.ts`: an event over a block puts it in
`moved`; `protectedTouched` is false; blocks more than 21 days out don't change; done and pinned
blocks never move. A check-in with `not_done` and `partly` creates carry-over hours that are never
dropped. Undo data is complete (the old schedule is deep-equal to the original).

**Task 6 — playbooks + notifications.** `tests/playbooks.test.ts`: every `validateInput` row;
`toICS` (CRLF, unique UIDs, folding); `planNotifications` (crunch only when newly red and ≥ 14 days
out; max 1 crunch per week; ≤ 1 email per day; idempotent with `sentKeys`; respects preferences).

**Task 7 — rosters for the vision eval.** `seed/rosters/`: 15 roster images **made up by the team**
(printed grids, screenshots of scheduling apps, photos with glare, fake coworker names only) +
`seed/rosters/labels.json`. Aniruddha's eval uses these (PRD target ≥ 85%).

## Phase 3 (Thu – Sat Nov 28)

**Task 8 — v1.1 logic tests.** `updatePace` (formula, clamps, no change when actual = planned);
`whatIf` (no mutation, < 500 ms); `gradeStatus` (10 hand-calculated cases, the PRD acceptance);
`moveStage` / `followUpsDue`.

**Task 9 — API contract tests** with mocked Gemini, Stripe, Resend and Google: each endpoint rejects
bad input with 400, wrong methods with 405 and missing auth with 401; `explainTemplate` never
mentions grades or offers; Stripe refuses `sk_live`; cohort stats hide numbers under 10 members;
buddy view exposes only name, week and %; the nightly job is idempotent.

## Phase 4 (Sat – Sun Nov 29)

**Task 10 — manual QA on preview links.** `tests/CHECKLIST.md`, one row per feature, pass or fail per PR:

- [ ] 375 px and desktop · every status has text + colour · keyboard only · Lighthouse Accessibility and PWA ≥ 90
- [ ] Onboarding → plan in < 10 min (time a classmate who's never seen it) · "Try the demo" loads in < 3 s
- [ ] Syllabus → confirm table · roster photo → own shifts only · posting paste and URL
- [ ] Red week + ⚡ + See fixes · add event → diff → streamed explanation → Undo exact
- [ ] Check-in carry-over · weekly review changes estimates · What-if saves nothing
- [ ] Pipeline drag + follow-up draft · grades "needed %" · manager draft · mock interview scores
- [ ] .ics feed imports into Google and Apple Calendar · Google sync · Stripe test checkout
- [ ] Emails: crunch, deadline, review, unsubscribe · buddy link · cohort < 10 hidden, ≥ 10 shown
- [ ] D2L import · MCP connector read-only · export and delete data · no console errors

Log every failure as a GitHub issue (steps, expected vs actual, screenshot, owner tagged).

## After each task

`npm test` passes (except `it.fails` tracked by issues) → commit → push → the human opens a PR and
posts "PR ready". Send Bryan the final numbers: randomized schedules tested, invariants that hold,
and checklist pass rate.

## Merge and review

Shahadan merges daily. Run the full suite on `release/freeze` before the final ultrareview.
**Freeze: Sun Nov 29, 6 pm.**
