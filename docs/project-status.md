# Project status

Updated at the end of every session.

## Current phase
Phase 4: Build V2 (change management toolkit, docs/v2-plan.md). V1 1.0.0 released.

## Done
- V2 stages 1 and 2 tested with practitioners; Kelly reported it successful (Dec 12, 2026). Usability feedback is handled separately.
- Phase 1 plan and V1 decisions (Dec 11, 2026).
- Repo created with starter docs: CLAUDE.md, spec, architecture, changelog, .env.example.
- Spec open questions settled and V1 build plan merged: docs/v1-plan.md (Dec 11, 2026).
- Plan task 1 (issue #2): app scaffold with Next.js, Tailwind, shadcn/ui, ESLint, Vitest, Playwright and the CI check (Dec 11, 2026).
- Plan task 2 (issue #3): Docker Compose stack, database schema and migrations, sample data (Dec 12, 2026).
- Plan task 3 (issue #4): practitioner sign-in with email links, organization setup, org-scoped data access (Dec 12, 2026).
- Plan task 4 (issue #5): bundled templates and assessment builder (Dec 12, 2026).
- Plan task 5 (issue #6): invites, private links, open/close, close date, reminders (Dec 12, 2026).
- Plan task 6 (issue #7): respondent survey pages with saved progress and one submission per link (Dec 12, 2026).
- Plan task 7 (issue #8): scoring and the 5-response anonymity floor (Dec 12, 2026).
- Plan task 8 (issue #9): results and report page (Dec 12, 2026).
- Plan task 9 (issue #10): comment themes without AI (Dec 12, 2026).
- Plan task 10 (issue #11): action plan without AI (Dec 12, 2026).
- Plan task 11 (issue #12): Save as PDF print layout (Dec 12, 2026).
- Plan task 12 (issue #13): reruns and comparison between rounds (Dec 12, 2026).
- Plan task 13 (issue #14): optional AI with the org's own Claude or OpenAI-compatible key (Dec 12, 2026).
- Plan task 14 (issue #15): Deploy to Vercel button, setup guide and demo mode; code merged Dec 12, 2026. Public demo live and checked by Kelly (Dec 12, 2026).
- Plan task 15 (issue #16): accessibility and security pass (Dec 12, 2026). Talentz 1.0.0 released on GitHub (Dec 12, 2026).
- Visual design: evergreen and brass theme approved by Kelly and applied to every page (Dec 12, 2026).
- Leadership competency set: Claude's original draft approved by Kelly (Dec 12, 2026).
- Claude Code setup for contributors: hooks, deny rules, MCP servers, plugins, subagents, GitHub Action and draft routines (docs/claude-code.md) (Dec 12, 2026).
- V2 task 1 (issue #43): V1 audit leftovers closed: server action tests, 4-vs-5 rerun and AI-below-floor tests, CI check that the floor suites ran, results frozen at close (Dec 12, 2026).
- V2 task 2 (issue #44): invite colleagues, owner and member roles (Dec 12, 2026).
- V2 task 3 (issue #45): activity record (Dec 12, 2026).
- V2 task 4 (issue #46): change projects and timeline (Dec 12, 2026).
- V2 task 6 (issue #48): readiness view, with unit, database and browser tests; merged as PR 59 (Dec 12, 2026).
- V2 task 5 (issue #47): change readiness template (wording approved by Kelly) and a sample change with baseline and mid-point rounds in the sample data and demo (Dec 12, 2026).
- Ease-of-use pass started from a practitioner tester's feedback (Dec 12, 2026): home page fixes Kelly asked for (spacing, quieter GitHub link, chart key, How it works strip).
- V2 task 5 (issue #47): change readiness template (wording approved by Kelly) and a sample change with baseline and mid-point rounds in the sample data and demo; merged as PR 60 (Dec 12, 2026).
- V2 task 7 (issue #49): stakeholder map for each change, with unit, database and browser tests (Dec 12, 2026).
- Decision: AI supports Claude and any OpenAI-compatible provider (e.g. DeepSeek), org's own key (Dec 11, 2026).
- ChatGPT, Gemini and DeepSeek as named AI choices that need only a key (Dec 12, 2026).

## Next
- Kelly: the one-time Claude Code steps in docs/claude-code.md (trust the folder, install 3 plugins, sign in to Neon and Vercel, run /install-github-app).
- Kelly: try the Deploy button on a fresh Vercel account, have a colleague follow the README setup guide, and run a first-time practitioner walkthrough.
- Change report (#52): keep the stakeholder map out unless turned on, enforced on the server.

## Where we left off
A practitioner tester found the site unintuitive (Dec 12, 2026). Kelly's home page, results and data-viz fixes and the ten walkthrough fixes Kelly approved (Start here panel, Next step card, survey preview and smaller ones) are built in PR 61. Next: Kelly shows the demo to the tester again, then stage 3 (#49) resumes.
AI settings now offer ChatGPT, Gemini and DeepSeek by name, as well as Claude and any other OpenAI-compatible service (Dec 12, 2026). Not yet tried against the live OpenAI and Gemini services (no keys in the build environment); tests use stand-ins.
V2 task 7 is built and tested (Dec 12, 2026): each change now has a stakeholder map (influence and support grid, a table, each person's last move), and the sample change has 5 stakeholders. When the change report (#52) is built, it must leave the map out unless the practitioner turns it on, checked on the server.

The readiness view and template are merged (PRs 59 and 60). AI settings offer ChatGPT, Gemini and DeepSeek by name but are not yet tried against the live OpenAI and Gemini services (tests use stand-ins).

Version 1.0.0 released (Dec 12, 2026). The public demo works (the Vercel setting must be named DEMO_MODE in capitals).
