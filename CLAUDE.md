# Talentz

## Goal
Open-source change tool for talent practitioners (OD, talent, L&D, HR business partners, consultants), often on lean teams. Diagnosis and impact measurement are mostly manual today (survey tools, Excel, PowerPoint). Release 1 (MVP): a practitioner sets up an assessment from a template or from scratch, collects responses from a team through private links, and gets scoring, gap analysis, comment themes, a report and an action plan without help, then reruns it later to show change.
Full spec: docs/spec.md

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui
- Postgres + Drizzle ORM
- Better Auth with email magic links (practitioners only)
- Plain SMTP via nodemailer (no vendor email API)
- Self-host: Docker Compose. Demo: Vercel + free hosted Postgres.
- Optional AI: org supplies its own API key; keyword grouping fallback.
Do not add new frameworks, services or paid dependencies without asking. Prefer free, self-hostable parts.

## Architecture
See docs/architecture.md. One Next.js app serves the practitioner dashboard, the respondent survey pages and the API. Postgres holds orgs, assessments, templates, invites, responses and reports. Scoring is plain, deterministic math; AI is an optional add-on, never required.

## Non-negotiables
- Respondents never need an account. Each gets a unique, unguessable private link.
- Never show group results, comments or breakdowns for fewer than 5 responses (the anonymity floor). Enforce this on the server, not just in the UI.
- Never store respondent identity alongside answers in a way that lets a practitioner link the two.
- The app must work fully with no AI key set.
- Everything must run from `docker compose up` with no third-party accounts.

## Design
- Clean, calm, professional. Practitioners show these reports to leaders.
- shadcn/ui components and Tailwind defaults; no extra UI libraries.
- Accessible: keyboard navigable, sufficient contrast, labelled charts.
- Plain-language copy; avoid HR jargon in respondent-facing pages.

## Rules
- Never push directly to main. Branch per feature: feature/<name>; fixes: fix/<name>.
- Open a PR for every feature; small fixes can be one commit.
- Never commit .env or secrets. Add new env vars to .env.example with a comment.
- Write or update tests for every feature.
- Code is MIT. Bundled templates are CC BY 4.0. Never bundle third-party competency models (e.g. ATD's) without a license.

## Commands
Needs Node 22 or newer. Run `npm install` first.
- Dev server (http://localhost:3000): npm run dev
- Unit and component tests (Vitest): npm test (database tests run only when DATABASE_URL is set)
- Browser tests (Playwright, needs a build, the database and Mailpit): docker compose up -d db mailpit, npm run db:migrate, npm run build, then npm run test:e2e with .env loaded
  - First time only: npx playwright install chromium
- Lint: npm run lint
- Type check: npm run typecheck (generates Next.js route types first)
- Production build: npm run build
- Add a shadcn/ui component: npx shadcn@latest add <name>
- Local stack (app, Postgres, Mailpit): docker compose up
  - App http://localhost:3000, mail inbox http://localhost:8025
  - Sample data: docker compose run --rm migrate npm run db:seed
- Database only, for npm run dev: docker compose up db mailpit (then cp .env.example .env)
- Change the schema: edit src/db/schema.ts, then npm run db:generate and commit drizzle/
- Apply migrations / load sample data locally: npm run db:migrate / npm run db:seed
- CI: .github/workflows/ci.yml runs lint, type check, unit tests, migration checks, build, browser tests (in three parts at once) and a Docker Compose start-up on every pull request. Container images come from mirror.gcr.io, with public.ecr.aws as the fallback in CI (.github/pull-images.sh); not Docker Hub, which limits downloads.

## Claude Code setup
Hooks, deny rules, MCP servers, plugins, subagents and the GitHub Action are described in docs/claude-code.md.
- A Stop hook runs lint, type check and unit tests when code changed; finish only when they pass. A command guard blocks secrets in commits, pushes to main and destructive SQL on hosted databases. Don't work around either; fix the cause or ask.
- Use the subagents in .claude/agents/: anonymity-reviewer for any change touching responses, results, comments, groups, invites, reruns, AI or the schema; accessibility-tester for any UI change; docs-updater after each feature or fix.
- Neon MCP is read-only on purpose. Never point Claude at real survey data; use the demo or local database.
- Scheduled routine drafts: docs/claude-routines.md.

## Docs to keep current
When a feature people use is added or changed, update its guide in src/content/help and, for a new page, src/lib/help/page-guides.ts (see docs/help-guides.md).
After each feature, update docs/changelog.md, docs/project-status.md, and docs/architecture.md if the design changed. End every session by updating docs/project-status.md.

## Lessons learned
- (Add a line here every time Claude makes a mistake.)
- Next.js here is v16+, newer than most training data. Check node_modules/next/dist/docs/ before using an API (see AGENTS.md).
- Every dashboard page and server action starts with requirePractitioner() (src/lib/auth/session.ts) and passes its orgId to the src/lib/data/ functions; never take an org id from the browser.
- Never reuse wording from proprietary surveys (e.g. Gallup Q12) in templates or sample data; write original statements.
- A `pull_request_target` workflow failed to start here (startup_failure, no jobs). Trigger repo automation on `push` to main instead, as ci.yml and readme.yml do.
- Run the type check from a clean checkout (no .next/) before pushing; generated route types hid a CI failure once.
