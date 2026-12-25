// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import vercel from "../vercel.json";

/** Runs Vercel's build command with a stand-in npm that prints what it was asked to do. */
describe("the Vercel build command", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "vercel-build-"));
    writeFileSync(join(dir, "npm"), '#!/bin/sh\necho "$@"\n[ "$2" != "$FAILS" ]\n');
    chmodSync(join(dir, "npm"), 0o755);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const run = (env: Record<string, string>) =>
    execFileSync("sh", ["-c", vercel.buildCommand], {
      env: { NODE_ENV: "test", PATH: `${dir}:${process.env.PATH}`, ...env },
      encoding: "utf8",
    });

  it("leaves the database alone for previews, which may share the live site's", () => {
    const out = run({ VERCEL_ENV: "preview" });
    expect(out).not.toContain("db:migrate");
    expect(out).toContain("run build");
  });

  it.each([{ VERCEL_ENV: "production" }, {}])("migrates first otherwise (%o)", (env) => {
    expect(run(env as Record<string, string>)).toBe("run db:migrate\nrun build\n");
  });

  it("doesn't build when a migration fails", () => {
    expect(() => run({ VERCEL_ENV: "production", FAILS: "db:migrate" })).toThrow();
  });
});

/** Exit code 0 tells Vercel to skip the build; anything else builds. */
describe("skipping builds that can't change the site", () => {
  let dir: string;
  let first: string;
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8" }).trim();
  const commit = (file: string) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `${Math.random()}`);
    git("add", "-A");
    git("commit", "-qm", file);
    return git("rev-parse", "HEAD");
  };
  const skips = (previous: string | undefined) => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test", PATH: process.env.PATH, VERCEL_GIT_COMMIT_SHA: git("rev-parse", "HEAD") };
    if (previous !== undefined) env.VERCEL_GIT_PREVIOUS_SHA = previous;
    return spawnSync("sh", ["-c", vercel.ignoreCommand], { cwd: dir, env }).status === 0;
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "vercel-skip-"));
    git("init", "-q");
    first = commit("src/app/page.tsx");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("skips when only the README or docs changed since the live version", () => {
    commit("README.md");
    commit("docs/changelog.md");
    expect(skips(first)).toBe(true);
  });

  it("builds when a site change is waiting behind a README commit", () => {
    commit("src/app/page.tsx");
    commit("README.md");
    expect(skips(first)).toBe(false);
  });

  it("builds for Markdown inside the app", () => {
    commit("src/help/start.md");
    expect(skips(first)).toBe(false);
  });

  it("builds a first deployment, a redeploy after a settings change, and when the live version isn't in the clone", () => {
    expect(skips(undefined)).toBe(false);
    expect(skips("")).toBe(false);
    expect(skips(first)).toBe(false);
    expect(skips("0123456789012345678901234567890123456789")).toBe(false);
  });

  it("fits Vercel's 256-character limit", () => {
    expect(vercel.ignoreCommand.length).toBeLessThanOrEqual(256);
  });
});

it("deploys main and no other branch", () => {
  // "**" also covers names with a slash; Vercel deploys when any matching rule is true.
  expect(vercel.git.deploymentEnabled).toEqual({ "**": false, main: true });
});
