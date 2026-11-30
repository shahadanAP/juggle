# User guide

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

This guide follows the checked-in routes at `57bd91a`. Screens and integrations may change; the latest live demo must be checked and screenshots added before submission.

1. Open [Juggle](https://juggle-delta.vercel.app/) on a computer or phone. Choose the demo to explore with sample information, or sign in when an account is configured.
2. Use **Start** to set up a semester and goals. Add courses, classes, shifts and protected time as prompted. Review any warnings before continuing.
3. Open **Home** or **Today** to see the current plan and actions. **Week** shows the schedule. The radar compares expected work with free time; labels accompany its colors.
4. Use **Import** to explore syllabus, roster or job-posting import. Only use demo data; review and correct extracted fields before saving. AI functions require server configuration, and some require sign-in.
5. Explore study preferences, check-in, weekly review and **What-if** when available. Look at the proposed changes before accepting them; undo is available in the relevant flow.
6. Explore the applications pipeline, grades, message, interview and retrospective screens. A visible screen does not mean every backend integration is ready.
7. In **Settings**, export the current plan if needed. Delete my data removes the saved plan after confirmation but does not remove all account and service records; see [privacy](privacy.md).

## Screenshots and verification still needed

Capture the final, non-sensitive demo screens into `docs/images/` after the design stabilizes: start, home, today, week/radar, import, study, what-if, review, pipeline, grades, message, interview, pricing, settings and privacy. Review the other routes listed in `src/App.tsx` as applicable. Do not include account identifiers, private documents or secrets. Ask a classmate unfamiliar with the project to follow the README and record any setup or navigation problems.
