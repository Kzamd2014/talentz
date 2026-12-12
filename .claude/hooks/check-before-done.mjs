#!/usr/bin/env node
// Stop hook: before Claude says it's done, run lint, type check and unit
// tests if code changed. Runs on Windows, macOS and Linux.
//
// - Skips when no code differs from origin/main and nothing is uncommitted,
//   so answering a question costs nothing.
// - Remembers the last state that passed (.claude/.last-check, ignored by
//   git), so the checks don't run again when nothing changed since.
// - On failure, exit 2 sends the last lines of output back to Claude, which
//   keeps working until they pass. Claude Code stops retrying after several
//   blocks in a row, and this hook gives up after one retry per turn
//   (stop_hook_active), so it can't loop forever.
// - Set TALENTZ_SKIP_STOP_CHECKS=1 to turn it off for a session.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {}
if (process.env.TALENTZ_SKIP_STOP_CHECKS === "1") process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
if (!existsSync(join(root, "package.json")) || !existsSync(join(root, "node_modules"))) process.exit(0);

const git = (...args) => {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return "";
  }
};

const isCode = (f) =>
  /\.(ts|tsx|js|mjs|cjs|jsx|css|json|sql)$/.test(f) && !f.startsWith(".claude/") && !f.startsWith("docs/");

const base = git("merge-base", "HEAD", "origin/main").trim();
const changed = [
  ...(base ? git("diff", "--name-only", base, "HEAD").split("\n") : []),
  ...git("diff", "--name-only", "HEAD").split("\n"),
  ...git("ls-files", "--others", "--exclude-standard").split("\n"),
].map((f) => f.trim()).filter(isCode);
if (changed.length === 0) process.exit(0);

// Fingerprint of the code as it is now.
const hash = createHash("sha256");
hash.update(git("rev-parse", "HEAD"));
hash.update(git("diff", "HEAD"));
for (const f of git("ls-files", "--others", "--exclude-standard").split("\n").filter(isCode)) {
  try {
    hash.update(f + readFileSync(join(root, f)));
  } catch {}
}
const fingerprint = hash.digest("hex");
const stampFile = join(root, ".claude", ".last-check");
if (existsSync(stampFile) && readFileSync(stampFile, "utf8").trim() === fingerprint) process.exit(0);

const checks = [
  ["Lint", "npm run lint"],
  ["Type check", "npm run typecheck"],
  ["Unit tests", "npm test"],
];
for (const [name, cmd] of checks) {
  // shell: true so "npm" resolves to npm.cmd on Windows.
  const r = spawnSync(cmd, { cwd: root, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    if (input.stop_hook_active) {
      // Already asked Claude to fix once this turn: tell the person instead of looping.
      process.stdout.write(JSON.stringify({ systemMessage: `${name} (${cmd}) still fails. Ask Claude to fix it, or run it yourself to see why.` }));
      process.exit(0);
    }
    const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.trim().split("\n").slice(-60).join("\n");
    process.stderr.write(`${name} failed (${cmd}). Fix it before finishing, then try again.\n\n${out}\n`);
    process.exit(2);
  }
}
writeFileSync(stampFile, fingerprint + "\n");
process.exit(0);
