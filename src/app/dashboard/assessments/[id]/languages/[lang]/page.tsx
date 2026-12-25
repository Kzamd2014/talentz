import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { aiClient } from "@/lib/data/ai";
import { getSurveyLanguages } from "@/lib/data/translations";
import { isLanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";
import { languageStatus } from "../language-status";
import { TranslationEditor } from "./translation-editor";

export const metadata: Metadata = { title: "Translate the questions · Talentz" };

export default function TranslationPage({ params }: PageProps<"/dashboard/assessments/[id]/languages/[lang]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Translation params={params} />
    </Suspense>
  );
}

async function Translation({ params }: { params: Promise<{ id: string; lang: string }> }) {
  const { id, lang } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isLanguageCode(lang)) notFound();
  const survey = await getSurveyLanguages(getDb(), practitioner.orgId, id);
  const t = survey?.translations.find((x) => x.language === lang);
  if (!survey || !t) notFound();
  const aiOn = Boolean(await aiClient(getDb(), practitioner.orgId));
  const { english } = LANGUAGES[lang];

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{english} questions</h1>
        <p className="text-sm" data-testid="translation-state">
          {languageStatus(t)}
        </p>
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link href={`/dashboard/assessments/${id}/languages`} className="font-medium underline underline-offset-4">
            All languages
          </Link>
          {t.missing === 0 ? (
            <Link href={`/dashboard/assessments/${id}/preview#lang=${lang}`} className="font-medium underline underline-offset-4">
              Preview in {english}
            </Link>
          ) : null}
        </p>
      </header>
      {t.locked ? (
        <p className="max-w-2xl text-sm">
          {survey.status === "closed"
            ? "The survey has closed, so this can't change."
            : "People can already answer in this language, so its words can't change."}
        </p>
      ) : null}
      <TranslationEditor
        key={t.id}
        assessmentId={id}
        language={lang}
        from={survey.language}
        rows={t.rows}
        ready={t.ready}
        locked={t.locked}
        aiOn={aiOn}
        opened={survey.status !== "draft"}
      />
    </div>
  );
}
