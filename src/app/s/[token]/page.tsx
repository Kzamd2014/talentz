import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { PageLanguage } from "@/components/page-language";
import { TranslationNote } from "@/components/translation-note";
import { getDb } from "@/db";
import { personalizeSections, raterView } from "@/lib/data/feedback";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { offeredVersions } from "@/lib/data/translations";
import { getDraftAnswers, getSurveySections, lookUpLink } from "@/lib/data/survey";
import { looksLikeCode } from "@/lib/invites/code";
import { clientIp } from "@/lib/turnstile";
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, LANGUAGES, matchLanguage } from "@/lib/i18n/languages";
import { RESPONDENT_WORDS, type RespondentWords, wordsFor } from "@/lib/i18n/respondent";
import { SurveyView } from "./survey-view";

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

/**
 * A message in place of the survey. It says nothing about the survey, not
 * even its language, so it follows the browser's language instead.
 */
async function Message({ title, text, codeLink = false }: { title: keyof RespondentWords; text: keyof RespondentWords; codeLink?: boolean }) {
  const language = matchLanguage((await headers()).get("accept-language"), LANGUAGE_CODES) ?? DEFAULT_LANGUAGE;
  const words = RESPONDENT_WORDS[language];
  return (
    <div lang={language} dir={LANGUAGES[language].dir} className="flex flex-1 flex-col">
      <PageLanguage language={language} title={words[title]} />
      <CenteredCard title={words[title]} description={words[text]}>
        {codeLink ? (
          <a href="/code" className="font-medium underline underline-offset-4">
            {words.typeCode}
          </a>
        ) : null}
        <TranslationNote language={language} words={words} />
      </CenteredCard>
    </div>
  );
}

async function Survey({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Always render at request time: whether a link works depends on the current time.
  await connection();
  // An access code in the address (from a QR code) is rate-limited like one typed on /code.
  const code = looksLikeCode(token);
  const ip = code ? clientIp(await headers()) : undefined;
  if (code && (await codeEntryBlocked(getDb(), ip))) return <Message title="tooManyTitle" text="tooMany" />;
  const link = await lookUpLink(getDb(), token);
  if (code) await recordCodeTry(getDb(), ip, link.state === "invalid");

  // Messages for links that can't be used say nothing about the survey itself.
  if (link.state === "invalid" && code) return <Message title="badCodeTitle" text="badCode" codeLink />;
  if (link.state === "invalid") return <Message title="badLinkTitle" text="badLink" />;
  if (link.state === "closed") return <Message title="closedTitle" text="closed" />;
  if (link.state === "used") return <Message title="usedTitle" text="used" />;

  const db = getDb();
  const [rawSections, initial, feedback] = await Promise.all([
    getSurveySections(db, link.assessmentId),
    // Nothing is saved part way for an access code.
    link.viaCode ? {} : getDraftAnswers(db, link.inviteId),
    link.kind === "feedback_360" ? raterView(db, link.assessmentId) : null,
  ]);
  const offered = await offeredVersions(db, link.assessmentId, rawSections);
  const versions = offered.map(({ language, title, sections }) => ({
    language,
    title,
    words: wordsFor(language, link.ongoing),
    // 360 statements name the person: "{name} listens to concerns" becomes "Kim listens to concerns".
    sections: feedback ? personalizeSections(sections, feedback.firstName) : sections,
  }));
  // Start in the browser's language when the survey has it. Read here, never stored.
  const startIn = matchLanguage((await headers()).get("accept-language"), offered.map((v) => v.language)) ?? link.language;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-12">
      <SurveyView
        token={token}
        versions={versions}
        startIn={startIn}
        orgName={link.orgName}
        privacy={link.privacy}
        aiOn={link.aiOn}
        feedbackFor={feedback?.firstName}
        closeAt={link.closeAt?.toISOString()}
        initial={initial}
        noSaving={link.viaCode}
      />
    </main>
  );
}
