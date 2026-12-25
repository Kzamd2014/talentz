"use client";

import { en, type RespondentWords } from "@/lib/i18n/respondent/en";
import type { NoticeSection } from "@/lib/privacy/notice";

export const PRIVACY_NOTICE_ID = "privacy-notice";

/**
 * The full privacy notice, folded under a summary line so the questions stay
 * close. Anyone can open it at the top of the survey or from the link at the
 * bottom (PrivacyNoticeLink).
 */
export function PrivacyNotice({
  sections,
  policyUrl,
  words = en,
}: {
  sections: NoticeSection[];
  policyUrl: string | null;
  words?: RespondentWords;
}) {
  return (
    <details id={PRIVACY_NOTICE_ID} className="group rounded-xl border bg-card text-sm" data-testid="privacy-notice">
      <summary className="cursor-pointer rounded-xl px-4 py-3 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {words.noticeTitle}
      </summary>
      <div className="space-y-3 px-4 pb-4 leading-relaxed">
        {sections.map((s) => (
          <section key={s.heading} className="space-y-1">
            <p className="font-semibold">{s.heading}</p>
            {s.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </section>
        ))}
        {policyUrl ? (
          <p>
            <a
              href={policyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {words.noticePolicy}
            </a>
          </p>
        ) : null}
      </div>
    </details>
  );
}

/** Opens the notice and takes the reader to it, from anywhere on the survey. */
export function PrivacyNoticeLink({ words = en }: { words?: RespondentWords }) {
  return (
    <a
      href={`#${PRIVACY_NOTICE_ID}`}
      className="inline-block rounded-sm py-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      onClick={(e) => {
        const notice = document.getElementById(PRIVACY_NOTICE_ID) as HTMLDetailsElement | null;
        if (!notice) return;
        e.preventDefault();
        notice.open = true;
        notice.scrollIntoView({ block: "start" });
        notice.querySelector("summary")?.focus();
      }}
    >
      {words.noticeRead}
    </a>
  );
}
