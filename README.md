# Talentz

Open-source assessment and impact-measurement tools for organization development (OD) and talent practitioners.

Talentz helps in-house OD and talent teams in mid-sized organizations diagnose their teams and show the impact of their work, without an enterprise HR software budget. Pick or build a competency model or assessment, send it to a team, get automatic scoring, gap analysis and comment themes, generate a report and action plan, then rerun it later to show change.

> **Status:** early build. The app skeleton is in place; features are being added. See [docs/project-status.md](docs/project-status.md).

## What V1 will do

- Start from a template (a leadership competency set or a short engagement pulse) or build your own assessment.
- Send respondents private links. They answer without creating an account.
- Protect anonymity: group results stay hidden until at least 5 people respond.
- Score results and show gaps automatically.
- Group open comments into themes, with optional AI using your organization's own API key.
- View reports with charts in the browser and export them to PDF.
- Rerun an assessment later and compare results over time.

The full product spec is in [docs/spec.md](docs/spec.md).

## Self-hosting

Talentz is built to be self-hosted with Docker Compose, plus a one-click deploy option. Setup instructions will land here with the first release.

A public demo with sample data will run on Vercel.

## Developing

Needs Node 22 or newer.

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run lint
npm run build
npx playwright install chromium   # first time only
npm run test:e2e   # browser tests (after npm run build)
```

To run the whole stack with Docker instead (only Docker needed):

```sh
docker compose up                                   # app at http://localhost:3000
                                                    # test mail inbox at http://localhost:8025
docker compose run --rm migrate npm run db:seed     # optional sample data
```

## Tech stack

Next.js, TypeScript, Tailwind CSS, shadcn/ui, Postgres with Drizzle ORM, Better Auth (email magic links) and plain SMTP. See [docs/architecture.md](docs/architecture.md).

## License

- Code: [MIT](LICENSE)
- Bundled assessment templates: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
