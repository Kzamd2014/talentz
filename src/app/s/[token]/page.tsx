import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { SurveyClosing } from "@/components/calendar/survey-closing";
import { getDb } from "@/db";
import { personalizeSections, raterView } from "@/lib/data/feedback";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { getDraftAnswers, getSurveySections, lookUpLink } from "@/lib/data/survey";
import { looksLikeCode } from "@/lib/invites/code";
import { clientIp } from "@/lib/turnstile";
import { TOO_MANY_TRIES } from "@/app/code/messages";
import { SurveyForm } from "./survey-form";
import { SurveyHeader } from "./survey-header";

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
  // Always render at request time: whether a link works depends on the current time.
  await connection();
  // An access code in the address (from a QR code) is rate-limited like one typed on /code.
  const code = looksLikeCode(token);
  const ip = code ? clientIp(await headers()) : undefined;
  if (code && (await codeEntryBlocked(getDb(), ip))) {
    return <CenteredCard title="Too many tries" description={TOO_MANY_TRIES} />;
  }
  const link = await lookUpLink(getDb(), token);
  if (code) await recordCodeTry(getDb(), ip, link.state === "invalid");

  // Messages for links that can't be used say nothing about the survey itself.
  if (link.state === "invalid" && code) {
    return (
      <CenteredCard
        title="This code doesn't work"
        description="Check the code on your card and type it again. If it still doesn't work, ask the person who gave you the card for a new one."
      >
        <a href="/code" className="font-medium underline underline-offset-4">
          Type your code
        </a>
      </CenteredCard>
    );
  }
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

  const db = getDb();
  const [rawSections, initial, feedback] = await Promise.all([
    getSurveySections(db, link.assessmentId),
    // Nothing is saved part way for an access code.
    link.viaCode ? {} : getDraftAnswers(db, link.inviteId),
    link.kind === "feedback_360" ? raterView(db, link.assessmentId) : null,
  ]);
  // 360 statements name the person: "{name} listens to concerns" becomes "Kim listens to concerns".
  const sections = feedback ? personalizeSections(rawSections, feedback.firstName) : rawSections;
  const hasProgress = Object.keys(initial).length > 0;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-12">
      <SurveyHeader
        orgName={link.orgName}
        assessmentName={link.assessmentName}
        privacy={link.privacy}
        aiOn={link.aiOn}
        feedbackFor={feedback?.firstName}
      >
        {link.closeAt ? <SurveyClosing closeAt={link.closeAt.toISOString()} /> : null}
        {hasProgress ? (
          <p className="rounded-lg border border-brass/40 bg-card px-4 py-2.5 text-sm" data-testid="welcome-back">
            Welcome back. Your earlier answers are filled in below.
          </p>
        ) : null}
      </SurveyHeader>
      <SurveyForm token={token} sections={sections} initial={initial} noSaving={link.viaCode} />
    </main>
  );
}
