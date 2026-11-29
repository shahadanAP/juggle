# AI in Juggle

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

The checked-in server code has four AI endpoints: syllabus extraction, roster extraction, job-posting extraction and explanations of plan changes. Each uses Gemini through server-side code. Syllabus and explanation support a demo caller; roster and posting require a signed-in user. Imports should be checked by the user before saving.

Scheduling, workload calculations and notification rules are deterministic TypeScript in `src/logic` and `src/playbooks`, rather than decisions made by the model. The explanation endpoint can fall back to a template when AI is slow, unavailable or over a usage limit; it can stream a response.

Request schemas validate inputs. Image size and type checks, output validation, timeouts, limits and posting URL fetch restrictions are implemented in `api/ai/_lib`. Review the implementation before claiming a specific guardrail is exhaustive. Streaming may emit chunks before final output validation; do not assume all streamed text is screened before display.

The brief also proposes AI drafts and mock interview endpoints, but they are not present in this checkout's `api/ai` directory. UI screens or other branches do not establish that they are connected in the deployed app. Accuracy figures have not been supplied to Bryan in the evidence reviewed; do not invent them.

The team's stated policy is to use only demo data with its free Gemini key. The endpoints accept user-provided content; that policy is not the same as proof that all real data is automatically blocked. Confirm provider retention and deployment configuration separately.
