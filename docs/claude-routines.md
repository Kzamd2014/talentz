# Claude routines (drafts)

Two scheduled Claude Code routines for Talentz. They are drafts: nothing runs until they're switched on. Each runs as a cloud session on this repository, opens a pull request or issue when it finds something, and never merges or deploys.

To switch them on, ask Claude in the Talentz project to create them, or create them yourself at claude.ai/code under **Routines**, pasting the prompt below and choosing the schedule.

## Weekly dependency and security check

Dependabot (`.github/dependabot.yml`) now opens the weekly update pull requests itself, so this routine is optional: use it for the audit, the major-version notes and the security-review re-read.

- **Schedule:** Mondays, 8:00 AM (your time)
- **Repository:** Kzamd2014/talentz
- **Prompt:**

> Check Talentz's dependencies and security. Run `npm ci`, `npm audit --omit=dev` and `npm outdated`. For any advisory rated high or critical, and for patch or minor updates of packages we use, make the update on a new `fix/deps-<date>` branch, run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, and open a pull request only if they all pass, listing each package, old and new version, and why. Don't take major version updates; list them in the pull request description (or in a new issue labelled `dependencies` if there's no pull request) with a one-line note on what the upgrade involves. Never add a new dependency, never touch `.env` files, and don't merge. Also re-read `docs/security-review.md` and flag in the issue anything the week's merged changes may have weakened, especially the 5-response anonymity floor. If there is nothing to report, do nothing.

## Nightly bug triage

- **Schedule:** Every day, 7:00 AM (your time)
- **Repository:** Kzamd2014/talentz
- **Prompt:**

> Triage Talentz issues opened or updated in the last 24 hours that have no `triaged` label. For each: add one label from `bug`, `enhancement`, `question` or `docs`, and `triaged`; if it's a bug, try to reproduce it from the description against the code and tests, and comment with what you found, the likely file and a suggested fix, in plain language. If an issue reports a possible anonymity leak (results, comments or groups visible for fewer than 5 responses, or a way to link a person to an answer) or a security problem, also add `priority` and say so at the top of your comment. Don't close issues, don't change code, and don't comment on issues you've already triaged. If there are no new issues, do nothing.
