import type { Metadata } from "next";
import { CenteredCard } from "@/components/centered-card";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Talentz" };

export default function SignInPage() {
  return (
    <CenteredCard
      title="Sign in to Talentz"
      description="Enter your email and we'll send you a link to sign in. No password needed."
    >
      <SignInForm />
    </CenteredCard>
  );
}
