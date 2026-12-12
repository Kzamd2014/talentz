import type { Metadata } from "next";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { getDb } from "@/db";
import { lookUpLink } from "@/lib/data/survey";

export const metadata: Metadata = {
  title: "Your views · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The page a respondent reaches from their private link. No sign-in. */
export default function SurveyPage({ params }: PageProps<"/s/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Survey params={params} />
    </Suspense>
  );
}

async function Survey({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await lookUpLink(getDb(), token);

  // Messages for links that can't be used say nothing about the survey itself.
  if (link.state === "invalid") {
    return (
      <CenteredCard
        title="This link doesn't work"
        description="Check that you copied the whole link from your email. If it still doesn't work, ask the person who sent it for a new one."
      />
    );
  }
  if (link.state === "closed") {
    return <CenteredCard title="This survey is closed" description="It's no longer taking answers. Thank you for your interest." />;
  }
  if (link.state === "used") {
    return <CenteredCard title="You've already answered" description="Thank you. Your answers have been saved, and there's nothing more to do." />;
  }

  return (
    <CenteredCard title={link.assessmentName} description={`${link.orgName} would like your views.`}>
      <p className="text-sm">
        Your answers are combined with everyone else&apos;s. Results are only shown when at least 5 people have
        answered, and nobody can see which answers are yours.
      </p>
      <p className="text-sm text-muted-foreground" data-testid="survey-coming">
        The questions will appear here.
      </p>
    </CenteredCard>
  );
}
