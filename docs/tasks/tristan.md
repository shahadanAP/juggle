# Juggle — Tristan McKenzie's build plan (integrations: emails, calendar, payments, Google sync, sharing, career centre, AI connector)

**Owner:** Tristan McKenzie · ENTI 333 Group 11 · Juggle

> **To the AI agent reading this:** this file is your instructions for the whole session. Read
> `PROJECT.md` first (the whole project), then this file fully, then `AGENTS.md` and `src/types/index.ts`. You are building **only Tristan's part**: the
> serverless endpoints in `api/integrations/` that connect Juggle to email, calendars, payments
> and other people. Work in plan mode: plan → approval → one task at a time → tests → commit.
> Build every task in order. Don't start a phase until the previous phase's PR is merged.

## Scope lock — read before anything else

- You may create and edit files **only in `api/integrations/`** (helpers in `api/integrations/_lib/`,
  tests in `api/integrations/__tests__/`. Anything starting with `_` is not an endpoint).
- Everything else is read-only. You **import** Abdul's `src/logic` and Prajnya's `src/playbooks`
  functions; you never change them.
- **No front end.** No React, `.tsx` or `.css`. Shahadan builds every screen.
- Build only the tasks below. Never edit `src/types/index.ts`, `package.json`, `vercel.json` or
  `supabase/schema.sql`. Need a table, column, env var or cron change? Stop and write a
  "Request for Shahadan" note.
- Server keys live only in `process.env`. Never log tokens, emails or student data.

## Step 0 — the human does this once

1. After Shahadan's starter repo is up: `git pull origin main`, then `git checkout -b tristan/integrations`.
2. Accounts (all free): **Resend** (email), **Stripe** (stay in test mode), **Google Cloud** (an OAuth
   client for the Calendar API, consent screen in *Testing* mode with the 7 team emails as test users).
   Put the keys in `.env` (names in `.env.example`) and send them to Shahadan privately for Vercel.
3. Create `.claude/settings.local.json` in the repo root (git-ignored), then start Claude Code from the repo root:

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
      "Edit(/tests/**)",
      "Edit(/seed/**)",
      "Edit(/README.md)",
      "Edit(/LICENSE)",
      "Edit(/docs/**)"
    ]
  }
}
```

## Shared helpers (`api/integrations/_lib/`)

- `auth.ts`: verify `Authorization: Bearer <supabase access token>` → `userId`. Cron endpoints
  instead require `Authorization: Bearer ${CRON_SECRET}`.
- `db.ts`: a service-role Supabase client with typed helpers for `user_state`, `access_tokens`,
  `notification_log`, `subscriptions`, `google_tokens`, `cohorts`, `cohort_members`, `events`.
- `tokens.ts`: create, verify and revoke random 32-byte url-safe tokens.
- `http.ts`: method checks, JSON helpers, plain error messages.
- Style: `export default async function handler(req: VercelRequest, res: VercelResponse)`. Dynamic
  routes use file names like `calendar/[token].ts`.

---

## Phase 1 (Mon – Wed Nov 25): foundations

**Task 1 — helpers + health.** The 4 helpers above, plus `GET /api/integrations/health` (checks
the DB connection). Tests with mocked Supabase. Done when Shahadan can call `health` from the live app.

## Phase 2 (Wed – Thu Nov 26): rest of the MVP

**Task 2 — calendar feed (FR-06).** `POST /api/integrations/calendar/token` creates or regenerates
the user's `ics` token. `GET /api/integrations/calendar/[token]` loads that user's `UserState` and returns
`toICS(schedule, input)` with `Content-Type: text/calendar`. Revoked or unknown token → 404. Changes
show within 1 minute (no caching longer than 60 s).

**Task 3 — nightly job + emails (FR-08).** `GET /api/integrations/nightly` (cron, `CRON_SECRET`). For
each user with email on: `computeWeeklyLoad` → `planNotifications({ prevWeeks, weeks, today,
sentKeys, lastCheckins })` → send via Resend → write `notification_log` keys. Store the week loads
in `user_state` as `prevWeeks` for tomorrow. **Idempotent**: running twice sends nothing new.
Every email has an unsubscribe link: `GET /api/integrations/unsubscribe?token=…` turns `email` off.
Sender: `EMAIL_FROM`. Resend's test sender only reaches your own address; a verified domain
(about CA$15/yr) reaches everyone. The human decides.

## Phase 3 (Thu – Sat Nov 28): version 1.1

**Task 4 — payments in test mode (FR-23).** `POST /api/integrations/upgrade-intent` records
`upgradeIntentAt` + an `upgrade_started` event (the pilot's conversion KPI).
`POST /api/integrations/stripe/checkout` creates a Checkout session for `STRIPE_PRICE_YEARLY`
(CA$39) or `STRIPE_PRICE_MONTHLY` (CA$5.99). `POST /api/integrations/stripe/webhook` verifies the
signature (raw body) and sets `subscriptions.tier = 'pro'` on success, back to `free` on cancel.
**Test mode only.** Refuse to run if the key starts with `sk_live`.

**Task 5 — Google Calendar write-sync (FR-14).** `GET /api/integrations/google/start` → Google OAuth
(scope `calendar.events` + `calendar.app.created`, offline access). `GET /api/integrations/google/callback`
stores the refresh token in `google_tokens` and creates a "Juggle" calendar. `POST /api/integrations/google/sync`
upserts every `PlanBlock` as an event (id derived from block id), deletes removed ones, and returns
counts. Changes visible in Google Calendar in < 2 minutes. `POST /api/integrations/google/disconnect`
revokes it.

## Phase 4 (Sat – Sun Nov 29 noon): later features

**Task 6 — career-centre cohorts (FR-16).** `POST /api/integrations/cohort/create` (owner = caller,
returns a join code). `POST /api/integrations/cohort/join` (explicit opt-in). `POST /api/integrations/cohort/leave`.
`GET /api/integrations/cohort/[id]/stats` (owner only): for each opted-in member, on-track this week
(≥ 65% of last week's blocks done and no missed deadline: the PRD north star) and their red weeks →
Prajnya's `cohortStats()`. **No individual data ever leaves the endpoint.**

**Task 7 — accountability buddy (FR-19).** `POST /api/integrations/buddy/share` (display name → a
`buddy` token). `GET /api/integrations/buddy/[token]` → `BuddyView` (name, week, completion % only).
`DELETE` revokes it.

**Task 8 — D2L calendar import (FR-20).** `POST /api/integrations/ics-import { url }`: fetch the feed
server-side (`https` only, 5-second timeout, ≤ 1 MB, no private IPs) and return Prajnya's `parseICS()`
result. Shahadan shows the confirm table.

**Task 9 — AI-assistant connector (FR-21).** A **read-only** MCP server at `/api/integrations/mcp`
using `@modelcontextprotocol/sdk` (check its current docs for the streamable HTTP transport). Auth
with a personal `mcp` token (`POST /api/integrations/mcp/token` creates it). Tools: `get_crunch_radar`
(the week loads), `get_this_week` (blocks), `get_deadlines` (next 14 days). No write tools.

## After each task

`npm test` + `npm run typecheck` pass → commit → push → the human opens a PR and posts "PR ready".
Send Bryan your best prompt and a screenshot (a Stripe test receipt, a Google Calendar with Juggle
blocks, a sample email).

## Merge and review

Shahadan merges daily (CI green + `/code-review`). Fix ultrareview findings on `tristan/fix-*`
branches. **Freeze: Sun Nov 29, 6 pm.**
