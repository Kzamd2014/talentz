# V1 security and accessibility review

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

## Known limits (accepted for V1)
- No Content-Security-Policy yet. Next.js inline scripts would need nonces; this is planned for a later version.
- An OpenAI-compatible base URL can point at any https host. That is acceptable because only the organization's own practitioner can set it, and it is off in the demo.
- The capitalized-word name filter for AI is cautious, not perfect: a name at the start of a sentence is only removed if it matches an invited email address.

## Accessibility
- `e2e/accessibility.spec.ts` runs axe on every page a practitioner or respondent reaches: home, sign-in, check email, expired link, welcome, dashboard, new assessment, questions, overview, people, results, plan, settings and the broken survey link. Results with data, the plan, the survey form and the AI pages are covered by their own browser tests.
- **Fixed:** the Questions page had no main heading.
- Charts are paired with tables, the survey works by keyboard and on phones, and error messages are announced and focused. **Fixed:** a race where the survey error sometimes didn't receive focus.
