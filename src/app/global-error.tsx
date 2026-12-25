"use client";

import "./globals.css";
import { FailedCard } from "@/components/problem-page";

/** The last resort, when even the page frame failed: it brings its own html and body. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <FailedCard {...props} />
      </body>
    </html>
  );
}
