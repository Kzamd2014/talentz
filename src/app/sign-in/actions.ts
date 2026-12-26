"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/config";
import { enabledSocialProviders, isSocialProvider } from "@/lib/auth/social";
import { clientIp, verifyTurnstile } from "@/lib/turnstile";

/** `error` is about the email field; `formError` is about the whole form (the bot check). */
export type SignInState = { error?: string; formError?: string; email?: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Email a sign-in link. New emails become new practitioner accounts. */
export async function requestSignInLink(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  // Length first: the pattern takes very long on a huge value, and anyone can send one.
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { error: "Enter a valid email address.", email: email.slice(0, 254) };
  }

  const requestHeaders = await headers();
  // Optional bot check (Cloudflare Turnstile), on when its keys are set.
  const token = formData.get("cf-turnstile-response");
  if (!(await verifyTurnstile(typeof token === "string" ? token : null, clientIp(requestHeaders)))) {
    return {
      formError: "We couldn't check that you're a person just now. Please try again in a moment, and complete the check if one appears.",
      email,
    };
  }

  try {
    await getAuth().api.signInMagicLink({
      body: {
        email,
        callbackURL: "/dashboard",
        newUserCallbackURL: "/welcome",
        errorCallbackURL: "/sign-in/link-expired",
      },
      headers: requestHeaders,
    });
  } catch (error) {
    console.error("Could not send sign-in link", error);
    return {
      error:
        "We couldn't send the email just now. Please try again in a minute.",
      email,
    };
  }

  redirect("/sign-in/check-email");
}

/**
 * Start "Sign in with Google" or "Sign in with Microsoft". The provider sends
 * the person back to Talentz, which signs them in (or makes their account the
 * first time, then asks them to name their organization).
 */
export async function signInWithProvider(provider: string): Promise<SignInState> {
  if (!isSocialProvider(provider) || !enabledSocialProviders().includes(provider)) {
    return { error: "That sign-in option isn't available. Use your email instead." };
  }
  let url: string | undefined;
  try {
    const result = await getAuth().api.signInSocial({
      body: {
        provider,
        callbackURL: "/dashboard",
        newUserCallbackURL: "/welcome",
        errorCallbackURL: "/sign-in",
        disableRedirect: true,
      },
      headers: await headers(),
    });
    url = result?.url;
  } catch (error) {
    console.error("Could not start sign-in with", provider, error);
  }
  if (!url) {
    return { error: "We couldn't reach the sign-in service just now. Please try again, or use your email." };
  }
  redirect(url);
}

export async function signOut() {
  const requestHeaders = await headers();
  await getAuth().api.signOut({ headers: requestHeaders });
  redirect("/sign-in");
}
