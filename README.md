# Talentz

A free, open-source change tool for talent practitioners: assessments, change work and impact measurement.

Talentz helps talent practitioners diagnose their teams and show the impact of their work, without an enterprise HR software budget. Pick or build a competency model or assessment, send it to a team, get automatic scoring, gap analysis and comment themes, generate a report and action plan, then rerun it later to show change.

**Try it:** a live demo is at <https://talentz-orcin.vercel.app>. Click **Try it as a talent practitioner** to get your own sample organization, no email needed.

**Learn it:** short how-to guides are in the app under [Help](https://talentz-orcin.vercel.app/help), and in this repository in [src/content/help](src/content/help).

> **Status:** the current release is 7.0.0; what it adds is listed below under "New in Release 7". See [docs/project-status.md](docs/project-status.md).

## Recent changes

The last 10 pull requests merged into `main`, added automatically when each one merges. The full list is in [docs/changelog.md](docs/changelog.md).

<!-- recent-changes:start -->
- 2026-12-27: Tour video in the new colors ([#300](https://github.com/Kzamd2014/talentz/pull/300))
- 2026-12-27: New home page, and new colors everywhere ([#299](https://github.com/Kzamd2014/talentz/pull/299))
- 2026-12-27: Ask Help finds the right guide for more questions ([#298](https://github.com/Kzamd2014/talentz/pull/298))
- 2026-12-27: Ask Help: a chat that answers from the Help guides ([#297](https://github.com/Kzamd2014/talentz/pull/297))
- 2026-12-26: Invite people from the People list, and see an example report first ([#295](https://github.com/Kzamd2014/talentz/pull/295))
- 2026-12-26: Say what to do next in a new organization's first hour ([#293](https://github.com/Kzamd2014/talentz/pull/293))
- 2026-12-26: Quicker Home and Actions, and one summary for many check-ins ([#292](https://github.com/Kzamd2014/talentz/pull/292))
- 2026-12-26: Keep early survey answers, and fix survey pages in Firefox, Safari and Arabic ([#291](https://github.com/Kzamd2014/talentz/pull/291))
- 2026-12-26: Open lists of thousands a page at a time, with a search ([#289](https://github.com/Kzamd2014/talentz/pull/289))
- 2026-12-26: Fix keyboard, menu and copy problems in Firefox and Safari ([#286](https://github.com/Kzamd2014/talentz/pull/286))
<!-- recent-changes:end -->

## What it does

- Start from a template (a leadership competency set, a short engagement pulse, an employee survey, a new joiner survey, a leaver survey or a change readiness check in two versions) or build your own assessment.
- Which themes move with engagement: with 30 or more responses, the results say in words which themes tend to rise and fall together, beside their scores, so you know where to start the conversation. It never claims that one causes the other.
- Open templates, honest about their limits: Talentz's own statements are not yet validated. See [where the questions come from](docs/published-questions.md) and [what the research says](docs/template-research.md).
- Keep a joiner or leaver survey open all year: add people one at a time, and see results only in batches of 5 or more.
- Send respondents private links. They answer without creating an account.
- Protect anonymity: group results stay hidden until at least 5 people respond.
- Score results and show gaps automatically.
- Group open comments into themes, with optional AI using your organization's own API key.
- Ask a question in your own words, such as "Which groups are least ready, and why?", and get an answer with its figures and links. No AI key needed.
- View reports with charts in the browser and export them to PDF.
- Rerun an assessment later and compare results over time.
- Results are frozen when an assessment closes, so a report you have already shown can't change. Reopening it is the only way to change them.

### New in Release 2

- **Work with colleagues.** Owners invite colleagues by email from **Settings**. Colleagues see the same assessments; only owners can invite or remove people or change AI settings.
- **Activity record.** **Settings** lists who created, sent, closed or reran assessments and who changed colleagues or AI settings. Owners can open the full log, see how owners and practitioners signed in, and download it as a CSV file. It never records who answered a survey, or when.
- **Changes.** Group the assessments for one initiative (a new system, a restructure) under a change with a start and go-live date. Label each round (Baseline, Mid-point, After go-live) and see them on one timeline.
- **Change readiness.** A new change readiness survey (19 statements in 5 themes) and a **Readiness** view: overall readiness (Ready, Getting there or Not ready yet), the weakest areas first, readiness by group, and how it moved between rounds.
- **More AI choices.** AI settings now offer Claude, ChatGPT, Gemini and DeepSeek by name (or any other OpenAI-compatible service). Pick one and paste your organization's key. AI stays optional.
- **Stakeholder map.** Place the people and roles who can make or break a change on an influence and support grid, note what you plan to do with each, and see who has moved. Only practitioners see it.
- **Adoption tracking.** Record a few measures over time (typed in or pasted from a spreadsheet) and see them against a target, with readiness rounds marked on the chart.
- **Change plan.** A Prepare, Launch and Sustain plan drafted from readiness, comment themes, the stakeholder map and adoption, which you edit and save. Optional AI can draft it too, without seeing anyone's name.
- **Change report.** One printable report for leaders: readiness over time, adoption against targets and the plan. The stakeholder map stays out unless you include it.
- **Sample change.** Sample data and the demo include a sample change, "New scheduling system", with two readiness rounds, a stakeholder map, two adoption measures and a saved plan.

### New in Release 3

Release 3 adds development plans, a view for managers and privacy groundwork (plan: [docs/v3-plan.md](docs/v3-plan.md)):

- **Roles, including managers.** Organizations now have owners, practitioners and managers. Owners invite managers from **Settings**; managers sign in to their own page and can't reach the practitioner dashboard.
- **Teams and people.** A **People** page lists teams (with their survey group tags and managers) and people, added one by one or pasted from a spreadsheet. It is kept apart from survey answers.
- **Privacy notice.** Every survey shows a plain-language privacy notice, with a privacy contact and policy link that owners set in **Settings**.
- **Surveys that repeat.** A survey can open by itself every 1, 3 or 6 months, with the same people or a new list, and email everyone their link.
- **Retention and deletion.** Owners choose how long survey emails and links, comments and development plans are kept. A daily cleanup deletes them after that, and a person's data can be downloaded before removal.
- **Development plans.** Practitioners build a plan for someone on the People list, with goals (competency, current and target level, why) and actions with due dates. Plans can be closed, reopened and deleted.
- **The person's own plan page.** The person gets a private link, no account needed. They read the plan notice, give their own view of each goal, tick off actions, add notes and choose whether to share the plan with their manager (off by default).
- **Check-ins and progress.** Set a check-in rhythm, record dated check-ins with an agreed level per goal, and see progress charts and actions done or overdue. Reminder emails go out a week before each check-in.
- **Suggested actions.** "Suggest actions" on a goal offers ideas from Talentz's own list, or from your organization's AI provider if one is set up (it sees only the competency, levels and job title).
- **Pseudonymous mode.** Owners can show everyone on the People list and stakeholder maps as codes such as P-4821 instead of names. Only owners can reveal a name, and each reveal is recorded.
- **Explore results.** The Results tab has an interactive panel: switch between everyone and each group that can be shown, compare with an earlier round, and open a section to see its statements.
- **Share with leaders.** Make a read-only link to a live report for someone without an account, for 7, 30 or 90 days, and turn it off at any time. Leaders see scores, gaps, comment theme names and the action plan, never the comments, and nothing below 5 responses.
- **Slides for leaders.** Download survey results or a change report as a PowerPoint file with editable charts, tables and speaker notes. Survey slides hold what a leader's share link shows, and change slides what the change report shows: no comments, and nothing below 5 responses.
- **Team results for managers.** Managers see their own teams' results for finished surveys: scores against targets, change since the last survey and the themes at least 5 people raised. Never comments, counts or who answered, and nothing that could be worked out for fewer than 5 people.
- **Changes for managers.** For changes that affect their teams: each team's readiness over time, the adoption figures and the plan actions they own. The stakeholder map stays private to practitioners.
- **Shared plans for managers.** When someone shares their plan, their manager sees it, adds check-in notes and their own view of each goal, and gets the check-in reminder. Turning sharing off ends access straight away.

### New in Release 4

Release 4 adds talent reviews (plan: [docs/release-4-plan.md](docs/release-4-plan.md)):

- **360 feedback** on a named person from their manager, peers, direct reports and others, with the person's own ratings beside them. Raters stay anonymous; nothing shows until the 360 closes with 5 or more raters.
- **360 reruns and cohorts.** Run a 360 again to show change, and see combined figures for a group such as a leadership program.
- **Talent reviews** on a 9-box grid of performance and potential, with managers' proposals, **calibration meetings** with a logged reason for every move, and a printable grid report.
- **Succession** for key roles, with ready-now and ready-later successors, bench strength, and what-ifs that show which roles lose cover if someone leaves or moves.
- **Talent pools** of people you are developing for a type of role, showing how ready each pool is, how development plans are going and which pools are thin.
- **People import and an open API.** Load people and teams from an HR export, and read or update them from your own systems.
- **Optional AI drafting** of a 360 summary and of actions for a 9-box next step, never with names, notes or comments.

### New in Release 5

Release 5 shows what changed and reaches everyone (plan: [docs/release-5-plan.md](docs/release-5-plan.md)):

- **Impact dashboard.** What moved over time across surveys, change readiness, adoption, 360 cohorts, talent reviews and succession, in plain sentences, charts and tables. Print it, share a read-only link with leaders, and managers see their own teams over time.
- **Fairness checks** for closed talent reviews and for 360s: whether any group of 5 or more people (by team, level, location or a field you add) is placed or rated differently, with "worth a look" notes. Information only; it never names anyone or changes a placement.
- **People without email** answer with printed access codes, one per person, with a QR code on each card.
- **Slack and Teams reminders** in a team channel, never with a link, a code or a name.
- **Optional AI summary** of what moved, from the figures already shown.

### New in Release 6

Release 6 is about less setup and fewer missed dates (plan: [docs/release-6-plan.md](docs/release-6-plan.md)):

- **Add to calendar** buttons for survey closing dates, development plan check-ins, talent reviews and go-live dates. They download a standard calendar file, with nothing to connect and no names, links or codes inside.
- **Staff directory connection** (optional, Preview). An owner connects Microsoft 365 or Google Workspace, read-only, chooses departments, and checks every change before it is applied. A daily check says how many changes wait. See [Connect a staff directory](#connect-a-staff-directory).

### New in Release 7

The details are under 7.0.0 in [docs/changelog.md](docs/changelog.md).

- **Surveys that fit more situations.** One survey in up to 7 languages with reviewed translations, surveys that repeat by themselves, and surveys that stay open for joiners and leavers.
- **More for a change project.** Who is affected, sponsor and risk checks, messages and training, a rehearsal for announcements, and a change load page that shows which groups face several changes at once.
- **Training.** A survey before a program, right after it and some weeks later, compared on one page.
- **Roles and career paths.** What each role asks for, which roles it leads to, and a development plan from the gap.
- **Actions in one place.** Every survey, change and team action in one list, a talk guide for managers, and plans as files Asana and Jira can import.
- **Company sign-in** (Preview) with Okta, Microsoft Entra ID or another OpenID Connect service, which an owner can require, and a full activity log.
- **Talent pools and succession what-ifs.** Group people you are developing for a type of role, and see what would open up if someone left or moved.
- **Slides and answers.** Download survey results and change reports as PowerPoint slides, and ask about your results in your own words.
- **Template packs.** Save a survey or 360 question set as a template and share it as a file.
- **Help** in the app: a short guide for every main page, and Ask Help, a chat that answers from the guides.
- **A new look.** A new home page, and black, white, green and blue throughout.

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
- **Talent reviews and succession:** managers propose placements for their own people, see the agreed placements of their own team (everyone's during a shared calibration view), see 360 reports people chose to share, cohort figures when 5 or more of the people are on their teams, and key roles on their teams.
- Owners make someone a manager from **Settings** and choose a team's managers on **People**.

## 360 feedback

In the demo, open **360 feedback** to see the leadership program's 360s, each run twice.

1. **Start a 360.** Choose **Start a 360**, then pick the person from the People list and the **Leadership 360** statements.
2. **Add raters.** Paste their emails with a group (manager, peer, direct report or other). The person gets their own link to rate themselves and suggest raters, which you approve.
3. **Close it.** Raters answer anonymously. Nothing shows until the 360 closes with at least 5 raters, and a rater group shows only with 5 or more in it; smaller groups are combined into "Other raters". The manager's rating never shows on its own.
4. **Read and share the report.** The report shows strengths, gaps, blind spots and comment themes (never the comments). The person reads it on their link and can share it with their manager. **Add to plan** turns a gap into a development goal.
5. **Run it again** later with the same raters to show change. **Cohorts** combine the latest 360s of 5 or more people, such as a leadership program, without showing anyone's own figures.

## Talent reviews

In the demo, open **Talent reviews**: the mid-year review is closed and the year-end review is being calibrated.

1. **Open a talent review** with a name, a date and the teams it covers. It can start from the last review's placements.
2. **Place people** on performance and potential (low, medium or high), with an optional short note. Managers of those teams can propose placements for their own people.
3. **Run a calibration meeting.** Filter by team, compare proposals with agreed placements and move people with a short reason; every move is logged. A spread check sets the result beside your guide, for information only.
4. **See the 9-box grid and report.** Print it or save it as a PDF; notes stay out unless you include them. Each person's next step opens their development plan.
5. **Close the review** to keep it as a record. In **Settings**, owners choose whether managers can propose and whether people see their own placement.

## Succession

In the demo, open **Succession** to see three key roles with their bench.

1. **Add a key role** with its team and current holder.
2. **Name successors** from the People list as ready now, ready in 1-2 years or ready in 3+ years, with a private note.
3. **Check bench strength.** The summary lists roles with no one ready now. Managers see roles on their own teams: their own people by name and only a count of anyone else.
4. **Try a what-if.** Choose someone to see which roles would open or lose cover if they left or moved, who is named for several roles, and where the gaps are. Nothing is saved.
5. **Build a talent pool.** Open **Talent pools** to group people for a type of role and set how many you want ready now. A pool with fewer is marked thin. In the demo, "Future team leads" meets its aim and "Future department heads" is thin.

## Showing impact

In the demo, open **Impact**: a quarterly pulse run four times over the year, two changes, adoption, talent reviews and bench strength.

1. **Choose what to show.** Pick a period, a change project and a team. A team's figures come only from rounds where that team was already shown (5 or more people, and not workable out from the others).
2. **Read what moved.** Headline cards and plain sentences lead with the biggest change, each linking to where it comes from. Each measure has a chart, a written summary and a table. With your own AI key, **Write a summary** turns the sentences into a few paragraphs.
3. **Print it** with **Print or save as PDF**; the printout says what it shows.
4. **Share with leaders.** **Make link** gives a read-only link to the figures as they are now, for 7, 30 or 90 days. It shows surveys, readiness, adoption and succession (with 5 or more key roles), never 360 cohorts, talent reviews, names or comments, and doesn't change later. You see how often it was opened and can turn it off.
5. **Managers** see **Your teams over time** from their home page: their own teams' survey results, round by round.

## Fairness checks

In the demo, open **Talent reviews**, then **Year-end talent review 2025** and **Fairness check**. The sample's "Working pattern" field shows a gap worth a look.

1. **Record groups.** People can have a level and a location. Owners can add up to three fields of their own in **Settings** (such as working pattern, gender or an age band); they are off until added, never shown to managers, never in the API and never sent to AI.
2. **Check a closed review.** For each grouping, the share of people in high-potential boxes, in high-performance boxes and named as successors, each against everyone else. Groups under 5 are combined into Other, and nothing names anyone.
3. **Check 360s** from **360 feedback** or a cohort: average ratings and self-ratings by group, flagged "worth a look" only for a gap of 0.5 or more with 8 or more people on each side.
4. **Take it to the meeting** with **Print or save as PDF**. It has no share link.

## People without email

In the demo, open **Team pulse (sample)**, then **People and links**: 10 printed codes, 4 used.

1. **Add codes.** Choose **Add codes** and how many (up to 200 at a time), optionally all in one group such as a site or shift.
2. **Print the cards** (ten to a page) and hand them out at random. Nobody, including you, can see which card anyone got.
3. **People answer** by typing their code at the short address on the card, or scanning its QR code. Each code works once.
4. **Watch the count.** You see how many codes were used, never which. Withdraw unused codes, or make a fresh sheet if one is lost.

## Slack and Teams reminders

1. **Connect a channel.** In **Settings**, an owner pastes an incoming webhook address from Slack or Teams (no app or paid plan needed) and sends a test message.
2. **Turn it on per survey.** On a team survey's **People and links**, tick **Also remind in the team channel** and **Preview the messages** first. The demo shows the preview but posts nothing.
3. **What gets posted:** when a survey opens, with each reminder and the day before it closes. Messages never include a link, a code, a name or a figure; people use the link in their email or the code on their card.

## Sharing templates
Under **Templates**, keep your own survey and 360 question sets and share them as files. **Save as a template** on an assessment's Questions page, read it through, and download it. Someone at another organization adds the file to their Talentz after checking every question. Files hold questions, targets and suggested actions only, never people or answers. See [docs/template-packs.md](docs/template-packs.md) for what is taken out and the file format.

## Importing people and using the API

- **Import:** on **People**, choose **Import a CSV file**. Match the columns (name, email, team, job title, level, location, manager's email, and any fairness fields), check the preview of adds, changes and people not in the file, then confirm. Nothing is saved before that, and importing the same file again changes nothing. A [sample file](public/samples/people-sample.csv) shows the layout.
- **Staff directory:** an owner can connect Microsoft 365 or Google Workspace in **Settings > Connections**, then choose departments. Each department becomes a team. The preview lists who would be added, what would change and who may have left; leavers and managers' access to teams start unticked. Nothing is saved until you press **Apply**, and nobody is emailed. The demo has a made-up directory to try. Setup: [Connect a staff directory](#connect-a-staff-directory).
- **API:** an owner creates a key in **Settings > API keys** (read only, or read and write for people and teams). The API reads people, teams, finished survey and 360 results, talent reviews and succession, under the same privacy rules as the app. See [docs/api.md](docs/api.md) and [docs/openapi.yaml](docs/openapi.yaml). The demo site has no API.

## Privacy for organizations

- **Anonymous:** survey answers and comments. Talentz never stores who gave which answer, and shows no results, comments or breakdowns for fewer than 5 people, to practitioners, managers or leaders.
- **Named:** the People list, stakeholder maps and development plans. They are kept apart from survey answers and never joined to them. Pseudonymous mode shows codes instead of names.
- **Who sees a plan:** the person and your practitioners. Their manager only while the person shares it.
- **Retention:** owners choose how long survey emails and links, comments and closed plans are kept. A daily cleanup deletes them after that. A person's data can be downloaded before they are removed.
- **360 feedback:** raters are anonymous, the person is named. Nothing shows until 5 or more raters answer and the 360 closes, rater groups only with 5 or more, and comment themes, never comments. The report is seen by the person and your practitioners, and by their manager only if the person shares it. Cohorts show combined figures for 5 or more people, never one person's.
- **Talent reviews and succession:** named, and seen by owners and practitioners. Managers see and propose placements only for their own teams, never another team's notes or proposals, and only a count of other teams' successors. Talent pools are for owners and practitioners only; managers never see them. The person sees their own placement only if an owner turns that on. There are no flight-risk fields. Talent data is in a person's data download and deleted when they are removed; placements are also deleted after the retention period an owner sets.
- **Impact:** only figures that already passed the 5-response floor, from finished rounds. Leader links keep the figures from the day they were made and leave out 360 cohorts and talent reviews; managers see only their own teams.
- **Fairness fields and checks:** optional fields are off by default, added by owners, seen only by owners and practitioners, in the person's data download and deleted with them. Checks compare groups of 5 or more and never name anyone.
- **Access codes and channels:** codes are stored only as hashes and never tied to names. Channel messages never carry a link, code, name or figure.
- **Staff directory:** read-only, off unless an owner connects it, and never linked to surveys. Microsoft and Google give access to the whole staff list; Talentz keeps only people in the departments an owner chose: name, work email, department, job title, office location and the directory's own id for them. A manager's email is used only to suggest team access. It never asks for email, files, calendars, phone numbers or photos. The daily check stores how many changes there are, not who. Disconnecting deletes the saved access and the directory ids straight away; people already added stay.
- **AI and the API** follow the same rules: AI drafts never receive names, notes or comments, and the API never returns invites, raters, answers or comments.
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

New versions go live when they reach your `main` branch. Other branches aren't deployed, and a change to only the README or `docs/` doesn't rebuild the site; both save your plan's daily deployments (`git` and `ignoreCommand` in `vercel.json`).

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

Talentz signs people in by emailing them a link, so email must be set up before anyone can sign in (the public demo is the only exception). [Google and Microsoft sign-in](#sign-in-with-google-or-microsoft) can be added alongside, but survey links still go by email. It needs six settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM`. Any SMTP account works. Some common ones:

| Provider | SMTP_HOST | SMTP_PORT | SMTP_SECURE | SMTP_USER | SMTP_PASSWORD |
|---|---|---|---|---|---|
| Microsoft 365 | smtp.office365.com | 587 | false | your mailbox address | its password (your IT team may need to allow SMTP) |
| Google Workspace or Gmail | smtp.gmail.com | 465 | true | your address | an [app password](https://support.google.com/accounts/answer/185833) |
| Resend, Postmark, Brevo, Mailgun... | see the provider's SMTP page | | | | |

### Sign in with Google or Microsoft

Optional. Most people at work already have a Google or Microsoft account, so you can add **Sign in with Google** and **Sign in with Microsoft** buttons to the sign-in page: one click and no email to wait for. Email links keep working alongside them, and email (SMTP) is still needed for survey links. Each button appears only when both its settings are set. Replace `https://talentz.yourcompany.com` below with your `APP_URL` (on your own computer, `http://localhost:3000`).

**Google** (free, in [Google Cloud console](https://console.cloud.google.com/apis/credentials)):
1. Create a project, then open **APIs & Services → OAuth consent screen**. Choose **Internal** to allow only your Google Workspace, or **External** for anyone, and fill in the app name and your email. Only the basic `email`, `profile` and `openid` scopes are needed.
2. Open **Credentials → Create credentials → OAuth client ID**, pick **Web application**, and add this redirect URI: `https://talentz.yourcompany.com/api/auth/callback/google`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the values Google shows.

**Microsoft** (free, in [Microsoft Entra admin center](https://entra.microsoft.com/) → **App registrations → New registration**):
1. Name it Talentz. Under **Supported account types**, pick "this organizational directory only" to allow only your organization, or "any Microsoft Entra ID tenant" for any work or school account. Personal Microsoft accounts (Outlook.com, Hotmail) aren't supported, because Microsoft doesn't confirm their email to apps; those people can use an email link.
2. Under **Redirect URI**, pick **Web** and enter `https://talentz.yourcompany.com/api/auth/callback/microsoft`.
3. In **Token configuration → Add optional claim → ID**, tick `email`, `verified_primary_email` and `xms_edov`. Talentz signs someone in only when Microsoft confirms their email address, so without these claims work accounts are refused.
4. In **Certificates & secrets**, add a client secret. Set `MICROSOFT_CLIENT_ID` (the **Application (client) ID**) and `MICROSOFT_CLIENT_SECRET` (the secret's **Value**). If you picked your directory only in step 1, also set `MICROSOFT_TENANT_ID` to the **Directory (tenant) ID**.

On Vercel, add these under **Settings → Environment Variables** and redeploy. With Docker Compose, put them in the `.env` file next to `docker-compose.yml` and run `docker compose up -d`. Someone who already uses Talentz with email links keeps the same account when they sign in with Google or Microsoft using the same email address.

### Company sign-in (Okta, Microsoft Entra ID and others)

Optional, and a **Preview**: it has been tested with a stand-in service, not yet with a real one, and no one outside the project has followed these steps yet. Please [open an issue](https://github.com/Kzamd2014/talentz/issues) if something doesn't match.

Colleagues sign in with your organization's own service instead of an email link. It works with services that offer **OpenID Connect** (Okta, Microsoft Entra ID, Google Workspace, Ping, OneLogin, JumpCloud, Keycloak and more). SAML isn't supported. There are no settings for whoever runs the server; an owner does it all in **Settings > Company sign-in**:

1. **Prove your email domain.** Add the domain, then add the TXT record it shows to the domain's DNS and press **Check the record**. Keep the record: Talentz checks it once a day, and a domain whose record has been gone for 7 days stops counting.
2. **Add Talentz to your service** as a web application that uses OpenID Connect, with the return address shown on the page. Then enter its address (issuer), client ID and client secret in Talentz.
   - **Okta:** **Applications > Create App Integration > OIDC > Web Application**. The address is your Okta address, such as `https://example.okta.com`. Assign the people who may use Talentz.
   - **Microsoft Entra ID:** **App registrations > New registration**, for your organization only, with a **Web** redirect URI. Under **Token configuration**, add the optional ID token claims `email`, `acct` and `xms_edov`. The last two let Talentz refuse guests and addresses your directory hasn't confirmed. The address is `https://login.microsoftonline.com/<directory (tenant) ID>/v2.0`.
   - **Google Workspace:** an OAuth client of type **Web application**. The address is `https://accounts.google.com`. Only accounts in your own Workspace domain are accepted.
3. **Try signing in** with your own work account, then **turn it on**. Colleagues choose **Use company sign-in** on the sign-in page.
4. **Require it**, if you want to. People at your proved domains can then sign in only this way. Try it with a colleague first.

**Good to know**
- It only opens accounts already in your Talentz, or for people an owner has invited. It never creates accounts for everyone at your domain.
- A company sign-in lasts 24 hours. When someone leaves, close their account at your service and remove them in **Settings > Colleagues**.
- Email links keep working unless you require company sign-in, and always work for owners, so an owner can fix a mistake in these settings. Have at least two owners, in case one leaves. Changing the settings or turning company sign-in off also stops requiring it.
- If your service is on a private network and your Talentz is for one organization only, set `COMPANY_SIGN_IN_ALLOW_PRIVATE=on`. Never do that on a site others can sign up to.

### Connect a staff directory

Optional, and a **Preview**: it has been tested with stand-ins for Microsoft and Google, not yet with a real organization, and no one outside the project has followed these steps yet. Please [open an issue](https://github.com/Kzamd2014/talentz/issues) if something doesn't match.

This guide is for the IT administrator of your Microsoft 365 or Google Workspace organization. It connects your own organization's directory to your own copy of Talentz, which needs no review by Microsoft or Google. These are separate settings from [Sign in with Google or Microsoft](#sign-in-with-google-or-microsoft): make a new app, so a problem with one can't affect the other. Replace `https://talentz.yourcompany.com` with your `APP_URL`.

**What Talentz asks for, and why**

| | Permission | What it is for |
|---|---|---|
| Microsoft 365 | `User.Read.All` (delegated) | Read each person's name, email, department, job title, office and manager. The narrower `User.ReadBasic.All` leaves out department, job title and manager. |
| Microsoft 365 | `offline_access` (delegated) | Keep access between visits, so Talentz can check for changes once a day. It opens no more data. |
| Google Workspace | `admin.directory.user.readonly` | Read each person's name, email, department, job title, location and manager. |

Both give access to the whole staff list; neither provider can limit it to some departments. Talentz can't change your directory, and refuses to connect if it is given more than this.

**Microsoft 365**, in the [Microsoft Entra admin center](https://entra.microsoft.com/) (you need at least the Cloud Application Administrator role):
1. Open **Entra ID > App registrations > New registration**. Name it "Talentz staff directory" and pick the **single tenant** option (your organization only).
2. Add a redirect URI of type **Web**: `https://talentz.yourcompany.com/dashboard/settings/connections/callback/microsoft`.
3. Open **API permissions > Add a permission > Microsoft Graph > Delegated permissions**, add `User.Read.All` and `offline_access`, then select **Grant admin consent**. Don't add anything else.
4. Open **Certificates & secrets** and add a client secret. Note when it expires: the connection stops then, until you replace it.
5. Set `DIRECTORY_MICROSOFT_CLIENT_ID` (the **Application (client) ID**), `DIRECTORY_MICROSOFT_CLIENT_SECRET` (the secret's **Value**) and `DIRECTORY_MICROSOFT_TENANT_ID` (the **Directory (tenant) ID**).

**Google Workspace**, in the [Google Cloud console](https://console.cloud.google.com/) with an account in your organization:
1. Create a project in your organization, open **APIs & Services > Library** and enable the **Admin SDK API**.
2. Open **Google Auth Platform**. Under **Branding**, enter a name and a support email. Under **Audience**, choose **Internal**, so only your organization can use it. If it is left as an external app in testing, access ends after 7 days.
3. Under **Data Access**, add the scope `https://www.googleapis.com/auth/admin.directory.user.readonly`.
4. Under **Clients**, create an OAuth client of type **Web application** with the redirect URI `https://talentz.yourcompany.com/dashboard/settings/connections/callback/google`.
5. Set `DIRECTORY_GOOGLE_CLIENT_ID` and `DIRECTORY_GOOGLE_CLIENT_SECRET`.

On Vercel, add the settings under **Settings > Environment Variables** and redeploy. With Docker Compose, put them in the `.env` file next to `docker-compose.yml` and run `docker compose up -d`.

**Connect.** An owner of your Talentz opens **Settings > Connections** and presses **Connect**. For Google, sign in with an administrator's account that can see users: other accounts get a list with people missing, so Talentz refuses them. Then choose **Choose departments and bring in people**.

**Good to know**
- Guests, and accounts that are suspended or turned off, are left out. Shared mailboxes and rooms are usually turned off; ones that look unclear are listed for the owner to decide.
- Up to 20,000 people at a time. Choose fewer departments if you have more.
- If the administrator who connected leaves or changes their password, access may end. Owners then see how to reconnect; the chosen departments are kept.
- To end access, press **Disconnect** in Talentz. Then delete the app in Microsoft Entra, or check the person's connections in their Google Account.

### Bot check on the sign-in form

Optional, and recommended for a site anyone can reach, such as a public demo. Without it, a script could use the sign-in form to send floods of sign-in emails to strangers and use up your email account's daily limit. Talentz can use [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/), which is free and usually invisible to real people.

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/) (a free account is fine), open **Turnstile → Add widget**, and add your site's domain (for example `talentz.yourcompany.com` or `talentz-yourname.vercel.app`). Leave the widget mode as **Managed**.
2. Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to the two keys Cloudflare shows, the same way as the settings above, and redeploy.

Leave them empty to turn the check off. The Google and Microsoft buttons don't use it, because they send no email.

### Optional AI

Talentz works fully without AI. To have AI write comment themes and draft action plans, open **Settings** after signing in and pick Claude, ChatGPT, Gemini, DeepSeek or another OpenAI-compatible service, and paste your organization's own API key. The key is stored encrypted.

### Public demo

Setting `DEMO_MODE=on` turns a site into a public demo: visitors get **Try it as a talent practitioner** and **Try it as a manager** buttons that give each of them their own organization with sample data, without an email. Survey emails, colleague invites and AI settings are turned off, the staff directory is made up (nothing is sent to Microsoft or Google), and demo data is deleted after a day. Don't turn this on for your real install.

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
- Bundled assessment templates: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), except the statements in "Readiness for change, published questions": ORIC (Shea et al., 2014, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)) and AIM and IAM (Weiner et al., 2017, CC BY 4.0). Credits are in [docs/published-questions.md](docs/published-questions.md)
