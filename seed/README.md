# Seed data (owner: William)

Demo and test students for Juggle. Every file except `cohort.json` is a complete `PlannerInput`
(`src/types/index.ts`), and `seed/__tests__/validate.test.ts` checks them on every `npm test`.
All people, employers and postings are made up.

**Term (Fall 2026, UCalgary):** `semesterStart` 2026-08-31, `semesterEnd` 2026-12-18 (last exam
day), reading break week 2026-11-09. Week 9 = Oct 26 – Nov 1. Times are UTC, converted from
Calgary local time with the IANA time-zone database (luxon), never a hard-coded offset.

**Time-zone note:** current tz data (2026e, shipped with Node 24 and macOS) has Alberta **staying
on UTC−6 after Nov 1, 2026**, with no fall-back. So 6 pm Nov 20 = `2026-11-21T00:00:00Z`, not the
`01:00Z` the task files assumed. Code that uses luxon with `America/Edmonton` gets this right
automatically.

The expected numbers below come from a hand calculation with the formulas in
`docs/tasks/abdul.md`. `tests/calibration.test.ts` (Task 4) checks them against the real
`computeWeeklyLoad` once it exists.

## `reference.json`: the PRD reference student

5 × 3-credit normal courses, **A target** (see "Why an A" below). Each has a 30% midterm, 40% final, 15% case report and 15%
participation (no due date, so not scheduled). 13 h of classes, 15 h of retail shifts, 6 h of
Sunday family time, sleep 23:00–07:00, commute 5, living 21, social 7, slack 0.10, so
**capacity = 40.5 h** every class week. Career goal "10 applications by Nov 30", with 10
applications in `researching`.

What should happen:
- Capacity 40.5 h in every class week (52.2 h in the break week, which has no classes).
- A midterm crunch in weeks 8–9 (5 midterms Oct 27–31, 2 case reports and 1 midterm due on Oct 30,
  so ⚡ on **2026-10-30**, and 3 application deadlines Oct 30 – Nov 1), and a finals crunch in weeks 14–15.
- Average load ≈ **0.57** with **3 red weeks** (weeks 8, 14 and 15), inside the 0.55–0.80 and
  1–4 targets.

**Why an A (agreed with Abdul):** the PRD and the task file describe this student with a B target.
The 0.55–0.80 range, though, was worked out in the PRD over a 13-week term. Our Fall 2026 term is
16 weeks, so a B student's work spreads thinner: about 0.49 average and no red weeks, confirmed by
Abdul's model. Rather than change the expected range, we raised the target to A (×1.2 on upkeep and
prep, per `docs/tasks/abdul.md`), which brings the averages back into range.

## `priya.json`: Priya, 3rd-year Finance

5 courses (FNCE 341, ACCT 323, MKTG 317, SGMA 391, ENTI 333), aiming for A's. Café shifts Fri
17–21, Sat 12–19 and Sun 08–12 (15 h), with confirmed rosters for weeks 1–8 (week 5's Saturday
ran an hour late). Sunday family time 13:00–19:00 is protected. Goals: 10 applications
(priority 1), 3.7+ GPA (priority 2) and Sunday family time (priority 3).

The week 9 collision: MKTG 317 midterm Thu Oct 29, **FNCE 341 midterm + SGMA 391 case report on
Fri Oct 30**, ACCT 323 midterm Sat Oct 31, application deadlines Oct 30, Oct 31 and Nov 1, plus a
4-hour career fair on Tue Oct 27.

Also included: a TBA final (FNCE 341), a group project worth 50% (MKTG 317, Priya's share 25%),
5 grades entered, 8 applications across `researching` / `applied` / `interview` / `rejected`,
3 check-ins (Oct 19–21), 1 weekly review (week of Oct 12) and 3 one-off events (an interview, the career fair and a
coffee chat).

What should happen:
- **Week 9 (2026-10-26) is red**, load ≈ 1.07.
- **⚡ on 2026-10-30** (FNCE 341 midterm + SGMA 391 case report due the same day).
- Average load ≈ 0.57 (inside 0.55–0.80). Weeks 14–15 (finals prep) are also red or close to it,
  and week 8 is ≈ 0.85.
- Weeks 1–8 have `confidence: 'confirmed'`; from week 9 on they're `'estimated'`.

## `sam.json`: Sam, 4th-year international student (Computer Science)

`intlWorkCap: true`. Two off-campus jobs: Grocery (Mon + Wed 17–21) and Warehouse (Fri 17–23,
Sat 08–16), so **22 h/week off campus**. There's also an on-campus on-call library shift (Sun
12–16, `onCallPct` 50) and a **biweekly** CPSC 457 lab (Fri 13:00–14:50, odd weeks). Sam sleeps
00:00–08:00.

What should happen:
- **Week of 2026-10-19 (week 8) is `overWorkCap`**: the confirmed roster has an extra Thursday
  shift, so 26 h off campus (> 24).
- **Reading break (2026-11-09) is NOT `overWorkCap`**, even though Sam works 30 h that week
  (full-time hours are allowed during scheduled breaks).
- Every other week is 22 h, so no cap warning. Loads stay green to amber (average ≈ 0.41).

## `cohort.json`: career-centre demo

`{ cohortId, members: [{ onTrack, crunchWeeks }] }` for 12 made-up students (the shape
`cohortStats` takes). 8 of 12 are on track, and week 9 (2026-10-26) is the most common crunch
week. With 12 members (≥ 10), the dashboard should show numbers. Drop it below 10 members to test
the hidden state.
