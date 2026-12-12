/**
 * Helpers for server action tests. The actions run as plain functions with
 * Next.js, the session and the data layer replaced, so each test can check:
 * - sign-in: a signed-out caller is sent to /sign-in and nothing is read or changed;
 * - org scoping: the data layer gets the signed-in practitioner's organization,
 *   never one from the browser;
 * - the main path.
 *
 * Use in a test file (vi.mock calls are hoisted, so they import from here):
 *   vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
 *   vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
 *   vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
 *   vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
 */
import { vi } from "vitest";
import type { Practitioner } from "@/lib/auth/session";

/** Stands in for the database handle; data functions are mocked, so it is never queried. */
export const DB = { fake: "database" } as const;

export const PRACTITIONER: Practitioner = {
  userId: "user-a",
  email: "pat@org-a.test",
  orgId: "org-a",
  orgName: "Org A",
  role: "owner",
};

/** A uuid that belongs to no one, for ids sent from the browser. */
export const ID = "6f1c2a52-6a7e-4d2c-9c39-3b8c1e1f0a11";
export const OTHER_ID = "0b7c6e7a-1d3f-4f62-8d38-2a4b8a5f9e22";

/** What next/navigation's redirect does: it throws, and the action stops. */
export class Redirect extends Error {
  constructor(readonly url: string) {
    super(`redirect to ${url}`);
  }
}

export const navigationMock = {
  redirect: vi.fn((url: string) => {
    throw new Redirect(url);
  }),
  notFound: vi.fn(() => {
    throw new Redirect("not-found");
  }),
};

export const cacheMock = { revalidatePath: vi.fn() };

export const dbMock = { getDb: vi.fn(() => DB) };

export const sessionMock = {
  ONLY_OWNERS: "Only an owner of your organization can do this.",
  requirePractitioner: vi.fn<() => Promise<Practitioner>>(),
  getSignedInUser: vi.fn(),
};

export const headersMock = { headers: vi.fn(async () => new Headers({ "x-test": "1" })) };

/** Signed in as PRACTITIONER, in "org-a". */
export function signIn() {
  sessionMock.requirePractitioner.mockReset();
  sessionMock.requirePractitioner.mockResolvedValue(PRACTITIONER);
}

/** Signed out: requirePractitioner sends the caller to sign in, as the real one does. */
export function signOut() {
  sessionMock.requirePractitioner.mockReset();
  sessionMock.requirePractitioner.mockImplementation(async () => navigationMock.redirect("/sign-in"));
}

/** Expect a call to be stopped by a redirect to `url`. */
export async function expectRedirect(call: Promise<unknown>, url: string) {
  const error = await call.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof Redirect)) throw new Error(`expected a redirect to ${url}, got ${String(error)}`);
  if (error.url !== url) throw new Error(`expected a redirect to ${url}, got one to ${error.url}`);
}

/** Every mocked function in a mocked module, to check none was called. */
export function mockedFns(module: Record<string, unknown>) {
  return Object.values(module).filter((v): v is ReturnType<typeof vi.fn> => vi.isMockFunction(v));
}

export function form(fields: Record<string, string | File>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
