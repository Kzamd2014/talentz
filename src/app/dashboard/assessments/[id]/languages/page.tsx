import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getSurveyLanguages } from "@/lib/data/translations";
import { LANGUAGE_CODES, LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";
import { AddLanguageForm, MainLanguageForm } from "./language-forms";
import { languageStatus } from "./language-status";

export const metadata: Metadata = { title: "Languages · Talentz" };

export default function LanguagesPage({ params }: PageProps<"/dashboard/assessments/[id]/languages">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SurveyLanguagesPage params={params} />
    </Suspense>
  );
}

async function SurveyLanguagesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const survey = await getSurveyLanguages(getDb(), practitioner.orgId, id);
  if (!survey) notFound();
  const feedback = survey.kind === "feedback_360";
  const main = LANGUAGES[survey.language];
  const used = new Set([survey.language, ...survey.translations.map((t) => t.language)]);
  const available = LANGUAGE_CODES.filter((code) => !used.has(code));

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Languages</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Let people answer in the language they know best. Talentz already has the answer choices, buttons, privacy
          notice, invitation and reminders in each language. You add the questions. Everyone&apos;s scores are combined,
          whatever language they answered in.
        </p>
        {feedback ? (
          <p className="max-w-2xl text-sm text-muted-foreground" data-testid="feedback-languages">
            This covers the people giving feedback. The person&apos;s own page and report are in English for now, apart
            from the statements, which stay in the language they were written in.
          </p>
        ) : null}
      </header>

      <section aria-labelledby="main-language-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
        <h2 id="main-language-heading" className="text-xl font-semibold">
          Language of the questions
        </h2>
        {survey.status === "draft" ? (
          <MainLanguageForm assessmentId={survey.id} language={survey.language} translated={survey.translations.map((t) => t.language)} />
        ) : (
          <p className="text-sm" data-testid="main-language">
            {main.english}. This can&apos;t change now that the survey has opened.
          </p>
        )}
      </section>

      <section aria-labelledby="other-languages-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
        <div className="space-y-1">
          <h2 id="other-languages-heading" className="text-xl font-semibold">
            Other languages people can choose
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Emails go out in every language here, one after the other, so you never have to say who reads which.
          </p>
          {survey.language === "en" && survey.status !== "closed" ? (
            <p className="max-w-2xl text-sm text-muted-foreground">
              Statements from Talentz&apos;s own templates often come with a first translation, written by AI, for someone
              fluent to check.
            </p>
          ) : null}
        </div>
        {survey.translations.length ? (
          <ul className="divide-y rounded-lg border" data-testid="translation-list">
            {survey.translations.map((t) => (
              <li key={t.language} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">{LANGUAGES[t.language].english}</p>
                  <p className="text-sm text-muted-foreground">{languageStatus(t)}</p>
                </div>
                <Link
                  href={`/dashboard/assessments/${survey.id}/languages/${t.language}`}
                  className="text-sm font-medium underline underline-offset-4"
                >
                  {t.locked ? "View" : t.ready ? "Edit" : "Translate"}
                  <span className="sr-only"> {LANGUAGES[t.language].english}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">None yet. People answer in {main.english}.</p>
        )}
        {survey.status === "closed" ? null : !survey.hasQuestions ? (
          <p className="text-sm text-muted-foreground">Save some questions first, then add a language here.</p>
        ) : available.length ? (
          <AddLanguageForm assessmentId={survey.id} available={available} />
        ) : (
          <p className="text-sm text-muted-foreground">Every language Talentz has is on the list.</p>
        )}
      </section>

      <section aria-labelledby="language-privacy-heading" className="max-w-2xl space-y-2 text-sm">
        <h2 id="language-privacy-heading" className="text-xl font-semibold">
          Keeping answers anonymous
        </h2>
        {feedback ? (
          <p>
            Talentz never shows which language anyone answered in, or how many people chose each one. In a 360,
            comments only ever show as themes, never word for word. With more than one language on offer, a theme shows
            only when 5 or more comments share it.
          </p>
        ) : (
          <p>
            Talentz never shows which language anyone answered in, or how many people chose each one. With more than one
            language on offer, comments in a language are shown only when at least 5 people wrote in it. Comments whose
            language isn&apos;t clear, such as very short ones, are left out too. Talentz
            works the language out from the words, so now and then it can be wrong. In a small team, that can mean fewer comments
            to read.
          </p>
        )}
      </section>

      {[...used].some((code) => !LANGUAGES[code].reviewed) ? (
        <section aria-labelledby="unreviewed-heading" className="max-w-2xl space-y-2 text-sm" data-testid="unreviewed-note">
          <h2 id="unreviewed-heading" className="text-xl font-semibold">
            Talentz&apos;s own words haven&apos;t been checked by a person
          </h2>
          <p>
            Outside English, the buttons, answer choices and privacy notice were translated by a computer. People
            answering are told so. Ask someone fluent to read the{" "}
            <Link href={`/dashboard/assessments/${survey.id}/preview`} className="underline underline-offset-4">
              preview
            </Link>{" "}
            before you send the survey.
          </p>
        </section>
      ) : null}
    </div>
  );
}
