# The student journey: where Juggle is, step by step

Written Nov 28, 2026. This is the end goal for how a student uses Juggle, from first sign-in to a week
mid-term, with what works today and what's next. Status: **Done**, **Partly** (works, with a gap),
**Next** (not built).

## The journey

| # | The student… | Status | How it works today |
|---|---|---|---|
| 1 | Signs in | Done | Email and password; a new account signs straight in. Google sign-in waits for OAuth credentials. |
| 2 | Watches how to connect D2L, and adds the extension | Done | A signed-in student who hasn't connected sees **First, connect D2L** before anything else: a 51 s video drawn like real Chrome on Windows, a **Download Juggle for D2L** button, and a live check. As soon as the extension reads D2L, setup opens on its own with the term and every course filled in, and Courses drops out of the steps (Goals → Work → Life → Recruiting). **Skip, I'll fill it in by hand** goes to the usual five steps (asked again next sign-in). Sign out and Home sit in the top bar during setup. |
| 3 | Juggle reads D2L | Done | The extension reads courses, due dates (assignments, quizzes, calendar), lecture PDFs and hand-ins whenever the student opens D2L. |
| 4 | Setup lays out the whole semester | Partly | Term dates come from the **official UCalgary calendar** (no typing reading week). Courses and due dates come from **Set up from D2L**. **Gap: class times.** D2L doesn't know them; the course outline does (step 9). |
| 5 | Juggle knows holidays and reading week | Done | Fall 2026 and Winter 2027 from the registrar: term breaks, Labour Day, Truth and Reconciliation, Thanksgiving, Good Friday, Easter Monday, the exam period. No classes are planned those days. Update `src/lib/academicCalendar.ts` each year. |
| 6 | Adds their month of shifts | Partly | Setup's Work step: **upload a schedule** (PDF or photo, read into a usual week to check), type it, or skip. After setup, a roster photo **one week at a time**. **Next: a whole month at once.** |
| 7 | New lectures come in as the weeks go by | Done | **Lessons from D2L**: each PDF gets a difficulty (code decides), hours, topics (AI) and a study plan, and goes into that week's study time. Home's **How a week with Juggle works** row plays a 30 s video. |
| 8 | The first D2L read brings in due dates | Done | Read from D2L in setup and in Add to your plan. Already-handed-in work starts unticked. |
| 9 | Checks the course outline so the dates are double-checked | Partly | Uploading an outline reads deadlines, **weights and class times**. **Next:** find the outline in D2L automatically, read it, and flag any date that differs between the outline and D2L. |
| 10 | Study time is planned by priority and due dates | Done | The scheduler plans the work with the least slack first, around classes, shifts, sleep and protected time. Lessons and catch-up add to it. |
| 11 | Adds their own events | Done | **Something came up**: an event, a shift, a cancelled plan. Juggle replans and explains. |
| 12 | Has an off day, and the plan adjusts | Done | The daily check-in asks what got done; unfinished work is carried over and replanned before its due date. Missed check-ins get one calm reminder. |
| 13 | Sees a daily digest on Home | Done | What's due, what's next, the check-in, "From D2L: 2 handed in", and the weeks ahead. |
| 14 | Juggle knows if they went to class | Done | See below. |

## Did the student go to class?

**The problem.** Juggle plans around classes, but students skip, miss or have classes cancelled. If the
plan assumes every class happened, a missed lecture's material silently piles up, and a cancelled
class's free hour is wasted.

**What we don't do.** Juggle never tracks location, never checks attendance systems, and never guesses
from phone activity. It's private, often wrong, and it would make Juggle feel like surveillance.

**What we do: ask lightly, assume the best, adjust.**

1. **One question, at check-in.** The daily check-in ends with "Your classes today", each class already
   set to **Went**. One tap on Next means "went to all". A class that ended also opens the check-in on a
   day with no study blocks.
2. **No answer means "went".** Nothing changes and nobody is nagged.
3. **Missed** creates catch-up work. It takes about the class's length and is due before that course
   meets again (at least 3 days on). It's named after that week's lecture when Juggle has it, e.g.
   "FNCE 341 catch-up: Lecture 7: Options", and planned like any other study.
4. **Cancelled** frees the class's time for other work.
5. **Done is done.** Checking in the catch-up block as done closes it. Catch-up for a class long past
   drops out of the plan on its own.

Code: `src/logic/classes.ts` (which classes happen; missed classes) and the catch-up items in
`src/logic/demand.ts`. Answers are stored in `CheckIn.classes`, so Undo and a second check-in work as usual.

**Later ideas** (not built):
- **"A class is cancelled" in Something came up**, to free the time ahead of the day.
- **D2L as evidence.** D2L's table of contents marks each lecture topic as read or unread for the
  student. After a missed class, "You opened Lecture 7 on D2L. Catch-up done?" saves a tap.
- **A gentle pattern note in the weekly review**, e.g. "You missed 3 FNCE 341 classes this month.
  Recordings or office hours might help." Calm, never a score.

## What's next, in order

1. **Outline from D2L, cross-checked** (steps 4 and 9). Find each course's outline PDF in D2L Content,
   send it to the existing syllabus reader for class times and weights, and show any due date that
   differs between the outline and D2L. This finishes "lay out the whole semester".
2. **A month of shifts at once** (step 6). Roster photo or paste covering several weeks; confirm per week.
3. **Cancelled classes ahead of time** and **D2L read-status as catch-up evidence** (above).
4. **Chrome Web Store listing**, so students click "Add to Chrome" instead of Developer mode. This needs
   a privacy policy page and the store's one-time fee. The video and Get started screen then get simpler.
5. **Other schools' calendars**: `academicCalendar.ts` holds UCalgary only.

See also: `ROADMAP.md` (paid features and launch scaling), `docs/D2L-EXTENSION.md` (the extension),
`video/README.md` (re-rendering the tutorials).
