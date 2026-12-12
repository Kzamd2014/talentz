import type { Metadata } from "next";
import Image from "next/image";
import { CenteredCard } from "@/components/centered-card";
import practitionerDesk from "@/assets/photos/practitioner-desk.webp";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Talentz" };

export default function SignInPage() {
  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_minmax(0,40%)]">
      <CenteredCard
        title="Sign in to Talentz"
        description="Enter your email and we'll send you a link to sign in. No password needed."
      >
        <SignInForm />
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
