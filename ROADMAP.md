# Juggle roadmap: five features a student would pay for

Written Nov 28, 2026, after a full QA pass. Each feature below is sized in **sessions** (one Claude Code
session = one feature or sub-feature, then `/clear`). Every section lists what already exists to reuse,
what to build, the tests, and anything the owner (Shahadan) must set up outside the code.

**How to use this file in a new session:** say
"Read ROADMAP.md, section N, and build it. Work on main, run the tests and typecheck, then push."

Rules that still apply to everything here: the AI reads and explains, code decides; anything the AI
reads is confirmed by the student before it is saved; every change is undoable; no hours are dropped
silently; mobile first; colour is never the only signal.

## Order

| # | Feature | Sessions | Outside setup | Before the Nov 29 freeze? |
|---|---|---|---|---|
| 5 | What do I need on the final? | 1 | none | **Yes**: small, front end only |
| 1 | Can I take this shift? | 2 | none | **Yes**: the hero demo |
| 4 | Cover letters, resume points, interview prep | 3 | none (Gemini paid tier for real data) | No |
| 2b | Forwarding address (plan@…) | 2 | Resend inbound + webhook secret | No |
| 2c | Phone push notifications | 2 | VAPID keys, `web-push` package, Supabase cron | No |
| 3 | Named study sessions + practice quizzes | 3 | none (Gemini paid tier) | No |
| 2d | D2L kept in sync | 1–2 | none | No |
| 2a | Two-way Google Calendar | 2–3 | Google OAuth client, custom domain, Google verification | No |
| 6 | D2L live sync (Chrome extension, official API later): plan in `docs/D2L-EXTENSION.md`; session 1 + lessons (PDF difficulty and study plans) built Nov 28 | 2 (+1 later) | run the probe; later UCalgary registers an OAuth app | No |

Freeze is **Sun Nov 29, 6 pm** (bug fixes only after that). Do 5 and 1 before it; present the rest as
"what's next" in the pitch.

---

## 5. "What do I need on the final?" (1 session)

**Story.** On Grades, each course leads with one line: "To get an A- in FNCE 341 you need **78%** on the
final (40% of your grade)." If the target is out of reach, say so kindly and give the best reachable
grade; if it's already secured, say that.

**Already there**
- `src/playbooks/grades.ts`: `neededOnRemainingPct` (average needed on the ungraded weight).
- `src/logic/gradePlan.ts`: `gradeOutlook(course, grades, target, tried)`; cut-offs per course
  (`cutoffsFor`, set during setup since commit 33a19de).
- `src/components/grades/Summary.tsx` already shows a what-if line.

**Build**
- Pure helper `src/components/grades/finalNeed.ts`: for a course, the remaining graded items (usually
  the final), and for each band (A, B, C with the student's cut-offs) the % needed on what's left.
  Return `{ kind: 'needed' | 'secured' | 'out_of_reach', pct, band, remainingWeight, items }`.
  Over 100% means out of reach; at or below 0% means secured.
- Grades page: a headline card per course with the line above and a small A / B / C table.
- Home: when a final or midterm is within 21 days, one tile "FNCE 341 final: you need 78% for an A-".
- Edge cases: no marks yet (say "enter your marks so far"), weights not adding to 100, a group item
  (`userSharePct`), bonus marks.

**Tests.** `finalNeed` unit tests for every kind and edge case; a Grades page test for the headline.

---

## 1. "Can I take this shift?" (2 sessions)

**Story.** A manager texts "can you work Sat 10–4?". The student pastes the text (or picks a day and
time). Juggle answers on one screen:
- **Yes**: fits, nothing moves.
- **Yes, but**: "it moves 3 h of MKTG 317 prep to Thu night" (list), week stays on track.
- **Risky**: the week turns Overloaded, or hours can't be placed, or it's the day before a midterm.
- **No**: it clashes with a class, an exam or protected time, or (international students) it takes
  off-campus work over **24 h that week** while classes are on.

Then: **Take it** (applies the change, undoable), **Say no** or **Offer another time**, each with a
drafted reply to the manager to copy.

**Already there**
- Reading text into shifts: `api/ai/email.ts` (`extractEmail`) already pulls shifts out of pasted text.
- Simulating: `src/logic/whatif.ts` `whatIf(input, schedule, { type: 'add_shift', shift }, now)` returns
  `before` / `after` `WeekLoad[]` (with `status`, `overWorkCap`) and a `RebalanceDiff` (moved, unplaced).
- Applying: `usePlanChange` / `planChange` in `src/components/imports/` (same path the email import
  uses); undo is already persisted (`lastRebalance.beforeInput`).
- The 24 h rule: `profile.intlWorkCap` and `WeekLoad.overWorkCap`. Still 24 h/week off-campus during
  classes, full time in scheduled breaks of 7+ days (IRCC; unchanged in 2026).
- Drafts: `api/ai/draft.ts` (`application_follow_up` only today) with a template fallback.

**Build**
- Route `/shift-check` (search quick action "Asked to work a shift?", and a button on Home and on Week
  next to "Something came up").
- `src/components/shiftCheck/verdict.ts` (pure): from the shift, the input and the `WhatIfResult`,
  return `{ level: 'yes' | 'yes_but' | 'risky' | 'no', reasons: string[] }`. Hard "no": overlaps a
  class meeting, an exam sitting or a protected block, or over the 24 h cap. Risky: week goes red, any
  unplaced hours, or within 24 h of a graded deadline. Unit-test every rule.
- Screen: paste box → read (reuse `extractEmail`; if it finds several shifts, ask which) → or manual
  day/start/end/job → verdict card with the reasons, the moved blocks (reuse `DiffList`), the week bar
  before/after → actions.
- Draft reply: add `kind: 'shift_reply'` to the draft schema (`api/ai/_lib/schemas.ts`) with
  `answer: 'yes' | 'no' | 'other_time'`, plus a template fallback in `draftTemplate.ts`. Short, polite,
  no reasons the student didn't choose to share.
- "Offer another time": suggest the next 2 slots that are a "yes" in the same week (try the same
  length at the job's usual hours).

**Tests.** `verdict` rules; the page test (paste → verdict → Take it → undo); draft schema + template.

---

## 4. Applications that get done (3 sessions)

### 4a. Career profile (session 1)
- Settings → "Your resume": paste text or upload a PDF (Gemini turns it into plain text; the student
  checks it). Store in `user_state` (not `PlannerInput`) as `career: { resumeText, updatedAt }`, max
  15k chars. Covered by export and "Delete my data". Say plainly that it is sent to the AI only when they
  ask for a draft.
- Keep the posting itself: add `postingText?` (max 12k chars) to `ApplicationTask` when it was pasted,
  and extend the posting reader with `requirements: string[]` and `keywords: string[]`.

### 4b. Tailored drafts (session 2)
- New endpoint `api/ai/tailor.ts`: `{ posting, resume, company, role }` →
  `{ coverLetter, resumeBullets: string[], gaps: string[] }`. Guardrail: **only facts from the resume**;
  anything the posting wants that the resume doesn't show goes in `gaps`, never invented. 20 s budget
  using the model chain in `gemini.ts`; count use in `usage_counters` (free: 2 a month, Pro: unlimited).
- Card action "Draft cover letter" → sheet with editable text, Copy, and the `gaps` list.
- The "Send:" materials become a checklist on the card; ticking all of them suggests "Move to Applied".

### 4c. Interview prep (session 3)
- Moving a card to Interview asks for the date and time → adds a one-off event (existing `add_event`)
  and `interviewAt` on the application.
- Planner (`src/logic/demand.ts`, Abdul's): an `interview` work item, 2 h over the 3 days before.
- `api/ai/interview.ts`: 8 likely questions from the posting + resume, with what a strong answer
  covers. Shown from the prep block and the card. (This is PRD FR-09, not built yet.)

**Tests.** Schema + guardrail tests with a mocked model (no invented employers), planner test for the
interview item, page tests for the sheets.

---

## 2. Show up where students already are

### 2b. Forwarding address (2 sessions)
**Story.** Each student gets `plan-<token>@<inbound domain>`. They forward a roster photo, a manager's
email, a syllabus or a posting; Home shows "2 things to check" and nothing changes until they confirm.

- **Resend inbound** works without our own domain (a Resend-managed `*.resend.app` address) or with an
  MX record on a custom domain. The `email.received` webhook carries **metadata only**: fetch the body
  and attachments with the Received emails API. Verify the webhook signature (`RESEND_WEBHOOK_SECRET`).
- Endpoint `api/integrations/_routes/inbound.ts`: find the user from the address token (add `'inbox'`
  to the `access_tokens.kind` check in `supabase/schema.sql`); accept mail only when `From` is the
  account's email (they forward it themselves), otherwise ignore.
- Route by content: image → roster reader, PDF → syllabus reader, `.ics` → D2L parser, text → email
  reader or posting reader. Save the result in a new table `inbox_items (id, user_id, kind, extracted
  jsonb, created_at, status)` with row-level security.
- Front end: Home badge + `/inbox` list that opens each item in the matching existing confirm screen.
- **Owner setup:** Resend receiving address + webhook pointing at `/api/integrations/inbound`,
  `RESEND_WEBHOOK_SECRET` in Vercel.

### 2c. Push notifications (2 sessions)
- Web Push with VAPID keys (`VAPID_PUBLIC_KEY` as `VITE_VAPID_PUBLIC_KEY`, private key server-only) and
  the `web-push` npm package. New table `push_subscriptions (user_id, endpoint, keys, created_at)`.
- Service worker: `vite-plugin-pwa` uses `generateSW`; add a small `public/push-sw.js` (`push` and
  `notificationclick` handlers) through the plugin's `workbox.importScripts`.
- **iPhone:** works only after "Add to Home Screen", iOS 16.4+, and the permission prompt must come
  from a tap. If the student taps Don't Allow, iOS never asks again. So ask in context ("Remind me on
  my apply-by day?"), with an install guide for iPhone first.
- Content reuses `planNotifications` (`src/playbooks/notifications.ts`), plus "study block in 15 min"
  and "apply today".
- **Timing:** Vercel Hobby cron runs at most **once a day** (±59 min). The morning digest can stay on
  Vercel; anything time-sensitive needs Supabase `pg_cron` + `pg_net` calling an endpoint every 5–15
  min (free), or Vercel Pro.
- **Owner setup:** VAPID keys in Vercel, add `web-push`, the Supabase cron job.

### 2d. D2L kept in sync (1–2 sessions)
- D2L: Calendar → Settings → "Enable Calendar Feeds" → Subscribe gives a **private** iCal URL (some
  schools give one per course). Treat it as a secret.
- Store feed URLs server-side (new table `calendar_feeds`, server-only access), not in `user_state`.
- Nightly: fetch each feed (existing `api/integrations/_lib/icsFetch.ts`), parse (`parseICS` /
  `deliverablesFromCalendar` in `src/playbooks`), diff against the student's deliverables, and put
  new or changed due dates in the inbox (2b) for one-tap confirm. Never change dates silently.

### 2a. Two-way Google Calendar (2–3 sessions + Google's review time)
- Today: one-way. `api/integrations/_routes/google/sync.ts` writes plan blocks into a "Juggle"
  calendar (scopes `calendar.events`, `calendar.app.created`). It isn't on in production because there
  is no OAuth client yet.
- Two-way means: (1) read busy times from the student's own calendars (`freeBusy` query) so plans avoid
  them; (2) when the student drags a Juggle block in Google, pin it there in Juggle. Use `events.list`
  with a stored `syncToken` (a 410 means do a full sync again). Push channels (`events.watch`) expire and
  must be renewed; start with "sync when the app opens + nightly" instead.
- **Owner setup, with lead time:** Google Cloud OAuth client; Supabase Google provider; calendar scopes
  are sensitive, so until Google verifies the app users see an "unverified app" screen and there is a
  **100-user cap**. Verification takes about 3–5 business days and needs a privacy policy on the app's
  own domain, which means a **custom domain** (not `vercel.app`).

---

## 3. Named study sessions and practice quizzes (3 sessions)

**Story.** Instead of "FNCE 341 Midterm prep, 1.5 h", the block says "Midterm prep: Ch. 4–5, time
value of money", and has **Quiz me** (5 questions with answers and why).

- **Session 1, read topics.** Extend the syllabus reader (`api/ai/_lib/syllabus.ts` + schema) with the
  weekly schedule `topics: [{ week or date, title }]` and, per deliverable, `covers: string[]` (e.g. the
  midterm covers weeks 1–6). Add `Course.topics?` and `Deliverable.covers?` to `src/types/index.ts`, and
  show them on the confirm table so the student can fix them.
- **Session 2, name the blocks.** A pure function assigns covered topics to a deliverable's prep blocks
  in order, with the last block as mixed review. Hook it into block naming (`nameSessions` in
  `src/logic/full.ts`, Abdul's). Show the topic on Week, Today and in the calendar feed.
- **Session 3, quizzes.** `api/ai/quiz.ts`: course + topic (+ optional pasted notes or a slide PDF,
  not stored) → 5 questions with answers and explanations. Label them "AI practice questions, check
  against your notes". Scores feed `src/logic/weakAreas.ts`, so weak topics get more time.

---

## Before real students use any AI feature

- **Gemini paid tier.** Free-tier data can be used by Google to improve its products, and AGENTS.md
  already says only demo data goes through the free key. Switch to a paid key before real users.
  Rough cost per student per term (estimate): ~0.5M input + 0.1M output tokens for 5 syllabi, ~50
  quizzes and ~10 cover letters, about **US$0.40–0.75** at current Flash prices. Introductory Flash
  pricing (US$0.75 / 3.75 per 1M) ends Dec 31, 2026; then US$1.50 / 7.50.
- **What's free vs Pro** (suggestion): free = plan, Radar, posting reader, Grades, shift check (3 a
  month); Pro (about CA$15 a term) = unlimited shift checks, cover letters and interview prep, quizzes,
  forwarding address, push, two-way sync. Career-centre licence stays the main business.
- **Folder owners.** These features touch `src/logic` (Abdul), `api/ai` (Aniruddha), `src/playbooks`
  (Prajnya) and `api/integrations` (Tristan). Tell them before changing their folders.

## Before an official launch: growing past the demo (D2L lessons)

The D2L extension and Lessons (roadmap item 6) are built for a pilot: one or two people demoing.
Here's what we'd add to launch them for a whole school. Measured Nov 28, 2026.

**What already scales:** PDFs are read in each student's own browser and thrown away. Juggle never
stores them, and each student downloads through their own D2L login, so D2L's limits apply to each
student separately. What Juggle keeps per lesson is a ~1 KB summary (level, hours, topics, study steps).

| Item | Today (measured) | Limit | Verdict |
|---|---|---|---|
| Extension's list of PDF names | ~0.2 KB each, ~90 KB for 400 PDFs | 10 MB per browser | Fine |
| One PDF passed to Juggle | capped at 25 MB | 64 MB per message | Fine |
| Saved lessons | ~1 KB each, ~100 KB per 100 lessons | Supabase free: 500 MB | Thousands of students |
| Server calls | 1 per 6 lessons | Vercel Hobby: 1M a month | Fine |
| **Gemini topic naming** | 1 request per 6 lessons, per student | Free key, reportedly ~20 a day on Flash and ~500 on Flash-Lite, **shared by the whole app** | **The bottleneck** |

**What we'd add, most useful first:**

1. **Share topics across a class** (biggest win). Everyone in a course gets the same lecture PDFs.
   Save each lecture's topics once, keyed by D2L host + course + file + last-changed date, in a small
   Supabase table. 200 students in FNCE 341 then need 1 AI call per lecture instead of 200. Still no
   PDFs stored. About 1 session.
2. **A daily cap per student** on lesson topics, like the syllabus limit in `api/ai/_lib/limits.ts`,
   so one person can't use up the shared quota. Under 1 session.
3. **A paid Gemini key** (see the section above). Each lesson request is tiny: about one page of text.
4. **Retry when D2L slows down.** Done Nov 28 (`6c6df5e`): on "too many requests" the extension waits
   as D2L asks (at most 20 s) and tries once more.
5. **Smaller saved lessons**, only if plans get big: stop saving the study steps and rebuild them from
   the hours. About 40% smaller per lesson.

If the AI quota runs out, nothing breaks: lessons still get their level, hours and study plan from
Juggle's own code, just without topic names.

## Sources checked (Nov 28, 2026)

- Web push on iPhone: Apple developer docs and WebKit "Web Push for Web Apps on iOS and iPadOS".
- Resend inbound: resend.com/docs/dashboard/receiving and the `email.received` webhook page.
- Google OAuth verification and the 100-user cap: developers.google.com "Sensitive scope verification",
  support.google.com "Unverified apps".
- Google Calendar sync: developers.google.com/calendar "Synchronize resources efficiently" and "Push notifications".
- Off-campus work limit: canada.ca IRCC program delivery update (2025) and university international offices.
- D2L calendar feeds: Brightspace community KB and university help pages.
- Vercel cron on Hobby: vercel.com/docs/cron-jobs/usage-and-pricing.
- Gemini prices: ai.google.dev/gemini-api/docs/pricing and Vertex AI pricing.
- Scaling the D2L lessons: Gemini free-tier limits (third-party reports, Oct 2026; check AI Studio's
  rate-limit page), supabase.com/pricing, vercel.com/docs/plans/hobby, Chrome extension docs
  (storage quota, messaging size), docs.valence.desire2learn.com/basic/apicall.html (D2L rate limits).
