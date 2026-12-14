# Claude Code setup for Talentz

What this repository adds around Claude Code, what each piece does, and the few steps Kelly (or any maintainer) does once. Everything here is committed, so a `claude` session started in this folder picks it up.

## What's included

| Piece | File | What it does |
|---|---|---|
| Stop hook | `.claude/hooks/check-before-done.mjs` | Before Claude says it's done, runs `npm run lint`, `npm run typecheck` and `npm test` if code changed. If one fails, Claude keeps working until it passes. Skips when nothing changed, and remembers the last passing state so it doesn't rerun needlessly. |
| Command guard | `.claude/hooks/guard-bash.mjs` | Before any shell command: blocks commits or pushes that include a `.env` file, a key file or text that looks like a real secret; blocks any push to `main`; blocks `DROP`/`TRUNCATE` aimed at a database that isn't on this machine. |
| Deny rules | `.claude/settings.json` | Claude can't read `.env` files (`.env.example` stays readable), Vercel's pulled settings or the local database files; can't force-push or push to `main`; can't run `drizzle-kit drop/push` or `dropdb`; can't delete or reset Neon projects or branches. Wiping the local Docker database (`docker compose down -v`) asks first. |
| MCP servers | `.mcp.json` | **Playwright** (Claude drives a real browser through the survey and report), **Neon** (read-only: Claude can look at the demo database's tables and run read-only queries; no secrets shown), **Vercel** (deploy logs and settings). |
| Plugins | `.claude/settings.json` | **security-guidance** (warns about risky code as it's written), **frontend-design** (keeps new UI consistent), **feature-dev** (plan, build and test loop per feature), from Anthropic's official plugin marketplace. |
| Subagents | `.claude/agents/` | **anonymity-reviewer** (checks a change against the 5-response floor and identity rules), **accessibility-tester** (keyboard, contrast, screen readers, charts), **docs-updater** (changelog, project status, architecture). Claude uses them on its own when they fit; you can also ask, e.g. "use the anonymity reviewer on this branch". |
| GitHub Action | `.github/workflows/claude.yml` | Mention `@claude` in an issue or pull request comment and Claude answers, or makes the change on a branch. |
| PR review | `.github/workflows/claude-code-review.yml` | Claude reviews every pull request and leaves comments. It never approves or merges. Until a key is added (step 3 below) it skips and passes, so it never holds up a merge. |
| Releases | `.github/workflows/release.yml` | Push a version tag (`git tag v3.0.0 && git push origin v3.0.0`) and the GitHub release is published with that version's section of `docs/changelog.md` as its notes (GitHub's generated notes if there is no section). Rename "Unreleased" to the version and bump `package.json` first. |
| Dependency updates | `.github/dependabot.yml` | Every Monday, Dependabot opens update pull requests for npm packages and GitHub Actions: minor and patch updates grouped into one pull request each, major updates one at a time. Labelled `dependencies` and `skip-readme`. |
| Code scanning | `.github/workflows/codeql.yml` | CodeQL checks the TypeScript and the workflows for security problems on each pull request, on main and weekly. Findings are under the repository's Security tab. |
| Routines (drafts) | `docs/claude-routines.md` | A weekly dependency and security check and a nightly bug triage, ready to switch on. |

The hooks are small Node scripts, so they work the same on Windows, macOS and Linux (Node 22 is already required).

## One-time steps

Do these on your own computer, in a terminal opened in the `talentz` folder, after pulling the latest `main`.

### 1. Trust the folder and approve the MCP servers
Run `claude`. When asked whether you trust this folder, choose **Yes**. When asked about the MCP servers in `.mcp.json`, approve them.

### 2. Install the plugins
Still in that folder, run these three commands in your terminal (not inside Claude):

```
claude plugin install security-guidance@claude-plugins-official --scope project
claude plugin install frontend-design@claude-plugins-official --scope project
claude plugin install feature-dev@claude-plugins-official --scope project
```

### 3. Sign in to Neon and Vercel
Start `claude`, type `/mcp`, pick **neon**, then **Authenticate**, and sign in in the browser window that opens. Do the same for **vercel**. On Neon's page, leave "Allow writes" unticked.

### 4. Turn on the GitHub Action
Start `claude` and type `/install-github-app`. Then:
1. Install the Claude GitHub App on `Kzamd2014/talentz` when the browser opens, and press Enter back in the terminal.
2. When it asks about the workflow files, choose **Skip workflow update (configure secrets only)**. The workflows are already in the repository.
3. Choose your Claude subscription (it saves a `CLAUDE_CODE_OAUTH_TOKEN` secret) unless you'd rather pay per use with an API key.

To check it works, open any issue and comment `@claude what does this project do?`.

## Good to know

- **Cloud threads.** Claude sessions started from a claude.ai project don't run this repository's hooks or permission rules; those follow the project's own settings. The GitHub Action and your local `claude` sessions do use them.
- **Turning the Stop hook off for a session:** start Claude with `TALENTZ_SKIP_STOP_CHECKS=1` set (PowerShell: `$env:TALENTZ_SKIP_STOP_CHECKS=1; claude`).
- **Playwright on Windows:** if the Playwright server doesn't start, run `claude mcp add playwright --scope local -- cmd /c npx -y @playwright/mcp@latest` once.
- **Neon with writes:** the Neon server is read-only on purpose. To let Claude change a database, use a Neon branch made for testing, never the live one, and ask first.
- **Personal overrides** go in `.claude/settings.local.json`, which git ignores.
