# Juggle: project brief for every AI agent (ENTI 333 Group 11)

> **To the AI agent reading this:** this is the big picture of the whole project. Your human also gives
> you a second file, `docs/tasks/<their-name>.md`, which is **your** job. Read this file first to
> understand how everything fits, then follow the task file. If the two ever disagree, the task file
> wins for what *you* build. Never build another person's part, even though it's described here.
> When asked "what are my tasks?", answer from the task file, phase by phase, using this brief for context.

## 1. What Juggle is

A **web app** (any browser, installable on a phone's home screen) for university students who
**work part-time while applying for internships**. It turns syllabi, work shifts and job postings into
one semester plan, then:

1. **Crunch Radar** forecasts overloaded weeks **at least 14 days ahead**, using known deadlines and the
   student's usual shift pattern (marked "est." until the real roster arrives), and suggests starting earlier.
2. **Auto-Rebalance** replans the next 3 weeks whenever something changes, shows exactly what moved,
   and explains it in 1–3 plain sentences. The student can accept, edit or undo.

**Design principle: the AI reads and explains; code decides.** An LLM (Gemini) reads messy documents
and writes explanations. Plain, tested TypeScript does all scheduling and workload maths, so plans are
reliable, testable and cheap to run.

## 2. Who it's for and why

- **Problem:** 63% of 2024 Canadian graduating students worked during their studies, averaging 19.5 h a
  week, and 41% of those said work hurts their grades (CUSC 2024). Deadlines live in syllabus PDFs,
  shifts in a roster that changes weekly, and applications in a spreadsheet. Nothing connects them, so
  collision weeks are discovered too late.
- **Beachhead:** about 570 Haskayne students (years 2–4) who work and recruit in the fall. Computer Science next.
- **Personas:** *Priya*: 3rd-year Finance, ~15 h/week café shifts, wants a summer analyst internship
  and a 3.7+ GPA. *Sam*: 4th-year international student near the **24 h/week off-campus work limit**
  during classes (IRCC), where an extra shift is both an academic and a study-permit risk.
  *Dana*: a career advisor (the buyer) who wants anonymized "on-track" data.
- **Business model:** free plan, Pro at CA$39/yr or CA$5.99/mo, and a career-centre licence
  (about CA$8 per student per year). The pilot is free: "Upgrade" records intent, and Stripe runs in **test mode only**.
- **Full spec:** `docs/PRD.md` (requirement IDs FR-xx are used throughout the task files).

## 3. Product quality bar (applies to everyone's work)

Students drop planners that are fiddly to set up, crash, lose data or nag them. So:
- Setup under 10 minutes, plus **"Try the demo"** (Priya's semester, no account needed).
- Calm and honest: no guilt, no streaks, every change explained and undoable, at most 1 email a day.
- Never silently wrong: AI-read data is **confirmed by the student before saving**; the scheduler
  **never** overlaps a shift or class, **never** uses sleep or protected time, and **never** drops hours
  silently (it reports "unplaced hours" with ranked options instead).
- Mobile-first, accessible (colour is never the only signal), fast, with empty, loading and error states everywhere.
- Private: minimum data, no selling, one-click export and delete, career-centre data opt-in and only
  shown for groups of 10+. Only demo data goes through the free Gemini key.

## 4. Features (the whole PRD) and who builds what

Front end for **every** feature = Shahadan. Logic, endpoints, data and tests = the owners below.

| Phase | Feature (PRD id) | Logic / backend owner |
| --- | --- | --- |
| 1 | Sign-in (FR-01), goals (FR-02), playbooks + input checks (FR-03) | Prajnya |
| 1 | Syllabus upload → AI extraction → confirm table (FR-04) | Aniruddha |
| 1 | Workload model + Crunch Radar, ⚡ same-day flags, 24 h warning (FR-05) | Abdul (+ Prajnya for warnings) |
| 1 | Simple scheduler (B.1) + Auto-Rebalance with diff and undo (FR-06/07) | Abdul |
| 1 | AI explanation, streamed, with an 8 s template fallback (FR-07) | Aniruddha |
| 2 | Full least-slack scheduler (30-min grid, breaks, unplaced options) (FR-06) | Abdul |
| 2 | Roster photo reading (own row only), posting paste + URL (FR-04) | Aniruddha |
| 2 | Daily check-in + carry-over (FR-24), See fixes (FR-05) | Abdul |
| 2 | Email notification rules (FR-08) | Prajnya (rules) + Tristan (nightly job, sending) |
| 2 | `.ics` calendar feed (FR-06) | Prajnya (`toICS`) + Tristan (feed endpoint) |
| 3 | Weekly review + learned pace (FR-10), What-if (FR-11) | Abdul |
| 3 | Pipeline board (FR-12), grade tracker (FR-13) | Prajnya |
| 3 | Follow-up + manager message drafts (FR-12/15), mock interviews (FR-09) | Aniruddha |
| 3 | Google Calendar sync (FR-14), Stripe test mode (FR-23) | Tristan |
| 3 | Google sign-in with Juggle branding (FR-22) | Shahadan |
| 4 | Career-centre dashboard (FR-16) | Prajnya (`cohortStats`) + Tristan (endpoints) |
| 4 | Recruiting packs (FR-17), retrospective (FR-18), D2L calendar import parsing (FR-20) | Prajnya |
| 4 | Accountability buddy (FR-19), D2L import fetch, AI-assistant connector (MCP, read-only) (FR-21) | Tristan |
| all | Demo data, real test syllabi and rosters, all tests, QA | William |
| all | README, docs, privacy page, prompt log | Bryan |

## 5. Architecture

```
Browser (React PWA, Shahadan)
  ├─ src/logic      (Abdul)    pure TS: load model, schedulers, rebalance, pace, what-if — runs in the browser
  ├─ src/playbooks  (Prajnya)  pure TS: templates, checks, email rules, grades, pipeline, packs, ICS
  ├─ Supabase (Postgres + auth, row-level security)   ← saves UserState per user
  └─ Vercel serverless functions
       ├─ api/ai/            (Aniruddha)  Gemini: syllabus, roster, posting, explain, draft, interview
       └─ api/integrations/  (Tristan)    Resend email, nightly cron, .ics feed, Stripe test,
                                          Google Calendar, cohorts, buddy, D2L fetch, MCP connector
```

- **Stack:** React 18 + TypeScript + Vite + Tailwind, `luxon` (time zones), `zod` (validation), Vitest +
  fast-check (tests), Supabase, Vercel (Hobby, daily cron), Gemini via `@google/genai`, Resend, Stripe
  (test), Google Calendar API, `@modelcontextprotocol/sdk`.
- **Times:** stored as UTC ISO strings, shown in the user's zone (default `America/Edmonton`).
  Daylight saving ends Sun Nov 1, 2026.
- **Data:** one `UserState` JSON per user (`user_state` table) plus tables for events, usage counters,
  access tokens, Google tokens, subscriptions, notification log and cohorts (defined in `supabase/schema.sql`).
- **Shared contract:** `src/types/index.ts` defines every data shape (PlannerInput, WeekLoad,
  ScheduleResult, RebalanceDiff, ExtractedSyllabus…). Everyone codes against it; only Shahadan changes it.

## 6. Folders and owners (edit only your own)

| Owner | Owns |
| --- | --- |
| Shahadan Akkaparamban | all front end (`src/pages`, `src/components`, `src/lib`, `src/App.tsx`, styles, `public/`) + setup files, `src/types/`, `supabase/`, `.github/`, `package.json`, `vercel.json`, `PROJECT.md`, `AGENTS.md`, `CLAUDE.md` |
| Abdul Majid Parappathiyil | `src/logic/` |
| Aniruddha Khan | `api/ai/` |
| Prajnya Moola | `src/playbooks/` |
| Tristan McKenzie | `api/integrations/` |
| William Erickson | `seed/`, `tests/` |
| Bryan Phan | `README.md`, `LICENSE`, `docs/` (not `docs/tasks/`) |

Each person's `.claude/settings.local.json` blocks edits outside their folders. Full rules: `AGENTS.md`.

## 7. Timeline (today is the week of Nov 23, 2026)

| Phase | When | Goal |
| --- | --- | --- |
| Setup | Mon Nov 23, morning | Shahadan's starter repo is live; everyone pulls it |
| 1 | Mon – Wed Nov 25 | Core demo path works end to end |
| 2 | Wed – Thu Nov 26 | Rest of the MVP |
| 3 | Thu – Sat Nov 28 | Version 1.1 features |
| 4 | Sat – Sun Nov 29 noon | Later features |
| Freeze | **Sun Nov 29, 6 pm** | Bug fixes only; final ultrareview; demo video Sun night |
| Present | Dec 1 or Dec 3 | Live demo; everything submitted on D2L by **Thu Dec 3, 11:59 pm** |

Start a phase only after your previous phase's pull request is merged.

## 8. How we work

1. Branch per task (`<name>/<feature>`), pull `main` daily, and open a **pull request**. Never push to `main`.
2. CI (typecheck + tests) must be green. Shahadan reviews (`/code-review`) and merges every evening.
3. Need something from another folder, a new package, table or env var? Stop and ask the owner in the group chat.
4. Keys only in `.env` and Vercel settings, never in Git.
5. Claude Pro limits: one task per session, plan mode first, `/clear` between tasks, check `/usage`.
6. After each task, send Bryan your best prompt plus a screenshot. The blog must show how AI built the app.

## 9. What the course grades (why this matters)

ENTI 333 final project, 40% of the course: **presentation 20%** (a live demo; what, why, how we
built it, how it works), **blog post + 3-minute video 15%** (LinkedIn article with prompt screenshots,
lots of UI screenshots, lessons learned), **GitHub repo + docs 5%** (public, MIT license, clear README).
The app must be built mainly with AI coding tools (Claude Code, Codex). Code copied out of a chat
window doesn't count, and AI-sounding text that hasn't been revised is penalized.

## 10. Glossary

- **Load** = hours of work needed ÷ free hours that week. Green ≤ 0.85, amber ≤ 1.0, red > 1.0 (a crunch week).
- **Capacity** = 168 h minus sleep, classes, shifts, protected time, commute, living time and social reserve, minus a 10% margin.
- **Protected block** = personal time the scheduler never moves (e.g. Sunday family time).
- **Projected shift** = an estimate from the usual week, shown "est." until the real roster is confirmed.
- **Unplaced hours** = work that can't fit. Always reported with ranked options, never hidden.
- **Carry-over** = unfinished check-in work automatically replanned.
- **Pace** = a learned multiplier (0.6–1.8) that adjusts estimates from weekly reviews.
