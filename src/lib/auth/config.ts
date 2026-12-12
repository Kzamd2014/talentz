import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { getDb, schema } from "@/db";
import { sendEmail, signInEmail } from "@/lib/email";
import { SIGN_IN_LINK_MINUTES } from "./constants";

function createAuth() {
  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.APP_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    // Sign-in links are limited to 5 requests a minute. Automated browser
    // tests turn this off with AUTH_RATE_LIMIT=off; never do that in production.
    ...(process.env.AUTH_RATE_LIMIT === "off" ? { rateLimit: { enabled: false } } : {}),
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          await sendEmail(signInEmail(email, url, SIGN_IN_LINK_MINUTES));
        },
      }),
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
