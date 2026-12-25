import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous, magicLink } from "better-auth/plugins";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { getDb, schema } from "@/db";
import { appUrl } from "@/lib/app-url";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo";
import { recordSignIn } from "@/lib/data/activity";
import { mustUseCompanySignIn } from "@/lib/data/company-required";
import { sendEmail, signInEmail, companySignInEmail } from "@/lib/email";
import { SIGN_IN_LINK_MINUTES } from "./constants";
import { socialProvidersConfig } from "./social";

/**
 * Refuse to create an account from Google or Microsoft unless the provider
 * confirmed the email address. Talentz finds people by email (invites,
 * managers, 360 raters), so an unconfirmed address must never become an account.
 */
export async function refuseUnconfirmedSocialSignUp(
  user: { emailVerified?: boolean | null },
  context: { path?: string } | null,
): Promise<boolean | void> {
  if (isProviderCallback(context) && !user.emailVerified) return false;
}

const isProviderCallback = (context: { path?: string } | null) => /(^|\/)callback\//.test(context?.path ?? "");

/**
 * Talentz only signs people in with Google or Microsoft; it never calls them
 * afterwards. So it keeps none of the tokens they return (the ID token holds
 * the person's name and directory ids), only which account signed in.
 */
export async function dropProviderTokens(account: Record<string, unknown>) {
  const tokenFields = ["accessToken", "refreshToken", "idToken"];
  if (!tokenFields.some((field) => account[field] != null)) return;
  return { data: { accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null } };
}

/**
 * Start a session for someone who came in through their organization's own
 * sign-in service. Server only: it has no web address, and trusts its caller
 * (the return route in src/app/sign-in/company) to have settled who they are.
 */
const companySession = () => ({
  id: "company-session",
  endpoints: {
    createCompanySession: createAuthEndpoint.serverOnly({ method: "POST", requireHeaders: true, metadata: { $Infer: { body: {} as { userId: string; orgId: string } } } }, async (ctx) => {
      const { userId, orgId } = ctx.body;
      const found = userId && orgId ? await ctx.context.internalAdapter.findUserById(userId) : null;
      if (!found) return ctx.json({ ok: false });
      const session = await ctx.context.internalAdapter.createSession(found.id, false, { companyOrgId: orgId });
      await setSessionCookie(ctx, { session, user: found });
      return ctx.json({ ok: true });
    }),
  },
});

function createAuth() {
  return betterAuth({
    baseURL: appUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    // People can't change their own name or email through the auth API: a
    // manager could otherwise rename themself to match a change plan's owners
    // (team-changes.ts). The app changes names itself, with its own checks.
    // Linking a second Google or Microsoft account by hand is off too: sign-in
    // links an account only when the provider confirms the same email.
    // Sign-in starts only from the sign-in page's server actions, which run
    // the optional bot check, so the web endpoints for starting one are off.
    disabledPaths: [
      "/sign-in/anonymous",
      "/sign-in/magic-link",
      "/sign-in/social",
      "/update-user",
      "/change-email",
      "/link-social",
    ],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    // Optional "Sign in with Google / Microsoft", on only when keys are set.
    socialProviders: socialProvidersConfig(),
    account: {
      // Tokens aren't kept at all (dropProviderTokens); this covers any that
      // a future change keeps by mistake.
      encryptOAuthTokens: true,
      accountLinking: {
        // A Google or Microsoft sign-in joins an existing account only when
        // the provider confirms the email (no provider is trusted blindly).
        // Accounts made by a colleague invite haven't confirmed their email
        // yet and hold no password, so the provider's confirmation is enough.
        requireLocalEmailVerified: false,
      },
    },
    session: {
      additionalFields: { companyOrgId: { type: "string", required: false, input: false } },
    },
    databaseHooks: {
      user: { create: { before: refuseUnconfirmedSocialSignUp } },
      session: { create: { after: (session, context) => recordSignIn(getDb(), session, context?.path) } },
      account: { create: { before: dropProviderTokens }, update: { before: dropProviderTokens } },
    },
    // Sign-in links are limited to 5 requests a minute. Automated browser
    // tests turn this off with AUTH_RATE_LIMIT=off; never do that in production.
    // Limits are stored in the database so they also work on serverless hosts.
    rateLimit: process.env.AUTH_RATE_LIMIT === "off" ? { enabled: false } : { storage: "database" },
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          // A link wouldn't get them in (session.ts), so say what will. Only the
          // inbox learns this: the sign-in page answers the same for everyone.
          if (await mustUseCompanySignIn(getDb(), email)) await sendEmail(companySignInEmail(email, `${appUrl()}/sign-in/company`));
          else await sendEmail(signInEmail(email, url, SIGN_IN_LINK_MINUTES));
        },
      }),
      // "Try the demo" on the demo site signs visitors in without an email.
      // Only the server calls it (src/app/demo/actions.ts, demo mode only);
      // the web endpoint is switched off below.
      anonymous({ emailDomainName: DEMO_EMAIL_DOMAIN }),
      companySession(),
      // Lets server actions set and clear the session cookie. Keep last.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { talentzAuth?: Auth };

/** Better Auth, created on first use so builds don't need a database or secret. */
export function getAuth(): Auth {
  globalForAuth.talentzAuth ??= createAuth();
  return globalForAuth.talentzAuth;
}
