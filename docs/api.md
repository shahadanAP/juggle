# API reference

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

Inventory of endpoint files on `main` at `57bd91a`. Serverless endpoints require their respective environment variables; presence of a file does not establish a deployed or functional service. Underscore-prefixed folders contain helpers, not routes. Request and response types are defined in `src/types/index.ts` and validation schemas in `api/ai/_lib/schemas.ts`.

| Method and endpoint | Input | Output | Authentication |
| --- | --- | --- | --- |
| POST `/api/ai/syllabus` | JSON: exactly one of `fileBase64` (PDF) or `text`; optional `termHint` | Extracted syllabus, meetings and deliverables | Demo caller supported; limits apply |
| POST `/api/ai/roster` | JSON: `imageBase64`, `mimeType`, `rosterName`, Monday `weekStart` | Extracted shifts and warnings | Signed-in bearer token |
| POST `/api/ai/posting` | JSON: exactly one of `text` or `url` | Company, role, deadline, hours and warnings | Signed-in bearer token |
| POST `/api/ai/explain` | JSON: `change`, `diff`, `goals` | Explanation and source, JSON or server-sent events with `Accept: text/event-stream` | Demo caller supported; limits/fallback apply |
| GET `/api/integrations/health` | None | Database status and time; 200 or 503 | No user token in handler |
| GET `/api/integrations/nightly` | Scheduled request | Counts of users, emails, skips and failures | Cron secret |
| POST `/api/integrations/calendar/token` | No body required | Calendar token and feed path | Signed-in bearer token |
| GET, HEAD `/api/integrations/calendar/[token]` | Token in path | iCalendar feed | Feed token in path |
| GET, POST `/api/integrations/unsubscribe` | Signed `token` query parameter | Confirmation page or empty success response | Signed unsubscribe token |
| POST `/api/integrations/upgrade-intent` | No body required | Upgrade-intent timestamp, pilot and checkout flags | Signed-in bearer token |
| POST `/api/integrations/stripe/checkout` | JSON `plan`: `yearly` or `monthly` | Stripe test checkout URL | Signed-in bearer token; server requires test-mode configuration |
| POST `/api/integrations/stripe/webhook` | Stripe event and signature | Receipt acknowledgement | Stripe signature verification |

These endpoints validate requests and may return 4xx/5xx errors; see individual handlers for exact fields and status codes. Treat calendar and unsubscribe tokens like passwords. Planned AI draft, interview, Google Calendar sync, D2L and MCP endpoints were not present in the inspected checkout.
