import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous, magicLink } from "better-auth/plugins";
import { getDb, schema } from "@/db";
import { appUrl } from "@/lib/app-url";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo";
import { sendEmail, signInEmail } from "@/lib/email";
import { SIGN_IN_LINK_MINUTES } from "./constants";

function createAuth() {
  return betterAuth({
    baseURL: appUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    // People can't change their own name or email through the auth API: a
    // manager could otherwise rename themself to match a change plan's owners
    // (team-changes.ts). The app changes names itself, with its own checks.
    disabledPaths: ["/sign-in/anonymous", "/update-user", "/change-email"],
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
    // Sign-in links are limited to 5 requests a minute. Automated browser
    // tests turn this off with AUTH_RATE_LIMIT=off; never do that in production.
    // Limits are stored in the database so they also work on serverless hosts.
    rateLimit: process.env.AUTH_RATE_LIMIT === "off" ? { enabled: false } : { storage: "database" },
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          await sendEmail(signInEmail(email, url, SIGN_IN_LINK_MINUTES));
        },
      }),
      // "Try the demo" on the demo site signs visitors in without an email.
      // Only the server calls it (src/app/demo/actions.ts, demo mode only);
      // the web endpoint is switched off below.
      anonymous({ emailDomainName: DEMO_EMAIL_DOMAIN }),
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
