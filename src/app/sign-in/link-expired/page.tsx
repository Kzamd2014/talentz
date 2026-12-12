import type { Metadata } from "next";
import Link from "next/link";
import { CenteredCard } from "@/components/centered-card";
import { Button } from "@/components/ui/button";
import { SIGN_IN_LINK_MINUTES } from "@/lib/auth/constants";

export const metadata: Metadata = { title: "Sign-in link not valid · Talentz" };

export default function LinkExpiredPage() {
  return (
    <CenteredCard
      title="This sign-in link no longer works"
      description={`Sign-in links work only once and expire after ${SIGN_IN_LINK_MINUTES} minutes. This one has expired or has already been used.`}
    >
      <Button asChild className="w-full">
        <Link href="/sign-in">Get a new sign-in link</Link>
      </Button>
    </CenteredCard>
  );
}
