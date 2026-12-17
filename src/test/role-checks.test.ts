/**
 * Every dashboard action and data-reading page checks the practitioner role
 * first, and every manager action and page checks the manager role first.
 * requirePractitioner() sends managers to /manager and requireManager() sends
 * everyone else to /dashboard (see src/lib/auth/session.test.ts), so together
 * these mean a manager can't run any dashboard action or read any dashboard
 * page, and a practitioner can't use the manager view. A redirect in a layout
 * does not stop the page under it from rendering, so each page and route
 * handler must check for itself. The check reads the source, so a new action,
 * page or route that forgets the check can't land.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    // Forward slashes on every system, so the path patterns below match on Windows too.
    entry.isDirectory() ? filesUnder(posix.join(dir, entry.name)) : [posix.join(dir, entry.name)],
  );
}

// A Windows checkout may have CRLF line endings.
const source = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const code = (f: string) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f);

/** The body of `[export] async function name(...) {...}`, up to the closing brace at the start of a line. */
function body(src: string, name: string) {
  const match = new RegExp(`async function ${name}\\([^]*?\\{\\n([^]*?)\\n\\}`).exec(src);
  return match?.[1] ?? null;
}

/** The first line of a function body that isn't blank or a comment. */
const firstLine = (fnBody: string) =>
  fnBody
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("//")) ?? "";

/** True when the function's first statement is the check, or a call to a local helper whose first statement is. */
function checksFirst(src: string, name: string, check: string, depth = 0): boolean {
  const fnBody = body(src, name);
  if (fnBody === null) return false;
  const line = firstLine(fnBody);
  if (line.includes(`await ${check}()`)) return true;
  const helper = /^(?:return\s+)?(?:await\s+)?(\w+)\(/.exec(line)?.[1];
  return Boolean(helper && helper !== name && depth < 2 && checksFirst(src, helper, check, depth + 1));
}

function actionsIn(dir: string) {
  return filesUnder(dir)
    .filter(code)
    .filter((f) => /^\s*["']use server["']/.test(source(f)))
    .flatMap((file) => [...source(file).matchAll(/export async function (\w+)/g)].map((m) => [file, m[1]] as const));
}

const ROUTES = [
  { dir: "src/app/dashboard", check: "requirePractitioner" },
  { dir: "src/app/manager", check: "requireManager" },
] as const;

describe.each(ROUTES)("$dir", ({ dir, check }) => {
  const actions = actionsIn(dir);

  it.runIf(actions.length > 0).each(actions)(`%s: %s calls ${check}() first`, (file, name) => {
    expect(checksFirst(source(file), name, check), `${name} in ${file} must start with await ${check}()`).toBe(true);
  });

  it(`every route handler calls ${check}() first`, () => {
    for (const route of filesUnder(dir).filter((f) => /\/route\.ts$/.test(f))) {
      for (const [, name] of source(route).matchAll(/export async function (\w+)/g)) {
        expect(checksFirst(source(route), name, check), `${name} in ${route} must start with await ${check}()`).toBe(true);
      }
    }
  });

  it(`every page that reads data calls ${check}()`, () => {
    const pages = filesUnder(dir).filter((f) => /\/(page|layout)\.tsx$/.test(f));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const src = source(page);
      if (/getDb\(|@\/lib\/data\//.test(src)) expect(src, `${page} reads data without ${check}()`).toContain(`${check}()`);
    }
  });
});

describe("the dashboard and manager layouts check the role too (as a first line, not the only one)", () => {
  it.each(ROUTES)("$dir/layout.tsx", ({ dir, check }) => {
    expect(source(posix.join(dir, "layout.tsx"))).toContain(`await ${check}()`);
  });
});

describe("the open API (src/app/api/v1)", () => {
  const routes = filesUnder("src/app/api/v1").filter((f) => /\/route\.ts$/.test(f));

  it("has routes", () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it.each(routes)("%s: every handler starts with return withApiKey(", (route) => {
    const src = source(route);
    const handlers = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    expect(handlers.length).toBeGreaterThan(0);
    for (const name of handlers) {
      const fnBody = body(src, name);
      expect(fnBody && firstLine(fnBody).startsWith("return withApiKey(request, "), `${name} in ${route}`).toBe(true);
      // Writes need a read-and-write key.
      if (["POST", "PATCH", "PUT", "DELETE"].includes(name)) expect(firstLine(fnBody!)).toContain('"write"');
    }
  });

  it("never reads survey invites, responses, answers or drafts directly", () => {
    const files = [...filesUnder("src/app/api/v1"), "src/lib/api/v1.ts"].filter(code);
    for (const file of files) {
      const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(source(file));
      const tables = (m?.[1] ?? "").split(",").map((s) => s.trim());
      expect(tables.filter((t) => ["invite", "response", "answer", "draftAnswer", "selfRating", "raterSuggestion"].includes(t)), file).toEqual([]);
    }
  });
});
