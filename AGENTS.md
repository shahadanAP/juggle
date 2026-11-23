# Juggle — rules for every AI coding agent

Juggle is a **web app** (works in any browser, installable on a phone's home screen) for
university students who work part-time while applying for internships. It turns syllabi, shifts
and job postings into one semester plan, warns about overloaded "crunch" weeks at least 14 days
ahead (Crunch Radar), and rebalances the plan when something changes (Auto-Rebalance), explaining
each change in plain English. ENTI 333 final project, Group 11. Big picture: `PROJECT.md`. Full spec: `docs/PRD.md`.

## The one rule that matters most

**Seven people build this at the same time, each with their own AI agent. You work on ONE
person's part only.** That person's task file is `docs/tasks/<name>.md`. You may only create or
edit files in that person's folders (table below).

- If your task seems to need a change outside your folders: **stop, don't make it**, and tell
  the human exactly what you need so they can ask the owner in the group chat.
- Don't build anything that isn't in your task file. The only exception is **test-only code**
  (tests, mocks, fake data, a preview page) kept inside your own folder, in a folder named
  `__tests__`, `__preview__` or `_eval`, and never imported by the real app.

| Owner | Folders / files they own (only they edit these) |
| --- | --- |
| Shahadan Akkaparamban | **All front end**: `src/pages/`, `src/components/`, `src/lib/`, `src/App.tsx`, `src/main.tsx`, `src/index.css`, `index.html`, `public/`. Plus `src/types/`, `supabase/`, `package.json`, `package-lock.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json`, `vercel.json`, `.env.example`, `.gitignore`, `.github/`, `PROJECT.md`, `AGENTS.md`, `CLAUDE.md` |
| Abdul Majid Parappathiyil | `src/logic/` |
| Aniruddha Khan | `api/ai/` |
| Prajnya Moola | `src/playbooks/` (plain TypeScript, no UI) |
| Tristan McKenzie | `api/integrations/` |
| William Erickson | `tests/`, `seed/` |
| Bryan Phan | `README.md`, `LICENSE`, `docs/` (except `docs/tasks/`, which nobody edits) |

## Front end belongs to Shahadan only

Every screen, React component, page, style and piece of UI text is built by Shahadan. If you are
not working from Shahadan's task file, **do not create or edit any `.tsx`, `.css` or UI file.**
Your job is to deliver the functions, endpoints, data, tests or docs that his front end uses.

## Shared contracts

`src/types/index.ts` holds every shared data type. **Code against it exactly** so the parts fit
together. Never change it yourself; only Shahadan does, after the group agrees.

## Stack

- React 18 + TypeScript + Vite + Tailwind CSS, mobile-first, installable PWA
- Vercel hosts the app; serverless functions live in `api/ai/` (AI features) and
  `api/integrations/` (email, cron, calendar, payments, sharing). Files or folders starting with
  `_` inside `api/` are helpers or tests, not endpoints.
- Supabase: Postgres + email login. The front end talks to it directly; row-level security on.
- Gemini API via `@google/genai`, called **only** from `api/ai/`. The key never reaches the browser.
- Server-only keys (`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `STRIPE_SECRET_KEY`, Google
  OAuth secret, `CRON_SECRET`) live only in `api/` code and Vercel settings.
- Email: Resend. Payments: Stripe **test mode only**. Calendar: iCalendar feeds + Google Calendar API.
- `luxon` for dates and time zones, `zod` for validating data
- Vitest + fast-check for tests, `@testing-library/react` for component tests
- Times are stored as UTC ISO strings and shown in the user's zone (default `America/Edmonton`)

Need a new npm package? Don't install it. Ask Shahadan; he owns `package.json`.

## Commands

- `npm install` — install
- `npm run dev` — run the front end (Vite)
- `vercel dev` — run the front end plus the `api/` functions
- `npm test` — run every test (Vitest)
- `npm run typecheck` — TypeScript check (`tsc --noEmit`)

## Build order (everyone)

We build the **whole PRD**, in phases. Start a phase only after your previous phase's pull
request is merged, so the core demo always works first.

| Phase | When | What |
| --- | --- | --- |
| 1. Core demo path | Mon Nov 23 – Wed Nov 25 | Syllabus → Crunch Radar → rebalance with AI explanation → undo |
| 2. Rest of the MVP (P0) | Wed Nov 25 – Thu Nov 26 | Full scheduler, roster photos, postings, daily check-in, emails, calendar feed |
| 3. Version 1.1 (P1) | Thu Nov 26 – Sat Nov 28 | Weekly review + learned pace, What-if, pipeline board, grade tracker, manager drafts, mock interviews, Google Calendar sync, Google sign-in, Stripe test mode |
| 4. Later features (P2) | Sat Nov 28 – Sun Nov 29 noon | Career-centre dashboard, recruiting packs, retrospective, buddy, D2L calendar import, AI-assistant connector |
| Freeze | **Sun Nov 29, 6 pm** | Bug fixes only. Video Sun night, rehearsal Mon. |

## How we work

1. Branch per task: `git checkout -b <name>/<feature>`, e.g. `abdul/scheduler`.
2. `git pull origin main` before you start each day.
3. Small commits, clear messages. `npm test` and `npm run typecheck` pass before every push.
4. Open a pull request to `main`. Never push to `main` directly.
5. Secrets go in `.env` (git-ignored) and in Vercel's settings. Never commit them.
6. **AI reads and explains; code decides.** The LLM never places study blocks or does the
   workload math. That is plain, tested TypeScript in `src/logic/`.
7. Only demo data goes through the free Gemini key, never real student data.
8. Product quality bar: mobile-first (375 px wide), colour is never the only signal (always a
   text label too), calm and non-judgemental wording (no guilt, no streaks), every change
   explained and undoable, no screen ever just blank or stuck (empty, loading and error states).
9. **Usage limits.** Claude Pro shares one usage pool between chat and Claude Code, with a 5-hour
   and a weekly cap. To make it last: one task per session, plan mode first, `/clear` between
   tasks, and check `/usage`. If you hit the cap, tell the group chat. Don't switch to pasting
   code from a chat window.
10. **CI must be green.** Every pull request runs `typecheck` + `test` on GitHub Actions. Red PRs
    don't get merged.
