# Changelog

All notable changes to Talentz. Updated on every merge.

## Unreleased

### Added
- Manager accounts (V3 task 1, issue #69): when inviting a colleague from Settings, an owner now chooses Practitioner (the default) or Manager. A manager joins from the emailed link, signs in with an email link and lands on their own page, "Your teams". For now it says no teams are set up yet and lists what a manager will see: results only for their own teams once 5 or more people have answered, comment themes but never the comments, and never who was asked or who answered. Managers can't open the dashboard or do anything in it, and can't be made owners. Settings shows each person's and each pending invite's role. Still off in the demo.
- A test that checks every dashboard and manager page, action and route checks the person's role before doing anything else.

### Changed
- The "member" role is now called "practitioner". Existing members keep exactly the same access; the database update renames the role in place.

### Documentation
- V3 build plan: docs/v3-plan.md (development plans, manager view, privacy groundwork). Spec milestones updated.

## 2.0.0 (2026-12-12)
Version 2: a lean change management toolkit (colleagues, change projects, readiness, stakeholder map, adoption, change plan and change report).

### Security
- V2 security and accessibility review (docs/security-review.md). With the stakeholder map left out of a change report, plan actions that mention anyone on the map by name are left out too, not only the ones Talentz marked.
- The accessibility check now covers every V2 page.

### Documentation
- README: a "Running a change" walkthrough (create a change, baseline round, stakeholder map, adoption measures, plan, next round, change report) and the full list of what is new in version 2.

### Changed
- First-time guidance, from a walkthrough as a new practitioner: the dashboard has a "Start here" panel while the sample assessments are there (see a finished report, see readiness move, make your own), and an empty dashboard lists the four steps to a first assessment.
- Each assessment's Overview opens with a "Next step" card that follows its state: add people, open it, send links, wait for answers (with how many more are needed), read the results, or agree an action plan.
- "Preview the survey" (Questions tab and the Next step card) shows the survey exactly as people see it; nothing entered there is saved or sent.
- An assessment can be opened for answers from the People and links tab as well as Overview. An empty people list no longer says everyone has been sent a link.
- An opened assessment's Questions tab is a plain list of themes, targets and statements instead of a locked form.
- Results and Readiness each say in one line what they are for, when an assessment has both.
- The change timeline shows each round with "See readiness" and "Edit label"; the label box and "Remove from change" appear only when editing.
- Every dashboard page has the same "← Dashboard" link back. "Changes" are now "Change projects".
- Inside a change project, "Run it again" offers "Start the next round for this change".
- Gaps to target read the same everywhere (results summary, gap chart, gap table, readiness): a shortfall shows as −0.77, a score above target as +0.15, and an exact match as "On target", so a deficit never looks like a gain. The gap chart key says "Points below target" and the table column is "Gap to target".
- "How people answered" shows how many people the shares come from (n = 7 people) beside the bars, with a caution when fewer than 20 answered.
- Chart notes that describe chart marks (the gold target line) hide when the chart is shown as a table.
- Pages show a calm placeholder of the page's shape while loading instead of a bare "Loading…" line.
- With an odd number of comment themes, the last one spans the full width instead of leaving a gap.

### Added
- Home page, from tester feedback that the site wasn't intuitive: less space above the headline, "Read the project on GitHub" is now a quiet text link (buttons are kept for "Try the demo" and "Sign in"), the sample gap chart has a key (team score, target, points below target), and a "How it works" strip under the hero shows the three steps: private survey links, gaps and comment themes, an action plan for leaders.
- README: live demo link, what's new in version 2 so far (colleagues, activity record, changes, change readiness and the sample change, results frozen at close), and a clearer note that sign-in needs the six email (SMTP) settings, and the new AI choices.
- ChatGPT (OpenAI), Gemini (Google) and DeepSeek are now named choices in AI settings. Pick one and paste your organization's key; the address is filled in and the model is optional (blank uses a current default: gpt-6.2-sol, gemini-3.8-flash, deepseek-flash). Each choice links to where to create a key. "Other OpenAI-compatible service" still takes any address and model. OpenAI and Gemini answers follow a strict JSON schema. The same privacy rules apply: nothing is sent under 5 responses, and comments are stripped of names and contact details first.
- Change report (V2 task 10, issue #52): a "Change report" button on each change opens a report for leaders, printable with "Save as PDF". It shows readiness over time (each round, with the step between rounds withheld unless both have 5 responses), readiness by area for the latest round with 5 or more responses, each adoption measure with its trend chart and values, and the saved change plan by stage. No group breakdowns or comments. The stakeholder map (grid, names and positions only) appears only when the practitioner turns on "Include the map in the report"; it is off by default and checked on the server. While it is off, plan actions about stakeholders are left out; with it on, they show without details or owners.
- Change plan (V2 task 9, issue #51): a "Change plan" button on each change opens a plan with actions grouped as Prepare, Launch and Sustain. Without AI, Talentz drafts it from the latest readiness round with at least 5 responses (a "Strengthen" action for each area below target, with the template's suggestions), the comment themes, high-influence people on the stakeholder map who aren't on board yet, and adoption measures behind target. Edit, reorder, move actions between stages and save. "Draft with AI" uses the organization's own key; the AI never sees stakeholder names or owners, only "Stakeholder 1" and their position, not their group; if it fails the non-AI draft is shown. Nothing is saved until you press Save; "Start over" deletes the saved plan after a check. The sample change in the sample data and demo now has a saved plan.
- Adoption tracking (V2 task 8, issue #50): an "Adoption" button on each change opens its adoption measures (for example "People using the new system", with a unit and an optional target). Add a value for a date, or paste date,value lines straight from a spreadsheet (a header line is skipped, "1,200" and "80%" are understood, and if any line is wrong nothing is saved and the bad lines are listed by number). Each measure shows a plain sentence on where it stands against its target, a trend chart with the target as a dashed line and the change's readiness rounds marked, and a table of the values. Edit or remove a measure from its own page. Labels and pasted lines with email addresses are refused. After saving or deleting, keyboard focus moves to the page heading (also on the stakeholder map). The sample change in the sample data and demo now has two adoption measures with monthly values, and its readiness rounds are dated Sep 15 and Nov 16, 2026.
- Stakeholder map (V2 task 7, issue #49): a "Stakeholder map" button on each change opens a list of the people and groups the change depends on, with notes, an action and who owns it. Place each one on an influence-by-support grid (1-5 each) with two menus, no dragging; a "Focus" corner shows high-influence people who aren't on board yet, and a table gives the same information with each person's last move. Edit or remove (with a check first) from each person's page. For practitioners only: never shown to respondents, never linked to survey answers, and kept out of the change report unless turned on. The sample change in the sample data and demo now has 5 stakeholders, one of whom moved a month ago.
- Change readiness template (V2 task 5, issue #47), CC BY 4.0, original wording approved by Kelly: 19 statements in 5 themes (Understanding why, Belief in the change, Ability and support, Leadership backing, Capacity) and 2 open questions. Pick it in the builder; an assessment built from it gets the Readiness tab. Sample data and "Try the demo" now include a sample change, "New scheduling system (sample)", with a closed baseline and an open mid-point readiness round (11 responses each, groups Operations and Sales), so the Readiness tab shows movement per theme.
- Readiness view (V2 task 6, issue #48): a Readiness tab on any assessment in a change or built from the readiness template. It shows overall readiness (1-5, read as Ready, Getting there or Not ready yet), areas lowest first with a gap chart and a table, a by-group heatmap with a key and level words in each cell, and for a change, each round and the movement between rounds. Every figure comes from the same results as the results page, so nothing shows under 5 responses, and a movement is withheld unless both rounds have 5.
- Changes (V2 task 4): group the assessments for one initiative (a new system, a restructure) under a change with a start and go-live date, label them (Baseline, Mid-point, After go-live) and see them on one timeline. Create new assessments for a change or add existing ones; a new round stays in its change. A Changes section on the dashboard.
- Activity record (V2 task 3): Settings lists the last 100 things colleagues did (created, opened, sent links or reminders for, closed, reopened or reran an assessment; invited, removed or promoted colleagues; changed AI settings), with who and when. It never records anything about respondents.
- Colleagues (V2 task 2): owners invite colleagues by email from Settings with a single-use link that works for 7 days; colleagues join as members and see the same assessments. Owners can remove colleagues (who lose access straight away) and make others owners; only owners can invite, remove or change AI settings. Each person belongs to one organization, and the invite says so plainly when someone already has one. Existing practitioners become owners of their organizations. Off in the demo.
- Results are frozen when an assessment closes (or its close date passes), so a report already shown can't change; the report says when they were frozen, and reopening is the only way to change them (V2 task 1).
- Tests for every server action (sign-in, org scoping, main path) and a check that keeps it that way; database tests that a round with 4 responses against one with 5 withholds the comparison and that no AI output exists below the floor. CI now fails if the anonymity floor test suites were skipped (`npm run test:ci`).
- Claude Code setup for contributors (docs/claude-code.md): checks that run lint, type check and tests before Claude finishes; a guard that blocks secrets in commits, pushes to main and destructive SQL on hosted databases; Playwright, Neon (read-only) and Vercel MCP servers; recommended plugins; anonymity, accessibility and docs subagents; a Claude GitHub Action for `@claude` mentions and pull request reviews; and draft weekly and nightly routines (docs/claude-routines.md). No change to the app.

### Fixed
- A stray vertical scrollbar on the assessment tab bar.
- The "Save as PDF" button now shows a clear white outline when reached by keyboard on the dark report header (results and readiness pages).
- "Try the demo" showed a server error when pressed a second time (or after returning to the home page during a demo). It now takes you back to your demo; other start-up failures show a message instead of an error page.
- The AI settings refuse an API address that points to this machine or a private network (loopback, private ranges, cloud metadata, `.local` and `.internal` names), so a signed-in user can't make the server call internal hosts. `AI_ALLOW_HTTP_BASE_URL=on` still allows them for tests and local models.

## 1.0.0 (2026-12-12)
### Changed
- Photos on the home and sign-in pages (AI-generated, no real people, MIT like the code; see `src/assets/photos/README.md`). Never on survey pages or the printed report.
- Signature look: the results page opens with a report cover that states the headline in one sentence (responses, overall score, change since the last round, what met target and the largest gap) next to an overall score dial; a new gap chart (score dot, target ring, gap line) leads the gap analysis; a new home page with a headline, the gap chart and room for a team photo. The headline sentence uses only figures the report already shows, so the 5-response floor still applies.
- New look: an evergreen and brass theme on a pale green-grey page, a dark header with the Talentz mark, serif headings (Source Serif 4) and an easy-to-read body font (Atkinson Hyperlegible Next), chart colours to match, larger answer buttons and a progress bar on the survey, and a lock note on the anonymity promise. No changes to how anything works; printed reports stay white. New dependencies: `@fontsource-variable/source-serif-4` and `@fontsource-variable/atkinson-hyperlegible-next` (fonts under the SIL Open Font License).
- Sample data now uses the bundled engagement pulse (replacing placeholder questions).
- Spec and plan: V1 AI supports Claude and any OpenAI-compatible provider (e.g. DeepSeek).

### Fixed
- The dashboard list showed 0 responses for every assessment (the count compared each response with itself). It now matches the overview.

### Added
- V1 release check (plan task 15): accessibility check of every page, security review (docs/security-review.md), security headers on every page (no referrer, no framing, nosniff), sign-in rate limits stored in the database so they work on Vercel, id checks on builder and invite actions, a main heading on the Questions page, and the survey page always rendered at request time.
- One-click deploy and public demo (plan task 14): a "Deploy to Vercel" button that adds a free Neon database and runs migrations on every deploy; a plain-language setup guide for Vercel and Docker Compose, with example email settings; demo mode (`DEMO_MODE=on`) where each visitor gets their own sample organization without an email, with emails and AI settings off and data deleted after a day. The app address now falls back to Vercel's production address, and Docker Compose reads `APP_URL` from `.env`.
- Optional AI (plan task 13): a Settings page where the organization adds its own Claude or OpenAI-compatible (e.g. DeepSeek) API key, stored encrypted and never shown again; "Write themes with AI" on the results page (themes with short summaries and quotes) and "Draft with AI" on the action plan page. Names and contact details are removed from comments before sending, nothing is sent under 5 responses or per group, and any AI failure or slow answer shows the non-AI result. New dependency: `@anthropic-ai/sdk` (MIT). New test-only setting: `AI_ALLOW_HTTP_BASE_URL`.
- Reruns: start a new round of an assessment with the same questions and targets (no people or answers), and see the change per competency or theme since the earlier round, withheld unless both rounds have at least 5 responses (plan task 12).
- Save as PDF: a print layout of the report with the organization and assessment name on the first page, charts sized for the page, no dashboard menus and sensible page breaks (plan task 11).
- Action plan without AI: a draft of priorities from the largest gaps (with the templates' suggestions) and the biggest comment themes, which the practitioner edits, reorders, adds to and saves; the saved plan appears in the report (plan task 10).
- Comment themes without AI: open comments grouped by keyword into themes with counts, matched words and example comments, plus a full list of comments by question, only once 5 people have answered (plan task 9).
- Results page: overview, scores by competency or theme with targets, how people answered, gap analysis (largest first), scores by statement and group breakdowns, with a table view for every chart. Locked with a plain explanation until 5 responses (plan task 8).
- Scoring and the anonymity floor: means, rating counts and gaps per statement and per competency or theme, "Don't know" left out; results, comments and group breakdowns are withheld on the server under 5 responses, including groups that could be worked out by subtraction (plan task 7).
- Respondent survey page: statements grouped by theme with a 1-5 scale and "Don't know", optional open questions, autosave and "Save and finish later" with progress restored from the same link, a list of unanswered statements before sending, a thank-you page, and one submission per link. Keyboard and screen-reader friendly, checked with axe, and laid out for phones (plan task 6).
- Invites and private links: add people by pasting or CSV (with bad rows and duplicates reported), email links or copy them once, open and close an assessment, optional close date, reminders to people who haven't answered (count only), response counts on the dashboard, and the respondent link page with invalid, closed and already-answered messages (plan task 5).
- Bundled templates (CC BY 4.0): Leadership competencies (24 statements) and Engagement pulse (12 statements). Assessment builder: create from a template or blank, edit names, descriptions, targets, statements, open questions, order and the "Don't know" option, and save as a draft (plan task 4).
- Practitioner sign-in with emailed links (Better Auth + SMTP), first-time organization setup, sign-out, and a dashboard that only shows the practitioner's own organization (plan task 3).
- Local stack: `docker compose up` runs the app, Postgres and Mailpit, applying database migrations automatically (plan task 2).
- Database schema (Drizzle) for organizations, templates, assessments, competencies, items, invites, draft answers, responses, answers and action plans, with the anonymity rules built in. Sample-data seed script.
- App scaffold: Next.js 16 (App Router, TypeScript), Tailwind CSS 4, shadcn/ui (button, card), ESLint, Vitest, Playwright, and a GitHub Actions check on every pull request (plan task 1).
- Repository setup: LICENSE (MIT), README, CLAUDE.md, .env.example, .gitignore.
- Docs: spec.md, architecture.md, changelog.md, project-status.md.
- Docs: V1 build plan (v1-plan.md); spec decisions replace open questions; anonymity refinements to the data model.
