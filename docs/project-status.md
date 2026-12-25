# Project status

Updated at the end of every session.

## Current phase
Release 6 built as 6.0.0 (Dec 25, 2026; docs/release-6-plan.md, issues #210-#217): calendar buttons and the staff directory connection (Preview), pending the GitHub release.
Release 5 released as 5.0.0 (Dec 22, 2026; docs/release-5-plan.md, issues #175-#189). Release 4 released as 4.0.0 (Dec 17, 2026).
Release 3 complete as 3.0.0 (development plans, manager view, privacy groundwork; docs/v3-plan.md, issues #69-#81), released on GitHub. Release 2 (2.0.0) released on GitHub (Dec 13, 2026).

## Done
- Security review of the December 25 additions in docs/security-review.md (Dec 25, 2026). Fixed: names that could reach the AI in change rehearsal, and names in change plans in pseudonymous mode.
- Status and real due dates on survey and change plan actions (`src/lib/plan/progress.ts`, `src/lib/data/plan-progress.ts`, migration 0051) (Dec 25, 2026). Next: one page of open and overdue actions, and managers updating their own.
- Talent pools (`/dashboard/succession/pools`, `src/lib/data/talent-pools.ts`, migration 0047), with two sample pools in the demo (Dec 25, 2026). Not yet looked at by a practitioner.
- Change load across change projects (`/dashboard/changes/load`, `src/lib/changes/load.ts`, `src/lib/data/change-load.ts`; no schema change), with two overlapping sample changes in the demo (Dec 25, 2026). Not yet looked at by a practitioner. It counts changes, not the size of each one.
- Who is affected (`/dashboard/changes/[id]/affected`, `src/lib/data/change-impacts.ts`, migration 0053): what changes for each group and how much, with sample groups in the demo (Dec 25, 2026). Not yet looked at by a practitioner.
- A test (`src/db/migrations.test.ts`) fails when a migration is dated before the one ahead of it, which a hosted database would skip without an error (Dec 25, 2026).
- Change rehearsal at `/dashboard/changes/[id]/rehearsal` (Dec 25, 2026; no schema change). Not tried with a real AI provider yet, only a stand-in. Not built: comparing the guesses with the next pulse survey, which would need rehearsals to be saved.
- Succession what-ifs (`/dashboard/succession/what-if`, `src/lib/succession/what-if.ts`), no new tables and nothing saved (Dec 25, 2026). Not yet looked at by a practitioner.
- Template packs: Templates page, save an assessment as a template, download and import as a file (`src/lib/packs/`, `src/lib/data/template-library.ts`, docs/template-packs.md) (Dec 25, 2026). Part of Kelly's two-hour parallel build; not yet tried by a practitioner. A file with only suggested actions, without questions, isn't supported.
- Release 6 task 8 (#217): release check, version 6.0.0 (Dec 25, 2026). Release 6 is built. Both directory providers are labelled Preview in the app and README until each has been tried with a real organization.
- Plans as import files for Asana and Jira (`src/lib/tasks/file.ts`, `src/lib/data/task-files.ts`, `/dashboard/task-files/[tool]/[kind]/[id]`) (Dec 25, 2026). Not tried in a real Asana or Jira. Microsoft Planner has no file import, so it was left out.
- Steadier, faster CI (Dec 25, 2026): images come from Google's Docker Hub mirror with Amazon's as a fallback, after Amazon's download limit stopped several runs before any test ran. Browser tests run in three parts at once.
- Release 6 task 7 (#216): security review in docs/security-review.md; one high finding fixed (360 cohort roll-ups after a team move) (Dec 25, 2026).
- One way back on every page (Dec 25, 2026): `src/components/back-link.tsx` is the only back link; use it on new pages instead of breadcrumbs. Dates read the same everywhere ("Mar 25, 2027"), the sidebar scrolls on short screens, and empty accounts see what to add first on the 360 cohort and fairness pages.
- Lost connections and problem pages (Dec 25, 2026): survey answers and typed edits in the question builder, action plan and change plan stay on the page when the connection drops, and missing or failed pages show a Talentz page with a way back. Browser tests: `e2e/problem-pages.spec.ts` and a lost-connection test in `e2e/survey.spec.ts`.
- Phone layout fixes for gap charts, report covers, assessment tabs and wide tables, plus the hidden note above results and readiness and the demo's "Demo visitor" label (Dec 25, 2026). A new browser test, `e2e/phone.spec.ts`, checks the stakeholder map, people list and assessment tabs at phone width.
- Release 6 task 6 (#215): the demo's made-up directory (`src/lib/directory/demo.ts`, `src/lib/data/directory-demo.ts`) and the README setup guide, which nobody outside the project has followed yet (Dec 25, 2026). Stage 2 is ready to try in the demo.
- Release 6 task 5 (#214): the daily check (`src/lib/data/directory-check.ts`, migration 0046), notices on Home and People (Dec 25, 2026). On Vercel it rides on the check-in reminders call; a new Vercel cron wasn't added.
- Release 6 task 4 (#213): choose departments, preview and apply (`src/lib/directory/read.ts` and `rows.ts`, `src/lib/data/directory-people.ts`, migration 0045) (Dec 25, 2026). Which fields Google returns to an admin was taken from its documentation, not a real Workspace; Microsoft's staff list with managers and 999 people a page is also untried.
- Release 6 task 3 (#212): Connections page, one-time connect flow and encrypted key storage (`src/lib/directory/`, `src/lib/data/directory.ts`, migration 0044) (Dec 25, 2026). Not tried against real Microsoft or Google: this environment can't reach them, so the providers are faked in tests.
- Release 6 task 2 (#211): calendar buttons for practitioners and managers (`src/lib/data/calendar.ts`) (Dec 25, 2026). Stage 1 is ready to try: Kelly adds a survey's closing date and a check-in to their own calendar from the demo.
- Release 6 task 1 (#210): calendar files (`src/lib/calendar/ics.ts`, `/calendar/[file]`) on the survey page and a person's plan page (Dec 25, 2026). Not opened in real Outlook, Apple Calendar or Google Calendar yet; the format is tested against the standard.
- Plain notes on the limits of the templates, results, 360s and 9-box, a second readiness template from published questions, and docs/published-questions.md with their credits (Dec 23, 2026; Kelly approved the draft with "publish"). The table matching each theme to research is published in docs/template-research.md after review comments were worked in (Kelly: "Publish", Dec 23). Still open from the draft: a review by someone with survey research experience; re-checking internal consistency with Talentz's answer labels once there are enough responses; splitting "Workload and belonging" and rewording double statements were suggested, not done; engagement and leadership need a pilot.
- Livelier cut of the tour video, 1 min 31 s: results first, camera moves, bold phrases, animated charts, music that follows the sections (Dec 23, 2026). Kelly watches it before it goes live.
- Tour video re-recorded for Release 5 (access codes and Slack or Teams reminders, fairness checks, the impact page), 2 min 47 s, without the "two minutes" line; loading placeholders are left out of the recording (Dec 23, 2026).
- Release 5 task 15 (#189): release check, version 5.0.0 (Dec 22, 2026). The accessibility release check now also visits the impact page, the 360 fairness check, the access code page and a broken impact link; every Release 5 page passes axe in its own browser test too. Release 5 is built; Kelly publishes v5.0.0 from the prefilled link.
- Release 5 task 14 (#188): Release 5 section in docs/security-review.md (Dec 22, 2026). Fixes: fairness check all-or-none shares held back per grouping and frozen at close (`talent_review.frozen_fairness`, migration 0043); people's names out of channel messages; code-try keys HMAC'd and pruned daily. Known limits written up (X-Forwarded-For trust when self-hosted without a proxy, plain SHA-256 code hashes).
- Release 5 task 13 (#187): `src/db/sample-release5.ts` (loadSampleRelease5, after loadSampleTalent in seed and demo), demo channel preview, README walkthroughs (Dec 22, 2026). Rounds are frozen at their dates by opening with a past close date and reading getResults. Stage 2 and 3 ready to try in the demo once merged.
- Release 5 task 12 (#186): optional AI impact summary (`src/lib/data/impact-summary.ts`), whatMoved sentences for everyone only, no cohorts/reviews, titles redacted with the org's people's names; no AI with a team chosen (Dec 22, 2026). Also fixed redact() missing alternate words of multi-word names.
- Release 5 task 7 (#181): impact share links (`impact_share` table, `/i/[token]`, snapshot at share time, visits counted), print view, and `/manager/impact` built from team results only (Dec 22, 2026). Anonymity review: 360 cohorts and talent reviews left out of links (subtraction by leaders who know some 360s; review shares change when people are removed); bench strength only with 5+ key roles. Stage 2 ready to try once task 13 adds a year of sample data.
- Release 5 task 6 (#180): impact dashboard page `/dashboard/impact` with approved wording (`src/lib/impact/wording.ts`), practitioner-only, reads getImpact only (Dec 22, 2026). Kelly approved the wording Dec 22. 
- Release 5 task 11 (#185): print view of both fairness checks (same data, no share link; the fairness guard keeps share paths away from fairness readers) (Dec 22, 2026). Stage 3 ready to try once PRs merge: run the checks on demo data (task 13 adds sample fairness fields with a gap worth a look).
- Release 5 task 10 (#184): 360 fairness check (`src/lib/data/fairness-360.ts`, `/dashboard/feedback/fairness`), flag rule 0.5+ gap with 8+ each side, Kelly-approved wording (Dec 22, 2026). Rows go through the cohort view log (`mayShow`), shared with cohort and manager roll-ups. Kelly chose closed reviews only for the task 9 check (Dec 22).
- Release 5 task 9 (#183): fairness check on closed talent reviews (`src/lib/data/fairness-check.ts`, `comparisonGroups` and `measureShown` in floor.ts), activity value `fairness_check_viewed` (migration 0040) (Dec 21, 2026). Anonymity review changes: closed reviews only (live figures during calibration would show one moved person's groups), and measures with fewer than 5 people in or out aren't broken down.
- Release 5 task 8 (#182): level, location and up to three owner-made fairness fields, with a guard test keeping them out of the API, AI and manager pages (Dec 21, 2026). Built ahead of tasks 6 and 7 while the impact wording waits for Kelly.
- Release 5 task 5 (#179): impact figures over time (`src/lib/data/impact.ts`, `bench_snapshot` table), frozen floor-passing snapshots only (Dec 21, 2026). Task 6 (the dashboard page) waits for Kelly's approval of the drafted wording (/mnt/project-files/release-5/impact-wording-draft.md).
- Release 5 task 4 (#178): optional Slack or Teams messages through incoming webhooks, team reminders per survey with a preview, practitioner notices for closes and check-ins, no links, codes, names or figures (Dec 21, 2026). Stage 1 (reach everyone) is built once tasks 2-4 merge; Kelly's try-out: print a code sheet in the demo, answer with a code on a phone, preview a channel message. Not tried against real Slack or Teams (this environment can't reach them).
- Release 5 task 3 (#177): printable code cards with server-made QR codes, ten a page on A4 and Letter (browser test prints both), and a new sheet for a lost one (Dec 21, 2026). Stage 1 needs task 4 (Slack and Teams reminders) before Kelly's try-out.
- Release 5 task 2 (#176): access codes for people without email, with a `/code` page, counts only, bulk withdraw and rate limits (Dec 21, 2026). Anonymity review changes: no saved progress for codes, every code look-up rate-limited. Known limits in docs/architecture.md (a card holder can see whether it was used; self-hosts need a proxy that sets X-Forwarded-For). The printable card sheet is task 3.
- Release 5 task 1 (#175): floor refactor PR 2 of 2 (one loader of responses for surveys, 360s and team views; one snapshot writer) and the known limit closed: an open survey's figures move only in steps of 5 new responses, checked against every count anyone has seen (Dec 21, 2026). No Dependabot updates were open; only `@types/node` majors are held back, as before. Trade-off: a survey closed 1 to 4 responses after the figures were last viewed freezes without those responses; the page says so.
- Anonymity floor refactor, PR 1 of 2 (Dec 20, 2026): the floor rules moved into one module, `src/lib/privacy/floor.ts`, replacing four copies of the group-hiding loop and about 15 inline checks, with a guard test and a new GLOSSARY.md. No visible change, no schema change. Anonymity review passed; database tests ran only in CI, not locally.
- Sign-in bot check fix (Dec 21, 2026): after the Turnstile keys went into Vercel, the demo showed "The security check didn't load". The keys and the demo address check out (the widget loads on talentz-orcin.vercel.app); the form now waits for Cloudflare's retry before showing the error, and shows Cloudflare's error code when it does.
- Optional Google and Microsoft sign-in, and an optional Cloudflare Turnstile bot check on the email sign-in form (Dec 19, 2026). To turn them on for the demo, Kelly adds the keys in Vercel (README steps); until then the sign-in page looks as before. Not yet tried against real Google, Microsoft or Cloudflare accounts (this environment can't reach them); the callback is tested with a faked Google token endpoint.
- Demo buttons named by role ("Try it as a talent practitioner" / "Try it as a manager") with a line on what each sees, after tester confusion; tour video re-recorded to match (Dec 18, 2026).
- Tour video re-recorded with Release 4 scenes (360 feedback, talent reviews, succession), 2 min 9 s (Dec 18, 2026). Kelly watches it before merge.
- Demo fixes after 4.0.0: manager demo header shows Sam Rivera's name; practitioner demo calibration shows the sample proposal (Dec 17, 2026).
- Release 4 task 17 (#134): release check, accessibility fixes, version 4.0.0 (Dec 17, 2026). Release 4 is built; Kelly publishes the v4.0.0 GitHub release from the prefilled link.
- Release 4 task 16 (#133): security review, 5 fixes and known limits in docs/security-review.md (Dec 17, 2026).
- Release 4 task 15 (#132): demo and seed sample data for 360s, a cohort, two talent reviews with calibration and succession; sample people CSV; README walkthroughs (Dec 17, 2026). Kelly's stage 2 and 3 checks can use the demo once it deploys.
- Open API read endpoints for 360s, talent reviews and succession, finishing task 2 (#140) (Dec 17, 2026).
- Release 4 task 14 (#131): optional AI drafting, a plain-language 360 summary and suggested actions for a 9-box next step, with Talentz's own wording when there is no key or the AI fails; nothing saved (Dec 17, 2026).
- Release 4 task 13 (#130): talent data settings (managers propose, share placement with the person, off by default) with the notice on the plan page (Dec 17, 2026). Stage 3 is built once PRs 160-161 merge; Kelly's stage 3 check needs the demo sample data (task 15).
- Release 4 task 12 (#129): key roles and succession with bench strength, an organization summary, read-only manager view (Dec 17, 2026).
- Release 4 task 11 (#128): 9-box grid and printable review report with Kelly's approved wording, movement since the last closed review, notes off by default, next-step hints on development plans (Dec 17, 2026). Also accessibility fixes on the calibration page.
- Release 4 task 10 (#143): calibration meetings with logged moves (reason required), a spread check against an optional guide, and a shared view for managers (Dec 17, 2026). Kelly approved the 9-box wording as drafted (Dec 17) for task 11.
- Release 4 task 9 (#127): talent review rounds with manager proposals, copy forward, retention setting (default 24 months) and activity entries (Dec 17, 2026). 9-box wording awaits Kelly's approval for task 11.
- Release 4 task 8 (#142): cohort 360 roll-ups with a view log so no mix of shown roll-ups isolates fewer than 5 people (Dec 17, 2026). Known limit: a report shared with a manager after they saw a roll-up can be subtracted from it, leaving 4+ people's combined figures. Stage 2 is built; Kelly's practitioner check comes next (needs the demo sample data from task 15).
- Release 4 task 7 (#141): 360 reruns with raters carried over and change for all raters, groups shown in both rounds and the person's own view (Dec 17, 2026). Managers see no change view.
- Release 4 task 6 (#126): the person's 360 report, sharing with the manager, goals from 360 (Dec 17, 2026). Like plan sharing, moving back to the old team shows a still-shared report again.
- Release 4 task 5 (#125): 360 results with rater-group floors (Dec 17, 2026). 360 AI themes wait for task 14.
- Release 4 task 4 (#124): rater survey with the person's first name, self-rating on the person's page (Dec 17, 2026). 360s can open now; their results reader is task 5, so nothing shows 360 answers until then.
- Release 4 task 3 (#123): 360 setup, raters in groups, the person's page with rater suggestions (Dec 17, 2026). Kelly approved the Leadership 360 statements as drafted.
- Release 4 task 2 (#140): people CSV import with preview and the open API with organization keys (Dec 17, 2026). Known limit: comparing a survey's results before and after a reopen, as in the app (figures move only in steps of 5).
- Release 4 task 1 (#122): TypeScript 7 for `tsc` with the TypeScript 6 API kept for ESLint and Next.js (side by side, as the TypeScript 7 announcement recommends), Next.js 16.5.2 and minor updates (Dec 17, 2026). `@types/node` major updates (#111) held back so types match Node 22. Issue #71 closed.
- Charts moved to Recharts with Tremor, as Kelly asked (Dec 16, 2026): gap chart and trend chart on Recharts with hover details, score dial on Tremor's progress circle. Next candidates: Tremor bar lists for comment theme counts and dashboard figure cards, and the Release 4 9-box and 360 views.
- Anonymity and Windows test fixes on `fix/anonymity-critical-high`, in a pull request (Dec 15, 2026). Still open: live results while a survey is open can reveal the latest answer; surveys with no new submission keep the old database link; no shared team link yet for people without email.
- Tour video re-recorded in the new colors and opened from a centered pop-up that expands from the "Play the tour" card and shrinks back when done (Dec 15, 2026).
- New peach, purple and orange look for the whole app and a refreshed home page opening, chosen by Kelly from mockups (Dec 15, 2026). The tour video itself still shows the old green colors until it is re-recorded with `npm run video`.
- Milestones renamed from V1, V2, V3 to Release 1, 2, 3 in the docs and GitHub labels (Dec 14, 2026). Old GitHub release titles keep their names until edited on GitHub.
- Home page tour video with synthetic voice, music, captions and transcript, re-recordable with `npm run video`; released as 3.1.0 (Dec 14, 2026).
- Dashboard left-sidebar navigation (desktop and phone) and the new "score to target" logo, approved by Kelly from mockups (Dec 13, 2026).
- Home page and docs retargeted to talent practitioners generally; site-wide data-responsibility footer added (Dec 13, 2026). Footer wording is not legal advice; a lawyer review is suggested.
- Release 2 stages 1 and 2 tested with practitioners; Kelly reported it successful (Dec 12, 2026). Usability feedback is handled separately.
- Phase 1 plan and Release 1 decisions (Dec 11, 2026).
- Repo created with starter docs: CLAUDE.md, spec, architecture, changelog, .env.example.
- Spec open questions settled and Release 1 build plan merged: docs/v1-plan.md (Dec 11, 2026).
- Plan task 1 (issue #2): app scaffold with Next.js, Tailwind, shadcn/ui, ESLint, Vitest, Playwright and the CI check (Dec 11, 2026).
- Plan task 2 (issue #3): Docker Compose stack, database schema and migrations, sample data (Dec 12, 2026).
- Plan task 3 (issue #4): practitioner sign-in with email links, organization setup, org-scoped data access (Dec 12, 2026).
- Plan task 4 (issue #5): bundled templates and assessment builder (Dec 12, 2026).
- Plan task 5 (issue #6): invites, private links, open/close, close date, reminders (Dec 12, 2026).
- Plan task 6 (issue #7): respondent survey pages with saved progress and one submission per link (Dec 12, 2026).
- Plan task 7 (issue #8): scoring and the 5-response anonymity floor (Dec 12, 2026).
- Plan task 8 (issue #9): results and report page (Dec 12, 2026).
- Plan task 9 (issue #10): comment themes without AI (Dec 12, 2026).
- Plan task 10 (issue #11): action plan without AI (Dec 12, 2026).
- Plan task 11 (issue #12): Save as PDF print layout (Dec 12, 2026).
- Plan task 12 (issue #13): reruns and comparison between rounds (Dec 12, 2026).
- Plan task 13 (issue #14): optional AI with the org's own Claude or OpenAI-compatible key (Dec 12, 2026).
- Plan task 14 (issue #15): Deploy to Vercel button, setup guide and demo mode; code merged Dec 12, 2026. Public demo live and checked by Kelly (Dec 12, 2026).
- Plan task 15 (issue #16): accessibility and security pass (Dec 12, 2026). Talentz 1.0.0 released on GitHub (Dec 12, 2026).
- Visual design: evergreen and brass theme approved by Kelly and applied to every page (Dec 12, 2026).
- Leadership competency set: Claude's original draft approved by Kelly (Dec 12, 2026).
- README lists the Release 3 features merged so far under "New in Release 3 (in progress)" (Dec 13, 2026).
- Release-on-tag workflow, weekly grouped Dependabot updates and CodeQL scanning (Dec 14, 2026). Next release: rename "Unreleased" to 3.0.0, bump package.json, then push tag v3.0.0.
- README "Recent changes" list updates itself from merged pull requests (`.github/workflows/readme.yml`) (Dec 13, 2026).
- Claude Code setup for contributors: hooks, deny rules, MCP servers, plugins, subagents, GitHub Action and draft routines (docs/claude-code.md) (Dec 12, 2026).
- Release 2 task 1 (issue #43): Release 1 audit leftovers closed: server action tests, 4-vs-5 rerun and AI-below-floor tests, CI check that the floor suites ran, results frozen at close (Dec 12, 2026).
- Release 2 task 2 (issue #44): invite colleagues, owner and member roles (Dec 12, 2026).
- Release 2 task 3 (issue #45): activity record (Dec 12, 2026).
- Release 2 task 4 (issue #46): change projects and timeline (Dec 12, 2026).
- Release 2 task 6 (issue #48): readiness view, with unit, database and browser tests; merged as PR 59 (Dec 12, 2026).
- Release 2 task 5 (issue #47): change readiness template (wording approved by Kelly) and a sample change with baseline and mid-point rounds in the sample data and demo (Dec 12, 2026).
- Ease-of-use pass started from a practitioner tester's feedback (Dec 12, 2026): home page fixes Kelly asked for (spacing, quieter GitHub link, chart key, How it works strip).
- Release 2 task 5 (issue #47): change readiness template (wording approved by Kelly) and a sample change with baseline and mid-point rounds in the sample data and demo; merged as PR 60 (Dec 12, 2026).
- Release 2 task 7 (issue #49): stakeholder map for each change, with unit, database and browser tests; merged as PR 64 (Dec 12, 2026).
- Release 2 task 8 (issue #50): adoption tracking for each change (measures, values pasted from a spreadsheet, trend chart against target and readiness rounds), with unit, database and browser tests. Stage 3 is ready to try: the sample change shows a stakeholder grid and two adoption measures (Dec 12, 2026).
- Release 2 task 9 (issue #51): change plan for each change (Prepare, Launch, Sustain), drafted without AI or with the org's own AI, with unit, database and browser tests; merged as PR 66 (Dec 12, 2026).
- Release 2 task 10 (issue #52): change report for each change, printable, with the stakeholder map left out unless turned on (checked on the server), and unit, database and browser tests (Dec 12, 2026).
- Release 2 task 11 (issue #53): the README has a "Running a change" walkthrough and lists the Release 2 features; the demo's sample change has two readiness rounds, a stakeholder map, two adoption measures and a saved plan, and its change report is tested to leave the map out (Dec 12, 2026).
- Release 2 task 12 (issue #54): release check. Accessibility check of every Release 2 page, Release 2 security review (a change report gap fixed), Release 2.0.0 (Dec 12, 2026).
- Decision: AI supports Claude and any OpenAI-compatible provider (e.g. DeepSeek), org's own key (Dec 11, 2026).
- ChatGPT, Gemini and DeepSeek as named AI choices that need only a key (Dec 12, 2026).
- Release 3 task 1 (issue #69): "member" renamed to "practitioner" (existing members keep their access) and a new manager role. Owners invite managers from Settings; managers sign in to their own "Your teams" page (a placeholder until teams arrive) and can't reach the dashboard. Built with unit, database and browser tests (Dec 13, 2026).
- Release 3 task 2 (issue #70): people and teams. A People page for teams (with their survey group tags and managers) and people (added one by one or pasted from a spreadsheet), kept apart from survey data, with unit, database and browser tests (Dec 13, 2026).
- Release 3 task 3 (issue #71), survey part: a privacy notice on every survey and in the preview (AI line only when AI is set up), and a privacy contact and policy link that owners set in Settings, with unit, database and browser tests. The development plan notice and per-plan consent moved to task 6 (issue #74), since plans don't exist yet (Dec 13, 2026).
- Release 3 task 4 (issue #72): data retention. Owners set how long survey emails and links, comments and development plans are kept; a daily cleanup (inside the app on Docker Compose, Vercel Cron on Vercel, or `npm run retention`) deletes them, plus unsent saved progress at close. People can be downloaded before removal. Built with unit, database and browser tests (Dec 13, 2026).
- Release 3 tasks 1 to 4 merged as PRs 83, 84, 85 and 86 (Dec 13, 2026).
- Release 3 task 5 (issue #73): development plan builder. Practitioners start a named plan for someone on the People list, with goals (competency, current and target level, why) and actions (type, due date, status); plans can be edited, closed (read-only, checked on the server), reopened and deleted, and are listed under "Plans". Plans are in the person's download and the daily cleanup deletes closed ones after the set period. Built with unit, database and browser tests (Dec 13, 2026).
- Release 3 task 5 merged as PR 87 (Dec 13, 2026).
- Release 3 task 6 (issue #74): the person's private plan page. Practitioners email or copy a private link; the person reads the plan notice (the date is recorded per plan), then gives their own view on each goal, ticks actions done, adds check-in notes and chooses whether to share with their manager (off by default). Practitioners see all of this and add their own notes. Built with unit, database and browser tests; merged as PR 93 (Dec 13, 2026).
- Release 3 task 7 (issue #75): check-ins and progress. Each plan has a check-in rhythm (none, monthly, every three months, on the review date); practitioners record dated check-ins with an agreed level per goal; a Progress section charts each goal and counts actions done and overdue. Reminder emails go out a week before each check-in to the person and the org's owners and practitioners (off in the demo). The person's page has a "How it's going" table and a one-page printed summary. Sample data and the demo include Jordan Lee's plan with two check-ins. Built with unit, database and browser tests; merged as PR 96 (Dec 13, 2026).
- Release 3 task 8 (issue #76): suggested actions for each goal, from Talentz's own list or the organization's AI provider (sent only the competency, levels and job title), falling back to the list when the AI fails. Built with unit, database and browser tests; waiting for Kelly to approve the list's wording (Dec 13, 2026).

- Reports tasks 1 and 2 (issues #88, #89): an "Explore results" panel on the Results tab (everyone or one group, compare with any unlocked earlier round, open a section to see its statements), and a fix so group figures leave out statements that could be worked out by subtraction. Built with unit, database and browser tests (Dec 13, 2026).

- Reports tasks 3 and 4 (issues #90, #91): read-only share links for leaders, with figures that move only in steps of 5 responses, with unit, database and browser tests (Dec 13, 2026).

- Release 3 addition, pseudonymous mode (issue #98): codes in place of people's and stakeholders' names and emails across the dashboard, change reports and practitioner emails, owner-only reveal logged by code, owner-only identity changes and plan links while on. Built with unit, database and browser tests and a privacy and accessibility review (Dec 13, 2026).

- Release 3 task 9 (issue #77): manager's team view. Managers see their teams and finished surveys, with per-team scores, targets, gaps, change since the last survey and theme names (5+ people), never counts or comments. Teams are checked against all the organization's teams so nothing under 5 can be worked out by subtraction; figures are stored once when results freeze (migration 0023). Merged as PR 107 (Dec 14, 2026).
- Release 3 task 10 (issue #78): changes for managers: team readiness per finished round (team-results rules), adoption with tables, and plan actions owned by the manager, with no stakeholder data; unit, database and browser tests, anonymity and accessibility reviews applied (Dec 14, 2026).
- Release 3 task 11 (issue #79): shared development plans for managers: notes, the manager's view of each goal (dev_goal.manager_level, migration 0024) and check-in reminders while shared; access checked on every request; unit, database and browser tests, reviews applied (Dec 14, 2026).
- Release 3 task 13 (issue #81): release check. Anonymity review findings fixed (reopened team figures, share-link groups, auth self-update, sharing tied to a team, copied-link warning, export recorded); accessibility fixes (phone menu focus and more); docs/security-review.md Release 3 section; Release 3.0.0 (Dec 14, 2026).
- Release 3 task 12 (issue #80): demo and docs: sample teams, manager and an unshared plan; "Try it as a manager" in the demo; README walkthroughs and privacy section (Dec 14, 2026).

## Next
- Kelly: publish the v6.0.0 GitHub release from the prefilled link (/mnt/project-files/release/v6.0.0-release-link.txt).
- Kelly: in the demo, add a survey's closing date and a check-in to your own calendar, and connect the made-up staff directory in Settings > Connections (Release 6 stages 1 and 2).
- Find one Microsoft 365 and one Google Workspace organization to try the directory connection. Until each has been tried, it stays labelled Preview.
- Kelly or a practitioner who has never seen Talentz: in the demo, print access codes, build an impact report and share it, and run a fairness check, without help (Release 5's "done when").
- Not yet tried against real Slack or Teams webhooks (this environment can't reach them).
- Kelly's Release 4 stage 2 and 3 practitioner checks in the demo.
- Release 4 (docs/release-4-plan.md): 360 feedback (with reruns and cohort roll-ups), 9-box talent reviews with calibration, succession, and people import with an open API. Plan drafted Dec 14, 2026, advanced additions Dec 15; Kelly approved it Dec 17 and the build is under way; the 360 statements and 9-box wording were approved as drafted.
- Kelly or a practitioner: try development plans and the person's page on Jordan Lee's sample plan, and "Try it as a manager", in the demo.
- Reports plan (docs/reports-plan.md, issues #88-#91): all four tasks built. Later candidates: trends across many rounds, scheduled digests, exports. Worth a follow-up: the practitioner's own results page also shows live figures while a survey is open (the known limit in docs/architecture.md).
- Later, optional: show the team's anonymous gaps beside a plan (left out of task 5).
- On Vercel installs, set `CRON_SECRET` so the daily cleanup and check-in reminders run.
- Kelly: the one-time Claude Code steps in docs/claude-code.md (trust the folder, install 3 plugins, sign in to Neon and Vercel, run /install-github-app).
- Kelly: try the Deploy button on a fresh Vercel account, have a colleague follow the README setup guide, and run a first-time practitioner walkthrough.
- Kelly: try stage 3 (stakeholder map and adoption), the change plan and the change report on the sample change.
- Kelly: publish Release 2.0.0 from the prefilled link once the release check PR merges.
- Kelly: have someone who has never seen Talentz run a change in the demo (set up a change, run a readiness round, map stakeholders, record adoption, share the report) without help.

## Where we left off
Dec 25, 2026 (after 6.0.0): a two-hour build at Kelly's request added change rehearsal (#228), succession what-ifs (#226), template packs (#229), Asana and Jira files (#227), talent pools (#231) and change load (#234), fixed phone layouts, lost connections and error pages (#230), made back links and dates the same everywhere (#233), and reviewed the new features for security (#232). All of it is under Unreleased in the changelog; the version is still 6.0.0. Not tried: a real AI provider for rehearsals, a real Asana or Jira import, Safari, Firefox or a real screen reader. Next: Kelly tries the new pages in the demo and decides on the next version number.

Dec 25, 2026: Release 6 is built as version 6.0.0 (tasks 1-8, issues #210-#217): "Add to calendar" buttons, and an optional read-only Microsoft 365 or Google Workspace staff directory connection with a preview of every change, a daily check and a made-up directory in the demo. The security review found and fixed one gap in managers' 360 cohort roll-ups. Neither provider has been tried with a real organization, so both are labelled Preview. Kelly dropped the Google and Microsoft footer line. Next: Kelly publishes v6.0.0, tries stages 1 and 2 in the demo, and finds one organization on each provider.

Dec 24, 2026: Release 6 plan drafted (docs/release-6-plan.md): Microsoft 365 and Google Workspace staff directory connection, and "Add to calendar" buttons. Kelly approved it the same day, with a daily check for staff changes. Task issues #210-#217, in task order; next is task 1 (#210).

Dec 22, 2026: Release 5 is built (tasks 1-15, PRs 190-204) as version 5.0.0: impact over time with leader links and managers' team trends, fairness checks for talent reviews and 360s, access codes for people without email, Slack and Teams reminders, and an optional AI impact summary. The floor refactor is finished (task 1). Next: Kelly publishes v5.0.0 and v4.0.0, and tries Release 5 in the demo.

Earlier:
Release 4 tasks 1 to 15 are built; the open API also reads 360s, talent reviews and succession, and the demo has Release 4 sample data for Kelly's stage 2 and 3 checks. Tasks 16 (security review) and 17 (release check, version 4.0.0) are done: Release 4 is built. Next: Kelly publishes v4.0.0 and does the practitioner checks in the demo. Release 3.0.0 still awaits publishing on GitHub.

Still open from Release 2: Kelly to run a first-time walkthrough; ChatGPT and Gemini are not yet tried against the live services.
