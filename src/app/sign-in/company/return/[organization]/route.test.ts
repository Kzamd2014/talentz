// @vitest-environment node
/**
 * Coming back from an organization's sign-in service, through the real route,
 * Better Auth and database, with a stand-in service on this machine. Skipped
 * without DATABASE_URL (always run in CI).
 */
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { companyConnection, organization, organizationDomain, session, user } from "@/db/schema";
import { activityLog } from "@/lib/data/activity";
import { encryptSecret } from "@/lib/ai/crypto";
import { form } from "@/test/actions";
import { CLIENT, type FakeService, fakeService } from "@/test/fake-service";

const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email", async (original) => ({ ...(await original<typeof import("@/lib/email")>()), sendEmail }));
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
const nextHeaders = vi.hoisted(() => () => ({
  headers: async () => new Headers({ cookie: [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "), host: "localhost:3000" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (a: string | { name: string; value: string; maxAge?: number }, value?: string, options?: { maxAge?: number }) => {
      const c = typeof a === "string" ? { name: a, value: value!, maxAge: options?.maxAge } : a;
      if (c.maxAge === 0 || !c.value) jar.delete(c.name);
      else jar.set(c.name, c.value);
    },
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/headers", nextHeaders);
vi.mock("next/headers.js", nextHeaders);

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("returning from company sign-in (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const domain = `r-${run}.example`;
  let fake: FakeService;
  let orgId = "";
  let ownerId = "";
  let patId = "";
  let route: typeof import("./route");
  let start: typeof import("../../actions").startCompanySignIn;
  let trial: typeof import("@/app/dashboard/settings/sign-in/service-actions").startTrialAction;
  let signedIn: typeof import("@/lib/auth/session").getSignedInUser;

  beforeAll(async () => {
    for (const [name, value] of Object.entries({
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || "test-secret-for-company-sign-in-0123456789",
      AUTH_RATE_LIMIT: "off",
      COMPANY_SIGN_IN_ALLOW_PRIVATE: "on",
      DEMO_MODE: "",
    })) vi.stubEnv(name, value);
    fake = await fakeService();
    route = await import("./route");
    start = (await import("../../actions")).startCompanySignIn;
    trial = (await import("@/app/dashboard/settings/sign-in/service-actions")).startTrialAction;
    signedIn = (await import("@/lib/auth/session")).getSignedInUser;
    [{ id: orgId }] = await db.insert(organization).values({ name: `Return ${run}` }).returning();
    ownerId = crypto.randomUUID();
    patId = crypto.randomUUID();
    await db.insert(user).values([
      { id: ownerId, name: "", email: `ana@${domain}`, organizationId: orgId, organizationRole: "owner" },
      { id: patId, name: "", email: `pat@${domain}`, organizationId: orgId, organizationRole: "practitioner" },
    ]);
    await db.insert(organizationDomain).values({ orgId, domain, proof: "x", verifiedAt: new Date() });
    await db.insert(companyConnection).values({ orgId, issuer: fake.url, clientId: CLIENT.id, clientSecretEncrypted: encryptSecret(CLIENT.secret), testedAt: new Date(), enabled: true });
  });
  beforeEach(() => {
    jar.clear();
    fake.broken = {};
    fake.says = { sub: "pat-1", email: `pat@${domain}` };
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(user).where(like(user.email, `%@${domain}`));
    await db.delete(organization).where(eq(organization.id, orgId));
    await fake.close();
    await client.end();
    vi.unstubAllEnvs();
  });

  /** Run something that ends in a redirect, and give its address. */
  const redirected = async (call: Promise<unknown>) => {
    const error = (await call.then(() => null, (e) => e)) as { url?: string } | null;
    if (!error?.url) throw error ?? new Error("no redirect");
    return error.url;
  };
  const leave = async (email = `pat@${domain}`) => fake.approve(await redirected(start({}, form({ email }))));
  const arrive = (url: string, organizationId = orgId) => redirected(route.GET(new Request(url), { params: Promise.resolve({ organization: organizationId }) }) as Promise<unknown>);

  it("signs a colleague in for a day, and only while they are in that organization", async () => {
    const back = await leave();
    expect(jar.get("talentz.company")).toBeTruthy();
    expect(await arrive(back)).toBe("/dashboard");
    expect(jar.has("talentz.company")).toBe(false);
    expect(await signedIn()).toMatchObject({ id: patId, orgId, role: "practitioner" });
    const [row] = await db.select().from(session).where(eq(session.userId, patId));
    expect(row.companyOrgId).toBe(orgId);

    // The day is counted from when it began, even though Better Auth would go on longer.
    await db.update(session).set({ createdAt: new Date(Date.now() - 25 * 3_600_000), expiresAt: new Date(Date.now() + 6 * 86_400_000) }).where(eq(session.id, row.id));
    expect(await signedIn()).toBeNull();
    expect(await db.select().from(session).where(eq(session.id, row.id))).toEqual([]);
    expect(await arrive(await leave())).toBe("/dashboard");
    expect(await signedIn()).not.toBeNull();
    await db.update(user).set({ organizationId: null }).where(eq(user.id, patId));
    expect(await signedIn()).toBeNull();
    await db.update(user).set({ organizationId: orgId }).where(eq(user.id, patId));
  });

  it("does nothing for a browser that didn't start it, a return used twice, or another organization's address", async () => {
    const expired = "/sign-in?error=company_expired";
    const back = await leave();
    const cookie = jar.get("talentz.company")!;
    // Someone else's browser, given this return link.
    jar.clear();
    expect(await arrive(back)).toBe(expired);
    // The right cookie at another organization's return address.
    jar.set("talentz.company", cookie);
    expect(await arrive(back, crypto.randomUUID())).toBe(expired);
    // The right cookie with another state, or with only an error.
    jar.set("talentz.company", cookie);
    const other = new URL(back);
    other.searchParams.set("state", "made-up");
    expect(await arrive(other.href)).toBe(expired);
    jar.set("talentz.company", cookie);
    expect(await arrive(`${back.split("?")[0]}?error=access_denied`)).toBe(expired);
    expect(await signedIn()).toBeNull();

    jar.set("talentz.company", cookie);
    expect(await arrive(back)).toBe("/dashboard");
    jar.clear();
    jar.set("talentz.company", cookie);
    expect(await arrive(back)).toBe("/sign-in?error=company_service");
    expect(await signedIn()).toBeNull();
  });

  it("explains a refusal without repeating what the service said, in the page or the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const back = new URL(await leave());
    back.search = new URLSearchParams({ error: "access_denied", error_description: "secret details", state: back.searchParams.get("state")! }).toString();
    expect(await arrive(back.href)).toBe("/sign-in?error=company_declined");
    fake.broken = { tokenStatus: 400 };
    expect(await arrive(await leave())).toBe("/sign-in?error=company_service");
    fake.broken = {};
    fake.says = { sub: "x", email: "x@elsewhere.example" };
    expect(await arrive(await leave())).toBe("/sign-in?error=company_other-domain");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret details");
    log.mockRestore();
    expect(await signedIn()).toBeNull();
  });

  it("lets only the owner who began a trial finish it, and signs nobody in", async () => {
    // Sign the owner in through the service first.
    fake.says = { sub: "ana-1", email: `ana@${domain}` };
    expect(await arrive(await leave(`ana@${domain}`))).toBe("/dashboard");
    await db.update(companyConnection).set({ testedAt: null }).where(eq(companyConnection.orgId, orgId));
    fake.says = { sub: "pat-1", email: `pat@${domain}` };
    const back = fake.approve(await redirected(trial()));
    const ownersJar = new Map(jar);
    // The same return in a browser that isn't signed in as that owner.
    const cookie = jar.get("talentz.company")!;
    jar.clear();
    jar.set("talentz.company", cookie);
    expect(await arrive(back)).toBe("/dashboard/settings/sign-in?trial=company_expired");
    const tested = async () => (await db.select().from(companyConnection).where(eq(companyConnection.orgId, orgId)))[0].testedAt;
    expect(await tested()).toBeNull();
    jar.clear();
    for (const [k, v] of ownersJar) jar.set(k, v);
    expect(await arrive(back)).toBe("/dashboard/settings/sign-in?trial=ok");
    expect(await tested()).toBeInstanceOf(Date);
    // Still the owner, not the person the service named.
    expect(await signedIn()).toMatchObject({ id: ownerId });
  });

  it("when required, lets a colleague in only through the service, and owners by email link too", async () => {
    const { getAuth } = await import("@/lib/auth/config");
    const byLink = async (email: string) => {
      sendEmail.mockClear();
      await getAuth().api.signInMagicLink({ body: { email, callbackURL: "/dashboard" }, headers: new Headers() });
      const { text } = sendEmail.mock.calls[0][0] as { text: string };
      const link = text.match(/http\S+/)![0];
      return { text, link };
    };
    const follow = async (link: string) => {
      jar.clear();
      const reply = await getAuth().handler(new Request(link));
      for (const c of reply.headers.getSetCookie()) {
        const [name, value] = c.split(";")[0].split(/=(.*)/);
        if (value) jar.set(name, decodeURIComponent(value));
      }
    };
    // Links asked for before it was required.
    const early = await byLink(`pat@${domain}`);
    const second = await byLink(`pat@${domain}`);
    await follow(early.link);
    expect(await signedIn()).toMatchObject({ id: patId });

    await db.update(companyConnection).set({ enabled: true, required: true, testedAt: new Date() }).where(eq(companyConnection.orgId, orgId));
    // Already signed in by link: out at once. A link still waiting in the inbox: no way in either.
    expect(await signedIn()).toBeNull();
    await follow(second.link);
    expect(await signedIn()).toBeNull();
    const now = await byLink(`pat@${domain}`);
    expect(now.link).toBe("http://localhost:3000/sign-in/company");
    expect(now.text).not.toMatch(/token/);
    const owner = await byLink(`ana@${domain}`);
    await follow(owner.link);
    expect(await signedIn()).toMatchObject({ id: ownerId });
    jar.clear();
    expect(await arrive(await leave())).toBe("/dashboard");
    expect(await signedIn()).toMatchObject({ id: patId });
    // Noted in the owners' log, without the link that got nobody in.
    const { entries } = await activityLog(db, orgId, { from: null, to: null });
    const signIns = entries.filter((e) => e.action === "signed_in").map((e) => `${e.who.split("@")[0]}: ${e.subject}`);
    expect(signIns.slice(0, 3)).toEqual(["pat: company sign-in", "ana: an email link", "pat: an email link"]);
    await db.update(companyConnection).set({ required: false }).where(eq(companyConnection.orgId, orgId));
  });

  it("sends nobody anywhere for an address no organization looks after", async () => {
    expect(await start({}, form({ email: "x@elsewhere.example" }))).toMatchObject({ error: expect.stringMatching(/isn't set up/) });
    expect(await start({}, form({ email: "not an address" }))).toMatchObject({ error: "Enter a valid email address." });
    expect(jar.size).toBe(0);
  });

  it("has no web address for starting such a session", async () => {
    const { getAuth } = await import("@/lib/auth/config");
    for (const path of ["create-company-session", "company-session", "createCompanySession", "company-session/create"]) {
      const reply = await getAuth().handler(
        new Request(`http://localhost:3000/api/auth/${path}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ userId: ownerId, orgId }) }),
      );
      expect(reply.status, path).toBe(404);
    }
  });
});
