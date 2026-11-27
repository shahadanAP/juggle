# Juggle

Juggle is a student-built semester planner for balancing courses, work shifts and internship applications.

[Open the demo](https://juggle-delta.vercel.app/) · [User guide](docs/user-guide.md) · [How it works](docs/how-it-works.md)

Students often keep assignments, work schedules and job applications in separate places. Juggle brings them together and highlights weeks when planned work may exceed available time. It is an ENTI 333 prototype, so features and integrations may still be under development.

## Features

- **Crunch Radar:** estimates demand and free time across the semester.
- **Planning and rebalance:** schedules work, displays changes and identifies work that could not be placed.
- **Imports:** AI-assisted syllabus, roster and job-posting extraction where configured; review results before saving.
- **Additional screens:** check-ins, review, what-if, grades and applications. See [feature status](docs/features.md) for caveats.
- **Your data:** export a plan or delete the saved plan; see [privacy](docs/privacy.md) for limits.

## How it works

Scheduling and workload calculations use TypeScript; Gemini is used by server-side endpoints to extract or explain information. See [how it works](docs/how-it-works.md), [architecture](docs/architecture.md), and [AI](docs/ai.md).

## Stack

React, TypeScript, Vite, Tailwind CSS, Supabase, Vercel serverless functions, Gemini, Resend, Stripe test mode, Vitest and fast-check. Versions are in `package.json`.

## Run locally

1. Install Node.js **22 or newer**, npm and Git.
2. Clone this repository and run `npm install`.
3. Copy `.env.example` to `.env`. The demo can run without Supabase; sign-in, saving, AI and other integrations require the relevant configured credentials. Never commit `.env` or share secrets.
4. Run `npm run dev` for the Vite frontend. For the frontend and serverless API together, use Vercel CLI's `vercel dev` after configuring the project and environment.
5. Visit the local address printed by the command. Use sample data for the demo.

Run `npm run typecheck` and `npm test` for checks. The exact commands and settings for each service are in [API](docs/api.md). Not every integration is available without external accounts or credentials.

## How AI helped us build it

The team uses AI coding tools including Claude Code and Codex, with human review. The [build log](docs/prompts.md) records contributed prompts, outcomes and supporting evidence; it is still being collected.

## Team

| Member | Responsibility |
| --- | --- |
| Shahadan Akkaparamban | Frontend, project setup and integration |
| Abdul Majid Parappathiyil | Scheduling and workload logic |
| Aniruddha Khan | AI endpoints |
| Prajnya Moola | Playbooks and rules |
| Tristan McKenzie | Integrations |
| William Erickson | Test data and quality assurance |
| Bryan Phan | Documentation and build log |

Built for ENTI 333 Generative AI and Prompting, Haskayne School of Business, University of Calgary, Fall 2026.

## Roadmap

Integrate and validate remaining features; confirm privacy, accessibility and deployment behavior; complete the user guide and collect project evidence. See [features](docs/features.md).

## License

[MIT](LICENSE).
