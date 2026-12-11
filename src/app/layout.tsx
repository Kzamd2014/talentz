import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Talentz",
  description:
    "Open-source team assessments for OD and talent practitioners: collect private responses, see scores and gaps, and track change over time.",
};

// System font stack (Tailwind default) so builds need no font downloads.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
