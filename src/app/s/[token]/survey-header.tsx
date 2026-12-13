import { LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { PrivacyNotice } from "@/components/privacy-notice";
import { type PrivacySettings, surveyNotice } from "@/lib/privacy/notice";

/** The top of the survey, as respondents see it. Also used by the practitioner's preview. */
export function SurveyHeader({
  orgName,
  assessmentName,
  privacy,
  aiOn = false,
  children,
}: {
  orgName: string;
  assessmentName: string;
  privacy: PrivacySettings;
  aiOn?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 space-y-3">
      <p className="text-sm text-muted-foreground">{orgName} would like your views.</p>
      <h1 className="text-3xl font-semibold sm:text-4xl">{assessmentName}</h1>
      <p>For each statement, choose how much you agree.</p>
      <p className="flex gap-3 rounded-xl bg-secondary px-4 py-3.5 text-sm leading-relaxed">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <span>
          Your answers are combined with everyone else&apos;s. Results are only shown when at least 5 people have
          answered, and nobody can see which answers are yours.
        </span>
      </p>
      <PrivacyNotice sections={surveyNotice(orgName, privacy, { ai: aiOn })} policyUrl={privacy.policyUrl} />
      {children}
    </header>
  );
}
