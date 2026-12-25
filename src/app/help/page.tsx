import type { Metadata } from "next";
import Link from "next/link";
import { HelpSearch } from "@/components/help/help-search";
import { listGuides, searchEntries } from "@/lib/help/guides";
import { HELP_SECTIONS } from "@/lib/help/sections";

export const metadata: Metadata = {
  title: "Help · Talentz",
  description: "Short how-to guides for everyone who uses Talentz: practitioners, managers, owners and people answering a survey.",
};

export default function HelpPage() {
  const guides = listGuides();
  const sections = HELP_SECTIONS.map((s) => ({ ...s, guides: guides.filter((g) => g.section === s.id) })).filter((s) => s.guides.length);
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-4xl font-semibold">Help</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">Short guides to each part of Talentz. No account needed to read them.</p>
      </div>
      <HelpSearch entries={searchEntries()}>
        <div className="gap-x-10 md:columns-2">
          {sections.map((s) => (
            <section key={s.id} aria-labelledby={`${s.id}-heading`} className="mb-10 break-inside-avoid border-t-2 border-brass pt-4">
              <h2 id={`${s.id}-heading`} className="scroll-mt-6 text-2xl font-semibold">
                {s.title}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              <ul className="mt-3 divide-y">
                {s.guides.map((g) => (
                  <li key={g.slug} className="py-2.5">
                    <Link
                      href={`/help/${g.slug}`}
                      className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {g.title}
                    </Link>
                    <p className="mt-0.5 text-sm text-muted-foreground">{g.summary}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </HelpSearch>
    </div>
  );
}
