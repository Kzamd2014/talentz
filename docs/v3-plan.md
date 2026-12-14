# Talentz Release 3 build plan

Status: draft for Kelly (Dec 13, 2026). Source: docs/spec.md, docs/architecture.md, docs/v2-plan.md and what shipped in Release 2 (docs/project-status.md).

Release 3 brings people into Talentz, carefully. A practitioner can build a **development plan** with a named person (gaps to goals, actions and check-ins), **managers** get a view of their own team's results, readiness and plans without ever seeing who said what, and the app gains the **privacy groundwork** that person-level data needs: a clear notice and consent, retention and deletion, and finer roles.

Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Tasks are grouped into four stages; each stage ends with something Kelly can try. GitHub issues #69 to #81 (tasks 1 to 13, in order) are labelled `v3` and `v3-stage-N`.

## Decisions this plan relies on (Dec 13, 2026)

- Release 3 scope is lean: development plans, a manager view and privacy groundwork. 360 feedback follows as Release 3.1. Trends and benchmarks across organizations, and HRIS, Slack or Teams integrations, are later candidates. The spec's old Release 3 line (9-box, bench strength, career paths) moves to "later".
- **Two kinds of data, kept apart.** Survey answers stay anonymous exactly as in Release 1 and Release 2: no identity next to answers, the 5-response floor on every figure and group, enforced on the server. Development plans are *named on purpose*: the person knows who can see their plan, and nothing in a plan is ever built from, joined to or compared with an individual's survey answers.
- **Privacy work comes first.** Roles, the people list, consent and retention land in stage 1, before any plan holds a person's data.
- **The person in a plan needs no account.** Like respondents, they get a private, unguessable link to their own plan. They can rate themselves, update actions and add check-in notes there.
- **Who sees a plan:** the person, the organization's practitioners, and the person's manager only if the person agrees on their plan page. The person can withdraw that at any time.
- **Managers sign in like practitioners** (email link) with a new `manager` role, and see only the teams they are assigned to. A manager sees team figures only where that team has 5 or more responses, comment themes rather than verbatim comments, and never who was invited or who responded.
- **Roles:** owner, practitioner (Release 2's "member", renamed) and manager. Still one organization per person.
- AI stays optional, uses the organization's own key (Claude, ChatGPT, Gemini or DeepSeek), and never receives a person's name, email or free-text notes.
- Everything still works with no AI key, from `docker compose up` with no third-party accounts, and under the MIT license. New templates are original and CC BY 4.0.

## Before coding starts (Kelly)

- **Publish Release 2.0.0** from the prefilled release link (still open from Release 2).
- **Development action ideas.** Claude drafts an original list of suggested development actions per competency in the bundled leadership set (task 8) for Kelly to approve, as with the readiness template.

## Stage 1: Roles and privacy groundwork

### 1. Finer roles and manager accounts
Rename the `member` role to `practitioner` (migration) and add `manager`. Owners invite a manager the same way as a colleague; a manager signs in with an email link and lands on a manager home instead of the practitioner dashboard. One check per role on the server: `requirePractitioner()` for dashboard pages and actions, a new `requireManager()` for manager pages.

Done when:
- A manager cannot open any practitioner page or call any practitioner action (server-side tests for each action).
- Existing members become practitioners and nothing else changes for them.
- An organization always keeps at least one owner.
- Demo mode hides manager invites.

### 2. People and teams
A people list per organization: name, work email, team and job title, added one by one or pasted from a spreadsheet, and editable. Teams are named, and each team lists the survey group tags that belong to it, so a team lines up with groups in results. Owners assign managers to one or more teams.

Done when:
- People and teams can be added, edited, pasted (bad rows reported by line) and removed.
- No people record references an invite, response or answer, and no query joins them (test plus anonymity-reviewer schema review).
- Pasting respondents into an assessment does not create or update people records, and the people list does not create invites.
- Every query is org-scoped (test).

### 3. Privacy notice and consent
A plain-language notice on the first survey page: what is collected, that answers are anonymous, that nothing is shown for fewer than 5 people, and who to contact. A plain default is bundled; the organization can add its own contact and a link to its policy. A separate notice opens each development plan page, saying the plan is *not* anonymous and who can see it, with the person's choice to share it with their manager.

Done when:
- Every survey shows the notice before the first question, and the respondent can read it again from any page.
- A person must acknowledge the plan notice before their plan opens; sharing with the manager is off until they turn it on, and they can turn it off later.
- Consent is recorded per plan with a date; respondents' reading of the survey notice is never recorded.
- The copy passes a plain-language read (no HR jargon) and the accessibility check.

### 4. Retention and deletion
Organization settings for how long data is kept, with safe defaults: respondent emails and private links deleted a set number of days after an assessment closes (results stay), verbatim comments deleted after a set number of months (themes stay), and closed development plans deleted a set time after closing. A daily cleanup runs without a new service (a `npm run retention` command, run by a scheduled job on Vercel and by the existing app container in Docker Compose). Practitioners can also remove a person: their people record, plans, check-ins and manager links are deleted, and they can first download what Talentz holds about them.

Done when:
- Each retention rule has a database test, including that results and the floor still hold after emails and comments are deleted.
- Removing a person deletes everything named about them and nothing anonymous (test).
- A person's data downloads as a readable file before removal.
- The activity record says a removal or cleanup happened, without naming the person.

Stage 1 is ready to try when: Kelly can add people and teams, invite a second email as a manager, see the survey notice, and set retention on a local install.

## Stage 2: Development plans

### 5. Development plan builder
For a person on the people list, a practitioner creates a development plan: pick competencies from a bundled or custom competency set, record a current and target level on the same 1 to 5 scale, write why each goal matters, and add actions (a type: on the job, with other people, or learning; a due date; a status). The plan has a review date and an open or closed state.

Done when:
- A plan can be created, edited, closed and reopened; the gap shows as target minus current with Release 2's gap formatter.
- A plan's goals and levels are never filled from survey results for that person (there are none by design); the builder may show the *team's* anonymous gaps only where the team has 5 or more responses, as context.
- Every query is org-scoped and every action checks the role (tests).

### 6. The person's private plan page
The person gets a private link by email (only a hash stored, as for respondents). On it they read the notice, see their plan, rate themselves on each goal, mark actions done and add a check-in note. No account and no password.

Done when:
- The link works without sign-in, can be resent, and stops working when the plan is closed or deleted.
- Self-ratings are shown beside the practitioner's levels, clearly labelled as the person's own view.
- The page is keyboard-usable, passes the axe check, and works on a phone.
- Demo mode shows a sample plan page but sends no email.

### 7. Check-ins and progress
Check-ins at a chosen rhythm (monthly, quarterly or on the review date): an email reminder to the person and the practitioner, a short note and updated levels at each check-in, and a progress view showing how each gap has moved over time and which actions are done or overdue.

Done when:
- Reminders send on time and never after a plan is closed (test).
- The progress chart has a table alternative and prints with the Release 1 print layout.
- A plan summary prints as a clean one-page PDF for the person's own use.

### 8. Suggested actions (AI optional)
Suggested actions for each goal. With no AI key, they come from an original action list per competency (Claude drafts it for the bundled leadership set; Kelly approves the wording). With a key, the organization's AI provider suggests actions from the competency, levels and job title. The practitioner or the person picks and edits.

Done when:
- With no key, suggestions come from the bundled list (test).
- With a key, the AI receives only the competency, levels and job title, never the person's name, email, notes or self-ratings' comments (test).
- A failed or slow AI call falls back to the bundled list.

Stage 2 is ready to try when: the demo has a sample person with a plan, two check-ins and visible progress.

**Practitioner check (Kelly, after stage 2):** show development plans to two or three OD practitioners, and if possible to one person who would use a plan page, and note what they would change before stage 3. Claude turns the notes into issues.

## Stage 3: Manager view

### 9. Manager home and team results
A manager sees their teams' results from every assessment that covers them: scores and gaps, comment themes, and change between rounds. It is built on `getResults`, with the manager's teams applied as a filter inside it on the server, so the floor and subtraction rules carry over. Managers never see invites, response counts per person, verbatim comments or other teams.

Done when:
- A team with fewer than 5 responses shows only "Not enough responses yet" (database test).
- A manager of two teams cannot work out a small group by comparing their teams with each other or with the organization total (test for the subtraction rule across a manager's teams).
- No manager page or action returns invite emails, verbatim comments or another team's data (server-side tests).

### 10. Team readiness and changes
For changes that cover a manager's teams, a read-only view of their team's readiness rounds, adoption against targets and the change plan actions owned by the manager. The stakeholder map stays practitioner-only.

Done when:
- The readiness view uses the same floor rules as Release 2's readiness view (test).
- No stakeholder data reaches a manager page (test).
- Charts have table alternatives and pass the axe check.

### 11. Team development plans
A manager sees the plans of people on their teams who have turned on sharing, can add check-in notes and their own view of each goal's level, and gets the check-in reminders for those plans. When the person turns sharing off, the manager loses access on the next request.

Done when:
- A manager sees only shared plans of people on their own teams (tests for unshared, other team and removed person).
- Notes show who wrote them (the person, the manager or a practitioner).
- Turning sharing off removes access immediately (test).

Stage 3 is ready to try when: Kelly can sign in to the demo as the sample manager and see team results, team readiness and one shared plan.

## Stage 4: Release

### 12. Demo and docs for Release 3
Extend the sample data with teams, a sample manager, people and plans (with check-ins, one shared with the manager and one not). Add a "Sign in as the sample manager" option to the demo. Update the README with short "Development plans" and "Manager view" walkthroughs and a privacy section for organizations (what is anonymous, what is named, retention).

Done when:
- "Try the demo" offers both the practitioner and the manager view.
- Demo mode still turns off emails, invites and AI settings.

### 13. Release 3 release check
Accessibility check of every new page; a security review of roles, the manager view (including the subtraction case), plan links, consent and retention; docs up to date; and Release 3.0 published on GitHub (Kelly publishes from a prefilled link).

Done when:
- A practitioner who has never seen Talentz can add people, build a plan, send the plan link and run a check-in without help, and a manager can find their team's results.
- docs/changelog.md, docs/project-status.md, docs/architecture.md and docs/security-review.md match what shipped.

## Data model additions

- **user.organization_role**: owner, practitioner (renamed from member) or manager.
- **team**: organization_id, name, group_tags (the survey group tags that make up the team). **manager_team**: user_id, team_id.
- **person**: organization_id, name, email, team_id, job_title, created_at.
- **privacy_settings** (on organization): contact, policy link, invite retention days, comment retention months, closed plan retention months.
- **development_plan**: person_id, competency source, status (open or closed), review_date, check_in rhythm, token_hash (private link), notice_acknowledged_at, shared_with_manager, shared_changed_at.
- **plan_goal**: plan_id, competency name, current_level, target_level, self_level, why.
- **plan_action**: goal_id, type (on the job, with other people, learning), text, due, status.
- **check_in**: plan_id, author_role (person, manager, practitioner), author_user_id (empty for the person), note, levels snapshot, created_at.

None of these tables reference invites, responses or answers, and no survey table references them.

## Out of scope for Release 3

360 feedback on a named person (Release 3.1); 9-box, bench strength, succession and career paths; trends and benchmarks across organizations; HRIS, Slack or Teams integrations; more than one organization per person; read-only "viewer" accounts for leaders; custom rating scales; server-side PDF; paid email or analytics services.
