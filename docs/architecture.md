# Talentz architecture

Status: app scaffolded (plan task 1). Update this file after each big feature.

## Overview
A single Next.js (App Router, TypeScript) app serves:
- the practitioner dashboard (signed in with Better Auth magic links),
- the respondent survey pages (public, reached by private token links),
- server actions / route handlers for the API.

Postgres stores all data, accessed through Drizzle ORM. Email goes out over plain SMTP. AI is an optional module called only when the org has supplied an API key.

## Components
| Part | Choice | Notes |
|---|---|---|
| UI | Next.js, Tailwind, shadcn/ui | Charts with a shadcn-compatible chart library |
| Auth | Better Auth, email magic links | Practitioners only; respondents never sign in |
| Database | Postgres + Drizzle ORM | Migrations checked into the repo |
| Email | SMTP (nodemailer) | Mailpit in Docker Compose for local dev |
| AI (optional) | Org's own API key | Keyword grouping fallback when absent |
| Reports | Browser charts + PDF export | shadcn/ui charts; PDF via print styles and the browser's Save as PDF |
| Self-host | Docker Compose | app + postgres + mailpit |
| Demo | Vercel + free hosted Postgres | Seeded sample data |

## Data model (first draft)
- **organization**: id, name, ai_provider, ai_key (encrypted), created_at
- **user**: practitioner accounts (Better Auth tables), linked to organization
- **template**: id, org_id (null for bundled), name, kind (competency | pulse), license
- **assessment**: id, org_id, template_id, name, status (draft | open | closed), round, parent_assessment_id (for reruns), close_at
- **competency / theme**: id, assessment_id, name, target_level, order
- **item**: id, assessment_id, competency_id, type (rating | comment), text, scale, order
- **invite**: id, assessment_id, email, group_tag, token_hash, sent_at, used (yes/no only, no submit time)
- **draft_answer**: in-progress answers keyed to the invite; deleted when the response is submitted
- **response**: id, assessment_id, group_tag, submitted_on (date only; no invite or email link)
- **answer**: id, response_id, item_id, value
- **action_plan**: id, assessment_id, content, generated_by (template | ai)

## Key rules
- **Private links:** tokens are random and stored only as hashes. A token can submit once.
- **Anonymity:** responses do not reference the invite or email. The invite only records that it was used. Any aggregate (overall or per group) with fewer than 5 responses is withheld on the server.
- **Scoring:** plain deterministic math (means, distributions, gap = target - score). No AI in scoring.
- **No timing link:** invites never store a submit time and responses store only the date, so the two can't be matched by time.
- **AI:** optional; Anthropic only in V1, behind a provider interface; never required for any flow. Comments sent to AI are stripped of names where possible.

## Deployment
- `docker compose up` runs the app, Postgres and Mailpit with no third-party accounts.
- One-click "Deploy to Vercel" button that provisions a free Neon Postgres database.
- Demo on Vercel with seeded sample data.

## Code layout
- `src/app/`: Next.js App Router pages and layouts.
- `src/components/ui/`: shadcn/ui components (copied into the repo, edited freely).
- `src/lib/`: shared helpers.
- `src/**/*.test.ts(x)`: Vitest unit and component tests, next to the code they test.
- `e2e/`: Playwright browser tests, run against a production build.
- `.github/workflows/ci.yml`: the pull request check (lint, type check, unit tests, build, browser tests).
- Fonts use the system font stack so builds and self-hosted installs need no font downloads.

