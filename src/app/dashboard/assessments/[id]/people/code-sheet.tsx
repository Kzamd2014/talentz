"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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
  return createPortal(
    <div id="code-sheet" data-testid="code-sheet">
      {sheet.cards.map((card) => (
        <div key={card.code} className="code-card">
          <div className="code-card-text">
            <p className="code-card-survey">{sheet.surveyName}</p>
            <p className="code-card-label">Your private code</p>
            <p className="code-card-code">{card.code}</p>
            <p>
              Type it at <strong>{sheet.entry}</strong>, or scan the square.
            </p>
            <p className="code-card-privacy">Nobody can see which card you got. The code works once.</p>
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
