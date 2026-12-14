# Talentz

A free, open-source change tool for talent practitioners: assessments, change work and impact measurement.

Talentz helps talent practitioners diagnose their teams and show the impact of their work, without an enterprise HR software budget. Pick or build a competency model or assessment, send it to a team, get automatic scoring, gap analysis and comment themes, generate a report and action plan, then rerun it later to show change.

**Try it:** a live demo is at <https://talentz-orcin.vercel.app>. Click **Try the demo** to get your own sample organization, no email needed.

> **Status:** Version 2.0 adds a lean change management toolkit. Version 3 (development plans, manager accounts and privacy tools) is being built and its finished parts are already in `main` (see below). See [docs/project-status.md](docs/project-status.md).

## Recent changes

The last 10 pull requests merged into `main`, added automatically when each one merges. The full list is in [docs/changelog.md](docs/changelog.md).

<!-- recent-changes:start -->
- 2026-12-14: Demo and docs for V3: manager demo, sample teams, README (V3 task 12) ([#115](https://github.com/Kzamd2014/talentz/pull/115))
- 2026-12-14: Shared development plans for managers (V3 task 11) ([#114](https://github.com/Kzamd2014/talentz/pull/114))
- 2026-12-14: Changes for managers: team readiness, adoption and own actions (V3 task 10) ([#113](https://github.com/Kzamd2014/talentz/pull/113))
- 2026-12-14: Publish releases from tags, weekly Dependabot updates, CodeQL ([#108](https://github.com/Kzamd2014/talentz/pull/108))
- 2026-12-14: Manager's view of their own teams' results (V3 task 9) ([#107](https://github.com/Kzamd2014/talentz/pull/107))
- 2026-12-13: Dashboard sidebar navigation and new logo ([#106](https://github.com/Kzamd2014/talentz/pull/106))
- 2026-12-13: Fix the README update workflow so it starts ([#103](https://github.com/Kzamd2014/talentz/pull/103))
- 2026-12-13: Retarget to talent practitioners and add a data-responsibility footer ([#102](https://github.com/Kzamd2014/talentz/pull/102))
- 2026-12-13: Update the README's recent changes automatically from merged PRs ([#101](https://github.com/Kzamd2014/talentz/pull/101))
- 2026-12-13: Pseudonymous mode: codes in place of names, owner-only reveal (#98) ([#100](https://github.com/Kzamd2014/talentz/pull/100))
<!-- recent-changes:end -->

## What it does

- Start from a template (a leadership competency set, a short engagement pulse or a change readiness check) or build your own assessment.
- Send respondents private links. They answer without creating an account.
- Protect anonymity: group results stay hidden until at least 5 people respond.
- Score results and show gaps automatically.
- Group open comments into themes, with optional AI using your organization's own API key.
- View reports with charts in the browser and export them to PDF.
- Rerun an assessment later and compare results over time.
- Results are frozen when an assessment closes, so a report you have already shown can't change. Reopening it is the only way to change them.

### New in version 2

- **Work with colleagues.** Owners invite colleagues by email from **Settings**. Colleagues see the same assessments; only owners can invite or remove people or change AI settings.
- **Activity record.** **Settings** lists who created, sent, closed or reran assessments and who changed colleagues or AI settings. It never records anything about respondents.
- **Changes.** Group the assessments for one initiative (a new system, a restructure) under a change with a start and go-live date. Label each round (Baseline, Mid-point, After go-live) and see them on one timeline.
- **Change readiness.** A new change readiness survey (19 statements in 5 themes) and a **Readiness** view: overall readiness (Ready, Getting there or Not ready yet), the weakest areas first, readiness by group, and how it moved between rounds.
- **More AI choices.** AI settings now offer Claude, ChatGPT, Gemini and DeepSeek by name (or any other OpenAI-compatible service). Pick one and paste your organization's key. AI stays optional.
- **Stakeholder map.** Place the people and roles who can make or break a change on an influence and support grid, note what you plan to do with each, and see who has moved. Only practitioners see it.
- **Adoption tracking.** Record a few measures over time (typed in or pasted from a spreadsheet) and see them against a target, with readiness rounds marked on the chart.
- **Change plan.** A Prepare, Launch and Sustain plan drafted from readiness, comment themes, the stakeholder map and adoption, which you edit and save. Optional AI can draft it too, without seeing anyone's name.
- **Change report.** One printable report for leaders: readiness over time, adoption against targets and the plan. The stakeholder map stays out unless you include it.
- **Sample change.** Sample data and the demo include a sample change, "New scheduling system", with two readiness rounds, a stakeholder map, two adoption measures and a saved plan.

### New in version 3

Version 3 adds development plans, a view for managers and privacy groundwork (plan: [docs/v3-plan.md](docs/v3-plan.md)):

- **Roles, including managers.** Organizations now have owners, practitioners and managers. Owners invite managers from **Settings**; managers sign in to their own page and can't reach the practitioner dashboard.
- **Teams and people.** A **People** page lists teams (with their survey group tags and managers) and people, added one by one or pasted from a spreadsheet. It is kept apart from survey answers.
- **Privacy notice.** Every survey shows a plain-language privacy notice, with a privacy contact and policy link that owners set in **Settings**.
- **Retention and deletion.** Owners choose how long survey emails and links, comments and development plans are kept. A daily cleanup deletes them after that, and a person's data can be downloaded before removal.
- **Development plans.** Practitioners build a plan for someone on the People list, with goals (competency, current and target level, why) and actions with due dates. Plans can be closed, reopened and deleted.
- **The person's own plan page.** The person gets a private link, no account needed. They read the plan notice, give their own view of each goal, tick off actions, add notes and choose whether to share the plan with their manager (off by default).
- **Check-ins and progress.** Set a check-in rhythm, record dated check-ins with an agreed level per goal, and see progress charts and actions done or overdue. Reminder emails go out a week before each check-in.
- **Suggested actions.** "Suggest actions" on a goal offers ideas from Talentz's own list, or from your organization's AI provider if one is set up (it sees only the competency, levels and job title).
- **Pseudonymous mode.** Owners can show everyone on the People list and stakeholder maps as codes such as P-4821 instead of names. Only owners can reveal a name, and each reveal is recorded.
- **Explore results.** The Results tab has an interactive panel: switch between everyone and each group that can be shown, compare with an earlier round, and open a section to see its statements.
- **Share with leaders.** Make a read-only link to a live report for someone without an account, for 7, 30 or 90 days, and turn it off at any time. Leaders see scores, gaps, comment theme names and the action plan, never the comments, and nothing below 5 responses.
- **Team results for managers.** Managers see their own teams' results for finished surveys: scores against targets, change since the last survey and the themes at least 5 people raised. Never comments, counts or who answered, and nothing that could be worked out for fewer than 5 people.
- **Changes for managers.** For changes that affect their teams: each team's readiness over time, the adoption figures and the plan actions they own. The stakeholder map stays private to practitioners.
- **Shared plans for managers.** When someone shares their plan, their manager sees it, adds check-in notes and their own view of each goal, and gets the check-in reminder. Turning sharing off ends access straight away.

The full product spec is in [docs/spec.md](docs/spec.md).

## Running a change

A short walkthrough for a change such as a new system or a restructure. In the demo, open **New scheduling system (sample)** on the dashboard to see each step already filled in.

1. **Create the change.** On the dashboard, choose **New change project** and give it a name, a start date and, if you know it, a go-live date.
2. **Run a baseline readiness round.** On the change page, choose **New assessment for this change**, pick the **Change readiness** template and label the round "Baseline". Send the private links. Results show once at least 5 people have answered.
3. **Map your stakeholders.** Open **Stakeholder map** and add the people or roles who matter most, with how much influence they have and where they stand today. The map is private to practitioners.
4. **Pick adoption measures.** Open **Adoption** and add two or three measures with a target, such as the share of teams using the new process. Add values as they come in.
5. **Draft the plan.** Open **Change plan**. Talentz drafts actions for before, around and after go-live from what you have so far. Edit it and save.
6. **Measure again.** Run a "Mid-point" or "After go-live" round the same way. The **Readiness** view shows how each area moved between rounds.
7. **Share the report.** Open **Change report** and choose **Save as PDF**. The stakeholder map, and plan actions about the people on it, stay out unless you include the map.

## Development plans

In the demo, open **Plans** to see Jordan Lee's plan already under way.

1. **Add the person.** On **People**, add them (or paste a list) and put them on a team.
2. **Build the plan.** Open the person on **People** and start a plan, then add goals (a competency, where they are now, where they aim to be and why) and actions with due dates. **Suggest actions** offers ideas.
3. **Give them their link.** Email the private link or copy it. The person reads a short notice, then sees their plan without an account. They can give their own view of each goal, tick off actions, add notes and choose whether to share the plan with their manager.
4. **Check in.** Set a rhythm (monthly, say). After each meeting, record the check-in with the level you agree for each goal. Everyone gets a reminder a week before the next one.

## Manager view

Managers sign in to their own page, not the practitioner dashboard. In the demo, choose **Try it as a manager** to see it as Sam Rivera, who manages Operations.

- **Your teams** lists finished surveys with results for their teams, changes that affect their teams, and development plans people have shared with them.
- A team shows results only once at least 5 people on it answered, and only if no smaller group could be worked out by comparing it with other teams or the whole organization.
- Owners make someone a manager from **Settings** and choose a team's managers on **People**.

## Privacy for organizations

- **Anonymous:** survey answers and comments. Talentz never stores who gave which answer, and shows no results, comments or breakdowns for fewer than 5 people, to practitioners, managers or leaders.
- **Named:** the People list, stakeholder maps and development plans. They are kept apart from survey answers and never joined to them. Pseudonymous mode shows codes instead of names.
- **Who sees a plan:** the person and your practitioners. Their manager only while the person shares it.
- **Retention:** owners choose how long survey emails and links, comments and closed plans are kept. A daily cleanup deletes them after that. A person's data can be downloaded before they are removed.
- Every survey and plan shows a plain-language notice with your privacy contact.

## Set up your own Talentz

There are two ways. Both are free to run for a small team.

| | Deploy to Vercel | Docker Compose |
|---|---|---|
| Best for | Trying it online with no server | Running it on your organization's own server |
| You need | A free Vercel account and an email (SMTP) account | A computer or server with Docker |
| Time | About 10 minutes | About 10 minutes |

### Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FKzamd2014%2Ftalentz&project-name=talentz&repository-name=talentz&env=BETTER_AUTH_SECRET%2CSMTP_HOST%2CSMTP_PORT%2CSMTP_SECURE%2CSMTP_USER%2CSMTP_PASSWORD%2CEMAIL_FROM&envDescription=A%20random%20secret%20for%20sign-ins%2C%20and%20the%20SMTP%20settings%20Talentz%20uses%20to%20send%20sign-in%20and%20survey%20emails.&envLink=https%3A%2F%2Fgithub.com%2FKzamd2014%2Ftalentz%23deploy-to-vercel&products=%5B%7B%22type%22%3A%22integration%22%2C%22protocol%22%3A%22storage%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%7D%5D)

1. Click the button above and sign in to Vercel (a free Hobby account is fine). Vercel copies Talentz into your GitHub account.
2. When asked to add **Neon**, accept it and pick the free plan. This creates your database. Talentz sets up its tables itself on every deploy.
3. Fill in the settings Vercel asks for:
   - `BETTER_AUTH_SECRET`: a long random text that keeps sign-ins secure. Open <https://generate-secret.vercel.app/32> and paste what it shows. Keep it private.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`: your email account's sending (SMTP) settings. Talentz uses them to send sign-in links and survey links. Your IT team can usually give you these. See [Email settings](#email-settings) for examples.
   - `EMAIL_FROM`: who emails come from, for example `Talentz <talentz@yourcompany.com>`. Use an address your SMTP account is allowed to send from.
4. Click **Deploy** and wait a few minutes. Open the address Vercel shows (for example `https://talentz-yourname.vercel.app`), click **Sign in**, and enter your email.

Your site's address is picked up automatically. If you later use your own domain, add `APP_URL` (for example `https://talentz.yourcompany.com`) under **Settings → Environment Variables** in Vercel and redeploy.

### Docker Compose

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker on your server).
2. Download Talentz: `git clone https://github.com/Kzamd2014/talentz.git` then `cd talentz`.
3. Run `docker compose up`. The first start takes a few minutes.
4. Open <http://localhost:3000> and sign in. Sign-in works by emailed link, so Talentz always needs email (SMTP) settings. While you try it out, emails are not really sent: they appear in a test inbox at <http://localhost:8025>.
5. Optional: add sample data with `docker compose run --rm migrate npm run db:seed`.

To use it for real, set your own values before starting. Create a file called `.env` next to `docker-compose.yml` with:

```sh
APP_URL=https://talentz.yourcompany.com       # the address people will use
BETTER_AUTH_SECRET=...                        # long random text, e.g. from: openssl rand -base64 32
```

Then point email at your organization's SMTP server by changing the `SMTP_*` and `EMAIL_FROM` lines under `app:` in `docker-compose.yml` (see [Email settings](#email-settings)), run `docker compose up -d --build`, and put Talentz behind your usual HTTPS setup. All settings are explained in [.env.example](.env.example).

### Email settings

Talentz signs people in by emailing them a link, so email must be set up before anyone can sign in (the public demo is the only exception). It needs six settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM`. Any SMTP account works. Some common ones:

| Provider | SMTP_HOST | SMTP_PORT | SMTP_SECURE | SMTP_USER | SMTP_PASSWORD |
|---|---|---|---|---|---|
| Microsoft 365 | smtp.office365.com | 587 | false | your mailbox address | its password (your IT team may need to allow SMTP) |
| Google Workspace or Gmail | smtp.gmail.com | 465 | true | your address | an [app password](https://support.google.com/accounts/answer/185833) |
| Resend, Postmark, Brevo, Mailgun... | see the provider's SMTP page | | | | |

### Optional AI

Talentz works fully without AI. To have AI write comment themes and draft action plans, open **Settings** after signing in and pick Claude, ChatGPT, Gemini, DeepSeek or another OpenAI-compatible service, and paste your organization's own API key. The key is stored encrypted.

### Public demo

Setting `DEMO_MODE=on` turns a site into a public demo: visitors get **Try the demo** and **Try it as a manager** buttons that give each of them their own organization with sample data, without an email. Survey emails, colleague invites and AI settings are turned off, and demo data is deleted after a day. Don't turn this on for your real install.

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

Next.js, TypeScript, Tailwind CSS, shadcn/ui, Postgres with Drizzle ORM, Better Auth (email magic links) and plain SMTP.

```mermaid
flowchart LR
    subgraph People["Who uses it"]
        P["Practitioners and managers<br/>sign in with an emailed link"]
        R["Survey respondents<br/>private link, no account"]
        L["Plan owners and leaders<br/>private plan and report share links"]
    end

    subgraph App["Talentz: one Next.js + TypeScript app<br/>(Vercel, or self-hosted with Docker Compose)"]
        UI["Pages: Tailwind CSS + shadcn/ui"]
        Auth["Better Auth (magic links)"]
        Core["Scoring with the 5-response floor,<br/>reports, plans, roles"]
        Jobs["Daily jobs: retention cleanup,<br/>check-in reminders"]
    end

    DB[("Postgres via Drizzle ORM<br/>Neon for the demo, or your own")]
    Mail["SMTP email<br/>sign-in links, invites, reminders<br/>(Mailpit test inbox locally)"]
    AI["Optional AI provider<br/>Claude, ChatGPT, Gemini, DeepSeek<br/>or OpenAI-compatible"]

    P --> App
    R --> App
    L --> App
    App --> DB
    App --> Mail
    App -.->|"only with the org's own key;<br/>names removed first"| AI
```

The dotted line to AI is used only when an organization adds its own API key, and the app works fully without it. Group results stay hidden below 5 responses, enforced on the server. More detail is in [docs/architecture.md](docs/architecture.md).

## License

- Code: [MIT](LICENSE)
- Bundled assessment templates: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
