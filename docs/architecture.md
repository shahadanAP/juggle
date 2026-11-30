# Architecture

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

This describes the code on `main` at commit `57bd91a`, not a guarantee about a particular deployment. Integrations need configuration and some planned endpoints are not present.

```mermaid
flowchart TD
  B["Browser: React app"] --> L["Scheduling and playbooks"]
  B --> S["Supabase: auth and state"]
  B --> A["Vercel AI endpoints"]
  A --> G["Gemini"]
  B --> I["Vercel integration endpoints"]
  C["Scheduled job"] --> I
  I --> R["Resend and Stripe test mode"]
  I --> S
```

| Area | Purpose | Owner |
| --- | --- | --- |
| `src/pages`, `src/components`, `src/lib` | Interface, app state, persistence | Shahadan |
| `src/logic` | Capacity, scheduling and replanning | Abdul Majid |
| `src/playbooks` | Setup, calendar export and notification rules | Prajnya |
| `api/ai` | AI extraction and explanations | Aniruddha |
| `api/integrations` | Calendar feed, email, test checkout and helpers | Tristan |
| `tests`, `seed` | Test fixtures, evaluations and QA | William |
| `README.md`, `docs` | Documentation | Bryan |

Google Calendar sync, cohort, buddy, D2L and MCP integration endpoints are in the project brief but not present under `api/integrations` at this commit. Their UI or types do not by themselves establish a working integration. Check the latest code before updating the diagram.
