import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, matchLanguage } from "@/lib/i18n/languages";
import { CodeEntry } from "./code-entry";

export const metadata: Metadata = {
  title: "Enter your code · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Where a person without email types the access code from their card. No
 * sign-in. It starts in the browser's language, which is read and never
 * stored, and says nothing about any survey.
 */
export default function CodePage() {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Code />
    </Suspense>
  );
}

async function Code() {
  return <CodeEntry startIn={matchLanguage((await headers()).get("accept-language"), LANGUAGE_CODES) ?? DEFAULT_LANGUAGE} />;
}
