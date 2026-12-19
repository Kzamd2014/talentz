/**
 * Optional "Sign in with Google" and "Sign in with Microsoft".
 *
 * Each button appears only when its keys are set, so an install with no
 * accounts anywhere still works with email links alone. The provider must
 * confirm the email address is the person's own: an unconfirmed address is
 * refused (see config.ts), because Talentz finds people by email.
 */

export const SOCIAL_PROVIDERS = ["google", "microsoft"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

export const SOCIAL_PROVIDER_LABELS: Record<SocialProvider, string> = {
  google: "Google",
  microsoft: "Microsoft",
};

type Env = Record<string, string | undefined>;

const value = (env: Env, name: string) => {
  const raw = (env[name] ?? "").trim().replace(/^["']|["']$/g, "");
  return raw || undefined;
};

/** The providers whose client id and secret are both set. */
export function enabledSocialProviders(env: Env = process.env): SocialProvider[] {
  return SOCIAL_PROVIDERS.filter((provider) => {
    const prefix = provider.toUpperCase();
    return value(env, `${prefix}_CLIENT_ID`) && value(env, `${prefix}_CLIENT_SECRET`);
  });
}

export const isSocialProvider = (provider: unknown): provider is SocialProvider =>
  typeof provider === "string" && (SOCIAL_PROVIDERS as readonly string[]).includes(provider);

/**
 * Microsoft confirms a work or school email with the optional claims
 * `verified_primary_email` (Better Auth checks it) or `email` plus `xms_edov`
 * (the tenant has verified the email's domain). Microsoft's own guidance:
 * https://learn.microsoft.com/en-us/entra/identity-platform/migrate-off-email-claim-authorization
 */
export function microsoftEmailVerified(profile: Record<string, unknown>): boolean {
  const flag = profile.xms_edov;
  return typeof profile.email === "string" && profile.email.length > 0 && (flag === true || flag === "true" || flag === "1" || flag === 1);
}

/** Better Auth's `socialProviders` option, built from the environment. */
export function socialProvidersConfig(env: Env = process.env) {
  const enabled = enabledSocialProviders(env);
  return {
    ...(enabled.includes("google")
      ? {
          google: {
            clientId: value(env, "GOOGLE_CLIENT_ID")!,
            clientSecret: value(env, "GOOGLE_CLIENT_SECRET")!,
            // Lets people with a personal and a work Google account pick one.
            prompt: "select_account" as const,
            // Talentz doesn't show profile photos, so it doesn't keep them.
            // Nor the provider's name: anyone can set that, and Talentz matches
            // some work to people by name, so names are only set inside the app.
            mapProfileToUser: () => ({ name: "", image: undefined }),
          },
        }
      : {}),
    ...(enabled.includes("microsoft")
      ? {
          microsoft: {
            clientId: value(env, "MICROSOFT_CLIENT_ID")!,
            clientSecret: value(env, "MICROSOFT_CLIENT_SECRET")!,
            // "organizations" allows any work or school account; set your
            // organization's tenant id to allow only your own people. Personal
            // accounts don't confirm their email to apps, so they're left out.
            tenantId: value(env, "MICROSOFT_TENANT_ID") ?? "organizations",
            prompt: "select_account" as const,
            // Sign-in only: no mailbox or profile access beyond name and email.
            disableDefaultScope: true,
            scope: ["openid", "profile", "email"],
            disableProfilePhoto: true,
            mapProfileToUser: (profile: Record<string, unknown>) => ({
              name: "",
              image: undefined,
              ...(microsoftEmailVerified(profile) ? { emailVerified: true } : {}),
            }),
          },
        }
      : {}),
  };
}

/**
 * What to tell someone sent back to the sign-in page after a Google or
 * Microsoft sign-in didn't work. Unknown codes get a general message, so
 * nothing the provider sends is ever shown as is.
 */
export function socialSignInErrorMessage(code: string | undefined): string | undefined {
  if (!code) return undefined;
  switch (code) {
    case "access_denied":
      return "Sign-in was cancelled. Try again, or use your email instead.";
    case "account_not_linked":
    case "email_not_verified":
    case "unable_to_create_user":
    case "unable_to_get_user_info":
    case "email_not_found":
      return "That account didn't confirm your email address to Talentz, so we couldn't sign you in with it. Use your email below and we'll send you a link instead.";
    default:
      return "Something went wrong signing you in. Please try again, or use your email instead.";
  }
}
