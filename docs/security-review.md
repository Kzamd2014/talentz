# Security and accessibility review

Done for plan task 15 on December 12, 2026, before Release 1.0. It covers private links, sign-in, the anonymity floor, separation between organizations, AI and the demo, plus an accessibility check of every page.

## What was checked, and the result

### Private survey links
- Tokens are 32 random bytes (256 bits). Only a SHA-256 hash is stored, so a database leak doesn't reveal working links. Links are created when they are sent, and reminders issue fresh ones.
- Every survey action checks the token again. Closed, used and unknown links get messages that reveal nothing about the survey.
- **Fixed:** every page now sends `Referrer-Policy: no-referrer`, so a link can't leak to another site through the Referer header. Before, only the survey page set this. Pages also send `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and a restrictive `Permissions-Policy`.
- **Fixed:** the survey page now always renders at request time. It reads the current time to decide whether a link is closed, and Next.js had been logging an error about that during prerendering.

### Sign-in
- Better Auth email links last 15 minutes, work once, and are stored hashed. Sessions use signed cookies keyed by `BETTER_AUTH_SECRET`, which production requires.
- **Fixed:** sign-in rate limits (5 link requests a minute) are now stored in the database (`rate_limit` table). They used to live in memory, which doesn't hold on serverless hosts such as Vercel. Checked by hand: the 6th request within a minute gets HTTP 429.
  - **Update (Dec 19, 2026):** that limit applies only to requests to Better Auth's web endpoints, and the sign-in page sends links through a server action, which it doesn't cover. The web endpoint for starting a sign-in is now switched off, and the optional Cloudflare Turnstile check on the sign-in form (README, "Bot check on the sign-in form") is what stops scripted floods. Installs without Turnstile have no per-address limit on sign-in emails; turn Turnstile on for any public site.
- The demo's anonymous sign-in has no web endpoint (`/sign-in/anonymous` is a disabled path). Only the server calls it, and only with `DEMO_MODE=on`.

### Separation between organizations
- Every dashboard page and server action starts with `requirePractitioner()` and passes the signed-in practitioner's org id to the data functions. No org id is ever taken from the browser. `src/lib/data/org-isolation.test.ts` and the AI and plan tests cover reads and writes across organizations.
- **Fixed:** the assessment builder and the people and links actions now reject ids that aren't UUIDs before querying. Before, a malformed id caused a server error instead of a plain "not found".

### Anonymity
- `getResults` is the only reader of results. Under 5 responses it returns the count only. Groups are withheld under 5, and also when a group could be worked out by subtraction. Comments are never broken down by group.
- Responses have no link to invites, emails or submit times (date only). The people list never shows who has answered, and reminders report counts only.
- Reruns compare rounds only when both pass the floor. AI receives only floor-passing, overall data, with names and contact details removed first.

### AI keys
- Keys are encrypted with AES-256-GCM and never sent back to the browser. Provider addresses must use https. There's no AI call without the organization's own key, and every failure falls back to the non-AI result.

### Demo mode
- Each visitor gets a separate organization, deleted after 24 hours, with at most 500 new demos a day. Survey emails and AI settings are off, so the demo can't be used to send email or make outbound calls.

## Known limits (accepted for Release 1)
- No Content-Security-Policy yet. Next.js inline scripts would need nonces; this is planned for a later version.
- An OpenAI-compatible base URL can point at any https host. That is acceptable because only the organization's own practitioner can set it, and it is off in the demo.
- The capitalized-word name filter for AI is cautious, not perfect: a name at the start of a sentence is only removed if it matches an invited email address.

## Accessibility
- `e2e/accessibility.spec.ts` runs axe on every page a practitioner or respondent reaches: home, sign-in, check email, expired link, welcome, dashboard, new assessment, questions, overview, people, results, plan, settings and the broken survey link. Results with data, the plan, the survey form and the AI pages are covered by their own browser tests.
- **Fixed:** the Questions page had no main heading.
- Charts are paired with tables, the survey works by keyboard and on phones, and error messages are announced and focused. **Fixed:** a race where the survey error sometimes didn't receive focus.

# Release 2 review

Done for Release 2 task 12 (issue #54) on December 12, 2026, before Release 2.0. It covers colleague roles, the stakeholder map, the change plan and change report, and an accessibility check of every new page.

## Colleague roles
- One organization per person, with an owner or member role stored on the user. `requirePractitioner()` reads the role from the database on every request, so a removed colleague loses access on their next request and a role change applies at once.
- Inviting, withdrawing invites, removing colleagues, making owners and changing AI settings are owner-only. Each is checked twice: in the server action and again inside the data function's transaction. An owner can't remove themselves, and an organization always keeps at least one owner. All of this is off in the demo.
- Invite links are 32 random bytes, stored only as a hash, last 7 days and work once. Accepting an invite never signs anyone in directly: a sign-in link goes to the invited address, so a forwarded invite gives nobody else access.

## Stakeholder map
- Practitioner-only: it is never shown on respondent pages, has no link to invites, responses or answers, and is not written to the activity record.
- Every read and write checks that the change belongs to the practitioner's organization. Stakeholders and their moves are deleted with the change.
- AI never receives stakeholder names, groups, notes, actions or owners. A change plan draft describes them only as "Stakeholder 1" with a grid position, and stakeholder names are also stripped from every other label sent (change and measure names).

## Change plan and change report
- The report reads readiness only through `getResults`, so the 5-response floor holds. It shows overall figures and areas only: no group breakdowns and no comments, so the map can't be lined up against survey groups.
- The stakeholder map is left out unless the practitioner turns it on (`change.report_shows_map`, off by default), checked in `getChangeReport` on the server. With it on, only names and grid positions appear, never notes, groups or planned actions.
- **Fixed during review:** a saved change plan could name a stakeholder in the report while the map was off. Plan actions about stakeholders are now marked by both drafters and left out with the map off. With the map on they appear without their details or owner. As a second guard, with the map off, any plan action that mentions someone on the map by name is left out too, in case it was typed by hand or saved before actions were marked.

## Known limits (accepted for Release 2)
- Members see everything owners see except the owner-only settings. Finer permissions are out of scope.
- Stakeholder notes are stored as plain text in the database, like the rest of the practitioner's own data. They are protected by organization separation, not by encryption.
- The name guard in the report matches whole names as written on the map. A nickname or a role written differently in a plan action isn't caught, so the page tells practitioners which actions were left out.

## Accessibility
- `e2e/accessibility.spec.ts` now also runs axe on the new change project page, the change page, editing a change, the stakeholder map, adoption, the change plan, the change report and a broken colleague invite link. The stakeholder, adoption, change plan and change report browser tests run axe with data on the page, the map included and the save-error and confirm states showing.
- Charts and the stakeholder grid are hidden from screen readers and paired with tables. Focus is kept after every add, move, remove and redirect, and status messages are announced.

# Release 3 review

Done for Release 3 task 13 (issue #81) on December 14, 2026, before Release 3.0. An anonymity review covered development plans, the person's page, manager team results, changes for managers, shared plans, retention, pseudonymous mode and report share links; an accessibility pass covered every new page.

## Fixed during review
- **Reopening a survey could let a manager compare team figures.** Reopening used to clear the stored team figures, so a manager could compare them before and after 1 to 4 more answers, or after a team's survey groups were narrowed. Now the snapshot is kept, each team reuses the groups it was first worked out with, and its figures change only when its number of people moved by 5 or more (tested).
- **A group in a leader share link could move by 1 to 4.** The total moves in steps of 5, but one group within it could move by fewer. Such a group now keeps the figures it was last published with (tested).
- **A manager could rename themself to match plan action owners.** The auth API's own "update user" and "change email" endpoints are switched off; no page used them (tested).
- **Sharing a plan wasn't tied to a team.** If a person moved team, the new team's managers could see a plan shared with the old one. Sharing now records the person's team and stops when they move; their page shows it as off until they turn it on again (tested).
- **A copied plan link lets whoever opens it read the notice and turn sharing on.** The copy panel now says to send the link privately and not to open it, the plan page already shows when the notice was read from a copied link, and each sharing change is dated.
- An owner downloading a person's data in pseudonymous mode is now recorded in the activity record by code, like a reveal.

## Known limits (accepted for Release 3)
- Manager notes say "manager", not which manager, when a team has more than one.
- Owner-only checks for pseudonymous mode are made in the actions and pages, not again inside every data function.
- Plan links don't expire by time; they end when the plan closes, a new link is made or the person is removed.
- Without `CRON_SECRET` on Vercel, the daily cleanup and reminders don't run, and nothing on screen warns about it. The README says to set it.
- AI suggestions take out the person's own name only. Other names typed into a goal's competency could reach the AI provider.
- A new team created after a survey finished is worked out with its own groups at the next freeze; the floor and subtraction checks still apply across all teams.

## Accessibility
- **Fixed:** the phone menu let keyboard focus leave it. While open, the rest of the page is made inert, Tab stays inside, and Escape or "Close menu" returns focus to "Open menu" (tested at 375px with axe).
- **Fixed:** buttons that were `disabled` while saving (colleague invites and actions, removing a person) now use `aria-disabled`, so focus isn't lost; the demo buttons announce "Setting up your demo…"; the plan page's status line is cleared first so a repeated message is read again; the manager's score tables show a focus outline when scrolled by keyboard.
- `e2e/accessibility.spec.ts` now also covers the empty plans list, a broken plan link and the phone menu. The plan, person page, manager and people browser tests run axe with data on the page.

# Release 4 review

Done for Release 4 task 16 (issue #133) on December 17, 2026, before Release 4.0. A whole-release anonymity review covered 360 floors and subtraction (including reruns and cohorts), rater links and the person's own link, the open API, manager access to placements and succession, sharing a placement with the person, pseudonymous mode, retention, removal and AI drafting. A separate access-control review covered API keys, every new page and server action, manager pages, the CSV import and unsafe output. Neither found a way to tie a rater to their answers. There were no critical or high findings.

## Checked and sound
- **360 results** are read only through `get360Results`. Nothing but the count shows while a 360 is open, figures freeze at close, and a reclose may not move any total, set, left-over or statement by 1 to 4. A rater set shows only with 5 or more, never only the manager, and never leaving 1 to 4 (or only the manager) outside the shown sets; the same rule applies per statement. Comments are never returned, only theme names for questions with 5 or more comments. Self-ratings are stored apart and never counted with raters.
- **Reruns** show change only for sets shown in both rounds. **Cohorts** need 5 or more people with a finished 360, log every set of 360s shown and refuse a new set that would leave any cell of fewer than 5; managers' roll-ups leave out reports shared with them and their own 360.
- **Shared reports** are checked on every request (sharing on, same team) and give the manager All raters only, competencies only where every statement had 6 or more ratings.
- **Rater and person links** are 256-bit tokens stored as SHA-256 hashes. Answers are refused after close or once used; suggestions are capped at 30 and give the same reply whether or not someone was already invited.
- **Talent reviews and succession:** managers see and propose placements only for people now on their teams, never another manager's proposal, notes from another team or earlier placements; the shared calibration view strips other teams' notes and proposals and ends when the review closes. Succession gives managers a bare count of other teams' successors. The calibration log is practitioner-only, and the person's download has the date only.
- **Open API:** every handler starts with `withApiKey`, every write needs the write scope, every query is scoped to the key's organization, keys are revocable, rate-limited, logged and off in the demo. 360 results are averages only, theme counts only at 5 or more, and never invites, raters, answers, comments, placement notes, proposals or successor notes. Pseudonymous mode gives codes.
- **Every new dashboard page and action** starts with `requirePractitioner()` and every manager page with `requireManager()`; ids from the browser are checked against the organization. API keys, talent settings and manager links in the import are owner-only. The import is limited to 2 MB and 5,000 rows.
- **AI drafting** sends only all-rater averages, the person's own ratings, targets and theme names (names removed), or a box's fixed next-step sentence.

## Fixed during review
- **Made-up API keys could tie up the server.** Keys were hashed with scrypt on the main thread before any rate limit applied, so a stream of fake keys could block the app for everyone. The hash now runs asynchronously, off the main thread, with the same result, so existing keys keep working. A per-address limit on refused keys is left for later (see known limits).
- **Spreadsheet formulas in the links CSV.** A rater email suggested by the person could start with `=` and run as a formula when the downloaded links file was opened. CSV cells that start with `= + - @`, a tab or a return are now escaped (`src/lib/export/csv.ts`, tested).
- **The person could suggest raters they control.** Suggested addresses not on the people list are now marked "Not on your people list", with a note to check them before approving: someone answering as several raters could subtract their own answers from a group.
- **Theme counts under 5.** "Trust: 1 comment" about a named person narrows down who wrote it. Counts under 5 are no longer shown anywhere (report, person's page, AI summary); the theme name still is.
- **Comment themes in a shared report.** A manager who commented knows whether their own comment is in a theme, so a count told them about the few others. Shared reports no longer show comment themes to managers.
- **Earlier in the build:** the AI summary runs practitioner-written competency names through `redact()`; managers get a total of other teams' successors, not a ready-now and later split; a 9-box next step is shown on the plan as a hint and never saved into a goal; the open API gives averages only, never rating spreads or counts.

## Known limits (accepted for Release 4)
- **Database access:** in a 360 the manager group is usually one known person, so anyone with direct database access (a self-host operator) can read the manager's ratings. The server has to see them to enforce the rules.
- **Fake or colluding raters:** a practitioner can invite addresses they control, and four raters could pool their answers to work out a fifth's. The floor can't stop either. The +1 rule for managers covers one known rater; two managers who both rated could combine.
- **Who answered, not what:** while a 360 is open the practitioner sees a response count and can add raters one at a time; reminders and mail logs show who has not answered. Responses keep the date only.
- **A goal made from a 360** carries the rounded all-rater level of the competency. If the plan is shared with a manager who rated, they can narrow the other raters' average to within about half a point.
- **Cohorts:** a manager's own 360 is matched by their login email; if it differs from their email on the people list, the 360 stays in their roll-up and they could take it out, leaving 4 or more people's combined figures. A cohort appearing on a manager's page tells them 5 or more of their people have a finished 360. A report shared after a manager saw a roll-up can be subtracted from it (4 or more people left).
- **Pseudonymous mode** doesn't hide 360 rater emails or suggestions from practitioners, and raters see the person's first name, so a coded person can be recognised from their raters.
- **Retention:** the person's own 360 link doesn't expire by time (after close it shows their report and takes no ratings or suggestions); self-ratings and successor notes have no separate retention period and go when the person is removed. The data download doesn't yet include 360 self-ratings.
- **Spread guide:** any practitioner can change the organization's calibration spread guide. It is information only and never blocks anything.
- API calls refused for a bad key are not in the activity record (there is no organization to record them against), and there is no per-address limit on them yet; a flood of made-up keys still costs some CPU in the background.

## Accessibility
- Every Release 4 page was checked for keyboard use, labels, focus after actions, announcements and contrast (theme pairs 5.1:1 or better). The 9-box grid, cohort bars and 360 change bars are hidden from screen readers and paired with tables; colour is never the only signal, and every placement or move works with selects alone.
- **Fixed:** the person's suggestion form lost its status announcement and focus when it was cleared; revoking an API key dropped focus and wasn't announced; using a manager's proposal wasn't announced; confirm buttons always said "Removing…"; some focusable status lines had no visible focus; the whole 360 summary was one live region; the plan opened from a next step didn't move focus to "Add a goal".
- Axe runs in the browser tests on the 360, cohort, review, calibration, grid, succession, import, API key, settings, plan and manager pages with data on them.
- Known: the app-wide input border is a light tint (1.49:1), from before Release 4; fields are also labelled and show focus clearly.

# Release 5 review

Done for Release 5 task 14 (issue #188) on December 22, 2026, before Release 5.0. A whole-release anonymity review covered access codes, the live-results step rule, Slack and Teams messages, impact figures, filters, leader links and manager trends, the AI summary, fairness fields and checks, pseudonymous mode and the sample data. A separate access-control review covered every new page, server action and route, code entry and its limits, webhook storage and addresses, share links and fairness field settings. Neither found a way to tie a code, a link or a fairness value to survey answers. There were no critical or high findings. Each task also had its own anonymity and accessibility review while it was built.

## Checked and sound
- **Access codes** are 10 characters from a 32-character alphabet with no look-alikes (about 50 bits), made with `crypto.randomInt` and stored only as a hash. Practitioners see counts only, never which code was used; codes are never tied to names. One submission per code (row locks on the survey and the invite), nothing saved part way, withdrawn codes deleted, codes from closed or draft surveys refused. Every code path (`/code`, the survey page, save and submit) is rate-limited per address before any lookup.
- **Live results** move only in steps: 5 or more new responses, and every shown count (total, each group, each statement, groups hidden for a while) moved by 0 or 5 or more. Closing keeps the last figures unless the new ones pass the same rule.
- **Slack and Teams:** webhook addresses are owner-only, stored encrypted and shown masked. Only `https://hooks.slack.com` and Microsoft's Teams webhook hosts on port 443 are accepted, checked again at post time, with redirects refused and an 8-second timeout, so the server can't be pointed at an internal address. Messages carry no link, code, figure or count; code-shaped text and real stored codes are taken out, and `assertSafeForChannel` refuses anything that slips through. Off in the demo, including the daily job.
- **Impact** reads only frozen, floor-passing snapshots; a team's figures come only from rounds that already showed that team. **Leader links** are 32-byte tokens stored as hashes, with the figures fixed when the link is made, no 360 cohorts or talent reviews, bench strength only with 5 or more key roles, no ids or links back, noindex and no referrer; unknown, expired and turned-off links answer the same. Choices sent back from the browser are checked again. **Managers** get only their own teams' stored team results, round by round.
- **AI summary** gets only the "What moved" sentences for everyone, with titles cleaned of people's names; never a team's figures, cohorts, reviews, comments or fairness values.
- **Fairness fields** are owner-managed, checked against the field's own choices, in the person's data download and deleted with the person or the field; a guard test keeps them out of the API, AI, manager pages, survey pages and share links. Both fairness checks are practitioner-only and compare groups of 5 or more.
- **Every new page and action** starts with `requirePractitioner()`, `requireManager()` or the cron secret and takes the organization from the session. The only new `dangerouslySetInnerHTML` renders the QR code SVG Talentz makes itself. No new CSV exports.

## Fixed during review
- **A 0% or 100% share in the fairness check said something about everyone in a group.** People in a calibration meeting know who is high potential, so "Under 40: 100%, everyone else: 0%" told them each one's age band. A measure is now held back for the whole grouping whenever any group, or its "everyone else", has none or all of its people in it.
- **The talent review fairness check was worked out afresh on every visit.** Removing a leaver or editing someone's level after the review closed would move a count by 1, and two printouts could then be compared. The check is now worked out once after the review closes and kept (`talent_review.frozen_fairness`, migration 0043).
- **People's names in a survey's name reached the team channel.** "Pulse for Jordan Lee's team" is now posted as "Pulse for someone someone's team": survey and organization names lose the organization's people's names before any message.
- **Code look-up counts** were keyed by a plain hash of the address and never deleted. They are now keyed with the server's secret and deleted by the daily cleanup once their 15-minute window has passed.
- **Earlier in the build:** impact links leave out 360 cohorts (a leader who knows some 360s could subtract them) and talent reviews (their share changes when people are removed); no AI call when a team is chosen; `redact()` now catches every word of a full name; the review fairness check opens only once the review closes; a measure held by fewer than 5 people, or all but 4, isn't broken down.

## Known limits (accepted for Release 5)
- **Address-based limits trust `X-Forwarded-For`.** Talentz reads the first address in that header, as Vercel sets it. Self-hosted with no proxy in front, a client can send a fresh header each try, and everyone without the header shares one limit, so one person's wrong tries can block code entry for others for 15 minutes. Run Talentz behind a proxy that sets the header (as Vercel, Caddy or nginx with `proxy_set_header X-Forwarded-For $remote_addr` do). This applies to sign-in limits too. Guessing a code stays out of reach at 50 bits.
- **Code hashes are plain SHA-256.** Someone with a copy of the database could, with a lot of computing, work out unused codes from their hashes and answer with them. Link tokens (256 bits) aren't affected. Keep backups private; a keyed hash is a candidate for later.
- **Codes a practitioner keeps.** As with invites to addresses they control, a practitioner could answer with spare codes to lift a group over 5 and then subtract their own answers. The floor can't stop someone who answers as several people. Codes made are recorded in Activity.
- **Codes in logs.** A scanned QR code opens `/s/<code>`, so codes appear in server and hosting access logs, with times and addresses of use. They are still not tied to names.
- **Shared networks.** The look-up limit (60 in 15 minutes per address) lets about 20 people answer in 15 minutes from one shared address, such as a site's single internet connection.
- **The "closed" notice** to the practitioners' channel says when a survey had too few responses for results.
- **The fairness check is kept as first worked out**, so a fairness field added after a review closed doesn't appear in that review's check.
- **Bench strength on leader links** moves by single roles from month to month. It is about succession decisions, not anyone's answers.
- **Small races:** the per-address limit and the 20-link cap on impact links are checked and then counted in separate steps, so requests sent at the same instant can pass together; "Make a new sheet" withdraws unused codes and makes new ones in two steps.
- In the demo, visitors can add fairness fields to their own demo organization; it is deleted after a day.
- `AUTH_RATE_LIMIT=off` (for tests) also turns off the code limits. Never set it in production.

## Accessibility
- Every Release 5 page was checked for keyboard use, labels, focus after actions, announcements and contrast while it was built: code sheets, code entry, channel settings and preview, the impact dashboard, leader links, the manager trends page, both fairness checks and their print views. Charts are hidden from screen readers and paired with a written summary and a table.
- Axe runs in the browser tests on the code, channel, impact, leader link, manager, fairness and settings pages with data on them.
- Known, from before Release 5: the app-wide input border is a light tint, and the input focus ring is a 50% tint of the accent; fields are also labelled.

# Release 6 review

Done for Release 6 task 7 (issue #216) on December 25, 2026, before Release 6.0. A whole-release anonymity review covered calendar files, the staff directory connection, the daily check, the demo directory and how they interact with 360s, cohorts, fairness checks, talent reviews and team results. A security pass covered connection start and return, key storage, organization isolation, logging, departments not chosen and manager links. No path was found from a directory entry to a survey invite, response, answer, 360 rater or comment. One high finding, about 360 cohort roll-ups, was fixed. All of this was tested with stand-ins for Microsoft and Google, not a real organization.

## Checked and sound
- **Connecting:** owners only, on every page, action and route. The return from the provider needs a random one-time state, stored as a hash, that works once within ten minutes for the same person, organization and provider, with PKCE. Only one read-only permission is requested; a wider or missing grant is refused, on connecting and at every read. Reconnecting must be to the same directory. Microsoft needs the organization's own tenant id.
- **Keys** are encrypted with AES-256-GCM, never returned to a page, the API, AI, the activity record or a log, and are sent only to fixed provider addresses with redirects refused. A "next page" address from Microsoft must be the staff list itself. Disconnecting deletes the key first, and clears the directory's ids.
- **What is read and kept:** the whole staff list is held in memory while a page or check runs; only people in chosen departments are stored. Owners see department names and head counts for the rest. A failed or partial read changes nothing. Provider replies and read or save errors aren't logged.
- **Applying** needs a keyed fingerprint of the preview the owner saw, and rechecks the owner's role inside the locked transaction, so nothing unseen is written. Leavers, manager links and unclear entries start unticked.
- **Manager links** open only teams the owner ticks. Team results use survey group tags, which the directory never writes, so moving people can't create a small survey group.
- **Pseudonymous mode:** no code appears beside a directory name, leavers are counts only, and differing office locations aren't pointed out.
- **The daily check** stores three numbers, a short reason and a keyed fingerprint. It never writes people or teams, and one organization's failure or slow directory doesn't stop the others or the cleanup, which runs first.
- **Calendar files:** respondents' files are made from a day and time alone, with fixed words and no lookup. Signed-in files use the same reads as their pages. A 360's entry never says who it is about, and check-ins show codes in pseudonymous mode.
- **The demo** stops before any outside call, whatever keys or connections exist.

## Fixed during review
- **A team move could expose one person's 360 to a manager.** People whose shared report a manager could read were left out of that manager's cohort roll-up only while sharing was on. After a team move (a renamed department moves a whole team at once) they counted again, and the manager could subtract the reports they had read. Anyone who has ever shared a report now stays out of managers' roll-ups. The same gap existed when someone turned sharing off, or was moved by hand or from a file.
- **A changed email could put a manager's own 360 back in the figures they see**, because it is matched by their sign-in email. The directory no longer changes the email of someone who signs in as a manager with it; the owner sees why.
- **Earlier in the build:** the order of leavers sent to the browser in pseudonymous mode could point to a code; office locations were written even with everything unticked; a name change on someone matched only by email didn't show the old name; an older check's answer could replace a newer one after a reconnect.

## Known limits (accepted for Release 6)
- **Never tried with a real Microsoft 365 or Google Workspace organization.** It is labelled Preview until it is.
- **Access is to the whole staff list.** Neither provider limits it to departments, so whoever runs the server could read more than Talentz keeps.
- **The connection belongs to the organization**, not the person who made it: it carries on after they leave Talentz, until their account at the provider loses access or an owner disconnects.
- **Microsoft access can't be ended from Talentz.** Disconnecting deletes the key here; an administrator removes the approval at Microsoft. Copies of the database (backups) hold the encrypted key until they expire.
- **Sharing resumes if someone moves back.** Plan and 360 report sharing stops when a person changes team. If they return to the team they shared with, and hadn't turned it off, that team's managers can see it again.
- **A manager whose sign-in email differs from their email on the people list** still isn't matched to their own 360 (as in Release 4).
- **Typed names in calendar entries:** the names of surveys, reviews and changes go in as typed, so a name that identifies someone will show on the practitioner's own calendar.
- **Addresses in access logs:** a respondent's calendar download shows a day and time in hosting logs, and the provider's return address holds a used one-time code.

## Accessibility
- The connection, department, preview and notice pages and the calendar buttons were checked for keyboard use, labels, focus after actions, announcements, contrast and small screens while they were built. Axe runs on each state in the browser tests, at normal width and with checks for sideways scrolling at 320 pixels.
- **Fixed:** focus was lost while reading again and after connecting in the demo; dates on settings pages could show the server's time zone; headers on Home, Assessments and Change projects ran off small screens.
- Known, from before Release 6: the app-wide input border is a light tint; fields are also labelled.

# Review of the December 25 additions

Done on December 25, 2026, after Release 6.0. It covers succession what-ifs (PR 226), change rehearsal (PR 228), Asana and Jira files (PR 227), template packs (PR 229) and talent pools (PR 231): access between organizations and roles, the 5-response floor, untrusted files, spreadsheet formulas, what reaches an AI provider, and the demo. The AI was a stand-in, and no file was tried in a real Asana or Jira.

## Checked and sound
- **Access:** every new page, action and download starts with `requirePractitioner()`, which sends managers away, and takes the organization from the session. Another organization's plan, template, pool, person or change is "not found". No manager, leader link, person's page or open API route uses any of it.
- **The floor:** change rehearsal reads group figures only through `getResults` and the readiness view, so groups under 5, and groups that could be worked out by subtraction, are left out. An action plan can be downloaded only while its results pass the floor, and a 360 is refused.
- **Succession what-ifs:** the plan is sent without notes, and the choice of person stays in the browser. Links that depend on the choice aren't prefetched.
- **AI:** only change rehearsal sends anything new: the draft, with known names hidden. No group, score, comment or stakeholder detail is sent. The answer is checked field by field and shown as plain text. AI settings are off in the demo.
- **Spreadsheet formulas:** every cell in the Asana and Jira files goes through `csvCell`, so a value starting with `=`, `+`, `-` or `@` isn't read as a formula.
- **Template files:** size, counts and lengths are limited, only known fields are copied, the file is read again on the server when it is added, and it can't pass as a bundled template.
- **Surveys that lose their connection** (PR 230) keep answers in the open page only and try again. Nothing is stored on the person's device, so a shared phone holds nothing after the page is closed.
- **Talent pools** use nothing from surveys, 360s or talent review placements. Job titles are hidden in pseudonymous mode, entries go when a person is removed, and a person's data download includes them.

## Fixed during review
- **Names could reach the AI in change rehearsal.** A name typed without its accents ("Jose Garcia"), with a curly apostrophe ("O’Brien" pasted from Word), or held in capitals on the people list wasn't always hidden, nor were names in Chinese, Korean or Hindi text or beside an underscore. Owners, practitioners and managers who aren't on the people list weren't hidden either. All are now. Names are looked up word by word, so a people list of thousands doesn't slow the server.
- **A cut-off AI answer could name the wrong person** in change rehearsal, because hidden names were put back after long answers were shortened. They now go back first.
- **Asana and Jira files, before merging:** an action naming someone on the private stakeholder map without their accents wasn't left out. The manager's view of a change uses the same check, so it is fixed there too.
- **Template packs, before merging:** a file could carry invisible text that the preview didn't show and an AI provider could later receive; it is now removed. Names and the organization's name typed with other apostrophes or without accents weren't taken out of a shared file. A broken character made the whole import fail.
- **Names and codes in change plans (older than these features):** in pseudonymous mode, text saved in a change plan could link a name to its code without an owner's recorded reveal. Plans saved in this mode are now shown as typed, and the page asks people to use codes.

## Known limits (accepted)
- **Names nobody listed**, nicknames, misspellings, and a first or last name alone in lower case can still reach the AI in a rehearsal. The page asks people to leave them out.
- **Asana and Jira files** don't catch a two-letter part of a longer name ("Bo" for "Bo Li"), or a letter such as ø or ł typed as o or l. The practitioner sees which actions are left out and is told to check the rest.
- **The left-out list on a change plan** can show, in pseudonymous mode, that a word someone typed matches a name on that change's map.
- **A saved plan's wording is the practitioner's own.** Once a file is in Asana or Jira, that tool's access rules apply.
- **Template files are cleaned, not guaranteed clean.** First names and team names are pointed out, not removed, and in pseudonymous mode they aren't pointed out. The practitioner sees the whole file first.
- **Talent pools show development plan actions beside a readiness judgement.** The same people could already see both, but the notice a person reads on their plan doesn't mention talent pools or succession.

# Review of company sign-in and the activity log

Done on December 25, 2026, one independent reviewer (a separate Claude session) for each step, before each was merged. No person outside the project has reviewed it, and it hasn't been tried with a real Okta or Microsoft Entra ID. How it works is in docs/architecture.md, "Company sign-in (Preview)".

## Checked and sound
- **Between organizations:** a service is believed only about domains its own organization has proved, one organization at a time can hold a domain, and it never opens, makes or moves an account elsewhere. Someone new needs an owner's invite.
- **The sign-in itself:** code flow with PKCE, state and nonce, the ID token's signature checked, a return address per organization, and an encrypted 10-minute cookie, so a return link does nothing in another browser or a second time.
- **Requests to a service:** https only, no private addresses (checked on the address actually connected to), no redirects, with size and time limits. Nothing the service says is shown or logged.
- **Requiring it** covers email links, Google, Microsoft and sessions already open, and is checked on every request. The sign-in page gives the same answer to everyone.
- **The activity log** is owners only, limited to their organization, and every cell of the file goes through `csvCell`.

## Fixed during review
- An owner's change and a sign-in at the same moment could block each other. Both now lock the organization first.
- Details from the service, and addresses in a failed activity entry, could reach the server log. Only the error's name does now.
- A service that ended its reply early could leave a sign-in hanging.
- An ended company session still worked on Better Auth's own addresses. It is now deleted.
- Requiring company sign-in could come back by itself when a domain was proved again. It is now cleared when the last proved domain goes.

## Known limits (accepted)
- **A closed account can stay signed in for up to 24 hours.** Remove the person in Settings, Colleagues, to end it at once.
- **Owners are left out of the requirement,** so an owner's mailbox is still a way in. That is the way back when a service breaks. With one owner whose mailbox is gone, nobody can lift it; the page suggests a second owner.
- **Microsoft Entra ID** tells Talentz about guests and unconfirmed addresses only when its app includes the `acct` and `xms_edov` claims, which the setup steps ask for.
- **A colleague's sign-in time is a weak hint.** Owners and practitioners can be invited to a survey too. Talentz stores only the day of a response, and managers' sign-ins aren't noted.
- **SAML and automatic account removal (SCIM) aren't supported.**

# Review of the rest of December 25, together

Done on December 25, 2026 by Claude, reading the code and testing a local copy. Most of that day's features were reviewed one at a time as they were built; this looks at how they work together: company sign-in and requiring it, "Ask a question", role files, surveys that stay open or repeat, surveys in several languages, recommend and choice questions, training impact, managers' talk guides, and the check on figures shown over time. No person outside the project has reviewed it.

## Checked and sound
- **Sign-in:** a browser can't mark its own session as a company one, and requiring company sign-in is checked on every request.
- **Figures:** "Ask a question", talk guides, training impact, slides, share links and the open API take survey figures from the same guarded readers, so none of them has its own way round the floor or the check over time. Recommend and choice figures on a share link are about a different question from the ratings beside them, and count each person once.
- **Managers** get figures for their own teams from the stored team figures only, and their actions carry sealed ids.
- **Role files:** size, lines, lengths and the number of links are limited, a role with a mistake is left out whole, and every cell of the download goes through `csvCell`.

## Fixed during review
- **Names in comments sent to an AI provider.** The filter was written for English. Names with accents, in other alphabets or in scripts without capitals weren't always hidden, which matters more now that surveys run in several languages. Names on the people list, stakeholder maps and sign-in accounts are now looked for as well.
- **The list of hidden groups** named only groups with an answer in them, which could hint at who had answered. It now names every group given to anyone invited, and still does after unused access codes are withdrawn.
- **The server log** could hold an address when a reminder failed to send, which would show someone who hadn't answered. It now says only that an email failed. A database error while someone's answers were being saved could also put them in the log beside their link's id; it no longer does.

## Known limits (accepted)
- **Names nobody listed** can still reach the AI when they start a sentence, are typed without a capital, or are in a script without capitals.
- **Surveys closed before this fix** keep their shorter list of hidden groups unless they are reopened and new figures show.
- **Codes withdrawn before this fix** can still leave a group off the list.
