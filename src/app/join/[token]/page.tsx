import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { getDb } from "@/db";
import { lookUpColleagueInvite } from "@/lib/data/colleagues";
import { JoinButton } from "./join-button";

export const metadata: Metadata = {
  title: "Join your colleagues · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Where a colleague invite link leads. Opening it changes nothing; the button joins. */
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Join params={params} />
    </Suspense>
  );
}

const ASK_AGAIN = "Ask the colleague who invited you to send a new invite.";

async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const invite = await lookUpColleagueInvite(getDb(), token);

  if (invite.state === "invalid") {
    return <CenteredCard title="This invite link doesn't work" description={`Check that you copied the whole link from your email. ${ASK_AGAIN}`} />;
  }
  if (invite.state === "expired") {
    return <CenteredCard title="This invite has expired" description={ASK_AGAIN} />;
  }
  if (invite.state === "used") {
    return (
      <CenteredCard title="This invite has already been used" description="If it was yours, sign in with the email address it was sent to.">
        <Link href="/sign-in" className="text-sm underline underline-offset-4">
          Go to sign-in
        </Link>
      </CenteredCard>
    );
  }
  if (invite.state === "other-org") {
    return (
      <CenteredCard
        title="You already belong to another organization"
        description={`${invite.email} already uses Talentz with another organization, so it can't join ${invite.orgName} too. Each person can belong to one organization.`}
      />
    );
  }
  return (
    <CenteredCard
      title={`Join ${invite.orgName}`}
      description={
        invite.role === "manager"
          ? `You've been invited as a manager, to see ${invite.orgName}'s results for your own teams on Talentz. We'll then email a sign-in link to ${invite.email}.`
          : `You've been invited to share ${invite.orgName}'s assessments and reports on Talentz. We'll then email a sign-in link to ${invite.email}.`
      }
    >
      <JoinButton token={token} orgName={invite.orgName} />
    </CenteredCard>
  );
}
