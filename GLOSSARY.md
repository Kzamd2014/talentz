# Glossary

Words this project uses on purpose. Use them in code, docs and pull requests.

**Anonymity floor** — the smallest number of responses (5) below which Talentz never shows group results, comments or breakdowns. Defined once, in `src/lib/privacy/floor.ts`; nothing else compares a count against it.

**Locked** — the state of results with fewer responses than the floor. Only the count and how many more are needed are returned.

**Shown / withheld** — a group, statement or theme count is *shown* when it passes the floor and can't be worked out by subtraction from what else is shown; otherwise it is *withheld*.

**Left over** — the responses (or ratings) outside every shown group. They must be none, or at least the floor, or they could be worked out by subtracting the shown groups from the total. The rule behind `setsToShow`.

**Set** — one candidate group for the floor rule. For a survey, a group tag; for a 360, Peers, Direct reports or Other raters.

**Rater set / Other raters** — in a 360, the sets raters fall in. The manager, Others and any small group fold into *Other raters*, which shows only beside another shown set.

**Audience** — who is looking: the *practitioner* (the dashboard) or a *shared* audience (API, share links, managers). Shared audiences only see a theme count at the floor or above.

**Frozen results** — the figures stored when an assessment stops taking answers. After a reopen they are replaced only if every count moved by 0 or at least the floor (`mayReplace`).
