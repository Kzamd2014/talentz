# Talentz Release 5 build plan

Status: draft for Kelly (Dec 21, 2026). Source: docs/spec.md, docs/architecture.md, docs/release-4-plan.md and what shipped in Release 4 (docs/project-status.md).

Release 5 is about **proving impact, trusting talent decisions and hearing from everyone**. A practitioner gets one **impact dashboard** that shows what changed across all of their surveys, changes, 360 cohorts and talent reviews over time, and can share it with leaders. A **fairness check** shows whether 9-box placements, succession and 360 scores are spread evenly across teams, levels, locations and (only if the organization turns it on) other groups. And **reach everyone** lets people without email take part with printable access codes, while optional Slack or Teams reminders nudge whole channels without ever posting a private link.

Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Tasks are grouped into four stages; each stage ends with something Kelly can try. Each task's GitHub issue is labelled `Release 5` and `Release 5 stage N`; see "Task issues" below.

## Decisions this plan relies on (Dec 21, 2026)

- Scope (Kelly, Dec 21): impact dashboard, fairness check, and reach everyone (access codes and Slack or Teams reminders), plus upkeep. Optional fairness fields such as gender or age band are in (Kelly, Dec 21): off by default, owner-only. Talent pools, succession what-ifs and benchmarks across organizations are later candidates.
- **The impact dashboard reads only frozen figures.** It is built from closed rounds (and their frozen results), finished 360 roll-ups, closed talent reviews and saved snapshots, never from a survey that is still open. That way it can't reveal the latest answer, the known limit of live results.
- **Impact privacy:**
  - Every figure keeps the 5-response floor. Team filters follow the subtraction rule: a filtered view never shows a group that could be worked out as "all minus the others".
  - Comments never appear on the dashboard; only theme names that already passed the floor.
  - Talent review figures are counts of placements per box for the organization or a team of 5 or more people, never names.
  - Pseudonymous mode applies. A manager sees the dashboard only for their own teams, with the same rules.
- **Fairness check privacy:**
  - Only owners and practitioners see it. Managers never do.
  - It compares groups of **5 or more people**. Smaller groups are folded into "Other", and the subtraction rule applies.
  - It never lists names, never shows one person's group, and never changes a placement. It shows patterns; people decide.
  - It reads team, level and location. Other groups (for example gender or age band) are **optional organization fields, off by default**, turned on by an owner with a notice to the people they describe, entered or imported by practitioners, in the person's data download, and deleted with the person. They are never sent to AI, never in the open API, never shown to managers and never on the person's page.
  - Wording says "worth a look" rather than "biased". The check explains the size of each group and when a gap could easily be chance.
- **Access code privacy:**
  - A code is a private link in another form: one person, one submission, unguessable (at least 10 characters from an unambiguous alphabet, about 50 bits), with entry attempts rate-limited.
  - Only a hash of each code is stored, as with links. The practitioner sees codes once, on the printable sheet.
  - Codes are not tied to names. The practitioner hands them out at random from the stack; the app never records who got which code.
  - Counts only: the practitioner sees how many codes were used, never which.
- **Slack and Teams reminders:**
  - Optional. The organization pastes an incoming webhook address; it is stored encrypted like the AI key. No Slack or Teams app, account or paid plan is needed from Talentz.
  - Channel messages never contain a private link, a code, a name or a figure below the floor. They say what is open, until when, and "use the link in your email or your code card".
  - Off in demo mode. Without a webhook nothing changes.
- AI stays optional. It may write a plain-language "what moved" summary from figures already on the dashboard. It never receives names, comments, fairness fields or placements.
- Everything still works with no AI key, from `docker compose up` with no third-party accounts, and under the MIT license. New wording is original.

## Before coding starts (Kelly)

- **Publish v4.0.0** if not already done.
- **Approve one new dependency**: the MIT-licensed `qrcode` package, so the printable code sheet can show a QR code made on the server, with no outside service (task 3). Without it, the sheet shows the short web address and the code only.
- **Approve the wording** Claude drafts for the impact sentences (task 6) and fairness check flags (task 10).

## Stage 1: Upkeep and reach everyone

### 1. Upkeep: finish the floor refactor and close the live-results gap
Floor refactor PR 2 of 2: merge the three "load, score, group, withhold" loaders in `results.ts`, `feedback-results.ts` and `team-results.ts`, and the duplicated freeze and snapshot code in `getResults` and `get360Results`. Then close the known limit that the practitioner's own results page shows live figures while a survey is open: figures update only in steps of 5 new responses, as share links already do. Open Dependabot updates.

Done when:
- One results loader remains, with the existing floor and subtraction tests passing unchanged.
- An open survey's results page can't be compared before and after one new response to read it (test).
- CI passes on updated dependencies.

### 2. Responses without email: access codes
A practitioner can add access codes to a survey or a readiness round as well as, or instead of, emails: "Add 20 codes". Each code works like a private link (saved progress, one submission, same survey pages). A short page `/code` where a person types their code, with plain-language help, works on a phone. Codes can be withdrawn in bulk, and reruns can issue a fresh set.

Done when:
- Codes are unguessable, hashed, one submission each, and entry is rate-limited (tests).
- Nothing links a code to a name, and the practitioner sees only counts (tests plus anonymity-reviewer review).
- Retention deletes code hashes with invite links after close (test).
- 360 raters still use email; codes are surveys only, because a 360's raters must be chosen.

### 3. Printable code sheet
A printable page of code cards (cut along the lines): survey name, "Your private code", the code, the short web address, a QR code that opens the survey directly, and one line on privacy ("Nobody can see which card you got"). Shown once; reprinting issues new codes and withdraws the unprinted ones.

Done when:
- The sheet prints cleanly on A4 and Letter (browser test on the print layout).
- The QR code is made on the server, with no outside service (or the address alone, if the dependency is not approved).
- Copy passes a plain-language read and the accessibility check.

### 4. Slack and Teams reminders
Organization settings: an optional Slack or Teams incoming webhook, with a "Send a test message" button. On each survey the practitioner can tick "Also remind in the team channel" for opening, reminder and closing-soon messages, and can preview the message first. Practitioners can also choose a channel for their own notices: a survey closed, results ready, a check-in is due.

Done when:
- Messages never contain a link, a code, a name or a figure below the floor (tests).
- The webhook address is stored encrypted and never shown again in full (test).
- A failed post is recorded in the activity record and never blocks email reminders.
- Off in demo mode.

Stage 1 is ready to try when: Kelly can print a code sheet in the demo, take the survey with a code on a phone, and see a preview of the channel message.

## Stage 2: Impact dashboard

### 5. Impact figures over time
A data layer that gathers frozen figures across the organization: each survey's rounds (overall and per competency), readiness rounds, adoption measures against target, cohort 360 roll-ups, talent review spread per closed review, and succession bench strength. Bench strength has no history today, so a snapshot is saved when a talent review closes and once a month by the daily cleanup job.

Done when:
- Only frozen, floor-passing figures are read (tests).
- Team filters follow the subtraction rule across every combination a viewer can choose, with a view log as cohort roll-ups use (tests).
- Organization isolation holds (org-isolation test extended).

### 6. The impact dashboard page
`/dashboard/impact`: a period picker, headline cards (for example "Engagement up 0.4 since March", "4 of 6 key roles now have a ready successor"), trend lines for each measure, and a "What moved" list in plain sentences, biggest change first, each linking to its source. Filters by team and by change. Every chart has a table view and a written summary.

Done when:
- Sentences use Kelly's approved wording and the existing gap formatter.
- Charts use Recharts and Tremor, keyboard navigable, with labelled axes and a table alternative (accessibility check).
- An organization with one round sees a helpful empty state, not empty charts.

### 7. Sharing impact with leaders
A printable impact report and a leader share link, reusing the report share pattern (snapshot at share time, expiry, revoke, view count). Managers see the dashboard for their own teams.

Done when:
- A share link shows the snapshot, not live figures, and follows the floor rules for shared audiences (tests).
- Pseudonymous mode applies to the report and the link (test).
- A manager sees only their own teams, with the floor and subtraction rules (tests).

As built (Dec 22, 2026): links use their own `impact_share` table and carry surveys, readiness, adoption and bench strength (5+ key roles) only; 360 cohorts and talent reviews stay on the dashboard after the anonymity review. No `impact_view` log was needed, since no figure combines groups or teams (docs/architecture.md).

Stage 2 is ready to try when: Kelly can open the impact dashboard in the demo, see a year of sample change, print it and share a link.

## Stage 3: Fairness check

### 8. Level, location and optional fairness fields
Add level and location to people (form, CSV import, open API). Owners can add up to three optional fairness fields with their own choices (for example gender, age band), off by default, with a notice on the person's plan page that they exist. Practitioners fill them in by hand or by CSV import.

Done when:
- Fairness fields are owner-switched, never in the API, never sent to AI, never shown to managers (tests).
- They are in the person's data download and deleted with the person (tests).
- Turning a field off deletes its values after a confirmation (test).

### 9. Fairness check for talent reviews and succession
On a talent review and in calibration: for each grouping (team, level, location, each fairness field), the share of people in high-potential and high-performance boxes for each group against everyone else, and the share of named successors. Groups under 5 people fold into "Other". Information only: it never blocks or moves anything. Kelly chose (Dec 22, 2026): closed reviews only, since live figures during calibration would show one moved person's groups.

Done when:
- No group under 5 people is shown, and the subtraction rule holds (tests).
- No name or single person's group can be read from the check (tests plus anonymity-reviewer review).
- Viewing it is in the activity record without naming anyone.

### 10. Fairness check for 360s and plain-language flags
For finished 360s in a cohort or across the organization: average 360 scores by group of the people rated, and the gap between self-rating and raters by group. Each check shows a flag only where a gap is large and the groups are big enough for it not to be easy chance (a simple, explained rule, no statistics jargon), with "worth a look" wording and a short note on what might explain a gap.

Done when:
- Flags use Kelly's approved wording.
- The rule is tested on fixed sample data, including small groups that must not flag.
- Only owners and practitioners can open it (tests).

### 11. Printable fairness summary
A printable summary for a talent review or a cohort, for the practitioner to take into a calibration or leadership meeting. Never shared by link.

Done when:
- The summary follows the same floor rules and pseudonymous mode (tests).
- No share link exists for it (test).

Stage 3 is ready to try when: Kelly can run the fairness check on the demo's talent review and 360 cohort, see a "worth a look" flag on the sample data, and print the summary.

## Stage 4: Release

### 12. AI summary (optional)
With the org's own key: a short "What moved" summary on the impact dashboard and report, from the figures already shown. Without a key, the plain sentences from task 6 are used.

Done when:
- The AI receives only shown figures: no names, comments, fairness fields or placements (tests).
- A failed or slow call falls back to the plain sentences.

### 13. Demo and docs for Release 5
Sample data with a year of rounds across two changes, a used code sheet, a channel preview, a second closed talent review, and fairness fields with a gap worth a look. README walkthroughs: "Showing impact", "Fairness checks", "People without email" and "Slack and Teams reminders", and the privacy section extended.

Done when:
- The demo shows each new feature as a practitioner and as the sample manager.
- Demo mode still turns off emails, webhooks, invites and AI settings.

### 14. Security review
Review access codes (guessing, reuse, rate limits), webhook storage and message content, impact filters and share links, fairness groups and fields, manager scope and pseudonymous mode. Added to docs/security-review.md as a Release 5 section.

Done when:
- Every finding is fixed or written up with a reason.
- The anonymity-reviewer finds no way to tie a code or a fairness field to an answer or a person.

### 15. Release 5 check
Accessibility check of every new page; docs up to date; version 5.0.0 and a GitHub release (a prefilled link for Kelly).

Done when:
- A practitioner who has never seen Talentz can print codes, build an impact report and run a fairness check without help.
- docs/changelog.md, docs/project-status.md, docs/architecture.md and docs/security-review.md match what shipped.

## Task issues

| Task | Issue |
|---|---|
| 1. Upkeep: finish the floor refactor and close the live-results gap | #175 |
| 2. Responses without email: access codes | #176 |
| 3. Printable code sheet | #177 |
| 4. Slack and Teams reminders | #178 |
| 5. Impact figures over time | #179 |
| 6. The impact dashboard page | #180 |
| 7. Sharing impact with leaders | #181 |
| 8. Level, location and optional fairness fields | #182 |
| 9. Fairness check for talent reviews and succession | #183 |
| 10. Fairness check for 360s and plain-language flags | #184 |
| 11. Printable fairness summary | #185 |
| 12. AI summary (optional) | #186 |
| 13. Demo and docs for Release 5 | #187 |
| 14. Security review | #188 |
| 15. Release 5 check | #189 |

## Data model additions

- **invite.email** becomes optional, and **invite.kind** is `email` (default) or `code`. Code invites store only the code's hash, in the existing `token_hash`.
- **organization**: `channel_webhook_encrypted`, `channel_kind` (slack, teams), `practitioner_webhook_encrypted`, `fairness_fields` (up to three: name and choices).
- **assessment.channel_reminders** (boolean).
- **person**: `level`, `location`; **person_fairness_value**: person_id, field key, value. Deleted with the person.
- **succession_snapshot**: org_id, taken_at, roles, roles_with_ready_now, roles_with_ready_later.
- **impact_share**: reuses `report_share` and `report_share_snapshot` with a new kind.
- **impact_view**: viewer, filter, viewed_at, for the subtraction check across filters (as `cohort_view`).

No fairness table references invites, responses or answers, and no survey table references people or fairness values.

## Out of scope for Release 5

Benchmarks across organizations; talent pools and succession what-ifs (later candidates); Slack or Teams apps, bots or sign-in; SMS or WhatsApp; live HRIS sync; automated decisions from fairness checks; statistical tests beyond the explained rule; paid email, messaging or analytics services.
