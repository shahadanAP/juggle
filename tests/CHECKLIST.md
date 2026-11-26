# Juggle manual QA checklist (Task 10)

Hand-run checks of the real app, done before the freeze (Sun Nov 29, 6 pm). The automated tests in
`tests/` cover the maths and the endpoints; this list covers what only a person can see: does each
screen work, read clearly and behave on a phone?

**Where to test:** the live app at <https://juggle-delta.vercel.app>, or a PR's Vercel preview link
when a check is about that PR. Test on a phone (or a browser window 375 px wide) **and** on a laptop.

**How to fill it in:** one column per test round (Thu = first round, on the live app in demo mode). Add a new column (with the date or PR number) each
time you re-test after a fix.

| Mark | Meaning |
| --- | --- |
| ✅ | Pass |
| ❌ #12 | Fail, logged as GitHub issue #12 (always add the issue number) |
| ⏭️ | Not built yet, so not testable this round |
| — | Doesn't apply on this device |

Every ❌ gets a GitHub issue using the template at the bottom, with the owner tagged.

---

## A. Every screen: phone, desktop, accessibility

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | Phone layout (375 px) | Open each main screen (Home, Week, Pipeline, Grades, Settings, More) on a phone or a 375 px window | Nothing cut off, no sideways scrolling, buttons easy to tap | Shahadan | ✅ | | |
| A2 | Desktop layout | Same screens on a laptop, full-width window | Layout uses the space, nothing stretched or overlapping | Shahadan | | | |
| A3 | Status has text, not just colour | Look at Crunch Radar weeks and plan statuses | Every green / amber / red also has a word or icon (e.g. "Crunch week") | Shahadan | | | |
| A4 | Keyboard only | Unplug the mouse (or don't touch it). Tab through Home, add an event, Undo | Every button reachable with Tab, Enter works, you can always see where focus is | Shahadan | | | |
| A5 | Lighthouse Accessibility ≥ 90 | Chrome → right-click → Inspect → Lighthouse → Mobile → Analyze, on Home (demo loaded) | Accessibility score is 90 or more | Shahadan | | | |
| A6 | Lighthouse PWA ≥ 90 / installable | Same Lighthouse run; then on a phone use "Add to Home Screen" | Installable, opens from the home screen like an app | Shahadan | | | |
| A7 | No blank or stuck screens | While testing everything below, watch for blank pages, endless spinners or raw error text | Always an empty, loading or friendly error state | Shahadan | ✅ | | |

## B. First run: onboarding and the demo

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | Setup in under 10 minutes | Time a classmate who has never seen Juggle: sign up → goals → courses → work → plan | A plan appears in under 10 min, without you helping. Write the time here: ____ | Shahadan, Prajnya | | | |
| B2 | "Try the demo" in under 3 s | Signed out, private window, tap "Try the demo", start a stopwatch | Priya's plan and Crunch Radar show in under 3 s | Shahadan | ✅ 0.1 s | | |
| B3 | Demo saves nothing | In the demo add an event, then close the tab and reopen the site | Back to the landing page; nothing from the demo was kept | Shahadan | ✅ | | |
| B4 | Setup checks warn early | In onboarding, enter a course whose weights add to 90 %, and sleep of 3 h | Clear, calm warning shown before the plan is made | Prajnya | | | |
| B5 | 24 h work warning | Onboarding with "international student" on and 26 h of off-campus shifts in a week | A plain warning about the 24 h limit for that week (not a scary or blaming one) | Prajnya, Abdul | | | |

## C. Imports: syllabus, roster, postings

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | Syllabus PDF → confirm table | Import a PDF from `seed/syllabi/` (demo mode), e.g. `CPSC351_F25.pdf` | A table of deliverables appears to confirm **before** anything is saved; compare with `seed/syllabi/labels.json` | Aniruddha, Shahadan | | | |
| C2 | Low-confidence rows stand out | Look at the confirm table from C1 | Uncertain rows are highlighted with text, not just colour | Shahadan | | | |
| C3 | TBA deadlines handled | Import `DSGN241_F25.pdf` (has items with no date) | TBA items shown as TBA, not given a made-up date | Aniruddha | | | |
| C4 | Roster photo → own shifts only | Import `seed/rosters/r01_*` with the roster name from `seed/rosters/labels.json` | Only that person's shifts appear, matching the labels; confirm before saving | Aniruddha, Shahadan | | | |
| C5 | Hard roster photos | Repeat C4 with `r13_photo_blurry.jpg` and `r12_photo_glare.jpg` | Either correct shifts, or a clear "couldn't read this" message; never silently wrong | Aniruddha | | | |
| C6 | Posting paste | Paste a job posting's text | Company, role and deadline filled in to confirm | Aniruddha | | | |
| C7 | Posting URL | Paste a job posting link | Same as C6, or a friendly message if the site can't be read | Aniruddha | | | |

## D. Crunch Radar and Auto-Rebalance

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | Red week with ⚡ | Demo (Priya): look at week 9 (Oct 26) on the Crunch Radar | Week 9 is a crunch week (red + text) with a ⚡ same-day flag on Oct 30 | Abdul, Shahadan | ✅ | | |
| D2 | "est." on future weeks | Look at weeks after week 8 | Weeks with projected shifts are marked "est." | Shahadan | ✅ | | |
| D3 | See fixes | Tap "See fixes" on the red week | Concrete suggestions (e.g. start a prep earlier) with hours moved; applying one updates the radar | Abdul, Shahadan | ❌ see Bugs found | | |
| D4 | Add event → diff | Add a 3 h event on top of a study block this week | A list of exactly what moved (from → to) appears | Abdul, Shahadan | ✅ | | |
| D5 | Streamed explanation | Watch the explanation after D4 | 1–3 plain sentences appear (streaming in, or a quick template); never mentions grades or job offers | Aniruddha | ✅ template | | |
| D6 | Undo is exact | Tap Undo after D4 | Plan is exactly as before: same blocks, same times | Abdul, Shahadan | ✅ | | |
| D7 | Protected time never touched | After D4, check Sunday family time and sleep | Nothing was placed in protected time or sleep | Abdul | ✅ | | |
| D8 | Unplaced hours shown | Add a huge event (e.g. 3 full days) right before a deadline | "Unplaced hours" shown with ranked options, never hidden | Abdul, Shahadan | ✅ | | |

## E. Daily check-in, weekly review, What-if

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | Check-in carry-over | On Today, mark one block "not done" and one "partly" | Unfinished hours reappear later in the plan (partly = about half) | Abdul, Shahadan | | | |
| E2 | Weekly review changes estimates | Do a Sunday review saying a task took much longer than planned | Future estimates for that kind of work go up a bit | Abdul, Shahadan | | | |
| E3 | What-if saves nothing | Try a What-if (e.g. add a shift), look at the before/after, then leave without saving | The real plan and radar are unchanged | Abdul, Shahadan | ✅ | | |

## F. Pipeline, grades, messages, mock interviews

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | Pipeline drag | Drag an application from Researching to Applied (and try it with the keyboard too) | Card moves and stays there after a reload | Shahadan, Prajnya | ⏭️ | | |
| F2 | Follow-up draft | An application applied 7+ days ago → follow-up | A follow-up reminder appears with a sensible draft email to edit | Prajnya, Aniruddha | ⏭️ | | |
| F3 | Grades "needed %" | Enter a midterm mark (e.g. 70 % on a 25 % midterm, aiming for B) | Shows the average needed on the rest (here 76.7 %) | Prajnya, Shahadan | ⏭️ | | |
| F4 | Manager message draft | Ask for a shift-change message to a manager | A polite, editable draft; nothing is sent automatically | Aniruddha | | | |
| F5 | Mock interview scores | Answer one practice question | Scores for structure, specificity, relevance, clarity (1–5) and one suggested rewrite | Aniruddha | | | |

## G. Calendars and payments

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | .ics feed in Google Calendar | Settings → copy calendar link → Google Calendar → Add calendar → From URL | Study blocks appear at the right times (Calgary time) | Tristan, Prajnya | | | |
| G2 | .ics feed in Apple Calendar | Same link in Apple Calendar → File → New Calendar Subscription | Same as G1 | Tristan, Prajnya | | | |
| G3 | Google Calendar sync | Settings → connect Google → sync; then move a block in Juggle and sync again | A "Juggle" calendar appears; the change shows within 2 minutes | Tristan | | | |
| G4 | Stripe test checkout | Pricing → Upgrade → pay with test card `4242 4242 4242 4242`, any future date, any CVC | Checkout is in **test mode**; after paying, the account shows Pro | Tristan | | | |

## H. Emails and sharing

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | Crunch email | Account with a week that newly turns red ≥ 14 days ahead; wait for (or ask Tristan to run) the nightly job | One calm email about that week | Tristan, Prajnya | | | |
| H2 | Deadline email | A deliverable due in 3 days | One reminder email | Tristan, Prajnya | | | |
| H3 | Sunday review email | Sunday, with weekly review reminders on | One reminder email | Tristan, Prajnya | | | |
| H4 | Max 1 email a day | Set up H1–H3 for the same day | Only one email arrives that day | Prajnya, Tristan | | | |
| H5 | Unsubscribe | Click "unsubscribe" in any Juggle email | Emails turn off; Settings shows email off | Tristan | | | |
| H6 | Buddy link | Settings → share with a buddy → open the link in a private window | Shows only name, this week and a completion %; no courses, shifts or applications | Tristan, Shahadan | | | |
| H7 | Career-centre cohort, under 10 | Cohort with fewer than 10 members → open its stats | Only the member count; no percentages or weeks | Tristan, Prajnya | | | |
| H8 | Career-centre cohort, 10 or more | Cohort with 10+ members | On-track % and crunch weeks shown; no individual names | Tristan, Prajnya | | | |

## I. Imports, assistant connector, your data

| # | Check | How to test | Pass if | Owner | Thu | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| I1 | D2L calendar import | Paste a D2L (or any) calendar `https://…ics` link | Deliverables matched to courses, shown in a confirm table with weight 0 to fill in | Prajnya, Tristan | | | |
| I2 | AI-assistant connector is read-only | Settings → create an assistant token; connect it (or ask Tristan to demo) | Can read the radar, this week and deadlines; has no way to change anything | Tristan | | | |
| I3 | Export my data | Settings → export | A file downloads with your plan data | Shahadan | | | |
| I4 | Delete my data | Test account → delete data → sign in again | Everything is gone; you start fresh | Shahadan | | | |
| I5 | No console errors | Chrome → Inspect → Console, while clicking through A–I | No red errors | Everyone | ✅ | | |

---

## Results

| Round | Checks run | ✅ Pass | ❌ Fail | ⏭️ Not built | Pass rate (✅ ÷ run) |
| --- | --- | --- | --- | --- | --- |
| Thu (demo, live app) | 14 | 13 | 1 | 3 | 93 % |
| Sat | | | | | |
| Sun | | | | | |

Send Bryan the Sunday pass rate for the blog, together with the automated test numbers.

## Bugs found

**D3 (Thu, Abdul, `suggestFixes`):** in the demo, "See fixes" for week 14 offers "Start ENTI 333 Final
exam prep in week 13 (moves 0.5 h)", but Apply answers "Week 13 has no free study time left for this."
The radar shows week 13 at 67 %, but it was Thursday evening, so most of that week was already past.
The suggestion seems to count time that has already gone; it may need the current time, or should
skip the current week. Nothing breaks and the message is calm, but it offers a fix that can't work.

## Bug report template (copy into a new GitHub issue)

```
Title: [QA <check #>] <what went wrong, in a few words>

Where: <live app or PR preview link>, <phone or laptop>, <browser>
Steps:
1.
2.
3.
Expected: <what the "Pass if" column says>
Actual: <what happened>
Screenshot: <drag it in here>
Owner: @<owner's GitHub name>
```
