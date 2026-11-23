@PROJECT.md
@AGENTS.md

## Extra notes for Claude Code

- At the start of a session, the human tells you whose task you are doing. Read that person's
  `docs/tasks/<name>.md`, plus `docs/CONTRACTS.md` and `src/types/index.ts`, before writing code.
- Use plan mode first: show the plan and wait for approval before editing files.
- Stay inside that person's folders (see the ownership table in AGENTS.md). Each person also has
  a `.claude/settings.local.json` that blocks edits to other people's folders. If an edit is
  blocked, don't work around it. Tell the human what you needed.
- When a task is done: run `npm test`, commit, push the branch, and remind the human to open a
  pull request and send their best prompt plus a screenshot to Bryan.
