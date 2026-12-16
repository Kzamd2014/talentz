# Talentz architecture

Status: Release 1 built (plan tasks 1-15, released as 1.0.0). Update this file after each big feature.

## Overview
A single Next.js (App Router, TypeScript) app serves:
- the practitioner dashboard (signed in with Better Auth magic links),
- the respondent survey pages (public, reached by private token links),
- the person's own development plan page (public, `/p/[token]`, reached by a private token link),
- read-only report pages for leaders (public, `/r/[token]`, reached by a private share link),
- the manager area (`/manager`, signed in like practitioners),
- server actions / route handlers for the API.

Postgres stores all data, accessed through Drizzle ORM. Email goes out over plain SMTP. AI is an optional module called only when the org has supplied an API key.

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

The same diagram is in the README. The dotted line is used only when the organization has saved its own API key (see Optional AI for what is removed before sending).

## Components
| Part | Choice | Notes |
|---|---|---|
| UI | Next.js, Tailwind, shadcn/ui | Charts with Recharts (through shadcn/ui's chart wrapper) and Tremor components |
| Auth | Better Auth, email magic links | Practitioners only; respondents never sign in |
| Database | Postgres + Drizzle ORM | Migrations checked into the repo |
| Email | SMTP (nodemailer) | Mailpit in Docker Compose for local dev |
| AI (optional) | Org's own API key | Keyword grouping fallback when absent |
| Reports | Browser charts + PDF export | shadcn/ui charts; PDF via print styles and the browser's Save as PDF |
| Self-host | Docker Compose | app + postgres + mailpit |
| Demo | Vercel + free hosted Postgres | Seeded sample data |

## Data model
Defined in `src/db/schema.ts` (Drizzle); migrations in `drizzle/`. All ids are random UUIDs.
- **organization**: id, name, ai_provider (anthropic | openai | gemini | deepseek | openai-compatible), ai_base_url, ai_model, ai_key_encrypted, privacy_contact and privacy_policy_url (migration 0016, shown in the survey privacy notice), retention_invite_days (default 30), retention_comment_months (default 24) and retention_plan_months (default 12) (migration 0017, see Retention and deletion), pseudonymous (migration 0022, see Pseudonymous mode), created_at
- **user / session / account / verification**: Better Auth tables. `user.organization_id` links a practitioner to their one organization and `user.organization_role` is `owner`, `practitioner` or `manager` (migration 0014 renamed `member` to `practitioner` in place; a missing role counts as practitioner). Sign-in link tokens are stored hashed in `verification`.
- **change**: one initiative (name, description, start date, optional go-live date). `assessment.change_id` (optional) and `assessment.round_label` (for example Baseline, Mid-point, After go-live) place assessments in it. `change.report_shows_map` (default off, migration `drizzle/0013_change_report_map.sql`) puts the stakeholder map in the change report. Nothing about respondents is stored on a change.
- **stakeholder**: a person or group on a change's map (org_id, change_id, name, group, notes, influence 1-5, support 1-5, action, action_owner). **stakeholder_move**: each change of grid position (influence, support, recorded_at). Deleting a change deletes its stakeholders and their moves. Never linked to invites, responses or answers.
- **adoption_measure**: something to track for a change (org_id, change_id, name, unit, optional target). **adoption_value**: one value per measure per day (recorded_on date, value). Deleting a change deletes its measures, and deleting a measure deletes its values. Never linked to invites, responses or answers.
- **change_plan**: one per change (change_id, unique), content (JSON list of actions, each with a stage prepare | launch | sustain, title, details, owner, due, and `stakeholder` when it is about someone on the map), generated_by (template | ai), updated_at. Deleting a change deletes its plan.
- **activity**: who did what in the organization (actor email, action, the assessment's name or the colleague's email, time). Never a respondent, survey invite email or answer. Removing someone from People (`person_removed`) is logged without their name; the daily cleanup logs `retention_cleanup` with actor "Talentz".
- **colleague_invite**: an owner's invitation for a colleague (email, token hash, role `practitioner` (default) or `manager`, who invited, expiry, accepted yes/no). Never linked to respondents, invites or answers.
- **team** (migration 0015): a team in the organization (org_id, name unique per org, group_tags: the survey group tags it covers). A group tag belongs to at most one team per organization, and names and tags are compared ignoring case. **manager_team**: which managers (users) look after which team; set by owners. **person**: someone in the organization (org_id, name, email unique per org, optional team, optional job title). Deleting a team leaves its people without a team. No foreign keys link these tables to invites, responses or answers, in either direction.
- **dev_plan** (migration 0018): a named development plan for one person (org_id, person_id, title, optional review_on, status `open` | `closed`, closed_at). **dev_goal**: plan_id, competency (text), current_level and target_level (1-5, checked in the database), why, position. **dev_action**: goal_id, text, kind (`on_the_job` | `with_others` | `learning`), optional due_on, status (`not_started` | `in_progress` | `done`), position. Migration 0019 adds the person's page: on **dev_plan**, `link_token_hash` (unique; only the hash), `link_sent_at`, `link_kind` (email | copy), `notice_accepted_at` and `notice_accepted_via` (email | copy), `shared_with_manager` (default off), `sharing_changed_at` and (migration 0025) `shared_team_id`, the person's team when sharing was turned on; on **dev_goal**, `self_level` (1-5 or empty, the person's own view); and **dev_note** (plan_id, author `person` | `practitioner` | `manager`, text, created_at). Migration 0021 adds check-ins: on **dev_plan**, `check_in_rhythm` (`none` | `monthly` | `quarterly` | `review_date`, default none), `next_check_in_on` and `reminder_sent_for` (the check-in date last reminded about); **dev_check_in** (plan_id, held_on, note); and **dev_check_in_level** (check_in_id, goal_id, level 1-5, the level agreed at that check-in). Deleting a person deletes their plans, and a plan deletes its goals, actions, notes and check-ins. Never linked to invites, responses or answers.
- **template**: id, org_id (null for bundled), key (bundled only), name, description, kind (competency | pulse), license, content (JSON: competencies with rating statements and suggested actions, plus open questions)
- **assessment**: id, org_id, template_id, name, status (draft | open | closed), round, parent_assessment_id (for reruns), close_at, invites_deleted_at and comments_deleted_at (migration 0017, set by the retention cleanup), frozen_results and results_frozen_at (see Scoring and the anonymity floor), frozen_team_results (migration 0023, see Manager view)
- **competency** (also used for pulse themes): id, assessment_id, name, description, target_level (1-5), position
- **item**: id, assessment_id, competency_id, type (rating | comment), text, allow_dont_know, position. Ratings use the fixed 1-5 scale.
- **invite**: id, assessment_id, email, group_tag, token_hash, sent_at, used (yes/no only, no submit time)
- **draft_answer**: invite_id, item_id, rating, dont_know, comment; deleted when the response is submitted. Unsubmitted drafts stay linked to the invite (and its email) until then, and the retention cleanup deletes them once the assessment closes. No page shows them to practitioners, but anyone with direct database access can read them.
- **response**: id, assessment_id, group_tag, submitted_on (date only; no invite or email link, no created time)
- **answer**: response_id, item_id, rating (1-5 or empty), dont_know, comment
- **action_plan**: id, assessment_id, content (JSON list of items), generated_by (template | ai)

Deleting an organization deletes everything under it.

## Sign-in and access
- Practitioners sign in with an emailed link (Better Auth magic-link plugin, `src/lib/auth/config.ts`). A link works once and expires after 15 minutes; a used or expired link lands on `/sign-in/link-expired`.
- New emails become new accounts. First sign-in goes to `/welcome` to name the organization, which creates it and makes them its owner. Each person belongs to one organization.
- Colleagues (`src/lib/data/colleagues.ts`, Settings): an owner invites a colleague by email. The link (`/join/<token>`, 7 days, single use, only its hash stored) opens a page that changes nothing; its Join button adds the invited address in the invited role and emails that address a sign-in link (landing on `/manager` for a manager, `/dashboard` otherwise), so a forwarded invite gives nobody else access. Someone already in another organization can't be invited or join, and is told so. Owners can remove colleagues (their sessions are deleted, so they lose access on their next request) and make practitioners owners (never managers, since owners see everything); owners can't remove themselves, so an organization always keeps an owner. Every owner change re-checks the role inside a transaction that locks the organization row. Only owners can change AI settings. Demo mode turns colleague invites off.
- Activity record (`src/lib/data/activity.ts`): server actions call `recordActivity` after creating, opening, sending links or reminders for, closing, reopening or rerunning an assessment, after colleague changes and after AI settings change. Assessment names are looked up in the actor's own organization. Recording is best effort and never stops the action. Settings lists the last 100 events with who and when. Survey answers and submissions are never recorded.
- Roles: owners and practitioners share the dashboard; only owners manage colleagues and AI settings. Owners invite either a practitioner or a manager. Managers have their own area, `/manager` (`src/app/manager/`): their teams and team results (see Manager view).
- People and teams (`src/lib/data/people.ts`, input checks in `src/lib/people/validate.ts`, `/dashboard/people`): practitioners add and edit teams and people, one at a time or by pasting name, email, team, job title lines (known emails are updated, missing teams created, bad lines reported by number). Only owners choose a team's managers. Team changes run one at a time per organization so the name and tag checks hold. Adding people never creates survey invites and sending invites never adds people (tested in `src/lib/data/people.test.ts`). Removing a colleague also deletes their `manager_team` rows.
- Dashboard navigation: `src/app/dashboard/layout.tsx` renders a left sidebar (`dashboard-nav.tsx`, a client component; phones get a slide-out menu). It reads the URL only to mark the current section, inside Suspense. The organization and sign-out block is rendered on the server and passed in. `/dashboard/assessments` and `/dashboard/changes` list pages share their lists with Home (`src/app/dashboard/lists.tsx`).
- `src/proxy.ts` sends visitors with no session cookie away from `/dashboard`, `/manager` and `/welcome` before rendering. That is only a quick first check.
- The real check is `requirePractitioner()` in `src/lib/auth/session.ts`, called by every dashboard page and server action; it sends managers to `/manager`. `requireManager()` does the same for every manager page and action and sends everyone else to `/dashboard`. `src/test/role-checks.test.ts` reads the source and fails if any dashboard or manager action, route handler or data-reading page doesn't call its role check first. `requirePractitioner()` returns the practitioner's `orgId`, which every query in `src/lib/data/` requires. Data functions filter by that org id, so another organization's rows can't be read or changed (tested in `src/lib/data/org-isolation.test.ts`).
- Session reads sit inside `<Suspense>` because Cache Components is on: pages prerender a static shell and the signed-in parts stream in.

## Templates and the builder
- Bundled templates live in code (`src/templates/`, CC BY 4.0, original wording): a leadership competency set (6 competencies x 4 statements) an engagement pulse (4 themes x 3 statements) and a change readiness template (key `change-readiness`, 5 themes, 19 statements, Capacity target 3.5, the rest 4). `npm run db:migrate` upserts them into `template` by `key`.
- Creating an assessment copies the template's sections and questions into `competency` and `item` rows, so editing an assessment never changes the template.
- The builder (`/dashboard/assessments/[id]`) edits a draft in the browser and saves it in one go. The server re-validates everything (`src/lib/builder/draft.ts`) and replaces the draft's sections and questions in one transaction (`src/lib/data/builder.ts`). Only drafts can be edited.
- Rating statements belong to a competency or theme; open questions have no competency. Every rating uses the 1-5 scale with "Don't know" on by default.

## Invites and private links
- Pages: `/dashboard/assessments/[id]` (overview: counts, open/close, close date), `/questions` (builder), `/people` (add people, send links, reminders). The respondent page is `/s/[token]`.
- People are added by pasting or uploading a CSV (`src/lib/invites/parse.ts`): email plus optional group, with bad rows and duplicates reported by line.
- A link's token is 32 random bytes; only its SHA-256 hash is stored (`src/lib/invites/token.ts`). Tokens are issued when links are sent: emailed, or shown once to copy. Issuing a new link replaces the old one.
- Links can only be issued while the assessment is open. A link shows "closed" once the assessment is closed or its close date has passed (`isAcceptingAnswers`).
- Reminders issue fresh links to people who were sent one and haven't answered. The practitioner only sees how many were sent. The invite list never shows who has answered, and nobody can be removed once their link is sent (removal would reveal it).
- Opening an assessment fixes its questions. It needs at least one question.

## Answering a survey
- `/s/[token]` checks the link on every load (`lookUpLink` in `src/lib/data/survey.ts`). Broken, closed and used links get a plain message that names nothing about the assessment.
- An open link shows the statements grouped by theme, each a radio group (1-5 plus "Don't know" where allowed), then the optional open questions. Native radios inside labelled fieldsets, so arrow keys work; on a phone the choices stack as full-width rows.
- Progress autosaves about a second after each change, and on "Save and finish later", into `draft_answer` rows tied to the invite. Coming back with the same link restores them. Saved progress is the only thing tied to a person, and it is deleted on submit.
- Submitting (`submitResponse`) runs in one transaction that locks the invite row: it re-checks the link, keeps only valid answers to this survey's questions (`src/lib/survey/answers.ts`), requires every rating statement, creates a `response` (assessment, group, date only) with its `answer` rows, deletes the drafts and marks the invite used. Two submits at the same moment produce one response.
- Server actions for the survey are in `src/app/s/[token]/actions.ts`; the token is the only permission and is re-checked on every call.
- Privacy notice: the text comes from `surveyNotice` (`src/lib/privacy/notice.ts`) and is shown by `src/components/privacy-notice.tsx`, folded above the first question, with a "Read the privacy notice" link at the bottom that opens it. The AI line appears only when the organization has an AI provider set. Contact and policy link come from `src/lib/data/privacy.ts`; owners save them in Settings (`savePrivacySettingsAction`, contact up to 200 characters, policy link https only); others see them read-only. The preview page shows the same notice. Nothing records whether a respondent opened it.
## Retention and deletion
- Owners set the three periods in Settings under "How long data is kept" (`src/app/dashboard/settings/retention-form.tsx`, limits in `src/lib/privacy/retention.ts`); a change is logged as `retention_changed`.
- `cleanUpOrganization` and `runRetention` (`src/lib/data/retention.ts`) run each step in its own transaction: at close, delete unsent `draft_answer` rows; after the invite period, empty invite emails and replace token hashes so links stop working (invite counts stay) and set `invites_deleted_at`; after the comment period, null `answer.comment`, strip comments and theme examples from frozen results, clear AI theme summaries and quotes, and set `comments_deleted_at`; after the plan period, delete closed development plans (with their goals and actions) by `closed_at`. Scores, groups, theme counts and the 5-response floor are untouched.
- Three ways to run it: `npm run retention` (`src/db/retention.ts`); `GET /api/retention` with `Authorization: Bearer $CRON_SECRET` (404 when `CRON_SECRET` is unset), called daily at 04:17 UTC by the Vercel cron in `vercel.json`; and on a self-hosted production server, a timer started from `src/instrumentation.ts` (`src/lib/retention-schedule.ts`, a minute after start-up then daily) unless `RETENTION_SCHEDULE=off`. The same timer also sends check-in reminders (see Development plans).
- An assessment with `invites_deleted_at` or `comments_deleted_at` set can't be reopened, by status or by moving its close date. AI themes are refused once invite emails are gone, because names can no longer be taken out of comments. Results and People and links pages say what was deleted and when.
- People: `/dashboard/people/[pid]/export` downloads what Talentz holds about one person as JSON, including their development plans (practitioner check and org scoping as everywhere), linked from the person's page before removal.

## Development plans
- `src/lib/data/dev-plans.ts`: list, create, edit, close, reopen and delete plans, and add, edit and delete goals and actions, all checked against the organization; input checks in `src/lib/dev-plans/validate.ts`. Changes to a closed plan are refused on the server (`reason: "closed"`), not only hidden in the page. It imports no survey tables, so plans are never filled from survey answers (tested in `src/lib/data/dev-plans.test.ts`).
- A plan is started from a person's edit page (`/dashboard/people/[pid]/edit`). `/dashboard/plans` lists every plan; `/dashboard/plans/[planId]` shows and edits one, with a note that the plan is named, not anonymous. Goals pick a competency from the bundled or the organization's competency templates (`listCompetencySets`) or a typed one; the gap uses `formatGap` as in results.
- The person's page: from a plan, a practitioner emails the person a link (`planLinkEmail` in `src/lib/email.ts`) or makes one to copy (copy only in the demo). Tokens work like survey links (`src/lib/invites/token.ts`): only the hash is stored on `dev_plan`, and a new link replaces the old. Closing the plan clears the hash (reopening needs a new link); deleting the plan or the person ends it.
- `/p/[token]` (no sign-in; actions in `src/app/p/[token]/actions.ts`) first shows the plan notice (`planNotice` in `src/lib/privacy/notice.ts`). "I've read this. Open my plan" records `notice_accepted_at` and how the link came (`notice_accepted_via`), so the practitioner can see when consent came from a copied link. Then the person sets their own view per goal, ticks actions done, adds notes and turns manager sharing on or off.
- Every public write goes through `src/lib/data/plan-page.ts`, which locks the plan row (`SELECT ... FOR UPDATE` by token hash, open plans only), so a close or a new link can't race a write. The practitioner's plan page shows own views beside levels, notes by author (practitioners add their own), and link, notice and sharing status. The person's download includes notes, own views, the notice date and the sharing choice.
- Check-ins and progress: `src/lib/data/check-ins.ts` (org-checked, open plans only) sets the rhythm, records and deletes check-ins, and keeps `next_check_in_on` current; `followReviewDate` moves it when the review date changes. Date math is in `src/lib/dev-plans/check-ins.ts` (UTC yyyy-mm-dd; monthly and every three months count from the latest check-in or the day the rhythm was set; on the review date there is no next one once a check-in is held on or after it). `src/lib/dev-plans/progress.ts` turns goals and check-ins into points per goal (start level, then each check-in) and counts actions done and overdue. The dashboard plan page has Progress (a `TrendChart` per goal on a fixed 1-5 scale, with a table alternative, in `src/components/plans/goal-progress.tsx`) and Check-ins sections, and prints with the report print layout. The person's page (`/p/[token]`) shows a "How it's going" table, check-ins, the next date and "Print a summary" (one A4 page, tested). Check-ins are in the person's download.
- Check-in reminders (`runCheckInReminders`, `src/lib/data/check-in-reminders.ts`): for open plans whose next check-in is 0-7 days away and not yet reminded, each plan is locked and rechecked, then emails go to the org's owners and practitioners (not anonymous demo users), the managers of the person's team while the person shares the plan, and, only if they already have a link, the person. An emailed link is replaced by a new one in the reminder; a copied link is left alone. Emails are sent inside the transaction, the person's last, so any failure rolls back and the next day's run tries again. Off in demo mode. Runs on the daily in-app timer with the retention cleanup (`RETENTION_SCHEDULE=off` stops both), `GET /api/check-in-reminders` (same `CRON_SECRET` rule as `/api/retention`, Vercel cron daily at 13:23 UTC), or `npm run reminders` (`src/db/check-in-reminders.ts`).
- Suggested actions (`suggestActions`, `src/lib/data/suggestions.ts`): for a goal on an open plan in the organization. With the organization's AI provider, the AI is sent only the competency, the two levels and the job title (`suggestActionsPrompt` in `src/lib/ai/write.ts`), with the person's name and any email address taken out of the typed competency and job title first; never the plan title, why, notes, the person's own view or anything from surveys. Answers are checked (known kinds, at most 5, 300 characters). With no provider, or when the AI fails or takes too long, the bundled list in `src/lib/dev-plans/suggested-actions.ts` is used (five original actions for each competency in the bundled leadership set, general ones for any other). Nothing is saved until the practitioner adds a suggestion, which then goes through the same checks as a typed action.
- Not built yet: the team's anonymous gaps beside a plan (optional in the Release 3 plan); managers seeing shared plans.
- Shared form helpers for the plan forms (field errors, focus, status line): `src/components/form-field.tsx`.

## Pseudonymous mode
- `organization.pseudonymous` (owner-only, `setPseudonymous`); `person.code` (P-####) and `stakeholder.code` (S-####), random per org (`newCodes`, `src/lib/data/pseudonyms.ts`), unique on (org_id, code); migration 0022 backfilled existing rows in random order.
- Masking happens in SQL in the readers (`personLabel`, `personEmail`, `stakeholderLabel`): `listPeople`, `getPerson`, `listPlans`, `getPlan`, `listStakeholders`, `getStakeholder`, and through them change plans, change reports and practitioner check-in emails. Saved change plans have stakeholder names swapped for codes on read (`swapNames`). New readers that show people or stakeholders (the manager view) must use these helpers.
- `revealName` (owners only) returns one name and writes `name_revealed` with the code to the activity record in the same transaction. While the mode is on, non-owners can't change a name or email, make a plan link, update known people by paste, or download a person's data.
- Not masked: free text (notes, plan text, stakeholder groups and roles), survey invite emails, and the person's own plan page and emails to them.

## Manager view
- `/manager` lists the manager's teams (`managerTeams`) and finished assessments with responses from one of their teams (`teamAssessments`); `/manager/results/[id]` shows each of their teams. Data in `src/lib/data/team-results.ts`; every page starts with `requireManager()` and passes the session's org and user id.
- Per team: overall score, each section's score, target and gap, change since the parent round, and names of keyword themes mentioned by 5 or more people (one text per person). Never response counts, rating spreads, comments, invites or other teams.
- Only finished assessments (results frozen) that pass the floor overall. `teamsToShow` (`src/lib/scoring/teams.ts`) checks the manager's teams against ALL the organization's teams, the organization total and the org-level groups `getResults` shows, so no subtraction exposes fewer than 5 responses; the same is done per statement with ratings. So what shows is the same whichever teams a manager has.
- The figures are worked out once per freeze and stored in `assessment.frozen_team_results` (migration 0023), so later team or manager changes can't be compared against them. Each stored team keeps the survey groups and number of people it was worked out with (`TEAM_RESULTS_VERSION` 2). Reopening keeps the snapshot; when the survey freezes again, teams already in it reuse their stored groups, and a team's new figures replace the old only if its number of people moved by 0 or by 5 or more. Otherwise the old figures stay, so a manager can't compare readings either side of 1 to 4 new answers or a narrowed team.

- Changes for managers (`src/lib/data/team-changes.ts`, `/manager/changes/[id]`): a change is listed when one of its finished rounds shows one of the manager's teams. Readiness per team comes only from `teamSnapshot`, so the team floor, subtraction and freeze rules hold; a step between rounds shows only when the team shows in both. Adoption figures are the change's own. Plan actions are only those whose owner names the manager (whole name or email), after `reportPlan` with the map off and a second check that drops any action naming a stakeholder by any part of their name or code. Owners, the map, notes and the change description are never sent.

- Shared plans for managers (`src/lib/data/manager-plans.ts`, `/manager/plans/[planId]`): `visibleTo` allows a plan only while it is shared, open, in the manager's organization, and the person is still on the team they were on when they turned sharing on (`dev_plan.shared_team_id`, migration 0025), which must be one of the manager's teams. Moving team stops sharing until the person turns it on again; their page shows it as off. It is checked on every read and again inside each write's transaction (row lock). Managers add notes (author `manager`) and set `dev_goal.manager_level` (migration 0024). Check-in reminders also go to the team's managers while the plan is shared, linking to `/manager/plans/<id>`, never the person's private link. Data and pages here import no survey tables (guard in `dev-plans.test.ts`).

## Report share links
- `report_share` (migration 0020): one row per link, with a token hash (never the token), label, expiry (7, 30 or 90 days), `turned_off_at` and `last_opened_at`. `src/lib/data/shares.ts` makes, lists and turns off links (org-scoped; actions in `results/share-actions.ts` start with `requirePractitioner()`; off in demo mode) and reads `getSharedReport` for `/r/[token]` (no sign-in, noindex, no referrer). Unknown, malformed, expired, turned-off and deleted links all get the same "isn't available" page.
- `report_share_snapshot`: the figures share links show, one row per assessment for all its links, built field by field from `getResults`/`getComparison` (no comments, quotes, AI summaries or statement text; theme counts under 5 left out). A new version is published only when 5 or more responses have come in since the last, so readings can't be compared to work out one person's answers. A new version also waits until each group shown, and everyone outside those groups, moved by 0 or by 5 or more (`safeToUpdate`); until then the whole last version stays, so no part can be subtracted from a newer total. Below the floor the page doesn't give the count. The saved action plan is read fresh. The page checks for new figures every minute while visible, with a pause button.

## Scoring and the anonymity floor
- `src/lib/scoring/score.ts` holds all the math, with no database or AI: per statement, the mean of 1-5 ratings and the count of each rating; per competency or theme, the mean of its statement scores (each statement counts equally); gap = target minus score. "Don't know" is counted but left out of scores. Means and gaps are rounded to 2 places.
- `getResults` in `src/lib/data/results.ts` is the only way results are read. Under 5 responses it returns just the count and loads nothing else.
- Group breakdowns: a group shows only with 5 or more responses, and only if the responses left out of shown groups (small groups plus untagged) are none or 5 or more, so a small group can't be worked out by subtracting the others from the total (`groupsToShow`). Withheld groups return only their name.
- Statements within a group (`statementsToWithhold`): the same subtraction rule, per statement. A shown group's figures leave out any statement the group rated fewer than 5 times, or where the ratings left out of the counted groups would be 1 to 4 (smallest counted groups dropped first), since a group's section average can stand in for a statement's score. Added in `RESULTS_VERSION` 2; when an older snapshot is retaken after retention deleted the comments, the old snapshot's comments and themes are kept.
- Comments come only with the overall results, never per group, sorted by question then text so their order reveals nothing.
- Statement floor: a statement with fewer than 5 ratings (for example, most people chose "Don't know") shows no score or spread and is left out of every competency and overall mean, overall and per group (`minRated` in `score`). Its "Don't know" count still shows.
- Known limit: results aren't frozen at 5 responses while an assessment is open. A practitioner who saves the view at 5 and compares it with the view at 6 could work out the newest response. Closing the assessment before reading results avoids this.
- Frozen at close: once an assessment stops taking answers (closed, or its close date has passed), the first `getResults` call stores a snapshot of what it returned (floor already applied) in `assessment.frozen_results`, with `results_frozen_at` (the close time, or the close date when that passed). Later reads return the snapshot with `frozenAt`, and the results page says when results were frozen. Reopening, or setting a new close date on an open assessment, unfreezes it but keeps the snapshot: its figures stay until the total, each group shown and everyone else have moved by 0 or 5 or more (`safeToUpdate`). `getAssessment` never returns the snapshot. `RESULTS_VERSION` is bumped when the shape of results changes, so older snapshots are taken again.

## Results page
- `/dashboard/assessments/[id]/results` reads only `getResults`. Under 5 responses it shows the count and that results unlock at 5, and the HTML holds nothing else.
- Explore results (`explorer.tsx`, data from `getExploreData` in `src/lib/data/explore.ts`, cut down from `getResults`): one view at a time, everyone or one shown group; section score, target, gap and change since a chosen earlier round. Statements open under a section for everyone only; group views carry section averages and nothing else. Earlier rounds are walked through `parent_assessment_id` in the same organization and offered only when their own results are unlocked. The explorer is screen-only; the printed report is unchanged.
- Shows an overview (overall score, responses, largest gap), a score bar chart with target marks, a diverging stacked bar of how people answered (reds disagree, gray neutral, blues agree), the gap table sorted largest first, per-statement tables, and the group table with hidden groups named.
- Charts use Recharts, through shadcn/ui's `ChartContainer`, plus Tremor components copied into `src/components/tremor/` (Apache 2.0; colors swapped to our tokens, `tailwind-variants` swapped for `cva`, so no new packages). The gap chart and trend chart draw only after the page loads in the browser (`useMounted`), because Recharts uses random ids that a prerendered page can't hold; a same-height placeholder keeps the layout still. Each chart is hidden from screen readers and paired with a table of the same numbers, always present for screen readers and shown to everyone with "Show as table". Colors were checked for contrast and color-blind separation; text never relies on color.

## Comment themes (no AI)
- `src/lib/themes/keywords.ts` groups comments into a fixed list of workplace themes (workload, communication, managers, growth, recognition and so on) by word stems. A comment joins every theme it matches; the rest go under "Other comments". Themes sort biggest first, with up to 3 example comments chosen by a fixed rule and never repeated, so the same comments always give the same result.
- `getResults` adds the themes to the guarded results, so they follow the 5-response floor and are never broken down by group. The results page shows each theme with its count, matched words and examples, and all comments by question behind "Read all comments". Optional AI themes sit behind the same results (see Optional AI below).

## Action plan (no AI)
- `/dashboard/assessments/[id]/plan`. Locked under 5 responses, like the results. Until a plan is saved, the page shows a fresh draft (`draftPlan` in `src/lib/plan/draft.ts`): up to 3 priorities from the largest gaps to target (or the lowest scores below 4 when no targets are set), with the template's suggestion text matched by competency or theme name, then up to 2 from the biggest comment themes.
- The practitioner edits, adds, removes and reorders priorities (title, details, who, by when) and saves. `savePlan` re-checks the floor and validates the plan (`validatePlan`), then stores it in `action_plan` (one per assessment, `generated_by = template`). "Start over" deletes the saved plan after a second click.
- The saved plan appears at the end of the results page. An AI draft (see Optional AI below) fills the same editor and is saved the same way, recorded as `generated_by = ai`.

## Printing and PDF
- "Save as PDF" on the results page opens the browser's print dialog; there is no server-side PDF rendering.
- Print styles (`print:` classes and `@media print` in `src/app/globals.css`) hide the dashboard sidebar, tabs and buttons, keep cards, figures and table rows from splitting across pages, and print colors exactly. The organization and assessment name head the first page.
- Charts resize with the screen, which doesn't happen for the printed page, so each chart also renders a fixed 600px copy that shows only in print (fits A4 and Letter with 15mm margins).

## Changes
- `src/lib/data/changes.ts`: create, edit and delete a change; attach, label and detach assessments. Every query checks the organization for the change and for each assessment it touches. Deleting a change leaves its assessments on their own. A rerun of an assessment in a change joins the same change.
- `/dashboard/changes/[id]` shows a timeline: the start date, each assessment (label, status, response count, the same count the dashboard shows) and the go-live date, in date order. The dashboard lists changes under its own heading, and an assessment's overview links to its change.

## Stakeholder map
- `src/lib/data/stakeholders.ts`: list (most influential first, with each one's previous position), create (records a move), update (records a move only when the grid position changes) and delete, all checked against the organization; input checks in `src/lib/stakeholders/validate.ts`. Migration `drizzle/0010_stakeholders.sql`.
- `/dashboard/changes/[id]/stakeholders` shows a privacy note, an influence-by-support grid (hidden from screen readers) with a "Focus" corner (influence 4 or more, support 2 or less), a table with the same data and each last move, and an add form that places people with menus (keyboard only, no drag). `/dashboard/changes/[id]/stakeholders/[sid]/edit` edits or removes one after a confirmation.
- Practitioner-only and never shown to respondents. The change report leaves it out unless `report_shows_map` is on, checked in `getChangeReport`.

## Adoption tracking
- `src/lib/data/adoption.ts`: list, get, create, update and delete measures, record values (a second value for the same date replaces the first) and delete a value, all checked against the organization. Input checks in `src/lib/adoption/validate.ts`: labels with email addresses are refused, numbers like `1,200` and `80%` are cleaned, and pasted `date,value` lines (comma or tab, optional header) are all checked first, so one bad line saves nothing. Migration `drizzle/0011_adoption.sql`.
- `/dashboard/changes/[id]/adoption` shows, per measure, a sentence on the latest value against the target, a trend chart (`src/components/report/trend-chart.tsx`, hidden from screen readers, target dashed, the change's readiness rounds marked) with a table of values and a text list of the rounds, and forms to add one value or paste many. `/dashboard/changes/[id]/adoption/[mid]/edit` edits or deletes a measure.
- `src/components/focus-on-mount.tsx` moves keyboard focus to the page heading after a save or delete redirect (adoption and stakeholder pages).

## Change plan
- `src/lib/changes/plan.ts`: `draftChangePlan` (no AI, same inputs give the same draft) and `validateChangePlan` (up to 30 actions, length limits, kept in stage order). `src/lib/data/change-plan.ts` gathers the inputs, all checked against the organization: readiness areas below target from the latest round that passes the 5-response floor (through `getResults`/`readinessView`, with the template's suggestions), comment themes, stakeholders with influence 4 or more and support 2 or less, and adoption measures behind target. Migration `drizzle/0012_change_plan.sql`.
- `/dashboard/changes/[id]/plan` shows the saved plan or a fresh draft; the practitioner edits, reorders, moves actions between stages and saves (`generated_by = template`, or `ai` for an AI draft). Nothing is saved until Save. "Start over" deletes the saved plan after a confirmation.
- "Draft with AI" (`changePlanPrompt`, `draftChangePlanWithAi` in `src/lib/ai/write.ts`) uses the org's own provider. Stakeholders are sent only as "Stakeholder N" and their position (no group, name or owner), the prompt asks the AI to refer to them that way, and stakeholder names and owners are stripped from every label. The answer passes `validateChangePlan`; any failure returns the non-AI draft.
- Both drafters tag actions about stakeholders (`stakeholder: true`). `getSavedChangePlan` feeds the change report.

## Change report
- `/dashboard/changes/[id]/report` ("Change report" on the change page), printable with "Save as PDF". `getChangeReport` (`src/lib/data/change-report.ts`, checked against the organization) returns readiness over time (rounds table via `getReadinessOverTime`, movement withheld unless both rounds pass the floor), readiness by area for the latest round with 5 or more responses, adoption measures with values, and the saved plan by stage. No group breakdowns or comments.
- The stakeholder map (grid plus names and positions only) is returned only when `report_shows_map` is on ("Include the map in the report", `setReportShowsMap`). While it is off, stakeholder-tagged plan actions are dropped, and so is any action that mentions someone on the map by name (`reportPlan`); with it on, they are shown without details or owners.

## Readiness view
- `/dashboard/assessments/[id]/readiness`, with a Readiness tab shown only when `hasReadinessView` (`src/lib/data/readiness.ts`) finds the assessment is in a change or built from the template with key `change-readiness`.
- `readinessView` (`src/lib/readiness/view.ts`) turns `getResults` into overall readiness (Ready 4 and up, Getting there 3 to 4, Not ready yet under 3), areas lowest first with score, target and gap, and a group heatmap. Hidden groups stay hidden, so the floor and the subtraction check carry over.
- `getReadinessOverTime` loads each round of the change through `getResults` and gives the movement between consecutive rounds, withheld unless both rounds have at least 5 responses.

## Reruns and comparison
- "Start round N" on the overview of an open or closed assessment (`createRerun` in `src/lib/data/reruns.ts`) copies its sections, statements, open questions and targets into a new draft with `round + 1` and `parent_assessment_id` set. People, links, answers, close date and plan are not copied.
- `getComparison` compares a round with its parent, matching competencies or themes by name. It loads both through `getResults`, so if either round has fewer than 5 responses no figures are returned at all. The results page shows a "Change since round N" table with before, now and change, plus overall.

## Optional AI
- Settings (`/dashboard/settings`): provider None, Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google), DeepSeek, or another OpenAI-compatible service (base URL + model), plus the org's API key. Labels, default models and key links live in `PROVIDER_INFO` (`src/lib/ai/constants.ts`). For the named providers the address is fixed in code (`PRESET_ENDPOINTS` in `src/lib/ai/provider.ts`) and never stored or taken from the browser, and a blank model uses the current default at call time. The key is encrypted with AES-256-GCM (`src/lib/ai/crypto.ts`, key derived from `BETTER_AUTH_SECRET` with HKDF) and stored in `organization.ai_key_encrypted`. It is never sent back to the browser; changing `BETTER_AUTH_SECRET` means entering it again. Base URLs must be public https addresses unless `AI_ALLOW_HTTP_BASE_URL=on` (tests, local models): loopback, private-range, link-local (cloud metadata) and `.local`/`.internal` hosts are refused (`src/lib/ai/private-host.ts`). Only the written hostname is checked; a public name that resolves to a private address isn't caught.
- Providers (`src/lib/ai/provider.ts`): one `AiClient.completeJson()` method. Claude uses the official `@anthropic-ai/sdk` (default model `claude-opus-5-5`, low effort, structured JSON output, server-side fallbacks on models that support them, refusals treated as failures). OpenAI, Gemini (through Google's OpenAI-compatible endpoint), DeepSeek and other OpenAI-compatible services use a plain `fetch` to `/chat/completions`; OpenAI and Gemini get `response_format: json_schema` (strict), the others `json_object`. Tests pass a stand-in client; they never call a provider.
- What is sent (`src/lib/ai/write.ts`, `src/lib/data/ai.ts`): only data from `getResults`, so nothing under 5 responses and never group breakdowns. Comments are numbered and stripped of emails, links, phone numbers, @mentions, names from the assessment's invite emails and other capitalized mid-sentence words (`src/lib/ai/redact.ts`). The plan prompt gets overall scores, targets, gaps and theme names/counts only.
- Every answer is validated (themes must point at real comments; plans pass `validatePlan`). Any failure, refusal or a request over 60 seconds returns the non-AI result with a plain message.
- AI themes are saved in `ai_themes` (one row per assessment, with the response count) and shown instead of keyword themes until the response count changes or the practitioner switches back. Quotes are the original comment text, as with keyword themes.

## Security
- Every page sends `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a `Permissions-Policy` (`next.config.ts`).
- Better Auth rate limits are kept in the `rate_limit` table so they hold across serverless instances. The review behind these choices is in docs/security-review.md.

## Key rules
- **Private links:** tokens are random and stored only as hashes. A token can submit once.
- **Links:** survey links are only emailed. Copying them is offered only in the demo, because whoever holds a link can see whether it was used and its unsent answers, and answer with it.
- **Anonymity:** responses do not reference the invite or email. The invite only records that it was used. Any aggregate (overall or per group) with fewer than 5 responses is withheld on the server.
- **Scoring:** plain deterministic math (means, distributions, gap = target - score). No AI in scoring.
- **No timing link:** invites never store a submit time and responses store only the date, so the two can't be matched by time.
- **No storage link:** each submit rewrites the assessment's invite, response and answer rows in one transaction, responses and answers in random order, so Postgres's transaction tag (`xmin`) and row order don't pair them (`hideSubmissionOrder` in `src/lib/data/survey.ts`). Not covered: responses submitted before this change in a survey with no later submission; and anyone who can read database history (write-ahead log, point-in-time recovery, backups, dead rows) or unsent drafts.
- **AI:** optional; Release 1 supports Anthropic (Claude) and any OpenAI-compatible provider (e.g. DeepSeek), chosen per organization behind a provider interface; never required for any flow. Comments sent to AI are stripped of names where possible.

## Deployment
- `docker compose up` runs the app, Postgres and Mailpit with no third-party accounts.
- One-click "Deploy to Vercel" button in the README: clones the repo, adds a free Neon Postgres database (Vercel Marketplace) and asks for `BETTER_AUTH_SECRET` and the SMTP settings. `vercel.json` runs `npm run db:migrate` (using `DATABASE_URL_UNPOOLED` when Neon sets it) before every build. The public address falls back to `VERCEL_PROJECT_PRODUCTION_URL` when `APP_URL` isn't set (`src/lib/app-url.ts`).
- Public demo: the same app with `DEMO_MODE=on`. "Try the demo" (read at request time on the home page) signs the visitor in with Better Auth's anonymous sign-in, called only from the server (`/sign-in/anonymous` is a disabled web path everywhere), and loads the sample assessment with a saved plan and a sample change with baseline and mid-point readiness rounds, stakeholders, two adoption measures and a saved change plan, plus teams Operations and Sales with Jordan Lee's plan (two check-ins, shared with the manager) and Priya Shah's (not shared) on Operations (`loadSampleTeams` in `src/db/sample-org.ts`, shared with `npm run db:seed`, which also makes a sample manager account). "Try it as a manager" makes the visitor the Operations manager, Sam Rivera, in an organization with no owner; the practitioner demo's teams have no manager. Demo mode turns off survey, reminder and check-in reminder emails and AI settings. Demo users and their organizations are deleted after 24 hours, checked whenever a new demo starts, with at most 500 new demos a day.

## Code layout
- `src/app/`: Next.js App Router pages and layouts.
- `src/components/ui/`: shadcn/ui components (copied into the repo, edited freely).
- `src/lib/`: shared helpers. `src/lib/auth/` (sign-in), `src/lib/data/` (org-scoped queries), `src/lib/email.ts` (SMTP).
- `src/proxy.ts`: quick signed-out redirect (Next.js 16's renamed middleware).
- `src/db/`: schema, database client, migration runner and sample-data seed.
- `drizzle/`: generated SQL migrations (commit them).
- `Dockerfile`, `docker-compose.yml`: local and self-hosted stack. A one-off `migrate` service applies migrations before the app starts.
- `src/**/*.test.ts(x)`: Vitest unit and component tests, next to the code they test.
- `e2e/`: Playwright browser tests, run against a production build.
- `.github/workflows/ci.yml`: the pull request check (lint, type check, unit tests, migration check, build, browser tests, Docker Compose start-up).
- Look: a purple and orange theme on a peach page, set as shadcn/ui tokens in `src/app/globals.css` (orange marks targets, gaps and progress; the token keeps the name `brass`, so use `text-brass-foreground` for orange text; deep purple `ink` is the sidebar and report covers). The home page opening adds a peach wash (`.theme-peach`) and a purple-to-orange gradient on its last headline words. Headings use Source Serif 4 and body text Atkinson Hyperlegible Next, both from `@fontsource-variable` npm packages (SIL Open Font License) so builds and self-hosted installs need no font downloads. Printed reports stay white. Report pieces live in `src/components/report/` (gap chart, score dial, trend chart, readiness rounds table, stakeholder grid); the report headline sentence is built by `src/lib/report/summary.ts` from figures getResults already returned.

- Home page tour video: `public/explainer/` (MP4, WebVTT captions, poster) shown in the pop-up player `src/components/home/tour-lightbox.tsx` (opened from the home page opening). The words live in `src/content/explainer.ts`; `npm run video` (`scripts/explainer/`) records it against a demo build with Playwright, a Kokoro synthetic voice and generated background music (Python, offline) and ffmpeg. These tools are only for making the video, never part of the app. See docs/explainer-video.md.
