# Juggle build kit: start here (Group 11)

## What this is

One plan file per person. You give your file to Claude Code (or Codex), and your agent builds
**only your part**. It won't touch anyone else's files. Together the 7 files build the **whole
PRD**: the MVP, version 1.1 and the later features, in 4 phases.

| Person | Your file | Your folder | Your part |
| --- | --- | --- | --- |
| Shahadan Akkaparamban | `docs/tasks/shahadan.md` | repo setup + **all front end** | Setup, every screen, saving data, merging |
| Abdul Majid Parappathiyil | `docs/tasks/abdul.md` | `src/logic/` | Workload model, both schedulers, rebalance, carry-over, pace, what-if |
| Aniruddha Khan | `docs/tasks/aniruddha.md` | `api/ai/` | Syllabus, roster photo, postings, explanations, drafts, mock interviews |
| Prajnya Moola | `docs/tasks/prajnya.md` | `src/playbooks/` | Playbooks, input checks, email rules, grades, pipeline, packs, D2L import, retrospective |
| Tristan McKenzie | `docs/tasks/tristan.md` | `api/integrations/` | Calendar feed, emails + nightly job, Stripe test, Google Calendar, cohorts, buddy, AI connector |
| William Erickson | `docs/tasks/william.md` | `seed/`, `tests/` | Demo data, real syllabi + rosters, all tests, QA checklist |
| Bryan Phan | `docs/tasks/bryan.md` | `README.md`, `docs/` | README, docs, privacy page, prompt log |

Front end = Shahadan only. Nobody else writes screens, components or styling.

## How to start (everyone except Shahadan)

1. Wait for Shahadan's message: "Starter repo is up." (Mon Nov 23)
2. `git clone <repo>` (first time) or `git pull origin main`.
3. Create a branch: `git checkout -b <yourname>/<task>`.
4. Copy the JSON block from **Step 0** of your file into `.claude/settings.local.json` in the repo
   root. This is your lock: Claude Code can't edit other people's files.
5. Open Claude Code **in the repo root** and type:
   `Read @PROJECT.md and @docs/tasks/<yourname>.md. Tell me my tasks phase by phase, then start the first one in plan mode.`
6. When a task is done, push and open a pull request. Post "PR ready: <title>" in the group chat.

## Rules everyone follows

- Only your folder. If your agent needs a change in someone else's file, ask that person.
- Don't add npm packages, tables or env vars yourself. Ask Shahadan.
- No keys in GitHub. `.env` stays on your laptop.
- Pro usage limits: one task per session, plan mode, `/clear` between tasks, check `/usage`.
- Send Bryan your best prompt plus a screenshot after each task (the blog needs them).

## Timeline

| Phase | When | What |
| --- | --- | --- |
| 1. Core demo path | Mon Nov 23 – Wed Nov 25 | Syllabus → Crunch Radar → rebalance + AI explanation → undo |
| 2. Rest of the MVP | Wed Nov 25 – Thu Nov 26 | Full scheduler, roster photos, postings, check-in, emails, calendar feed |
| 3. Version 1.1 | Thu Nov 26 – Sat Nov 28 | Weekly review + pace, What-if, pipeline, grades, drafts, mock interviews, Google sync, Stripe test |
| 4. Later features | Sat Nov 28 – Sun Nov 29 noon | Career-centre dashboard, packs, retrospective, buddy, D2L import, AI connector |
| **Freeze** | **Sun Nov 29, 6 pm** | Final merge → ultrareview → bug fixes only. Video Sun night, rehearsal Mon. |
