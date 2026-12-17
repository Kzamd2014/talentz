# Talentz Release 4 build plan

Status: draft for Kelly (Dec 14, 2026). Source: docs/spec.md, docs/architecture.md, docs/v3-plan.md and what shipped in Release 3 (docs/project-status.md).

Release 4 brings **talent reviews** to Talentz. A practitioner can run **360 feedback** on a named person (anonymous raters, grouped, with the 5-response floor), hold a **talent review** where people are placed on a 9-box grid of performance and potential, and keep a **succession plan** for key roles with ready-now and ready-later successors and bench strength. Advanced additions (Kelly, Dec 15): **calibration meetings** for talent reviews, **360 reruns** that show change, **cohort 360 roll-ups** to show a program's impact, and **people import with an open API**. Each feeds into Release 3's development plans.

These are the first features that hold *judgements about named people*. The plan keeps them small, visible to few, deletable and never built from anonymous survey answers.

Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Tasks are grouped into four stages; each stage ends with something Kelly can try. Each task's GitHub issue is labelled `Release 4` and `Release 4 stage N`; see "Task issues" below.

## Decisions this plan relies on (Dec 14, 2026)

- Scope (Kelly, Dec 14): 360 feedback, 9-box talent reviews and succession, plus upkeep. Added Dec 15: calibration meetings, 360 reruns, cohort 360 roll-ups, and people import with an open API. Placement bias checks, succession what-ifs, talent pools and Slack or Teams reminders are later candidates. Trends and benchmarks across surveys and live HRIS, Slack or Teams integrations stay later candidates; the CSV import and open API let organizations connect their own systems.
- **Three kinds of data, kept apart.** Survey answers stay anonymous exactly as before. 360 *rater answers* are anonymous too, though the person they describe is named. Talent review placements and succession notes are named judgements made by practitioners and managers. Nothing in a talent review or succession plan is built from, joined to or compared with anyone's survey answers.
- **360 privacy:**
  - Raters get a private link with no account, like respondents. No rater identity is stored next to answers.
  - Rater groups are manager, peers, direct reports and others. A group's figures and themes show only where it has **5 or more** responses. Smaller groups are folded into "Other raters", and the subtraction rule (no group can be worked out from the total minus the others) is checked on the server.
  - The manager's rating is never shown on its own, since one manager means one identifiable answer. It counts in "All raters" only.
  - A report needs 5 or more rater responses in total (excluding the person's own) before anything shows.
  - Comments show as themes, never verbatim, because the person reading them knows their raters' writing.
  - The person's self-rating is named on purpose and shown beside the raters' view, labelled as their own.
- **Who sees a 360 report:** the person (on a private link) and the organization's practitioners. The person's manager only if the person turns sharing on, as with development plans.
- **360 into development plans:** the person or a practitioner can turn a 360 gap into a plan goal. Only the group averages carry over.
- **Talent review privacy:**
  - Placements are visible to owners and practitioners. A manager sees and proposes placements only for people on their own teams.
  - Placements are not shown to the person by default. An organization setting lets practitioners share a person's own placement with them on their plan page.
  - A person's placements and succession entries are in their data download and are deleted when they are removed, and by the retention cleanup after a set period.
  - The audit record says a placement changed, without naming the person.
  - Pseudonymous mode applies: codes instead of names on the grid, the succession plan and every export.
- **9-box wording is original.** Claude drafts plain, non-judgemental box names and short definitions of performance and potential; Kelly approves the wording, as with the readiness template. No box is called "low performer" or similar.
- No flight-risk or "regretted loss" fields. Succession uses readiness only (ready now, ready in 1-2 years, ready in 3+ years).
- AI stays optional and never receives a person's name, email, placement, succession notes or 360 comments verbatim (comment theming follows the existing rules: names removed first).
- Everything still works with no AI key, from `docker compose up` with no third-party accounts, and under the MIT license. New templates and wording are original and CC BY 4.0.

## Before coding starts (Kelly)

- **Publish v3.0.0** if not already done.
- **Approve the 360 statements** Claude drafts for the bundled leadership set (task 4): behaviour statements written for others to rate ("This person..."), original wording.
- **Approve the 9-box wording** Claude drafts (task 11): the nine box names, the axis definitions and a one-line suggested next step per box.

## Stage 1: Upkeep, people import and 360 setup

### 1. Upkeep: TypeScript 7 and tidy-ups
Upgrade TypeScript from 5.9 to 7 (Dependabot PR #112) and the other open Dependabot updates (#109-#111), checking that lint, the type check, unit tests, the build and browser tests still pass, and that `next build`'s own type check works with the new compiler. Close issue #71 (done in Release 3; the plan notice part shipped with #74).

Done when:
- CI passes on the upgraded dependencies, or the upgrade is held back with a written reason in docs/project-status.md if Next.js does not support TypeScript 7 yet.
- No open Release 3 issues remain.

### 2. People import and an open API
Load people and teams from an HR system export: a CSV upload with a column-matching step (name, email, team, job title, manager email), a preview of adds, changes and leavers, and nothing applied until the practitioner confirms. Re-importing the same file changes nothing. An open API for self-hosters and their own tools: an owner creates organization API keys (shown once, stored hashed, named, revocable, each read-only or read and write), and the API covers people and teams (read and write), and assessments, 360s, talent reviews and succession (read). Documented in an OpenAPI file in the repo.

Done when:
- Import reports bad rows by line, never creates invites or survey data, and is idempotent (tests).
- API keys are org-scoped, hashed, revocable and rate-limited, and every call is in the activity record (tests).
- The API returns results only as the app shows them: the 5-response floor, the subtraction rule and themes instead of verbatim comments all apply, and no endpoint returns invite emails, rater lists, responses or answers (server-side tests plus anonymity-reviewer review).
- Pseudonymous mode applies to API output (test).
- Demo mode turns API keys off.

### 3. 360 setup and raters
A practitioner starts a 360 for someone on the People list: picks competencies from a bundled or custom competency set, sets an open and close date, and adds raters by email in groups (manager, peers, direct reports, others). The person can suggest raters on their private 360 page; the practitioner approves them before invites go out. A 360 is an assessment with a named subject and the rater group as its group tag, so the existing invite, link, reminder and close machinery is reused.

Done when:
- A 360 can be created, raters added (one by one or pasted), suggested by the person, approved, invited, reminded and closed.
- The subject is never added as a rater, and a rater email appears once per 360 (test).
- No query joins a rater invite to the person record or to a response (test plus anonymity-reviewer review).
- Every query is org-scoped and every action checks the role (tests).

### 4. Rater survey and self-rating
Raters answer on the existing survey pages, with wording about the person ("How often does Alex..."), the privacy notice adapted for 360 (your answers are combined with at least 4 others and never shown on their own), and an optional comment per competency. The person rates themselves on their private 360 page, stored separately from rater answers. Bundled 360 statements for the leadership set (Claude drafts, Kelly approves).

Done when:
- A rater can save progress and submit once, on a phone and with a keyboard (browser test, axe check).
- The self-rating is stored against the 360, never as a response, and is never counted in rater figures (test).
- Statements are original (no wording from proprietary 360 instruments).

Stage 1 is ready to try when: Kelly can start a 360 in the demo, approve suggested raters and answer as a rater and as the person, and import people from a CSV and create an API key on a local install.

## Stage 2: 360 results

### 5. 360 scoring with rater-group floors
Scores and gaps per competency for All raters, each rater group with 5 or more responses, and "Other raters" for the rest, beside the self-rating, built on `getResults` so the floor and subtraction rules carry over. Comment themes per competency (no AI or the org's AI), never verbatim. Frozen at close like other assessments.

Done when:
- Fewer than 5 rater responses in total shows only "Not enough responses yet" (database test).
- A rater group under 5 never shows, and cannot be worked out from All raters minus the shown groups (database tests, including the case of exactly one small group).
- The manager group never shows on its own, whatever its size (test).
- No verbatim comment reaches any 360 page or export (test).

### 6. The person's 360 report and plan link
The person opens their report on their private link: their own view beside their raters', strengths and gaps in plain language, and the themes. They can share it with their manager (off by default) and turn any gap into a development plan goal. Practitioners see the same report in the dashboard and can print it with the existing print layout. Managers see it only while shared.

Done when:
- The report link works without sign-in, stops working if the 360 or person is deleted, and passes the axe check.
- Sharing works and stops on the next request when turned off or when the person changes team (tests, reusing the plan sharing rules).
- A goal made from a 360 carries only the group average and target, never rater answers (test).

### 7. 360 reruns
Run the same 360 again for the same person after 6 to 12 months, with the same competencies and raters carried over to edit. The report shows change per competency for All raters and for each group that met the floor in *both* rounds, beside the change in the person's own view.

Done when:
- A group's change shows only if it had 5 or more responses in both rounds, and change cannot be used to work out a small group (database tests, reusing the rerun rules from Release 1).
- The rerun links to the person's development plan so goals can be marked as moved.
- The change chart has a table alternative.

### 8. Cohort 360 roll-ups
Combined results across a group of 360s, such as everyone in a leadership program, to show the program's impact: average scores and gaps per competency, the spread across people, and change between rounds where reruns exist. Named on purpose only at the cohort level: the roll-up never shows any one person's scores.

Done when:
- A cohort needs 5 or more people with finished 360s, and each figure needs 5 or more rater responses behind it (database tests).
- The roll-up cannot be used to work out one person by comparing cohorts that differ by one person (test for the subtraction rule across cohorts).
- Managers see a cohort roll-up only if it covers 5 or more people on their own teams.
- It prints with the existing print layout and has table alternatives.

Stage 2 is ready to try when: the demo has a sample person with a finished 360 (two groups shown, one folded) and a plan goal made from it, a rerun showing change, and a sample leadership program cohort roll-up.

**Practitioner check (Kelly, after stage 2):** show 360 feedback to two or three practitioners, and if possible to one person who would receive a report, and note what they would change. Claude turns the notes into issues.

## Stage 3: Talent reviews and succession

### 9. Talent review rounds
A practitioner opens a talent review (a name, a date, the teams it covers) and places each person in it on performance and potential, each low, medium or high, with an optional short note. Managers of the covered teams propose placements for their own people; practitioners accept or change them. Closing a review locks it as a record; the next review starts from the last placements so movement can be shown.

Done when:
- Reviews can be opened, filled, closed and copied forward (tests).
- A manager sees and proposes only for people on their own teams, and never sees notes from other managers' teams (server-side tests).
- Placements are in the person's download, deleted on removal, and cleaned up after the retention period (tests; a new retention setting with a safe default).
- Pseudonymous mode shows codes everywhere (test).

### 10. Calibration meetings
A meeting view of an open talent review for the practitioner to run on a shared screen: managers' proposed placements side by side, filters by team, and a quick way to move someone with a required one-line reason. Every change is logged (who moved whom, from where to where, why) and the log is kept with the closed review. A spread check shows how people fall across the grid against a guide the organization sets, as information only; nothing forces a distribution.

Done when:
- Each move during calibration needs a reason and is logged; the log is visible to practitioners and owners only (tests).
- Managers in the meeting see only their own teams unless the practitioner turns on the shared view for that meeting (server-side test).
- The spread check never blocks closing a review (test).
- The meeting view is keyboard-usable and the grid moves work without dragging (accessibility check).

### 11. The 9-box grid and review report
The grid: nine boxes with original names (Claude drafts, Kelly approves), counts per box and the people in each, with filters by team. Movement since the last review. A printable review report with a table alternative for every chart. Each box offers a suggested next step that can start a development plan.

Done when:
- The grid is keyboard-usable, labelled for screen readers and has a table view (axe check).
- Movement compares only closed reviews in the same organization (test).
- The report prints cleanly and leaves notes out unless the practitioner turns them on (server-side check).

### 12. Key roles and succession
A list of key roles (title, team, current holder from People, optional). For each role, successors from People with readiness (ready now, 1-2 years, 3+ years) and a development plan link. Bench strength per role (how many ready now and ready later) and an organization summary of roles with no ready successor.

Done when:
- Roles and successors can be added, edited and removed, and a person removed from People leaves their roles and successor entries (tests).
- Managers see succession only for roles on their own teams, read-only (test).
- The summary has a table alternative and prints.
- Nothing in succession reads survey or 360 rater answers (test).

### 13. Talent data settings and sharing with the person
Organization settings: whether managers can propose placements, whether a person can see their own placement on their plan page (off by default), and how long closed reviews and succession history are kept. A plain notice on the person's plan page when any talent data about them exists and is shared with them.

Done when:
- Each setting is checked on the server (tests).
- With sharing off, nothing about placements or succession reaches the person's pages (test).
- Copy passes a plain-language read.

Stage 3 is ready to try when: Kelly can run a talent review in the demo as a practitioner and as the sample manager, run a calibration meeting with a logged move, see the grid and a succession plan with bench strength.

## Stage 4: Release

### 14. AI drafting (optional)
With the org's own key: suggested 360 report summary in plain language (from group averages and themes only), and suggested development actions for a 9-box next step. Without a key, the bundled wording is used.

Done when:
- The AI receives no name, email, note, placement history or verbatim comment (tests).
- A failed or slow call falls back to the bundled wording.

### 15. Demo and docs for Release 4
Extend the sample data with a finished 360 and its rerun, a sample leadership program cohort, a talent review with two rounds and a calibration log, and a succession plan. Add a sample CSV for the people import. Update the README with short "360 feedback", "Talent reviews" and "Succession" walkthroughs, an "Importing people and using the API" guide and extend the privacy section (what is anonymous, what is named, who sees what).

Done when:
- The demo shows each new feature as a practitioner and as the sample manager.
- Demo mode still turns off emails, invites and AI settings.

### 16. Security review
A security review of 360 floors and subtraction (including reruns and cohorts), rater links, API keys and what the API returns, manager access to placements and succession, sharing with the person, pseudonymous mode, retention and removal. Added to docs/security-review.md as a Release 4 section.

Done when:
- Every finding is fixed or written up with a reason.
- The anonymity-reviewer finds no way to tie a rater to their answers.

### 17. Release 4 check
Accessibility check of every new page; docs up to date; version 4.0.0 and a GitHub release (from the release-on-tag workflow, or a prefilled link for Kelly).

Done when:
- A practitioner who has never seen Talentz can run a 360, hold a talent review and fill a succession plan without help.
- docs/changelog.md, docs/project-status.md, docs/architecture.md and docs/security-review.md match what shipped.

## Task issues

| Task | Issue |
|---|---|
| 1. Upkeep: TypeScript 7 and tidy-ups | #122 |
| 2. People import and an open API | #140 |
| 3. 360 setup and raters | #123 |
| 4. Rater survey and self-rating | #124 |
| 5. 360 scoring with rater-group floors | #125 |
| 6. The person's 360 report and plan link | #126 |
| 7. 360 reruns | #141 |
| 8. Cohort 360 roll-ups | #142 |
| 9. Talent review rounds | #127 |
| 10. Calibration meetings | #143 |
| 11. The 9-box grid and review report | #128 |
| 12. Key roles and succession | #129 |
| 13. Talent data settings and sharing with the person | #130 |
| 14. AI drafting (optional) | #131 |
| 15. Demo and docs for Release 4 | #132 |
| 16. Security review | #133 |
| 17. Release 4 check | #134 |

## Data model additions

- **assessment.kind**: `survey` (default) or `feedback_360`; **assessment.subject_person_id** for a 360. Rater groups use the existing `invite.group_tag` and `response.group_tag` with fixed values (manager, peer, direct_report, other).
- **rater_suggestion**: 360 id, email, group, suggested_at, status (pending, approved, declined). Deleted at close.
- **self_rating**: 360 id, item id, rating, comment. One set per 360; never in `response` or `answer`.
- **talent_review**: org_id, name, held_on, status (open, closed), team ids.
- **placement**: review_id, person_id, performance (low, medium, high), potential (low, medium, high), note, proposed_by (user), accepted_by (user), updated_at.
- **key_role**: org_id, title, team_id, holder_person_id (optional).
- **successor**: role_id, person_id, readiness (now, one_to_two, three_plus), dev_plan_id (optional).
- **organization**: talent_managers_propose, talent_share_with_person, retention_talent_months, grid_spread_guide.
- **api_key**: org_id, name, key_hash, scope (read, read_write), created_by, last_used_at, revoked_at.
- **cohort**: org_id, name, and **cohort_member**: cohort_id, 360 id. Roll-ups read only finished, floor-checked 360 figures.
- **calibration_move**: review_id, person_id, from and to placement, reason, moved_by, moved_at.

No talent review or succession table references invites, responses, answers or self-ratings, and no survey table references them.

## Out of scope for Release 4

Trends and benchmarks across surveys or organizations; live HRIS sync, Slack or Teams integrations; placement bias checks, succession what-ifs and talent pools (later candidates); career paths and job architecture; flight-risk or compensation data; performance ratings imported from other systems; more than one organization per person; custom rating scales; server-side PDF; paid email or analytics services.
