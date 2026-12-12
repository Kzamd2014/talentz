"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/config";

export type SignInState = { error?: string; email?: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Email a sign-in link. New emails become new practitioner accounts. */
export async function requestSignInLink(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return { error: "Enter a valid email address.", email };
  }

  const requestHeaders = await headers();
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

export async function signOut() {
  const requestHeaders = await headers();
  await getAuth().api.signOut({ headers: requestHeaders });
  redirect("/sign-in");
}
