// @vitest-environment node
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
