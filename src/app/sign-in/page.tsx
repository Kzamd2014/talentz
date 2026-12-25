import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import practitionerDesk from "@/assets/photos/practitioner-desk.webp";
import { enabledSocialProviders, socialSignInErrorMessage } from "@/lib/auth/social";
import { getDb } from "@/db";
import { anyCompanySignIn } from "@/lib/data/company-sign-in";
import { companySignInMessage } from "@/lib/sso/messages";
import { turnstileSiteKey } from "@/lib/turnstile";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Talentz" };

type SearchParams = PageProps<"/sign-in">["searchParams"];

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_minmax(0,40%)]">
      <CenteredCard title="Sign in to Talentz" description="No password needed.">
        <Suspense fallback={<div className="h-40" aria-busy="true" />}>
          <SignInOptions searchParams={searchParams} />
        </Suspense>
      </CenteredCard>
      {/* Decorative: the page makes sense without it, and it's hidden on small screens. */}
      <div className="relative hidden lg:block">
        <Image
          src={practitionerDesk}
          alt=""
          priority
          placeholder="blur"
          sizes="40vw"
          className="absolute inset-0 size-full object-cover"
        />
      </div>
    </div>
  );
}

/** Email links must keep working even if this can't be looked up. */
async function companyOffered() {
  try {
    return await anyCompanySignIn(getDb());
  } catch (error) {
    console.error("Could not look up company sign-in", error instanceof Error ? error.name : "");
    return false;
  }
}

/** Read at request time, so sign-in keys can be added without a new build. */
async function SignInOptions({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const raw = (await searchParams).error;
  const error = typeof raw === "string" ? raw : undefined;
  return (
    <SignInForm
      providers={enabledSocialProviders()}
      providerError={companySignInMessage(error) ?? socialSignInErrorMessage(error)}
      turnstileSiteKey={turnstileSiteKey()}
      company={await companyOffered()}
    />
  );
}
