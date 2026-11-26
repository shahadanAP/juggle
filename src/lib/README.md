# src/lib: the front-end foundation (read this before building a screen)

Owner: Shahadan. Screens are built on these pieces. **Don't change their public API without asking.**

## Where your screen goes

| Screen | Page file (replace the placeholder) | Your components |
| --- | --- | --- |
| Onboarding `/start` (Task 2) | `src/pages/Start.tsx` | `src/components/onboarding/` |
| Crunch Radar `/` (Task 3) | `src/pages/Radar.tsx` (rendered by `Home.tsx` when a plan exists) | `src/components/radar/` |
| This week + rebalance `/week` (Tasks 4–5) | `src/pages/Week.tsx` | `src/components/week/` |

Tests go in a `__tests__/` folder next to your code (`*.test.tsx`).

## Rules

1. **State and actions come from `useApp()`** (`src/lib/appState.tsx`). Never call Supabase or `store.ts` from a screen.
2. **Logic and playbook functions come only from `src/lib/engine.ts`.** Never import `src/logic`,
   `src/playbooks` or `src/lib/__preview__` from a screen (types are fine: `import type … from '../types'`).
3. Every view needs **loading, empty and error** states (use the UI kit). Never a blank or stuck screen.
4. Status is never colour alone: use `<StatusBadge>` (icon + OK / Tight / Overloaded).
5. Times are UTC ISO strings in data; show them with `format.ts` in `input.profile.timezone`.
6. Calm copy: no guilt, no streaks, no exclamation marks, no trailing periods on short labels, and no emoji. Same-day flags use
   the `bolt` icon and protected time the `lock` icon, each with visible or screen-reader text.

## `useApp()` (appState.tsx)

```ts
const {
  mode,            // 'anonymous' | 'demo' | 'signedIn'
  ready,           // false until the first auth check: show <LoadingState/>
  user, session, authAvailable,
  state,           // UserState | null  → state.input (PlannerInput), state.schedule, state.lastRebalance
  hasPlan, stateLoading, loadError,
  saveStatus, saveError, demoStatus, canUndo,
  startDemo, exitDemo, signOut, reloadState,
  createPlan,      // (input, schedule?) – onboarding "Build my plan"
  updateInput,     // (fn: (input) => newInput) – immutable update
  setSchedule,     // (schedule | null)
  applyRebalance,  // (change, now?) => RebalanceResult – applies new input + schedule now; throws on logic errors
  setRebalanceExplanation, acceptRebalance, undoRebalance, // Undo restores the old schedule + input exactly
  retrySave, deleteData, exportData,
} = useApp();
```

Saving is automatic (debounced, signed-in only). The demo and anonymous plans are never saved.
Undo works while the pre-rebalance input is in memory (`canUndo`); after a page reload it isn't offered.

## Logic: `engine.ts`

Same names and signatures as the teammates' contracts (`docs/tasks/abdul.md`, `docs/tasks/prajnya.md`):
`computeWeeklyLoad`, `buildScheduleSimple`, `buildSchedule`, `rebalance`, `suggestFixes`, `whatIf`,
`updatePace`, `goalTemplates`, `defaultProfile`, `emptyPlannerInput`, `applyPlaybooks`, `validateInput`,
`workCapMessages`, `toICS`, `gradeStatus`, … plus:

- `buildPlanSchedule(input, { from })`: the best scheduler available (full, else simple). Use it to build a plan.
- `isUsingMocks()` / `subscribeMockUsage()`: drive the dev-only "Preview data" badge (already in the header).

While a teammate's function still throws "not implemented", **dev builds** use a deterministic preview
mock (Priya's Fall 2026 fixture has OK/Tight/Overloaded weeks, same-day flags, estimated weeks, unplaced
items with ranked options, and a rebalance diff). **Production builds throw**, so your error state must
handle it. Wrap logic calls in `try/catch` (or `useMemo` + error branch).

`validateInput()` issues have a `field` path like `courses[1].deliverables[2].weightPct`,
`goals[0].target`, `profile.sleepStart`, `shiftPatterns`. Show each message under that field
(`<TextInput error={…}>`). (Exact path format: confirm with Prajnya.)

## UI kit: `src/components/ui` (import from `'../components/ui'`)

`Button` (primary / secondary / ghost / danger, `loading`), `ButtonLink`, `Card` (title, actions, `tone="quiet"`),
`PageHeader`, `StatusBadge` (`status: LoadStatus`), `Banner` (info / warning / error / success),
`EmptyState`, `LoadingState` (skeleton), `ErrorState` (message + retry), `Field` / `TextInput` / `Select` /
`Toggle` (labelled, hint + inline error), `ProgressSteps` (onboarding), `Icon` (inline SVGs).
Tokens live in `src/index.css` (`bg-paper`, `text-ink`, `text-ink-soft`, `border-line`, `brand-*`,
`ok` / `tight` / `over` + `-bg` / `-line`, `highlight` for the logo and the one `.highlight` per screen), radius
`rounded-control` / `rounded-card` / `rounded-panel`, `shadow-card` / `shadow-float`, `ease-out` and the drawer curve,
and `.pressable` for tappable cards. One font (Plus Jakarta Sans); headings get size, not a second face.
The direction and rules are in the comment at the top of `src/index.css`. Touch targets are ≥ 44 px (`min-h-11`).

## Formatting: `format.ts` and `status.ts`

`formatHours(4.5)` → "4.5 h", `formatPercent(1.12)` → "112%", `formatDate`, `formatTime` ("6 pm"),
`formatDayTime` ("Thu 9 am"), `formatDateTime`, `formatTimeRange`, `formatWeekRange` ("Oct 26 – Nov 1"),
`formatWeekLabel(8, ws)`, `toLocalDate`, `weekStartOf`, `localToUtcIso`, `nowIso`, `todayIso`,
`hoursBetween`. Pass `input.profile.timezone` (default `America/Edmonton`). `STATUS_WORD[status]` gives OK / Tight / Overloaded.

## API helpers: `api.ts`

Typed helpers for every endpoint; they send the Supabase token and throw `ApiError` (plain `message`, `code`):
`extractSyllabus`, `extractRoster`, `extractPosting`, `draftMessage`, `interviewQuestions`, `scoreInterview`,
`explain`, **`explainStream(req, onText, signal?)`**, `checkHealth`, `createCalendarToken`, `recordUpgradeIntent`,
`startCheckout`, `googleStart`, `googleSync`, `googleDisconnect`, `createCohort`, `joinCohort`, `leaveCohort`,
`getCohortStats`, `shareWithBuddy`, `getBuddyView`, `revokeBuddy`, `importIcs`, `createMcpToken`.
Responses may include `wellbeing: true` (show support resources).

`explainStream` calls `onText(textSoFar)` as tokens arrive and resolves with the final `ExplainResponse`.
On any error or after 8 s it uses `templateExplanation(req)` (`source: 'template'`); it only rejects when
*your* `signal` aborts. Rebalance flow: `const r = applyRebalance(change)` → show `r.diff` at once →
`explainStream({ change, diff: r.diff, goals }, setText)` → `setRebalanceExplanation(res)` → Accept / Undo.

## Planner data from AI extraction: `fromExtraction.ts`

`courseFromExtraction(extracted, { id?, difficulty?, targetBand? })` and
`shiftsFromRoster(extracted, weekStart, timezone, jobLabel, offCampus)` (local wall time → UTC, DST-safe,
stable ids). Use them after the student confirms the table.

## Added for Phases 2–4

- `updateState(fn)` from `useApp()`: pure update of the whole `UserState` (e.g. input + schedule in one step).
- `localData.ts`: small per-device data outside `UserState` (scope = `user?.id` when signed in, else `null`;
  the demo keeps it in memory only). Keys that hold a link secret start with `secret:` (never exported).
  Cleared by "Delete my data".
- `wellbeing.ts`: `api.ts` raises it for any response with `wellbeing: true`; `WellbeingHost` shows resources.
- `engine.ts` has dev-only preview mocks for every Phase 2–4 function (`__preview__/mocksLater.ts`).
- Screens are lazy-loaded in `App.tsx`; pages not in the main nav are listed in `pages/More.tsx`.

## Motion and colour (second design pass)

- `src/components/motion`: `<Reveal>` (scroll reveal, once; add `fill-on-reveal` to bars inside it so they grow),
  `<CountUp value>` (numbers count up in view; screen readers get the final value), `<Celebrate burst={n}>`
  (a short burst of balls for earned moments only). All respect reduced motion and never hide content without JS.
- `<LogoMark animated>`: the two balls juggle. Used in loading and empty states.
- Classes: `.lift` (hover lift for cards you can open), `.planner-grid` (ruled backdrop on blue hero bands),
  `.highlight` (the one highlighted thing per screen), `.pressable`.
- Course colours: `bg-course-{sky,coral,lilac,teal,rose}` with `text-course-*-fg`; for labelling courses, never status.
- Headings use `font-display` (Bricolage Grotesque); everything else Plus Jakarta Sans.
- `.on-brand` on a pen-blue band turns focus rings yellow so they stay visible.
