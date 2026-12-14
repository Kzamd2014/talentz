# Security and accessibility review

Done for plan task 15 on December 12, 2026, before the v1.0 release. It covers private links, sign-in, the anonymity floor, separation between organizations, AI and the demo, plus an accessibility check of every page.

## What was checked, and the result

### Private survey links
- Tokens are 32 random bytes (256 bits). Only a SHA-256 hash is stored, so a database leak doesn't reveal working links. Links are created when they are sent, and reminders issue fresh ones.
- Every survey action checks the token again. Closed, used and unknown links get messages that reveal nothing about the survey.
- **Fixed:** every page now sends `Referrer-Policy: no-referrer`, so a link can't leak to another site through the Referer header. Before, only the survey page set this. Pages also send `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and a restrictive `Permissions-Policy`.
- **Fixed:** the survey page now always renders at request time. It reads the current time to decide whether a link is closed, and Next.js had been logging an error about that during prerendering.

### Sign-in
- Better Auth email links last 15 minutes, work once, and are stored hashed. Sessions use signed cookies keyed by `BETTER_AUTH_SECRET`, which production requires.
- **Fixed:** sign-in rate limits (5 link requests a minute) are now stored in the database (`rate_limit` table). They used to live in memory, which doesn't hold on serverless hosts such as Vercel. Checked by hand: the 6th request within a minute gets HTTP 429.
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

Done for Release 2 task 12 (issue #54) on December 12, 2026, before the v2.0 release. It covers colleague roles, the stakeholder map, the change plan and change report, and an accessibility check of every new page.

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

Done for Release 3 task 13 (issue #81) on December 14, 2026, before the v3.0 release. An anonymity review covered development plans, the person's page, manager team results, changes for managers, shared plans, retention, pseudonymous mode and report share links; an accessibility pass covered every new page.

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
