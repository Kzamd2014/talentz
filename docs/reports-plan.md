# Interactive reports and live share links: build plan

Status: approved by Kelly ("Commence recommendations", Dec 13, 2026). Builds alongside Release 3 (docs/v3-plan.md). GitHub issues #88 to #91 (tasks 1 to 4), labelled `reports`.

Today's results page is a fixed report a practitioner prints. This adds two things leaders get the most from:

1. **An interactive results view** on the Results tab: switch between everyone and each group, pick which earlier round to compare with, and open a section to see its statements.
2. **Live share links**: a read-only link to the report for a leader, with no account. It shows the latest figures each time it is opened (and refreshes itself while open), stops working on its expiry date, and can be turned off at any time.

Out of scope here: trend charts across many rounds, scheduled email digests and exports (candidates for later).

## Privacy rules this relies on

- **Every figure still comes from `getResults`** (src/lib/data/results.ts): nothing under 5 responses, and groups withheld when they could be worked out by subtraction. The interactive view only lets you choose between sets `getResults` already allows; it never computes a new combination.
- **No new combinations.** One group at a time (no "group A plus group B", no "everyone except A"). Within a group, only section averages are shown, as today. Statement scores, rating spreads and "don't know" counts stay for everyone only, because per-group statement figures could be subtracted from the overall ones to reveal a small set of answers.
- **Comments are never broken down by group**, and the share page shows comment themes and how many comments fell under each, never the comments themselves or AI quotes.
- **Rounds:** a round is offered for comparison only when its own results are unlocked.
- **Share links** work like survey links: a 32-byte random token, only its SHA-256 hash stored, shown once to the practitioner. Each link has an expiry (7, 30 or 90 days; 30 by default) and can be turned off. The page is `noindex`, sends no referrer, and shows nothing at all for an unknown, expired or turned-off link. Links are deleted with their assessment.
- **Figures on share links move in steps of 5.** While a survey is open, a leader could otherwise compare two readings (before and after one person answers) and work out that person's answers. So share links show a published version of the figures, one per assessment for all its links, that moves on only once 5 or more responses have come in since the last. Below the floor the page says "fewer than 5" without the count, and a theme shows its count only when it is 5 or more. (Found in the privacy review; added Dec 13.)
- **Who can share:** practitioners and owners only (`requirePractitioner()`). Managers can't create or see share links. Demo mode hides sharing.
- The stakeholder map, invite lists and anything about who was asked or who answered are never on the share page.

## Tasks

### 1. Interactive results view
A client "explorer" at the top of the Results tab, fed only with figures from `getResults`:
- A group switch (Everyone, then each shown group). Hidden groups are listed with the usual reason.
- Section cards with score, target and gap; opening one shows its statements (Everyone only; in a group view, a short note says why).
- Keyboard-friendly (radio group and disclosure buttons), labelled, with the approved design and `formatGap`.

Done when: tests show a hidden group never reaches the browser, per-group statement figures are never sent, and the view passes the accessibility check.

### 2. Compare with any earlier round
A round picker in the explorer listing earlier rounds of the same assessment whose results are unlocked; the change table uses the chosen round (default: the previous one).

Done when: a locked round isn't offered and can't be requested (server test), and the rounds come from the same organization only.

### 3. Share links (practitioner side)
Table `report_share` (assessment, org, token hash, label, expiry, created by, created, turned off, last opened). A "Share with leaders" panel on the Results tab: create a link (label and expiry), copy it once, see existing links with their expiry and last opened, and turn one off.

Done when: only the hash is stored (test), actions check the role first and the organization, and demo mode hides the panel.

### 4. Live read-only report page
`/r/<token>`: the report for leaders (cover, overview, scores by section, gaps, change since last round, shown groups, comment theme names and counts, saved action plan), always computed fresh from `getResults`, refreshing every minute while open. Locked results show only the "unlocks at 5" message. Unknown, expired or turned-off links show one plain "This link isn't available" page.

Done when: browser test covers create, open, expiry and turning off; no verbatim comments or quotes on the page (test); axe passes.
