"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LANGUAGES } from "@/lib/i18n/languages";
import { RESPONDENT_WORDS } from "@/lib/i18n/respondent";
import type { CodeSheet } from "@/lib/invites/code-sheet";

/**
 * The printable sheet of code cards. It lives outside the page (a portal on
 * <body>) and prints on its own: "Print code cards" marks the body, and the
 * print styles in globals.css then show only the sheet. Ten cards a page,
 * with dashed lines to cut along, on A4 or Letter.
 */
export function CodeSheetPrint({ sheet }: { sheet: CodeSheet }) {
  const [mounted, setMounted] = useState(false);
  // The portal needs document.body, which only exists in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const words = RESPONDENT_WORDS[sheet.language];
  const [before, after] = words.cardHow.split("{address}");
  return createPortal(
    <div id="code-sheet" data-testid="code-sheet">
      {sheet.cards.map((card) => (
        <div key={card.code} className="code-card" lang={sheet.language} dir={LANGUAGES[sheet.language].dir}>
          <div className="code-card-text">
            <p className="code-card-survey">{sheet.surveyName}</p>
            <p className="code-card-label">{words.cardLabel}</p>
            <p className="code-card-code" dir="ltr">{card.code}</p>
            <p>
              {before}
              <strong>{sheet.entry}</strong>
              {after}
            </p>
            <p className="code-card-privacy">{words.cardPrivacy}</p>
            {sheet.languages.length ? <p className="code-card-privacy">{sheet.languages.join(" · ")}</p> : null}
          </div>
          {/* Made on the server by the qrcode package: our own SVG, no outside content. */}
          <div className="code-card-qr" dangerouslySetInnerHTML={{ __html: card.qr }} />
        </div>
      ))}
    </div>,
    document.body,
  );
}

/** Print just the code cards. */
export function printCodeSheet() {
  document.body.classList.add("printing-codes");
  const done = () => {
    document.body.classList.remove("printing-codes");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}
