#!/usr/bin/env node
// PreToolUse hook for Bash commands (runs on Windows, macOS and Linux).
// Blocks, before the command runs:
//   1. a git commit, add or push that would include a .env file, a key file
//      or text that looks like a real secret (API keys, tokens, hosted
//      database URLs with passwords);
//   2. a git push to main (CLAUDE.md: never push directly to main);
//   3. destructive SQL (DROP, TRUNCATE) aimed at a database that isn't on
//      this machine.
// Exit 2 blocks the command and shows Claude the reason. Exit 0 lets it run.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const block = (reason) => {
  process.stderr.write(`Blocked by .claude/hooks/guard-bash.mjs: ${reason}\n`);
  process.exit(2);
};

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0); // not our job to fail on bad input
}
const command = String(input?.tool_input?.command ?? "");
const cwd = input?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();

const git = (...args) => {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return "";
  }
};

// ---- 1. Never push to main ----------------------------------------------
if (/\bgit\b[^;&|]*\bpush\b/.test(command)) {
  const pushPart = command.match(/\bgit\b[^;&|]*\bpush\b[^;&|]*/)[0];
  const branch = git("rev-parse", "--abbrev-ref", "HEAD").trim();
  const args = pushPart.replace(/\bgit\b[^;&|]*\bpush\b/, "");
  const namesMain = /(^|[\s:+])(refs\/heads\/)?main(\s|$)/.test(args);
  if (namesMain || branch === "main") {
    block("pushing to main is not allowed. Create a branch (feature/<name> or fix/<name>) and open a pull request.");
  }
}

// ---- 2. Destructive SQL against a non-local database ---------------------
const destructiveSql = /\b(drop\s+(database|schema|table)|truncate\s+(table\s+)?\w)/i;
const runsSql = /\b(psql|pgcli|usql)\b|\bdocker\b.*\bexec\b/.test(command);
if (runsSql && destructiveSql.test(command)) {
  const urls = command.match(/postgres(ql)?:\/\/\S+/gi) ?? [];
  const usesEnvUrl = /\$\{?DATABASE_URL|%DATABASE_URL%|\$env:DATABASE_URL/.test(command);
  const local = (u) => /@(localhost|127\.0\.0\.1|db|\[::1\])([:/]|$)/i.test(u);
  const localDocker = /\bdocker\b.*\bexec\b.*\bdb\b/.test(command) && urls.length === 0;
  if (!localDocker && (usesEnvUrl || urls.length === 0 || urls.some((u) => !local(u)))) {
    block("destructive SQL (DROP or TRUNCATE) is only allowed against a local database named in the command (localhost or the Docker 'db' service). Ask Kelly before touching any hosted database.");
  }
}

// ---- 3. Secrets in commits -----------------------------------------------
if (!/\bgit\b[^;&|]*\b(commit|add|push)\b/.test(command)) process.exit(0);

const secretFileName = (f) => {
  const name = basename(f).toLowerCase();
  if (name === ".env.example") return false;
  return (
    name === ".env" ||
    name.startsWith(".env.") ||
    /\.(pem|key|p12|pfx)$/.test(name) ||
    /^id_(rsa|ed25519|ecdsa)/.test(name) ||
    name === "credentials.json" ||
    f.replace(/\\/g, "/").endsWith(".claude/settings.local.json")
  );
};

const secretPatterns = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "an Anthropic API key"],
  [/\bsk-(proj-)?[A-Za-z0-9_-]{32,}/, "an OpenAI-style API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "a GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, "a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, "a Slack token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
  [/\bnapi_[A-Za-z0-9]{30,}/, "a Neon API key"],
  [/postgres(ql)?:\/\/[^\s:@/"'`]+:[^\s@/"'`]+@(?!(localhost|127\.0\.0\.1|db|postgres|\[::1\])[:/])[^\s"'`]+/i, "a hosted database address with a password"],
];

// Files that would go into the commit: staged, changed and new (not ignored).
const files = new Set(
  [
    ...git("diff", "--cached", "--name-only").split("\n"),
    ...git("diff", "--name-only").split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ]
    .map((f) => f.trim())
    .filter(Boolean),
);

// A push also sends commits not yet on the remote.
if (/\bpush\b/.test(command)) {
  const upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").trim() || "origin/main";
  for (const f of git("diff", "--name-only", `${upstream}...HEAD`).split("\n")) if (f.trim()) files.add(f.trim());
}

// Files named directly in a forced add (git add -f .env).
for (const m of command.matchAll(/\bgit\s+add\b([^;&|]*)/g)) {
  for (const arg of m[1].split(/\s+/)) if (arg && !arg.startsWith("-") && secretFileName(arg)) block(`"${arg}" looks like a secrets file and must never be committed.`);
}

const problems = [];
for (const f of files) {
  if (secretFileName(f)) {
    problems.push(`${f} (secrets file)`);
    continue;
  }
  let text = "";
  try {
    const path = `${cwd}/${f}`;
    if (statSync(path).size > 2 * 1024 * 1024) continue;
    text = readFileSync(path, "utf8");
  } catch {
    continue; // deleted or unreadable
  }
  for (const [re, what] of secretPatterns) {
    if (re.test(text)) {
      problems.push(`${f} (contains what looks like ${what})`);
      break;
    }
  }
}

if (problems.length) {
  block(
    `these files look like they hold secrets: ${problems.join(", ")}. ` +
      "Move the value into .env (which git ignores), add the setting's name to .env.example with a comment, and try again. " +
      "If it is a harmless test value, change it so it doesn't look like a real key.",
  );
}
process.exit(0);
