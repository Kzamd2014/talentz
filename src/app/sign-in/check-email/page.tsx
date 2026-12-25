import type { Metadata } from "next";
import Link from "next/link";
import { CenteredCard } from "@/components/centered-card";
import { SIGN_IN_LINK_MINUTES } from "@/lib/auth/constants";

export const metadata: Metadata = { title: "Check your email · Talentz" };

export default function CheckEmailPage() {
  return (
    <CenteredCard
      title="Check your email"
      description={`We sent you an email that says how to sign in. If it has a sign-in link, the link works once and expires in ${SIGN_IN_LINK_MINUTES} minutes.`}
    >
      <p className="text-sm text-muted-foreground">
        Didn&apos;t get it? Check your spam folder, or{" "}
        <Link href="/sign-in" className="underline underline-offset-4">
          send a new email
        </Link>
        .
      </p>
    </CenteredCard>
  );
}
