# Juggle

**A semester planner for university students who work part-time while applying for internships.**

Juggle reads your syllabi, your work roster and the job postings you care about, and builds one plan
for the whole term. It warns you about overloaded weeks at least two weeks before they hit, and when
something changes (an extra shift, a moved deadline) it replans the next three weeks and tells you
in plain English what moved and why.

**Live app:** https://juggle-delta.vercel.app. Press **Try the demo** to use Priya's semester
without an account. Nothing in the demo is saved.

<p>
  <img src="docs/images/home.png" width="200" alt="Home: what's on now, the weeks ahead and today's plan">
  <img src="docs/images/today.png" width="200" alt="Today: what's due and the day at a glance">
  <img src="docs/images/grades.png" width="200" alt="Grades: the average needed on the rest of a course">
  <img src="docs/images/lookback.png" width="200" alt="Semester look-back: hours planned and done">
</p>

Built for ENTI 333 (University of Calgary, Fall 2026) by Group 11.

## Why we built it

In 2024, 63% of graduating Canadian students worked during their studies, about 19.5 hours a week,
and 41% of them said work hurt their grades (CUSC 2024). Their deadlines sit in syllabus PDFs, their
shifts in a roster that changes every week, and their applications in a spreadsheet. Nothing
connects the three, so a week with two midterms, a case report and four shifts usually shows up
when it's already too late to start early.

Juggle is for that student. We started with about 570 Haskayne students in years 2 to 4 who work
and recruit in the fall.

## What it does

- **Crunch Radar.** Each week gets a load score: hours of work needed divided by the free hours you
  actually have after classes, shifts, sleep and the time you protect. Weeks over 100% are flagged
  at least 14 days ahead, with suggestions to start earlier.
- **Auto-Rebalance.** Add a shift or move a deadline and Juggle replans the next three weeks. You
  see a before-and-after of every block that moved, a short explanation, and an Undo button.
- **Set up the whole term at once.** Drop in all your course outlines together and pull every due
  date from your D2L calendar in the same step. You confirm each course before it's saved.
- **Reading messy documents.** Upload a syllabus PDF, a photo of the roster or a job posting. The
  AI pulls out the dates and you confirm them in a table before anything is saved.
- **Add from an email.** Paste an email from your manager or a professor (or drop a saved `.eml`
  file) and Juggle picks out the shifts, deadlines and events in it. Juggle reads only the email
  you give it, never your inbox.
- **Home and Week.** Home shows what's on now and next, what's due today and the Crunch Radar; Week is a timetable of every day.
- **Daily check-in and weekly review.** Mark blocks done, partly done or not done. Unfinished work
  carries over, and your estimates adjust to how long things really take you.
- **What-if.** Try a change (say, 8 more hours of work next week) and compare before saving it.
- **Grade tracker.** Enter marks as they come back and see the average you need on the rest of the
  course to reach your target.
- **Internship pipeline.** Track each application from researching to offer, with follow-up
  reminders and drafted follow-up emails you can copy (the app never sends them).
- **Calendar.** A private `.ics` link for Google, Apple or Outlook Calendar, Google Calendar sync,
  and import of due dates from a D2L calendar feed.
- **Also:** email reminders (at most one a day), a semester look-back, accountability-buddy links,
  career-centre group numbers (only for groups of 10 or more), and a read-only connector for AI
  assistants.

It works in any browser and can be installed on a phone's home screen.

## How it works

The rule we built around: **the AI reads and explains; plain code decides.**

Gemini reads documents and writes the short explanations. Everything that decides your plan
(the workload model, the scheduler, rebalancing, pace) is ordinary TypeScript with tests, so the
plan is predictable, testable and cheap to run. The scheduler never overlaps a class or shift,
never uses sleep or protected time, and never drops work silently: anything that doesn't fit is
reported as "unplaced hours" with ranked options.

```
Browser (React app, installable)
  ├─ src/logic       workload model, schedulers, rebalance, pace, what-if
  ├─ src/playbooks   goal templates, input checks, email rules, grades, pipeline, ICS
  ├─ Supabase        sign-in and saved plans (Postgres, row-level security)
  └─ Vercel functions
       ├─ api/ai/            Gemini: syllabus, roster, posting, email, explain, draft
       └─ api/integrations/  email, nightly job, calendar feed, Stripe (test mode), Google Calendar,
                             cohorts, buddy links, D2L import, AI-assistant connector
```

All of `api/integrations` runs as a single function (`router.ts`, with the handlers in `_routes/`)
so the app fits within the Vercel Hobby limit of 12 functions per deployment.

**Stack:** React 19, TypeScript, Vite, Tailwind CSS 4, Motion, React Router, Luxon (time zones),
Zod (validation), Supabase, Vercel, Gemini (`@google/genai`), Resend, Stripe (test mode only), the
Google Calendar API and the Model Context Protocol SDK. Tests use Vitest, fast-check and Testing
Library.

## Run it locally

You need Node 22 or newer.

```bash
git clone https://github.com/shahadanAP/juggle.git
cd juggle
npm ci
cp .env.example .env   # fill in what you need (see below)
npm run dev            # front end at http://localhost:5173
```

The front end and the demo work with an empty `.env`. To run the serverless functions too, use the
[Vercel CLI](https://vercel.com/docs/cli): `vercel dev`.

| Variables | Needed for |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | sign-in and saving plans |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | all `api/` functions (server only) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | reading documents, explanations, drafts |
| `RESEND_API_KEY`, `EMAIL_FROM` | email reminders |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Calendar sync |
| `STRIPE_*` | Stripe test-mode checkout (optional; the pilot is free) |
| `CRON_SECRET`, `APP_URL` | the nightly job and links in emails |

The database schema is in `supabase/schema.sql`. Server keys never get a `VITE_` prefix; the build
refuses to run if one does.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | run the front end |
| `npm test` | run every test |
| `npm run typecheck` | TypeScript check |
| `npm run build` | production build |
| `npm run lint` | lint with oxlint |

GitHub Actions runs the typecheck, the tests and a secret scan on every pull request.

## Project layout

| Folder | What's in it |
| --- | --- |
| `src/pages`, `src/components`, `src/lib` | screens, components and front-end helpers |
| `src/logic` | workload model and schedulers |
| `src/playbooks` | templates, checks and smaller planning rules |
| `src/types` | the shared data types every part codes against |
| `api/ai`, `api/integrations` | serverless functions |
| `seed` | demo students (all made up) and real test syllabi and rosters |
| `tests` | cross-cutting tests (contracts, schedule invariants, calibration) and the QA checklist |
| `supabase` | database schema and auth settings |

## Privacy

Juggle keeps the minimum it needs, sells nothing, and lets you export or delete your data in one
click. Only demo data goes through the free Gemini key. Career-centre numbers are opt-in and only
shown for groups of 10 or more. Payments run in Stripe test mode: during the pilot, "Upgrade" only
records interest. The full privacy page is in the app at `/privacy`.

## How we built it

This was a seven-person, one-week build, done mainly with AI coding tools (Claude Code). Each
person owned one part of the app, had a task file in `docs/tasks/`, and worked with
their own agent on a separate branch. `AGENTS.md` and `CLAUDE.md` hold the rules every agent
followed: stay in your own folders, code against `src/types/index.ts`, open a pull request, and
keep CI green. The lead reviewed and merged every pull request.

## Team

| Person | Part |
| --- | --- |
| Shahadan Akkaparamban | team lead, setup, all of the front end, shared types |
| Abdul Majid Parappathiyil | workload model, schedulers, rebalance, check-in, what-if; Home and Today redesign |
| Aniruddha Khan | AI features (`api/ai`) |
| Prajnya Moola | playbooks (`src/playbooks`) |
| Tristan McKenzie | integrations (`api/integrations`) |
| William Erickson | demo data, test syllabi and rosters, tests, QA |
| Bryan Phan | documentation and the project blog |

## License

[MIT](LICENSE)
