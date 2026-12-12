import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { getSignedInUser } from "@/lib/auth/session";
import { WelcomeForm } from "./welcome-form";

export const metadata: Metadata = { title: "Welcome · Talentz" };

export default function WelcomePage() {
  return (
    <CenteredCard
      title="Welcome to Talentz"
      description="What's the name of your organization? It appears on your reports."
    >
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <WelcomeGate />
      </Suspense>
    </CenteredCard>
  );
}

/** Only signed-in practitioners without an organization see the form. */
async function WelcomeGate() {
  const signedIn = await getSignedInUser();
  if (!signedIn) redirect("/sign-in");
  if (signedIn.orgId) redirect("/dashboard");
  return <WelcomeForm />;
}
