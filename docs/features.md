# Feature status

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

Status is based on the checked-in files at `57bd91a` and the November 26 QA round, not verification of the current deployment. “In progress” includes code or a screen without verified end-to-end behavior. Requirement IDs refer to `PROJECT.md`; the final PRD has not yet been supplied.

| Requirement | Area | Status and evidence |
| --- | --- | --- |
| FR-01–03 | Sign-in, goals and setup | In progress: app and setup code exist; new-user flow needs end-to-end QA. |
| FR-04 | Syllabus, roster and posting imports | In progress: endpoints and UI exist; external AI configuration and accuracy need verification. |
| FR-05 | Crunch Radar | In progress: workload logic exists; selected demo checks passed on Nov 26; See fixes had one reported failure. |
| FR-06–07 | Schedule and rebalance | In progress: logic and UI exist; selected rebalance/undo demo checks passed. |
| FR-08 | Notifications | In progress: rules and nightly endpoint exist; Tristan reported email was limited to a test recipient in the demo. |
| FR-09 | Mock interviews | In progress: screen exists; planned AI endpoints absent in this checkout. |
| FR-10–11 | Review, pace, what-if | In progress: logic/screens exist; what-if no-save check passed in the first round. |
| FR-12–13 | Application pipeline and grades | In progress: screens exist; three related checks were marked not built in the Nov 26 round. |
| FR-14–15 | Calendar sync and message drafts | In progress: screens or planned contracts do not establish end-to-end integration. |
| FR-16–21 | Cohorts, packs, retrospective, buddy, D2L, assistant connector | Roadmap / partial screens; verify each implementation and consent controls. |
| FR-22–24 | Google sign-in, test payment, check-in | In progress: parts of UI and test-payment backend exist; verify configuration and end-to-end behavior. |
