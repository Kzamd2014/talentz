# Talentz Release 1 build plan

Status: draft for review (Dec 11, 2026). Source: docs/spec.md and docs/architecture.md.

This plan breaks Release 1 (the MVP) into ordered tasks. Each task is one branch and one pull request, with tests, and ends with the docs updates CLAUDE.md asks for. Tasks are grouped into four stages; each stage ends with something Kelly can try.

## Decisions this plan relies on (Dec 11)

- One-click setup: a "Deploy to Vercel" button that also creates a free Neon Postgres database. Docker Compose for self-hosting on your own server.
- PDF: the browser's own "Save as PDF" from a print-friendly report layout. No server-side PDF rendering.
- AI: Anthropic (Claude) or any OpenAI-compatible provider (DeepSeek, OpenAI, local models) in Release 1, behind a small provider interface. Each organization picks one and brings its own key.
- Assessments are about a team or organization as a whole, rated by its members. No 360s on a named person in Release 1.
- One practitioner per organization in Release 1. Inviting colleagues comes in Release 2.
- Every rating question uses a fixed 1 to 5 scale, plus an optional "Don't know" answer that is left out of scores.
- Respondents are added by pasting emails or uploading a CSV (email, plus an optional group column).

## Before coding starts (Kelly)

- Done (Dec 12, 2026): Claude drafted an original leadership competency set and Kelly approved it; Claude drafted the engagement pulse for Kelly to review. Both are in src/templates/

## Stage 1: Foundation

### 1. Scaffold the app and tooling
Set up Next.js (App Router, TypeScript), Tailwind, shadcn/ui, ESLint, Vitest for unit tests, Playwright for end-to-end tests, and a GitHub Actions check that runs lint, tests and build on every pull request.

Done when:
- `npm run dev`, `npm test`, `npm run lint` and `npm run build` all work on a fresh clone.
- The GitHub check runs and passes on the pull request.
- The Commands section in CLAUDE.md is filled in with the real commands.

### 2. Local stack and database
Docker Compose with the app, Postgres and Mailpit. Drizzle schema and migrations for the data model in docs/architecture.md, with the changes listed under "Anonymity details" below. A seed script with sample data.

Done when:
- `docker compose up` on a machine with only Docker installed starts everything, runs migrations automatically, and the app loads at http://localhost:3000.
- No third-party accounts or keys are needed.
- Mailpit's inbox is visible at http://localhost:8025.
- `.env.example` lists every variable with a comment.

### 3. Practitioner sign-in
Better Auth email magic links sent over SMTP. First sign-in asks for the organization name and creates it. All dashboard pages and actions require sign-in, and every query is limited to the signed-in practitioner's organization.

Done when:
- Entering an email sends a sign-in link that shows up in Mailpit, and clicking it signs the practitioner in.
- An expired or reused link is refused with a plain message.
- A signed-out visitor to any dashboard page is sent to sign-in.
- A test shows one organization cannot read or change another's data.

## Stage 2: Collect responses

### 4. Templates and the assessment builder
Bundle the two templates (leadership competency set, engagement pulse) with their CC BY 4.0 notice. Create an assessment from a template or from blank. Edit competencies or themes, rating items, open-comment questions, order, and a target level (1 to 5) per competency. Save as draft.

Done when:
- A practitioner can create an assessment from either template or from blank, edit every part of it, and save it as a draft.
- Editing an assessment never changes the bundled template (test).
- Every rating item uses the 1 to 5 scale; each item can switch "Don't know" on or off.
- The builder can be used with a keyboard alone.

### 5. Invite respondents and send links
Add respondents by pasting emails or uploading a CSV (email, optional group). Each respondent gets a random, unguessable link; only a hash of the token is stored. Send links by email, or copy them to send yourself. Set an optional close date. Open and close the assessment. Send reminders to people who haven't submitted.

Done when:
- Pasting emails and uploading a CSV both work; bad rows and duplicates are reported clearly.
- Each email in Mailpit contains a working, unique link.
- Tokens in the database are hashes, not the links themselves (test).
- Reminders go only to people who haven't submitted, and the practitioner never sees which people those are.
- The dashboard shows the response count, never who has answered.
- After the close date, or once closed, links show a "this survey is closed" page.

### 6. Respondent survey pages
A public page reached by the private link: a plain-language note on anonymity and how results are used, the questions, save progress, and submit. A link can submit once. Works well on a phone.

Done when:
- A respondent can answer, leave, come back with the same link, and find their progress saved.
- Submitting twice with the same link is refused (test).
- Invalid, used or closed links show a friendly message and reveal nothing about the assessment.
- The stored response has no link to the invite or email (test, see "Anonymity details").
- The page is keyboard navigable and passes an automated accessibility check (axe).

## Stage 3: Results and report

### 7. Scoring and the anonymity floor
Plain, deterministic scoring in one well-tested module: mean and distribution per item and per competency or theme; gap = target minus score; "Don't know" left out. One server-side guard that withholds any result, comment or breakdown built from fewer than 5 responses.

Done when:
- Unit tests cover the scoring math, including "Don't know" answers and empty items.
- With 4 responses, no results reach the browser at all, overall or for any group (test against the server, not just the page).
- A group with fewer than 5 responses is withheld even when the overall total is 5 or more (test).

### 8. Results and report page
The report in the browser: overview, scores per competency or theme, distributions, gap analysis sorted by largest gap, and group breakdowns. Charts use shadcn/ui charts.

Done when:
- Below 5 responses, the page explains results unlock at 5 and shows only the response count.
- Every chart has a text label and a table alternative a screen reader can read.
- Colors meet contrast guidelines.
- Gap analysis is sorted largest gap first.

### 9. Comment themes (no AI)
Group open comments into themes by keyword, with a count per theme and a few example comments. Deterministic, so the same comments always give the same themes.

Done when:
- Themes and counts appear for a sample set of comments (test with fixed sample data).
- No comments are shown when there are fewer than 5 responses, overall or per group.
- Works with no AI key set.

### 10. Action plan (no AI)
Draft a list of priorities from the largest gaps and the biggest comment themes, using suggestion text that ships with the templates. The practitioner edits, reorders, adds and removes items, and saves.

Done when:
- A draft plan appears for any assessment that has passed the anonymity floor.
- Edits are saved and appear in the report.
- Works with no AI key set.

### 11. PDF export
A print-friendly layout of the report and a "Save as PDF" button that opens the browser's print dialog.

Done when:
- In Chrome, Edge and Safari, "Save as PDF" gives a clean report: charts included, no dashboard menus, sensible page breaks, organization and assessment name on the first page.
- An automated test checks the print layout renders.

## Stage 4: Rerun, AI and launch

### 12. Reruns and comparison
Duplicate an assessment as a new round with the same items. In the report, show the change per competency or theme against the earlier round.

Done when:
- A new round copies items and targets but no respondents or answers.
- The report shows change per competency or theme between rounds.
- Comparison respects the floor: if either round has fewer than 5 responses for a figure, that figure is withheld.

### 13. Optional AI (Claude or OpenAI-compatible)
An organization settings page where the practitioner can choose a provider (Claude, or any OpenAI-compatible service such as DeepSeek, with its base URL and model) and add an API key, stored encrypted. When a key is set: AI-written comment themes with representative quotes, and an AI-drafted action plan the practitioner edits. Names are stripped from comments before they are sent. If the AI call fails, Talentz falls back to the keyword themes and template plan.

Done when:
- With no key, every flow works exactly as in stages 1 to 3 (test).
- The key is never shown again after saving and is encrypted in the database (test).
- AI features are tested with a stand-in for the API, so tests never call a real provider or need a key.
- A failed or slow AI call shows the non-AI result instead of an error.
- The floor still applies: no AI output for groups under 5.

### 14. One-click deploy and the public demo
A "Deploy to Vercel" button in the README that creates a Neon database and asks for the required settings. A public demo on Vercel with sample data. A plain-language setup guide for both Docker Compose and the button.

Done when:
- Clicking the button on a fresh Vercel account gives a working Talentz install after entering SMTP settings.
- The demo site shows a sample assessment with results, a report and an action plan.
- The README setup guide has been followed start to finish by someone other than the author.

### 15. Release 1 release check
A final pass before calling Release 1 done: accessibility check of all pages, a security review (links, sign-in, the anonymity floor, data separation between organizations), docs up to date, and Release 1.0 published on GitHub.

Done when:
- A practitioner who has never seen Talentz can sign in, create an assessment, collect 5 or more responses, and get a report and action plan without help (the spec's definition of Release 1 done).
- docs/changelog.md, docs/project-status.md and docs/architecture.md match what shipped.

## Anonymity details (changes to the draft data model)

The draft data model in docs/architecture.md is mostly right. Three refinements so a practitioner (or anyone with database access) can't link a person to their answers:

- **Timestamps:** if the invite and the response both record the exact submit time, the two can be matched up. The invite records only that it was used (yes or no), and the response stores only the submit date, not the time.
- **Saved progress:** in-progress answers are kept against the invite until submit. On submit they are copied into a new, unlinked response and the in-progress copy is deleted, in a single step.
- **Group tags:** the response keeps the group tag for breakdowns, and the floor of 5 applies to every group, so small groups can't single anyone out.

## Out of scope for Release 1

360 assessments on named people; colleague accounts and roles; custom rating scales; AI providers that are neither Anthropic nor OpenAI-compatible; server-side PDF; anything in the Release 2 and Release 3 milestones.
