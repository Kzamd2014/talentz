import type { Metadata } from "next";
import Link from "next/link";
import { CenteredCard } from "@/components/centered-card";
import { CompanySignInForm } from "./company-sign-in-form";

export const metadata: Metadata = { title: "Company sign-in · Talentz" };

export default function CompanySignInPage() {
  return (
    <CenteredCard title="Company sign-in" description="Sign in with the account you use at work.">
      <CompanySignInForm />
      <p className="text-sm">
        <Link href="/sign-in" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Sign in another way
        </Link>
      </p>
    </CenteredCard>
  );
}
