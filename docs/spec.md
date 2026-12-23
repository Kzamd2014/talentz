# Talentz spec

## Goal
Validate the idea with real OD practitioners before building beyond Release 1.

## Who it's for
Talent practitioners generally: in-house OD, talent and L&D people, HR business partners and independent consultants, often on lean teams, in any industry. They run assessments, change work and development programs without an enterprise HR software budget.

## Problem
Diagnosis and impact measurement are mostly manual. A task analysis of 20 OD and talent roles found diagnosis work in 14 of them and impact measurement in 19, done mostly in survey tools, Excel and PowerPoint. Enterprise suites (Workday, SuccessFactors, Gloat) focus on HR administration and take months to implement.

## Milestones
- **Release 1 (MVP): diagnose and measure.** Assessments, responses, scoring, gap analysis, comment themes, reports, action plans, reruns.
- **Release 2: change management toolkit.** Readiness assessments, stakeholder map, adoption tracking; AI drafting of programs and development plans.
- **Release 3: people development, carefully.** Individual development plans (gaps to goals, actions, check-ins), a manager view of their own team's results without exposing who said what, and privacy groundwork (notice and consent, retention and deletion, finer roles). See docs/v3-plan.md.
- **Release 4: talent reviews.** 360 feedback on a named person (anonymous raters, 5-response floor per rater group), 9-box talent reviews with calibration meetings, succession plans for key roles, 360 reruns and cohort roll-ups, and people import with an open API, feeding development plans. See docs/release-4-plan.md.
- Later candidates: trends and benchmarks across surveys, live HRIS sync, Slack or Teams integrations, career paths.

Out of scope: performance management, learning management (LMS) and content authoring. Integrate with those tools rather than compete.

## Release 1 done means
A practitioner can set up an assessment, collect responses from a team and get a report and action plan without help.

## Release 1 user flows

### 1. Sign in
- A practitioner enters their email and gets a magic link. No passwords.
- First sign-in creates their organization (name only).

### 2. Create an assessment
- Start from a bundled template or from blank.
- Bundled templates (CC BY 4.0, written for Talentz):
  - Leadership competency set
  - Engagement pulse, 10 to 15 items
  - Readiness for change, published questions (statements from ORIC, AIM and IAM under their own CC BY licenses)
- Edit items: rating questions (1 to 5 scale, optional "Don't know") grouped into competencies or themes, plus optional open-comment questions.
- For competency assessments, set a target level per competency (used for gap analysis).
- Save as draft; templates are copied, so editing never changes the original.

### 3. Send to a team
- Add respondents by pasting emails (or upload CSV).
- Optionally tag respondents with a group (e.g. team, department) for breakdowns.
- Talentz emails each respondent a unique private link over SMTP; links can be copied only in the demo, so a practitioner never holds a respondent's link.
- Set an optional close date. Send reminders to people who haven't responded.
- The dashboard shows response count, never who has or hasn't answered alongside their answers.

### 4. Respond
- Respondent opens their link; no account, no sign-in.
- Clear note on anonymity and how results are used.
- Answer, save progress, submit. A link can only submit once.

### 5. Results and report
- Results are hidden until at least 5 responses (the anonymity floor). The same floor applies to every group breakdown.
- Scores per item and per competency or theme: mean, distribution.
- Gap analysis: score vs. target per competency, sorted by largest gap.
- Comment themes: keyword grouping by default; if the org has added its own AI API key, AI-generated themes with representative (anonymized) quotes.
- Action plan: a draft list of priorities from the largest gaps and themes; AI-drafted if a key is set, otherwise template-based suggestions. The practitioner edits it.
- Report view in the browser with charts; export to PDF.

### 6. Rerun and compare
- Duplicate an assessment as a new round with the same items.
- Compare rounds: change per competency or theme, shown in the report.

## Technical requirements
- Stack: Next.js + TypeScript + Tailwind + shadcn/ui; Postgres + Drizzle; Better Auth magic links; SMTP email. See architecture.md.
- Hosting: self-host with Docker Compose, plus a one-click deploy button. Public demo on Vercel with free hosted Postgres and sample data.
- AI is optional and uses the organization's own API key, stored encrypted.
- Licensing: code MIT; templates CC BY 4.0; ATD's capability model is not bundled (copyright).
- Pricing: none in Release 1.

## Decisions (Dec 11, 2026)
- One-click deploy: a "Deploy to Vercel" button that also creates a free Neon Postgres database. Docker Compose for self-hosting.
- PDF export: browser print styles and "Save as PDF". No server-side rendering.
- AI providers: Anthropic (Claude) and any OpenAI-compatible provider (for example DeepSeek, OpenAI or a local model) in Release 1, behind a provider interface. Each organization picks one and brings its own key (decided Dec 11, 2026). ChatGPT (OpenAI), Gemini (Google) and DeepSeek became named choices that need only a key (Dec 12, 2026).
- Release 1 assessments rate a team or organization as a whole; no 360s on a named person.
- One practitioner per organization in Release 1; colleague invites in Release 2.
- Rating items use a fixed 1 to 5 scale plus an optional "Don't know" answer, left out of scores.
- Respondents are added by pasting emails or uploading a CSV (email, optional group).

Build plans: docs/v1-plan.md (Release 1), docs/v2-plan.md (Release 2), docs/v3-plan.md (Release 3), docs/release-4-plan.md (Release 4)
