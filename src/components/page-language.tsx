"use client";

import { useEffect } from "react";

/**
 * Sets the whole page's language and title while it is shown. Screen readers
 * and browser translation go by these, not only by the part in that language.
 */
export function PageLanguage({ language, title }: { language: string; title: string }) {
  useEffect(() => {
    const before = { lang: document.documentElement.lang, title: document.title };
    document.documentElement.lang = language;
    document.title = `${title} · Talentz`;
    return () => {
      document.documentElement.lang = before.lang;
      document.title = before.title;
    };
  }, [language, title]);
  return null;
}
