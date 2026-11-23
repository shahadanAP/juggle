# Juggle — Prajnya Moola's build plan (playbooks, checks, notifications rules, grades, pipeline, packs, retrospective)

**Owner:** Prajnya Moola · ENTI 333 Group 11 · Juggle

> **To the AI agent reading this:** this file is your instructions for the whole session. Read
> `PROJECT.md` first (the whole project), then this file fully, then `AGENTS.md` and `src/types/index.ts`. You are building **only Prajnya's part**: plain
> TypeScript functions in `src/playbooks/` that Shahadan's screens and Tristan's endpoints call.
> Work in plan mode: plan → approval → one task at a time → tests → commit. Build every task in
> order, and don't start a phase until the previous phase's PR is merged.

## Scope lock — read before anything else

- You may create and edit files **only in `src/playbooks/`**.
- Everything else is read-only.
- **No front end.** No React components, pages, `.tsx` or `.css`. Shahadan builds every screen.
- Pure functions only: no React, no Supabase, no `fetch`, no `Date.now()` (take `today`/`now` as an
  argument), no `Math.random()`.
- Build only the tasks below. Tests go in `src/playbooks/__tests__/`.
- Never edit `src/types/index.ts` or `package.json`. Types used only by your functions go in
  `src/playbooks/types.ts`. Anything else → stop and write a "Request for Shahadan" note.
- Allowed imports: `luxon`, `zod`, `../types`, `../logic` (to read results, e.g. `computeWeeklyLoad`).

## Step 0 — the human does this once

1. After Shahadan's starter repo is up: `git pull origin main`, then `git checkout -b prajnya/playbooks`.
2. Create `.claude/settings.local.json` in the repo root (git-ignored), then start Claude Code from the repo root:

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

## Why this matters

Setup friction is the main reason students abandon planners, and nagging is the second. Your code
makes setup fast (templates and defaults), safe (clear checks), and calm (smart notification rules
that never spam). It also powers grades, the pipeline, recruiting packs and the career-centre numbers.

## Contract — export all of these from `src/playbooks/index.ts`

```ts
// Phase 1
export function goalTemplates(): GoalTemplate[];
export function defaultProfile(): Profile;
export function emptyPlannerInput(term: { start: ISODate; end: ISODate; breakWeeks: ISODate[] }): PlannerInput;
export function applyPlaybooks(input: PlannerInput, today: ISODate): PlannerInput;
export function validateInput(input: PlannerInput): Issue[];
export function workCapMessages(weeks: WeekLoad[]): string[];
// Phase 2
export function toICS(schedule: ScheduleResult, input: PlannerInput): string;
export function planNotifications(args: { input: PlannerInput; prevWeeks: WeekLoad[]; weeks: WeekLoad[];
  today: ISODate; sentKeys: string[]; lastCheckins: ISODate[] }): PlannedNotification[];
// Phase 3
export function gradeStatus(course: Course, grades: GradeEntry[]): GradeStatus;
export function moveStage(app: ApplicationTask, stage: PipelineStage, now: ISODateTime): ApplicationTask;
export function followUpsDue(apps: ApplicationTask[], today: ISODate): ApplicationTask[];
// Phase 4
export function parseICS(text: string): { uid: string; title: string; start: ISODateTime; end: ISODateTime }[];
export function deliverablesFromCalendar(events: ReturnType<typeof parseICS>, courses: Course[]): Deliverable[];
export function recruitingPacks(): RecruitingPack[];
export function applyPack(input: PlannerInput, packId: string): PlannerInput;
export function retrospective(input: PlannerInput, schedule: ScheduleResult): Retrospective;
export function cohortStats(cohortId: string, members: { onTrack: boolean; crunchWeeks: ISODate[] }[]): CohortStats;
```

`src/playbooks/types.ts`:
```ts
export interface GoalTemplate { key: string; type: GoalType; title: string; target: string;
  description: string; defaultPriority: 1 | 2 | 3 | 4; }
export interface Issue { field: string; severity: 'error' | 'warning' | 'info'; message: string; }
```

---

## Phase 1 (Tue – Wed Nov 25)

**Task 1 — templates, defaults, playbooks.**
- `goalTemplates()`: at least "10 internship applications by Nov 30" (career), "3.7+ GPA this term"
  (academic), "12–15 work hours a week" (work), "Sunday family time" (personal), each with a
  plain-English description of what Juggle does with it.
- `defaultProfile()`: `America/Edmonton`, sleep 23:00–07:00, living 21, social 7, commute 5, slack 0.10,
  maxFlexHoursPerDay 6, intlWorkCap false, preferred study 08:00–22:00, all notifications on.
- `emptyPlannerInput(term)`: every array empty, `pace: {}`, the default profile.
- `applyPlaybooks(input, today)`: for a `career` goal whose target has a number N, ensure N
  applications. Add placeholders ("Application 4 of 10", company "TBD", 2.5 h, stage `researching`,
  source `playbook`) with deadlines spread evenly from `today` to the goal's `endDate`. Never change
  or remove the student's own applications. Ids: `playbook:<goalId>:<n>`.

**Task 2 — `validateInput(input): Issue[]`.** Each issue has the exact field path Shahadan shows it under.

| Check | Severity | Message (plain, calm, specific) |
| --- | --- | --- |
| Goal target has no number | error | "Add a number so Juggle can track it, e.g. '10 applications'." |
| More than 4 goals | error | "Pick up to 4 goals. Fewer goals make better plans." |
| Weights don't total 100% | warning | "FNCE 341 weights add up to 85%. Check the syllabus." |
| An item worth > 45% | warning | "A 60% final is unusual. Check the weight." |
| A shift overlaps a class or protected time | warning | "Your Wed café shift overlaps ACCT 217. Which is right?" |
| Two shifts overlap each other | warning | name both jobs and times |
| Sleep under 6 h | warning | "That's under 6 hours of sleep. Juggle plans around it, but it's tight." |
| Item due outside the semester | warning | name the item and date |
| TBA item | info | "Final date TBA. Update it when the exam schedule is out." |
| Intl cap on, usual week > 24 off-campus h | warning | "Your usual week is 26 h off-campus. The limit during classes is 24 h." |
| Group project with no share % | info | "Set your share of this group project (default 50%)." |

**Task 3 — `workCapMessages(weeks)`.** One message per `overWorkCap` week, e.g. "Week 8 (Oct 19):
26 h of off-campus work. That's over the 24 h weekly limit for international students during
classes. Planning aid only, not legal advice." End with IRCC's page:
https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html
Return `[]` when no week is over.

## Phase 2 (Wed – Thu Nov 26)

**Task 4 — `toICS`.** RFC 5545: `VCALENDAR`, `VERSION:2.0`, `PRODID:-//Juggle//Group 11//EN`,
one `VEVENT` per block (UID `<id>@juggle`, DTSTAMP, UTC DTSTART/DTEND, SUMMARY), CRLF line endings,
escaped `,` `;` `\` and newlines, lines folded at 75 bytes.

**Task 5 — `planNotifications` (FR-08 alert-fatigue rules).** The email rules, decided in code:
- **Crunch:** only when a week is red now but wasn't in `prevWeeks` (newly red), and starts ≥ 14 days
  after `today`. At most 1 per week. Key `crunch:<weekStart>`.
- **Deadline soon:** a graded item due in 3 days. Key `deadline:<deliverableId>`.
- **Weekly review:** Sundays only. Key `review:<weekStart>`.
- **Check-in nudge:** after 2 missed check-ins in a row, once. Key `nudge:<date>`.
- Skip anything in `sentKeys` or turned off in `profile.notifications`.
- **At most 1 email per day:** merge everything due today into one digest (crunch first).
- Calm subjects, e.g. "Heads-up: week 9 looks overloaded (45 h needed, 40 h free)".

## Phase 3 (Thu – Sat Nov 28)

**Task 6 — `gradeStatus` (FR-13).** Current weighted average from the graded items; the weight done;
the average needed on the remaining weight to reach the target band (A = 85%, B = 75%, C = 65%, as
named constants with a comment that schools' scales differ); `null` if nothing remains. Done when 10
hand-calculated cases match exactly (the PRD acceptance test).

**Task 7 — pipeline (FR-12).** `moveStage` sets `stage`, sets `submittedAt` when moving to `applied`, and
clears the application's remaining plan hours (Abdul's model skips applied ones). `followUpsDue`:
applied ≥ 7 days ago, still `applied`, no follow-up note.

## Phase 4 (Sat – Sun Nov 29 noon)

**Task 8 — D2L calendar import (FR-20).** `parseICS` handles folded lines, `DTSTART;VALUE=DATE`,
`TZID` times and UTC. `deliverablesFromCalendar` matches course codes in event titles (e.g. "ACCT 217")
to courses and guesses the type from keywords (quiz, midterm, final, assignment, case, project),
with weight 0 (the student fills it in on the confirm table).

**Task 9 — recruiting packs (FR-17).** `recruitingPacks()` returns packs from
`src/playbooks/packs.json`. **Every deadline must be real, with a `sourceUrl`.** The human collects
them from public career pages or Elevate. Never invent dates. If there are none yet, return one
pack titled "Sample pack (example dates, not real)". `applyPack` adds the items as applications
(source `pack`) without duplicates.

**Task 10 — `retrospective` (FR-18).** Planned vs done hours, completion %, each goal hit or missed
with a one-line note, and estimate accuracy per `PaceKey` from `weeklyReviews`.

**Task 11 — `cohortStats` (FR-16).** `members` count; **when fewer than 10, `onTrackPct: null` and
`crunchWeeks: []`** (the PRD's privacy rule); otherwise the on-track % and the weeks where ≥ 30% of
members are red.

## After each task

`npm test` + `npm run typecheck` pass → commit → push → the human opens a PR and posts "PR ready".
Send Bryan your best prompt and a screenshot of the passing tests.

## Merge and review

Shahadan merges daily (CI green + `/code-review`). Fix ultrareview findings on `prajnya/fix-*`
branches. **Freeze: Sun Nov 29, 6 pm.**
