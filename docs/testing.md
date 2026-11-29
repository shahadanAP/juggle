# Testing and quality

The project uses Vitest and fast-check. Run `npm run typecheck` and `npm test` on Node 22+ with dependencies installed. Automated checks cover scheduling, contracts, AI helpers, integration helpers and UI components; passing isolated tests does not prove all services are configured or deployed.

## Local check, November 29

After merging `origin/main` at `e9f7500` into the documentation branch, Node 22.22.2 typecheck passed. `npm test -- --maxWorkers=4` reported 1,670 passed, one failed and 135 skipped across 177 files. The same Calgary time-zone assertion described below failed; this result requires investigation and CI confirmation.

## Local check, November 27

On branch `bryan/documentation` based on `57bd91a`, using Node 22.22.2, `npm run typecheck` passed. `npm test` reported 104 test files passed and one failed: 1,118 tests passed, one failed and 140 skipped. The failure in `tests/scheduleInvariants.test.ts` expected `2026-11-21T00:00:00Z` for 6 p.m. Calgary time on November 20 but the local runtime returned `2026-11-21T01:00:00Z`. This needs investigation by the test owner, including the runtime time-zone database; no fix has been verified.

## Reported results, November 26

William reported 755 passing automated tests and 8 properties × 120 random semesters × 2 schedulers = 1,920 property-check combinations. He reported the checked invariants held: no collisions with classes or shifts, no work placed in sleep or protected time, and no silently dropped hours. This corresponds to 240 semester/scheduler combinations each assessed against eight properties, rather than necessarily 1,920 unique schedules. These figures are teammate-reported and should be refreshed from a reproducible run before final publication.

The checked-in `tests/CHECKLIST.md` records a first demo QA round: **13 passed, 1 failed, 3 not built**. The pass rate is 13/14 checks run, rounded to 93%; the three not-built checks are excluded. The failed See fixes check suggested moving preparation into time that had already passed. Check the current issue and retest before saying it is fixed. The same checklist contains many other unfilled checks, so 93% is not the pass rate for the entire app.

Aniruddha's AI extraction accuracy numbers were pending in the November 26 team update. Scripts exist under `api/ai/_eval`; report results only after a real evaluation and include dataset, method and date.
