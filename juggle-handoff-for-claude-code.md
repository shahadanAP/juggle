# Handoff context for Claude Code: Abdul's part of Juggle

I am Abdul Majid Parappathiyil (Majid), GitHub Majid04dev, a 4th-year Computer Science student at the University of Calgary. I'm in ENTI 333 Group 11 (Dr. Keyhani, Haskayne), building **Juggle** with five teammates.

This file is background only. The authoritative instructions are `PROJECT.md` and `docs/tasks/abdul.md` in the repo. If anything here disagrees with them, they win.

## What Juggle is
A web app (PWA) for university students who work part-time while applying for internships. It turns syllabi, work shifts and job postings into one semester plan.
- **Crunch Radar:** forecasts overloaded weeks at least 14 days ahead, using known deadlines and the student's usual shift pattern (marked "est." until the real roster is in), and suggests starting earlier.
- **Auto-Rebalance:** replans the next 3 weeks when something changes, shows exactly what moved, explains it in 1 to 3 plain sentences, and lets the student accept, edit or undo.
- **Design principle:** the AI (Gemini) reads messy documents and writes explanations. Plain, tested TypeScript does all scheduling and workload maths, so plans are reliable, testable and cheap to run.
- **Idea origin:** it was my Lab 4 PRD idea (graded 5/5). Shahadan announced it as the group's pick on Nov 22, 2026.
- **Business model:** free plan, Pro at CA$39/yr or CA$5.99/mo, and a career-centre licence (about CA$8 per student per year). The pilot is free: "Upgrade" only records intent, and Stripe runs in test mode only.
- **Stack:** React 18, TypeScript, Vite, Tailwind, luxon (time zones), zod (validation), Vitest and fast-check (tests), Supabase, Vercel, Gemini via @google/genai, Resend, Stripe (test), Google Calendar API, @modelcontextprotocol/sdk.
- **Live app:** https://juggle-delta.vercel.app/ and **repo (private):** github.com/shahadanAP/juggle
- **Full spec:** `docs/PRD.md` (requirement IDs FR-xx are used in the task files).

## Product requirements (apply to everyone's work)
- Setup under 10 minutes, plus a "Try the demo" with no account needed.
- Calm and honest: no guilt, no streaks, every change explained and undoable, at most 1 email a day.
- Never silently wrong: AI-read data is confirmed by the student before saving. The scheduler never overlaps a shift or class and never uses sleep or protected time. It never drops hours silently: it reports "unplaced hours" with ranked options instead.
- Mobile-first, accessible (colour is never the only signal), fast, with empty, loading and error states everywhere.
- Private: only demo data goes through the free Gemini key.
- Times are stored as UTC ISO strings and shown in the user's zone (default America/Edmonton). Daylight saving ended Sun Nov 1, 2026.
- Data is one `UserState` JSON per user. `src/types/index.ts` defines every shape (PlannerInput, WeekLoad, ScheduleResult, RebalanceDiff, ExtractedSyllabus and so on). Everyone codes against it, and only Shahadan changes it.

Key terms:
- Capacity = 168 h minus sleep, classes, shifts, protected time, commute, living time and social reserve, minus a 10% margin.
- Protected block = personal time the scheduler never moves (e.g. Sunday family time).
- Projected shift = an estimate from the usual week, shown "est." until the real roster is confirmed.
- Unplaced hours = work that can't fit, always reported with ranked options.
- Carry-over = unfinished check-in work, automatically replanned.
- Pace = a learned multiplier (0.6 to 1.8) that adjusts estimates from weekly reviews.

## Team and ownership
| Person | Part | Folder |
|---|---|---|
| Shahadan Akkaparamban (lead) | Setup, entire front end, integration, merging; reviews and merges PRs each evening; also owns src/types, supabase/, .github/, package.json, AGENTS.md, CLAUDE.md | everything outside the folders below |
| **Abdul Majid Parappathiyil (me)** | **Pure TypeScript logic engine: workload model, Crunch Radar, simple and full schedulers, rebalance, fixes, pace, what-if** | **src/logic/** |
| Aniruddha Khan (Ani) | AI endpoints: syllabus extraction, roster, postings, explanations, drafts, mock interviews | api/ai/ |
| Prajnya Moola | Playbooks, input checks, notification rules, grades, pipeline, recruiting packs, ICS, retrospective | src/playbooks/ |
| Tristan McKenzie | Integrations: email, nightly cron, Google Calendar, Stripe test, career centre, buddy, D2L fetch, MCP connector | api/integrations/ |
| William Erickson | Demo data, real test syllabi and rosters, all tests, QA | seed/, tests/ |
| Bryan Phan | README, LICENSE, docs, privacy page, prompt log | README.md, LICENSE, docs/ (not docs/tasks/) |

## My work (src/logic/ only)
Contract, exported from `src/logic/index.ts`:
```ts
weeklyCapacity(input: PlannerInput, weekStart: ISODate): number
computeWeeklyLoad(input: PlannerInput): WeekLoad[]
buildScheduleSimple(input, { from, locked }): ScheduleResult   // Phase 1
buildSchedule(input, { from, locked }): ScheduleResult         // Phase 2 (full)
rebalance(input, current, change, now): { input, result }
suggestFixes(input, weeks): FixSuggestion[]
updatePace(input, review, schedule): PlannerInput
whatIf(input, ...)
```
All maths follows PRD Appendices A, B and F.

Phase ownership in PROJECT.md:
- **Phase 1:** workload model and Crunch Radar, same-day flags and the 24 h warning (Prajnya helps with the warnings), simple scheduler (B.1), Auto-Rebalance with diff and undo.
- **Phase 2:** full least-slack scheduler (30-minute grid, breaks, unplaced options), daily check-in and carry-over, See fixes.

Scope rules (from abdul.md):
- Create and edit files only in `src/logic/`. Tests go in `src/logic/__tests__/`. Everything else is read-only.
- No front end: no React component, page, .tsx or .css file. Shahadan builds all UI and calls my functions.
- Pure functions only: no React, Supabase, fetch, `Date.now()` or `Math.random()`. The same input must give exactly the same output.
- Allowed imports: luxon, zod, ../types.
- Never edit `src/types/index.ts` or `package.json`. If a type needs to change, stop and write a "Request for Shahadan" note in the summary.
- Don't build anything that isn't a task in abdul.md.
- Work in plan mode: show a plan, wait for approval, build one task at a time, run the tests, then commit. Build tasks in order. Don't start a phase until the previous phase's pull request is merged.
- William writes property tests against my code, so determinism and correctness matter.

## Workflow rules (from Shahadan's setup post)
- Node 22+ and git. `git clone https://github.com/shahadanAP/juggle.git`, `cd juggle`, `npm install`.
- Branch: `abdul/load-model` (my branch name from abdul.md). Never work on main. Frequent small commits.
- Copy `docs/claude-settings/abdul.settings.local.json` to `.claude/settings.local.json` so Claude Code can't edit outside my folder.
- Done means `npm run typecheck` and `npm test` both pass. Then `git push -u origin abdul/load-model`, open a pull request, and post "PR ready: <title>" in the Discord channel. Shahadan reviews and merges every evening.
- Never push to main. Never commit or post API keys. Ask Shahadan before adding an npm package.
- Start prompt: `Read @PROJECT.md and @docs/tasks/abdul.md. Tell me my tasks phase by phase, then start the first one in plan mode.`

## Timeline (today is Wed Nov 25, 2026)
- Phase 1: Mon to Wed Nov 25 (core demo path works end to end)
- Phase 2: Wed to Thu Nov 26 (rest of the MVP)
- Phase 3: Thu to Sat Nov 28 (version 1.1 features)
- Phase 4: Sat to Sun Nov 29 noon (later features)
- **Code freeze: Sun Nov 29, 6 pm** (bug fixes only, final ultrareview, demo video Sunday night)
- Present Dec 1 or Dec 3. Everything submitted on D2L by Thu Dec 3, 11:59 pm.

## Also asked of me
Interview 2 friends with `Juggle_Interview_Questions.pdf`, record their answers (and my own), and send them to Shahadan. They go into the presentation.

## What this file does not cover
It was built from the Discord channel and PROJECT.md (a few sections of PROJECT.md were cut off when read). The exact task list and details of `abdul.md` come from the repo itself.
