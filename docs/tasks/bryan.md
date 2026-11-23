# Juggle — Bryan Phan's build plan (README, docs, privacy, build log)

**Owner:** Bryan Phan · ENTI 333 Group 11 · Juggle

> **To Claude Code:** this file is your instructions for the whole session. Read `PROJECT.md`
> first (the whole project), then this file fully, then `AGENTS.md`. You are building **only Bryan's part**: `README.md`, `LICENSE` and the `docs/` folder.
> GitHub quality is 5% of the grade, and the blog (15%) and slides (20%) are built from this material.
> Work in plan mode: plan → approval → one task at a time → commit.

## Scope lock — read before anything else

- You may create and edit only `README.md`, `LICENSE` and files in `docs/`, **except `docs/tasks/`**
  (nobody edits the task files).
- Everything else is read-only. Read the code so you describe it accurately; never change it.
- **No front end and no app code.** Markdown, Mermaid diagrams and images only.
- Build only the tasks below.
- **Only write what's true.** Describe what's in the merged code. Mark anything partly built as
  "in progress". Never invent numbers: use the ones teammates send you. A human rewrites every page
  in their own words before it's final, because the course penalizes unrevised AI text.

## Step 0 — the human does this once

1. After Shahadan's starter repo is up: `git pull origin main`, then `git checkout -b bryan/docs`.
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
      "Edit(/src/playbooks/**)",
      "Edit(/api/integrations/**)",
      "Edit(/tests/**)",
      "Edit(/seed/**)",
      "Edit(/docs/tasks/**)"
    ]
  }
}
```

## Phase 1 (Mon – Wed Nov 25)

**Task 1 — license + build log.** `LICENSE`: MIT, 2026, "Juggle contributors (ENTI 333 Group 11)".
`docs/prompts.md`: the running log the blog needs. One table row per entry:
`| Date | Who | Tool | What we asked | What happened | Screenshot |`, with images in
`docs/images/prompts/`. Update it daily from what teammates send.

**Task 2 — privacy page content.** `docs/privacy.md`, plain-language and accurate to the code:
what we store (in Supabase), what the AI sees (only demo data on the free Gemini key; images and
documents are not stored), Alberta PIPA principles (consent, minimum data, access, deletion), no
selling or ads, one-click export and delete, career-centre data opt-in and aggregated with a
minimum of 10, and a contact email. Shahadan shows this on `/privacy`.

## Phase 2–3 (Wed – Sat Nov 28)

**Task 3 — docs, one page per area** (read the merged code for each):
- `docs/PRD.md`: Abdul's final PRD, pasted exactly as he sends it.
- `docs/architecture.md`: a Mermaid diagram (browser PWA → Supabase; browser → Vercel `api/ai` →
  Gemini; `api/integrations` → Resend, Stripe test, Google Calendar, MCP clients; the nightly cron;
  `src/logic` + `src/playbooks` running in the browser) plus a folder → purpose → owner table.
- `docs/how-it-works.md`: the workload model in plain English (the 40.5 h example, why week 9 shows
  111%), both schedulers and their guarantees, rebalance + undo, carry-over, learned pace.
- `docs/ai.md`: where AI is used (syllabus, roster, postings, explanations, drafts, mock interviews)
  and where it isn't (scheduling, maths, notification rules), plus every guardrail.
- `docs/features.md`: one section per feature (PRD FR numbers) with status: done, in progress, or roadmap.
- `docs/testing.md`: William's real numbers and Aniruddha's accuracy %.
- `docs/api.md`: every endpoint in `api/ai/` and `api/integrations/` (method, input, output, auth).

## Phase 4 (Sat Nov 28 – Mon Nov 30)

**Task 4 — user guide + README.** `docs/user-guide.md`: a walkthrough with screenshots of every
screen from the live app (`docs/images/`). `README.md`, in this order: name + one-line pitch → live
link + a GIF of Crunch Radar → the problem in 3 sentences (CUSC numbers from the PRD) → features →
how it works (link) → tech stack → run locally (`npm install`, `.env` from `.env.example`,
`vercel dev`) → how AI was used to build it (Claude Code, Codex; link to `docs/prompts.md`) → team
and roles (all 7 full names) → "Built for ENTI 333 Generative AI and Prompting, Haskayne School of
Business, University of Calgary, Fall 2026" → roadmap → license.

Done when a classmate who's never seen the project can understand it and run it locally from the
README alone. Test this with one person.

## After each task

Commit → push → the human opens a PR and posts "PR ready". Final README by **Mon Nov 30** so the
GitHub link is ready for the Dec 3 submission.
