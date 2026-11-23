# Juggle — Shahadan Akkaparamban's build plan (lead: setup, entire front end, integration, merging)

**Owner:** Shahadan Akkaparamban · ENTI 333 Group 11 · Juggle

> **To Claude Code:** this file is your instructions for the whole session. Read `PROJECT.md`
> first (the whole project), then this file fully, then `AGENTS.md` and `src/types/index.ts`. You are building **only Shahadan's part**: project setup,
> **the entire front end** (every screen, component and style), saving data, and merging everyone's
> work. Nobody else writes UI: teammates deliver logic, endpoints, data, tests and docs, and you
> build the interface on top. Work in plan mode: plan → approval → one task at a time → tests → commit.

## Scope lock — read before anything else

- You own: `src/pages/`, `src/components/`, `src/lib/`, `src/types/`, `src/App.tsx`, `src/main.tsx`,
  `src/index.css`, `index.html`, `public/`, `supabase/`, `package.json`, `package-lock.json`,
  `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json`, `vercel.json`, `.env.example`, `.gitignore`,
  `.github/`, `AGENTS.md`, `CLAUDE.md`.
- **Task 0 exception only:** create placeholder files in teammates' folders so the project compiles.
  After that, never edit `src/logic/`, `src/playbooks/`, `api/`, `seed/`, `tests/`, `docs/` or `README.md`.
  You import their code; you don't change it. If it's broken, ask the owner or open an issue.
- `src/types/index.ts` is the shared contract. Change it only after the group agrees, and post every change.
- Build only what's below. Mocks go in `src/lib/__preview__/` and are never used in production.

## Step 0 — lock your agent

**Do Task 0 first.** Then create `.claude/settings.local.json` in the repo root (git-ignored):

```json
{
  "permissions": {
    "deny": [
      "Edit(/src/logic/**)",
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

When merging, resolve conflicts in a teammate's folder with the owner's version.

## The product bar (one of the best apps for university students)

Students drop planners that are fiddly to set up, crash, lose data or nag them. Recent MyStudyLife
reviews complain about crashes, data loss and a confusing interface. So every screen must be:

- **Fast to start:** setup under 10 minutes, plus "Try the demo" (Priya's semester instantly, no account).
- **Calm and honest:** no guilt, no streaks. Every change is shown with a diff and is undoable.
  Colour always comes with a word (OK / Tight / Overloaded) and an icon.
- **Mobile-first** (375 px), accessible (labels, keyboard, 44 px touch targets, contrast), installable PWA.
- **Never blank or stuck:** every view has empty, loading and error states. AI is never on the critical
  path, and a template message appears if it's slow.
- **Private by default:** confirm before saving any AI-read data; export and delete in one click.

## Task 0 — starter repo (Mon Nov 23, morning). Everyone waits on this.

1. `npm create vite@latest juggle -- --template react-ts`, then add Tailwind CSS.
2. Install: `@supabase/supabase-js luxon zod react-router-dom @google/genai resend stripe googleapis
   @modelcontextprotocol/sdk`; dev: `vitest jsdom @testing-library/react @testing-library/jest-dom
   fast-check @types/luxon vite-plugin-pwa @vercel/node typescript tsx`.
3. Scripts: `dev`, `build`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`). `tsconfig`:
   `resolveJsonModule: true`, include `src`, `api`, `seed`, `tests`.
4. `vitest.config.ts`: include `src/**/__tests__/**/*.test.{ts,tsx}`, `tests/**/*.test.{ts,tsx}`,
   `seed/**/*.test.ts`, `api/**/__tests__/**/*.test.ts`; environment `jsdom`.
5. Copy from the kit: `PROJECT.md`, `AGENTS.md`, `CLAUDE.md`, `src/types/index.ts`, all of `docs/tasks/`.
6. Placeholders: `src/logic/index.ts` and `src/playbooks/index.ts` exporting every function in Abdul's
   and Prajnya's contracts (each throws `not implemented`); `.gitkeep` in `api/ai/`,
   `api/integrations/`, `seed/`, `tests/`, `docs/`; a one-line `README.md`.
7. `.gitignore`: `node_modules`, `dist`, `.env`, `.env.local`, `.vercel`, `.claude/settings.local.json`.
   `.env.example`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `RESEND_API_KEY`, `EMAIL_FROM`,
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_YEARLY`, `STRIPE_PRICE_MONTHLY`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`, `APP_URL`, `PILOT_UNLOCK=true`.
8. `vercel.json`: a nightly cron calling `/api/integrations/nightly` (Hobby allows daily crons; pick
   about 09:00 UTC = 2 am Calgary).
9. Supabase: create the project and save + run `supabase/schema.sql`. **Row-level security on every
   table**, with policies so users only see their own rows (server code uses the service-role key):
   - `user_state(user_id pk → auth.users, state jsonb, updated_at)`
   - `events(id, user_id, name, props jsonb, created_at)` (analytics, PRD Appendix L)
   - `usage_counters(user_id, period text, kind text, count int, pk(user_id, period, kind))`
   - `access_tokens(token pk, user_id, kind 'ics'|'buddy'|'mcp', display_name, created_at, revoked bool)`
   - `google_tokens(user_id pk, refresh_token text, calendar_id text)` (no client access at all)
   - `subscriptions(user_id pk, tier, stripe_customer_id, status, updated_at)`
   - `notification_log(user_id, key text, sent_at, pk(user_id, key))`
   - `cohorts(id, name, join_code unique, owner_id)` and `cohort_members(cohort_id, user_id, opted_in bool, pk)`
   - Auth: enable email (magic link) **and Google** sign-in (FR-22 uses your own Google OAuth app, so
     the consent screen says "Juggle").
10. GitHub Actions: `.github/workflows/ci.yml` (`npm ci`, `typecheck`, `test` on every PR) and
    `.github/workflows/keep-alive.yml` (every 3 days, ping Supabase REST with the anon key from secrets,
    because free projects pause after about 7 days of low activity).
11. Vercel: import the repo, add every env var, deploy. GitHub: add all 6 teammates, protect `main`
    (PRs only, CI must pass). Post: "Starter repo is up. Pull main and start your task file."

## Phase 1 — core demo path (Mon – Wed Nov 25)

**Task 1 — data layer + sign-in.** `src/lib/supabase.ts`; `src/lib/store.ts` with `loadState`,
`saveState` (upsert), `deleteMyData`, `exportMyData` (JSON download), `track(name, props)` (never
throws); `src/lib/api.ts` (typed fetch helpers for every endpoint, sending the Supabase access token
as `Authorization: Bearer`); `src/lib/fromExtraction.ts` (`courseFromExtraction`, `shiftsFromRoster`).
Landing page with "Sign in" (email + Google) and "Try the demo" (loads `seed/priya.json` into
memory only, with a banner: "Demo data. Sign in to make your own plan.").

**Task 2 — onboarding (`/start`), 5 steps with a progress bar.**
Goals (template cards from `goalTemplates()`, 1–4, drag or arrows to rank) → Courses (upload PDF or
paste → `POST /api/ai/syllabus` → **editable confirm table**: low-confidence rows highlighted,
weights total, "Add manually", nothing saved until **Confirm & save**) → Work (typical-week grid,
several jobs, off-campus and on-call toggles) → Life (sleep, preferred study hours, protected
blocks, international 24-h toggle with "planning aid, not legal advice") → Recruiting (add
applications) → "Build my plan". Show `validateInput()` issues inline under the field they belong to.

**Task 3 — Crunch Radar (`/`, home).** A row per week: bar, %, "45 h needed / 40 h free", icon +
word, an "est." badge, ⚡ same-day flags, `topItems` under red weeks, "See fixes →" (`suggestFixes`
list with an "Apply" button that pins the moved prep). Work-cap banner from `workCapMessages()`.
Scrolls to the current week.

**Task 4 — This week (`/week`).** Day columns on desktop, a day list on phones. Blocks, classes, shifts
(dashed + "est." if projected), protected (🔒 + label). Pin a block. **Unplaced hours** card with the
ranked `options` (the shift-message option opens the manager draft, Task 9).

**Task 5 — Something came up + Rebalance card.** Add or remove an event, add a shift, confirm this
week's roster → `rebalance()` → the diff appears instantly ("MOVED … Thu → Sat 9 am", "UNCHANGED 🔒 …"),
then the explanation **streams in** from `/api/ai/explain` ("Writing explanation…"; on error, the
template text). **Accept / Edit / Undo** (Undo restores the old schedule exactly).

## Phase 2 — rest of the MVP (Wed – Thu Nov 26)

**Task 6 — roster + postings.** Roster photo: upload → a crop tool (the student crops to their own
row, done in the browser) → `POST /api/ai/roster` → a confirm table → `confirm_week_shifts`. Postings:
paste text or a URL → `POST /api/ai/posting` → confirm → added as an application.

**Task 7 — Today + daily check-in (FR-24).** A morning "Today" card; an evening 30-second check-in
(done / partly / not done per block) → `rebalance({type:'checkin'})` → "2 h carried to Thu". One
gentle reminder after 2 missed check-ins, no streaks.

**Task 8 — notifications + calendar feed settings.** Settings shows email toggles
(`profile.notifications`), the `.ics` feed link (create or regenerate via
`/api/integrations/calendar/token`, with a note that Google Calendar can take hours to refresh, so
the app is the real-time view), plus "Download .ics" via `toICS()`.

## Phase 3 — version 1.1 (Thu – Sat Nov 28)

**Task 9 — weekly review + learned pace (FR-10).** A Sunday checklist (done / partial / skipped +
actual hours) → `updatePace()` → "Next week's estimates adjusted."
**Task 10 — What-if (FR-11).** `/what-if`: pick a change (e.g. +8 h of work in week 6) → `whatIf()` →
before/after radar side by side + diff. Nothing saved unless the student taps Apply.
**Task 11 — Pipeline board (FR-12).** `/pipeline`: Researching → Applied → Interview → Offer / Rejected
columns; drag cards; `followUpsDue()` badges; a "Draft follow-up" button → `/api/ai/draft`.
**Task 12 — Grades (FR-13).** `/grades`: enter marks per deliverable → `gradeStatus()` per course
("You need 78% on the rest to hit your B target").
**Task 13 — Manager message (FR-15)** from red weeks and unplaced options → `/api/ai/draft`; editable;
copy button (never auto-sends).
**Task 14 — Mock interview (FR-09).** `/interview`: role → questions from
`/api/ai/interview/questions` → a text answer per question → `/api/ai/interview/score` → rubric
(Structure, Specificity, Relevance, Clarity, 1–5) + one rewrite; score trend over time; "Schedule
practice" adds a 20-min block.
**Task 15 — Google Calendar sync (FR-14)** in Settings: Connect → `/api/integrations/google/start`;
"Sync now" and an auto-sync after accepted rebalances.
**Task 16 — Pricing + Stripe test mode (FR-23).** `/pricing`: Free vs Pro (CA$39/yr or CA$5.99/mo) vs
career-centre licence. "Upgrade" calls `/api/integrations/upgrade-intent` (the pilot KPI) and, when
`PILOT_UNLOCK` is off, Stripe Checkout (test mode, labelled "Test payments only").

## Phase 4 — later features (Sat – Sun Nov 29 noon)

**Task 17 — career-centre dashboard (FR-16).** `/cohort/:id` for the cohort owner (advisor): members,
on-track %, cohort crunch weeks. Shows "Not enough students yet (need 10)" under 10. Students join
with a code in Settings (explicit opt-in).
**Task 18 — recruiting packs (FR-17)** in the Recruiting step and the Pipeline board (`recruitingPacks()`,
`applyPack()`), with source links shown.
**Task 19 — retrospective (FR-18)** `/retro` from `retrospective()`.
**Task 20 — buddy (FR-19).** Settings → "Share my weekly %" → link; public `/buddy/:token` page shows
only name, week and completion %.
**Task 21 — D2L calendar import (FR-20).** Paste the D2L calendar feed URL → `/api/integrations/ics-import`
→ `deliverablesFromCalendar()` → the same confirm table as syllabi.
**Task 22 — AI-assistant connector (FR-21).** Settings → "Connect your AI assistant" shows the MCP URL
plus a personal token (from Tristan's endpoint), with revoke.
**Task 23 — wellbeing + privacy.** A wellbeing modal with UCalgary wellness and crisis resources
whenever an endpoint returns `wellbeing: true`; a `/privacy` page (content from Bryan's `docs/privacy.md`).

## Task 24 — merging, reviews, release (every day)

- **Every evening:** merge PRs with green CI after running `/code-review` on each. Let Vercel deploy
  `main` and click through the demo path on your phone. Merge order: `src/logic` → `src/playbooks` →
  `api/ai` → `api/integrations` → `seed` → your front end → `tests` → docs.
- **Ultrareview** (`/code-review ultra <PR#>`): a deep multi-agent cloud review. The first few runs are
  free, then it bills extra usage. It compares a branch or PR with `main`, so run it **before** merging:
  (1) Abdul's rebalance PR, (2) your Phase 2 integration PR, (3) the final `release/freeze` PR.
- **Sun Nov 29, 6 pm: freeze.** Bug fixes only. "Try the demo" must work with no Supabase or Gemini calls.
  Final deploy, then post the URL.

## Done for the demo when

Starting from "Try the demo" or a fresh account, on a phone-sized screen with no console errors:
upload a syllabus → confirm → red week with ⚡ → See fixes → add an interview → diff + streamed
explanation → Undo → check-in carry-over → what-if → pipeline card → grade needed → mock interview score.
