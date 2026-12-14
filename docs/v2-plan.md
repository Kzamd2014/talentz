# Talentz Release 2 build plan

Status: approved by Kelly (Dec 12, 2026). Source: docs/spec.md (Release 2 milestone), docs/architecture.md and the Release 1 audit notes in docs/project-status.md.

Release 2 is the spec's **change management toolkit**, kept lean. A practitioner running a change (a new system, a restructure, a new way of working) can measure how ready people are, map the stakeholders who matter, track adoption over time, and get a change plan, all in the same calm, report-ready style as Release 1. Colleagues can now share an organization.

Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Tasks are grouped into four stages; each stage ends with something Kelly can try. GitHub issues are labelled `v2` and `v2-stage-N`.

## Decisions this plan relies on (Dec 12, 2026)

- Release 2 scope is the change toolkit from the spec: readiness assessments, a stakeholder map, adoption tracking and AI-optional drafting of change plans.
- Individual development plans move to Release 3 (succession and talent reviews). They are about named people, which Release 1 and Release 2 avoid; Release 3 is where person-level data belongs.
- Readiness, like every Release 1 assessment, rates a team or organization as a whole, never a named person. The 5-response floor applies to every figure and group.
- The stakeholder map is the practitioner's private working tool. It is never built from survey answers, and it stays out of the shared report unless the practitioner turns it on for that report.
- Adoption numbers are entered by the practitioner (typed or pasted from a CSV). No integrations with other systems in Release 2.
- Colleagues share one organization with two roles: owner and member. Everyone sees the same assessments; only owners manage colleagues and AI settings.
- Everything still works with no AI key and from `docker compose up` with no third-party accounts.

## Before coding starts (Kelly)

- **Real email on the live site (no code).** In the Vercel project, add `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM`, then redeploy. Quickest free option: a Gmail account with 2-step verification and an [app password](https://support.google.com/accounts/answer/185833) (`smtp.gmail.com`, port `465`, secure `true`, user = the Gmail address, password = the app password, `EMAIL_FROM` = `Talentz <that address>`). Then sign in with your email on the live site to check it.
- **Readiness dimensions.** Claude drafts an original change readiness template (task 5) for Kelly to approve, as with the leadership set.

## Stage 1: Team and Release 1 follow-ups

### 1. Close the Release 1 audit leftovers
The items still open from the Release 1 code audit: tests for server actions, a test that a rerun with 4 responses against one with 5 withholds the comparison, a test that no AI output is produced below the floor, a CI check that the database floor tests actually ran (not skipped for a missing `DATABASE_URL`), and freezing results when an assessment closes so late edits can't change a report already shown.

Done when:
- Every server action has a test for sign-in, org scoping and its main path.
- CI fails if the anonymity floor test suites were skipped.
- Closing an assessment freezes its results; reopening it is the only way to change them, and the report says when results were frozen.

### 2. Invite colleagues
An owner can invite colleagues by email. The invite is a single-use, expiring link (hash stored, like respondent links). Accepting it signs the colleague in and adds them to the organization as a member. Owners can remove members and make another member an owner; an organization always keeps at least one owner. The first practitioner becomes the owner of existing organizations (migration).

Done when:
- An invited colleague signs in through the emailed link and sees the organization's assessments.
- A member cannot invite or remove people or change AI settings (server-side tests).
- Someone already in another organization can't be added (one organization per person in Release 2), and the invite says so plainly.
- A removed member loses access on their next request (test).
- Demo mode hides colleague invites.

### 3. Activity record
A simple per-organization record of who created, sent, closed, reran or deleted an assessment, and who changed colleagues or AI settings, so a team of practitioners can see who did what. It never records respondent activity.

Done when:
- The settings page lists the last 100 events with who and when.
- No event mentions a respondent, invite email or answer (test).

Stage 1 is ready to try when: Kelly can invite a second email address as a colleague on a local install, both see the same assessments, and only the owner can change settings.

## Stage 2: Change readiness

### 4. Change projects
A "change" groups the work for one initiative: a name, a short description, a start date and optional go-live date, and the assessments that belong to it (baseline, mid-point, after go-live). Release 1 assessments can be attached to a change or stay on their own. The dashboard gets a Changes section.

Done when:
- A practitioner can create a change, attach new or existing assessments, and see them on one timeline page.
- Every query is org-scoped (test), and nothing about respondents is stored on the change.

### 5. Change readiness template
An original readiness template written for Talentz (CC BY 4.0), rating how ready the team is across dimensions such as understanding why, belief in the change, ability and support to make it, leadership backing, and capacity. About 16 to 20 statements plus two open questions. Claude drafts it; Kelly approves the wording. No wording from proprietary readiness instruments.

Done when:
- Kelly has approved the statements.
- The template is available in the builder and in the sample data.
- Statements read plainly for respondents (no HR jargon).

### 6. Readiness view
For an assessment built from the readiness template (or any assessment attached to a change), a readiness view: an overall readiness score, a score per dimension, the lowest dimensions first, and a group heatmap where every cell under 5 responses is withheld. Across the change's assessments, show how readiness moved between rounds, reusing Release 1's comparison rules.

Done when:
- The view uses `getResults` only, so the floor and subtraction rules carry over (test).
- Charts have table alternatives and pass the axe check.
- The view prints cleanly with the Release 1 print layout.

Stage 2 is ready to try when: the demo's sample change shows a baseline and a mid-point readiness round with movement per dimension.

**Practitioner check (Kelly, after stage 2):** show stages 1 and 2 to two or three OD practitioners and note what they'd change before stage 3. The spec asks to validate with real practitioners; this keeps Release 2 honest. Claude turns the notes into issues.

## Stage 3: Stakeholders and adoption

### 7. Stakeholder map
For each change, a private list of stakeholders the practitioner enters by hand (name or role, group, notes), each placed on an influence (low to high) by support (resisting to championing) grid, with a planned engagement action and owner. Moves are kept with dates, so the practitioner can see who shifted since the last update. Keyboard-usable placement (not drag-only).

Done when:
- Stakeholders are visible to the organization's practitioners only, never to respondents, and never in a shared report unless turned on for that report (test).
- No stakeholder record is linked to invites, responses or answers (schema review by anonymity-reviewer).
- The grid has a table alternative and can be edited with a keyboard alone.
- Deleting a change deletes its stakeholders.

### 8. Adoption tracking
For each change, the practitioner defines a few adoption measures (for example "share of teams using the new process", with a unit and a target) and records values by date, typed in or pasted from a CSV. A chart shows each measure against its target over time, with readiness rounds marked on the same timeline.

Done when:
- Measures and values can be added, edited and removed; bad CSV rows are reported by line.
- The chart has a table alternative and is labelled.
- No adoption value is stored per respondent or per named person (validation refuses email addresses in labels).

Stage 3 is ready to try when: the sample change in the demo shows a stakeholder grid and two adoption measures over time.

## Stage 4: Change plan and release

### 9. Change plan
A draft change plan for each change, built from the lowest readiness dimensions, comment themes, stakeholders who are high influence and low support, and adoption measures behind target: actions grouped by stage (prepare, launch, sustain), each with an owner and a date. With no AI key, it comes from template suggestions per dimension; with a key, the org's AI provider drafts it. The practitioner edits it like the Release 1 action plan.

Done when:
- With no key the plan is drafted from templates (test).
- With a key, the AI only receives figures from `getResults`, redacted comment themes, and stakeholder roles and grid positions, never stakeholder names or notes (test).
- A failed or slow AI call falls back to the template plan.

### 10. Change report
One report per change for leaders: readiness over time, adoption against targets, the change plan, and (only if turned on) the stakeholder grid. Prints with the Release 1 print layout.

Done when:
- The report respects the floor everywhere and leaves the stakeholder map out by default (test).
- Save as PDF gives a clean report in Chrome and Edge.

### 11. Demo and docs for Release 2
Extend the sample data with a change (two readiness rounds, a stakeholder map, adoption measures and a plan), so the public demo shows the toolkit. Update the README with a short "Running a change" walkthrough.

Done when:
- "Try the demo" opens an organization with the sample change.
- Demo mode still turns off emails, colleague invites and AI settings.

### 12. Release 2 release check
Accessibility check of every new page, a security review of colleague roles, stakeholder data and the change report, docs up to date, and Release 2.0 published on GitHub (Kelly publishes from a prefilled link).

Done when:
- A practitioner who has never seen Talentz can set up a change, run a readiness round, map stakeholders, record adoption and share a change report without help.
- docs/changelog.md, docs/project-status.md and docs/architecture.md match what shipped.

## Data model additions

- **user.organization_role** (owner or member) alongside `user.organization_id`. With one organization per person this does the job of a membership table and keeps "one organization" enforced by the shape of the data (changed from a separate organization_member table while building task 2).
- **colleague_invite**: organization_id, email, token_hash, role, invited_by, expires_at, accepted (yes/no).
- **activity**: organization_id, user_id, action, subject (assessment or setting), created_at.
- **change**: organization_id, name, description, start_date, go_live_date. **assessment.change_id** (optional) and **assessment.round_label** (baseline, mid-point, after go-live, or free text).
- **stakeholder**: change_id, name_or_role, group, notes, influence (1 to 5), support (1 to 5), action, action_owner. **stakeholder_move**: stakeholder_id, influence, support, recorded_on.
- **adoption_measure**: change_id, name, unit, target. **adoption_value**: measure_id, recorded_on, value.
- **change_plan**: change_id, items (stage, action, owner, due), drafted_by (template or AI).

None of these tables reference invites, responses or answers.

## Out of scope for Release 2

Individual development plans and anything else about named people (Release 3); 360 assessments; more than one organization per person; integrations that pull adoption data from other systems; custom rating scales; server-side PDF; paid email or analytics services.
