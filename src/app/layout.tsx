import type { Metadata } from "next";
// Fonts ship with the app from npm (SIL Open Font License), so builds and pages need no font downloads.
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Talentz",
  description:
    "A free, open-source change tool for talent practitioners: collect private responses, see scores and gaps, and track change over time.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
