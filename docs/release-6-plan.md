# Talentz Release 6 build plan

Status: approved by Kelly (Dec 24, 2026), with a daily check for staff changes. Source: Kelly's messages of Dec 24, docs/architecture.md and what shipped in Release 5.

Release 6 is about **less setup and fewer missed dates**. An organization can connect its **Microsoft 365 or Google Workspace staff directory**, so the people list stays current without pasting or uploading files. And **"Add to calendar" buttons** put survey closing dates, check-ins and review meetings on people's own calendars, with nothing to connect.

**How this plan reads the request.** Kelly first asked for outside plugins, then for outside tools that fit, then how they connect, and then said "Push". This plan takes that to mean connecting Talentz to tools organizations already use. It does not let other people's code run inside Talentz.

Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Each task's GitHub issue is labelled `Release 6` and `Release 6 stage N`; see "Task issues" below.

## What a practitioner will see

1. An owner opens **Settings > Connections** and presses **Connect Microsoft 365** or **Connect Google Workspace**. Their IT admin approves read-only access.
2. The owner picks which departments to bring in. Nobody is added yet.
3. A preview shows who would be added, what would change and who seems to have left. The owner ticks what they want and presses **Apply**.
4. Each day Talentz checks for changes and says, for example, "6 people changes to review". Nothing changes until an owner approves it.
5. **Disconnect** deletes the saved access straight away. People already added stay.

## Decisions this plan relies on

Kelly set the scope (Dec 24). The rest were Claude's proposals, approved with the plan.

- **Optional, like AI.** With no connection, everything works as today, including CSV import and pasting. `docker compose up` still needs no outside account.
- **It reuses the people import.** Directory entries go through the same preview and apply steps as a CSV file (`planImport` and `applyImport`), so the same locks and pseudonymous mode rules hold.
- **Read-only, and little of it.** Talentz keeps name, work email, department (as team), job title, office location, the manager's email and the directory's own id for the person. It never asks for mail, files, calendars, phone numbers or photos, and never writes to the directory.
- **Talentz can see more than it keeps.** Microsoft and Google grant access to the whole staff list, not to chosen departments. Talentz reads the list, keeps only the chosen departments and never stores or logs the rest. The Connections page says so before anyone connects.
- **Nobody is removed automatically.** Removing a person deletes their development plans. People missing from the directory are listed as "may have left", unticked, and an owner decides one by one.
- **Managers are suggested, never assigned.** Talentz gives a manager access to a whole team. A department can hold many line managers, so linking them all automatically could show someone results or shared plans for people they don't manage. Suggested links start unticked.
- **Owners only** connect, choose departments, apply changes and disconnect. Each of these is in the activity record, without listing people's names.
- **Survey privacy is untouched.** Connection code never reads or writes invites, responses or answers. Adding people never sends them anything.
- **Never in AI or the open API.** Access keys and directory ids appear in neither.
- **Separate from sign-in.** The connection uses its own app keys, not the "Sign in with Google or Microsoft" ones. Signing in keeps asking for name and email only, and a problem with one can't break the other.
- **Calendar entries say little.** Other people can often see someone's calendar, so an entry never contains a private link, a code, a result or the name of the person a 360 is about.

### Decided: daily check

Kelly chose the daily check (Dec 24, 2026).

| Choice | What it means |
|---|---|
| **Daily check (chosen)** | Keeps the list current, which is the point of connecting. Talentz must store an encrypted access key for each connected organization. |
| **Only when an owner presses "Check now"** | No access key is stored, so a stolen database gives no way into the directory. The owner signs in each time, and the list goes stale in between. |

## What Microsoft and Google require (checked Dec 24, 2026)

| | Microsoft 365 | Google Workspace |
|---|---|---|
| Permission | `User.Read.All`, on behalf of the person who connects. The narrower `User.ReadBasic.All` leaves out job title, department and manager. | `admin.directory.user.readonly` |
| Who approves | An administrator must consent | A Workspace admin should connect. Ordinary staff can read a public view, but it leaves out people who have contact sharing off. |
| Organization running its own Talentz | Registers the app for its own organization only | Marks the app "Internal", which needs no Google review |
| One Talentz serving other organizations | Admins see an "unverified publisher" warning until the app is publisher verified, which needs a Microsoft partner account. Whether an admin can still approve it was not confirmed | Needs Google's review if the permission is classed as sensitive (expected; the Google console shows the class). Until then there is a warning screen and a lifetime cap of 100 people granting access |
| How long access lasts | The access key lasts 90 days and is replaced at each use | Stops after six months unused; after 7 days while the app is in "Testing" |

Google's review asks for a verified domain, a public privacy policy, a written reason and a demo video. Google says it can take up to 10 days.

**So Release 6 supports organizations connecting their own directory to their own copy of Talentz.** No outside review is needed for that. Offering the connection from one shared Talentz is out of scope, because Kelly would have to complete those reviews first.

Sources: Microsoft [list users](https://learn.microsoft.com/en-us/graph/api/user-list?view=graph-rest-1.0), [working with users](https://learn.microsoft.com/graph/api/resources/users), [list manager](https://learn.microsoft.com/en-us/graph/api/user-list-manager?view=graph-rest-1.0), [refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens), [publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview); Google [manage users](https://developers.google.com/workspace/admin/directory/v1/guides/manage-users), [when verification is not needed](https://support.google.com/cloud/answer/13464323?hl=en), [app audience](https://support.google.com/cloud/answer/15549945?hl=en), [sensitive scope review](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification), [token expiry](https://developers.google.com/identity/protocols/oauth2). The administrator consent rule for `User.Read.All` was read on an [independent copy](https://graphpermissions.merill.net/permission/User.Read.All.md) of Microsoft's permission list.

## What Kelly needs to do

- **For the demo:** nothing. The demo uses a made-up staff directory, so it needs no Microsoft or Google keys.
- **Before release:** find one Microsoft 365 and one Google Workspace organization willing to try it, with an admin who can approve. A personal Gmail or Outlook account has no staff directory. Without a real try-out, that provider ships labelled "Preview".

## Stage 1: Add to calendar

### 1. Calendar files and buttons for people answering and people with plans
An "Add to calendar" button that downloads a standard calendar file (`.ics`), made by Talentz with no new dependency and no outside call. It appears on:
- a survey page that has a closing date ("Survey closes: use the link in your email or your code card");
- a person's development plan page, for the next check-in.

Done when:
- The file opens in Outlook, Google Calendar and Apple Calendar with the right day in the reader's time zone (format tests, plus a check by hand).
- No file contains a private link, a code, or the name of the person a 360 is about (tests).
- Pressing the button records nothing about the respondent (test plus anonymity-reviewer review).

### 2. Calendar buttons for practitioners and managers
The same button on survey closing dates, development plan check-ins, talent review dates and a change's go-live date. Managers see it only for things they can already open.

Done when:
- In pseudonymous mode an entry shows the code, never the name (test).
- A changed date shows a short note that calendars already saved won't update.
- Buttons are keyboard usable and clearly labelled (accessibility check).

Stage 1 is ready to try when: Kelly can add a survey's closing date and a check-in to their own calendar from the demo.

## Stage 2: Connect the directory

### 3. Connections page and safe sign-in to Microsoft and Google
Settings > Connections, shown to owners. Each provider appears only when its keys are set in the environment. Connect, status, reconnect and disconnect. The access key is stored encrypted, as the AI key is.

Done when:
- Only an owner of the same organization can finish a connection they started; a forged or replayed return from Microsoft or Google is refused (tests).
- Only the read-only permission above is requested, and a wider or missing grant is refused with a plain message (tests).
- Access keys never appear in pages, logs, errors, the activity record or the API (tests).
- Disconnect deletes the stored key, and tells the owner how to remove the approval on the provider's side.
- Without keys, the page explains that connections are not set up, and nothing else changes.

### 4. Read the directory, choose departments, preview and apply
Two small readers, one per provider, turn directory entries into the rows the CSV import already uses. The owner chooses departments, sees the preview and applies it.

Done when:
- The same directory read twice changes nothing the second time (test).
- Guests, disabled accounts, shared mailboxes and rooms are left out where the directory marks them, and anything unclear is shown in the preview (tests on recorded sample data).
- Someone whose email changes is matched by directory id, so they aren't added twice or listed as having left (test).
- Leavers and manager links start unticked (tests).
- Pseudonymous mode keeps the import's current rules (tests).
- A directory over the import's limit of 5,000 people asks the owner to choose fewer departments. A partly read directory is never applied (tests).

To settle at the start of this task: which fields Google returns to an admin and to other staff, checked against a real Workspace if one is available.

### 5. Daily check for changes
The existing daily job reads each connected directory and stores only counts: new people, changes and possible leavers. Home and People show "6 people changes to review". Opening it reads the directory again, so the preview is always current.

Done when:
- The daily check never changes a person or a team (test).
- If access has ended, owners see "Reconnect" with the reason, and nothing else breaks (tests).
- One organization's failure or slow directory never stops the others or the daily cleanup (tests).

Stage 2 is ready to try when: Kelly can connect the demo's made-up directory, choose departments, review the changes and apply them.

## Stage 3: Release

### 6. Demo, setup guide, docs and footer
A made-up directory for the demo with new starters, a team move, a changed email and a leaver. README steps for registering the app with Microsoft and with Google, written for an IT admin, with each permission explained. The privacy section says what is read and kept.

The site footer names Google and Microsoft (Kelly asked for this on Dec 24), and goes live with this task, once the features it names work. Draft wording: "Compatible with Microsoft 365 and Google Workspace™ staff directories, and Outlook and Google Calendar™." In smaller text: "Microsoft, Microsoft 365 and Outlook are trademarks of the Microsoft group of companies. Google Workspace and Google Calendar are trademarks of Google LLC. Talentz is not affiliated with or endorsed by either." It uses names, not logos: [Microsoft](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks) forbids its logos without a license but allows truthful "works with" wording, and [Google](https://about.google/brand-resource-center/brand-elements) limits its logo to partners or people with permission.

Done when:
- The demo makes no call to Microsoft or Google (test).
- The footer line shows on the home, sign-in and signed-in pages, but not on survey, access code or personal plan pages, where it could make people think their answers go to Microsoft or Google (test). It uses no logos, and marks a provider "Preview" if it ships that way.
- Someone other than the builder can follow the setup guide, or the guide says it is untested.

### 7. Security review
Connection start and return, key storage, organization isolation, what is logged, departments not chosen, manager links and calendar contents. Added to docs/security-review.md as a Release 6 section.

Done when:
- Every finding is fixed or written up with a reason.
- The anonymity-reviewer finds no path from a directory entry to a survey invite or answer.

### 8. Release 6 check
Accessibility check of every new page, docs up to date, version 6.0.0 and a prefilled GitHub release link for Kelly.

Done when:
- Each provider has been tried with a real organization, or is labelled "Preview" in the app and the README.
- docs/changelog.md, docs/project-status.md, docs/architecture.md and docs/security-review.md match what shipped.

## Task issues

| Task | Issue |
|---|---|
| 1. Calendar files and buttons for people answering and people with plans | #210 |
| 2. Calendar buttons for practitioners and managers | #211 |
| 3. Connections page and safe sign-in to Microsoft and Google | #212 |
| 4. Read the directory, choose departments, preview and apply | #213 |
| 5. Daily check for changes | #214 |
| 6. Demo, setup guide, docs and footer | #215 |
| 7. Security review | #216 |
| 8. Release 6 check | #217 |

## Data model additions

- **directory_connection**: one per organization: provider, the provider's organization id, encrypted access key, chosen departments, who connected it, status, last checked, and counts waiting for review. Deleted on disconnect.
- **person.directory_id**: optional, unique within the organization, never shown. Cleared on disconnect.

Neither references invites, responses or answers.

New settings in `.env.example`, all optional: `DIRECTORY_MICROSOFT_CLIENT_ID`, `DIRECTORY_MICROSOFT_CLIENT_SECRET`, `DIRECTORY_MICROSOFT_TENANT_ID`, `DIRECTORY_GOOGLE_CLIENT_ID`, `DIRECTORY_GOOGLE_CLIENT_SECRET`.

## Out of scope for Release 6

Running other people's plugin code; template packs; change rehearsal (offered Dec 24, not chosen); reading or writing anyone's calendar; calendar entries that update themselves; task tools such as Asana, Jira or Planner; HR systems, directly or through Merge or Finch; connecting other organizations' directories to one shared Talentz; automatic removal of leavers; fairness fields from a directory.
