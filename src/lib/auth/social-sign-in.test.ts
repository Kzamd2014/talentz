/**
 * "Sign in with Google" end to end through Better Auth, with Google's token
 * endpoint faked: an account is made only for a confirmed email, joins an
 * invited colleague's account by email, keeps no name or tokens from Google,
 * and refuses unconfirmed addresses. Database tests skip without DATABASE_URL
 * (always run in CI).
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { account, user } from "@/db/schema";

const hasDb = Boolean(process.env.DATABASE_URL);
const APP = "http://localhost:3000";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** Unsigned is fine: Better Auth reads the ID token it got straight from Google's token endpoint. */
const idToken = (claims: Record<string, unknown>) =>
  `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: "https://accounts.google.com", aud: "g-id", exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...claims })}.sig`;

describe.skipIf(!hasDb)("sign in with Google (database)", () => {
  let auth: Awaited<typeof import("./config")>["getAuth"] extends () => infer A ? A : never;
  let db: Awaited<typeof import("@/db")>["getDb"] extends () => infer D ? D : never;
  let claims: Record<string, unknown> = {};
  const emails: string[] = [];
  const realFetch = globalThis.fetch;

  beforeAll(async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "g-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "g-secret");
    vi.stubEnv("APP_URL", APP);
    vi.stubEnv("BETTER_AUTH_URL", APP);
    vi.stubEnv("BETTER_AUTH_SECRET", process.env.BETTER_AUTH_SECRET || "test-secret-for-social-sign-in-tests-0123456789");
    vi.stubEnv("AUTH_RATE_LIMIT", "off");
    (globalThis as { talentzAuth?: unknown }).talentzAuth = undefined;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(TOKEN_URL)) {
        return Response.json({ access_token: "at", refresh_token: "rt", token_type: "Bearer", expires_in: 3600, id_token: idToken(claims) });
      }
      return realFetch(input, init);
    });
    auth = (await import("./config")).getAuth();
    db = (await import("@/db")).getDb();
  });

  afterAll(async () => {
    for (const email of emails) await db.delete(user).where(eq(user.email, email));
    (globalThis as { talentzAuth?: unknown }).talentzAuth = undefined;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** Start at the sign-in button, then come back from Google with the given claims. */
  async function signIn(next: Record<string, unknown>) {
    claims = next;
    const start = await auth.api.signInSocial({
      body: { provider: "google", callbackURL: "/dashboard", newUserCallbackURL: "/welcome", errorCallbackURL: "/sign-in", disableRedirect: true },
      asResponse: true,
    });
    const { url } = (await start.json()) as { url: string };
    const state = new URL(url).searchParams.get("state")!;
    const cookie = start.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const back = await auth.handler(
      new Request(`${APP}/api/auth/callback/google?code=code-1&state=${encodeURIComponent(state)}`, { headers: { cookie } }),
    );
    return { status: back.status, location: back.headers.get("location") ?? "" };
  }

  const unique = (name: string) => {
    const email = `${name}-${crypto.randomUUID().slice(0, 8)}@social.test`;
    emails.push(email);
    return email;
  };

  it("makes an account for a confirmed email, keeping no name, photo or tokens from Google", async () => {
    const email = unique("new");
    const result = await signIn({ sub: `g-${email}`, email, email_verified: true, name: "Sam Lee", picture: "https://x.test/p.png" });
    expect(result.status).toBe(302);
    expect(result.location).toContain("/welcome");
    const [row] = await db.select().from(user).where(eq(user.email, email));
    expect(row).toMatchObject({ name: "", image: null, emailVerified: true });
    const [linked] = await db.select().from(account).where(eq(account.userId, row.id));
    expect(linked).toMatchObject({ providerId: "google", accessToken: null, refreshToken: null, idToken: null });
  });

  it("refuses an email Google hasn't confirmed, and makes no account", async () => {
    const email = unique("unconfirmed");
    const result = await signIn({ sub: `g-${email}`, email, email_verified: false, name: "X" });
    expect(result.location).toMatch(/\/sign-in\?error=/);
    expect(await db.select().from(user).where(eq(user.email, email))).toHaveLength(0);
  });

  it("signs an invited colleague into the account their invite made", async () => {
    const email = unique("invited");
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email });
    const result = await signIn({ sub: `g-${email}`, email, email_verified: true, name: "Someone Else" });
    expect(result.location).toContain("/dashboard");
    const rows = await db.select().from(user).where(eq(user.email, email));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, name: "", emailVerified: true });
  });

  it("won't join an existing account when Google hasn't confirmed the email", async () => {
    const email = unique("existing");
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "Pat", email, emailVerified: true });
    const result = await signIn({ sub: `g-${email}`, email, email_verified: false });
    expect(result.location).toMatch(/\/sign-in\?error=account_not_linked/);
    expect(await db.select().from(account).where(eq(account.userId, id))).toHaveLength(0);
  });
});
