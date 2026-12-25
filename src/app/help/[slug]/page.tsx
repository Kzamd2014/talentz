import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { GuideBody } from "@/components/help/guide-body";
import { Button } from "@/components/ui/button";
import { getGuide, listGuides } from "@/lib/help/guides";

const SOURCE = "https://github.com/Kzamd2014/talentz/blob/main/src/content/help";
const linkClass =
  "rounded-sm underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Every guide is made when the app is built. */
export const generateStaticParams = () => listGuides().map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: PageProps<"/help/[slug]">): Promise<Metadata> {
  const guide = getGuide((await params).slug);
  return guide ? { title: `${guide.title} · Talentz Help`, description: guide.summary } : { title: "Page not found · Talentz" };
}

export default async function GuidePage({ params }: PageProps<"/help/[slug]">) {
  const guide = getGuide((await params).slug);
  if (!guide) notFound();
  const headings = guide.blocks.filter((b) => b.type === "heading");
  const related = guide.related.map((slug) => getGuide(slug)).filter((g) => g !== null);
  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <BackLink href="/help">Help</BackLink>
        <h1 className="text-4xl font-semibold">{guide.title}</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">{guide.summary}</p>
        {guide.open ? (
          <Button asChild variant="outline" className="print:hidden">
            <Link href={guide.open.href} prefetch={false}>
              {guide.open.label}
            </Link>
          </Button>
        ) : null}
      </header>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_15rem]">
        {headings.length > 1 ? (
          <nav aria-labelledby="on-this-page" className="rounded-xl border bg-card p-4 text-sm lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 print:hidden">
            <p id="on-this-page" className="font-semibold">
              On this page
            </p>
            <ul className="mt-2 space-y-2">
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className={linkClass}>
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <GuideBody blocks={guide.blocks} />
        </div>
      </div>
      <footer className="max-w-[68ch] space-y-4 border-t pt-6 print:hidden">
        {related.length ? (
          <section aria-labelledby="related-heading" className="space-y-2">
            <h2 id="related-heading" className="text-xl font-semibold">
              Read next
            </h2>
            <ul className="space-y-2">
              {related.map((g) => (
                <li key={g.slug}>
                  <Link href={`/help/${g.slug}`} className={`font-semibold text-primary ${linkClass}`}>
                    {g.title}
                  </Link>
                  <span className="block text-sm text-muted-foreground">{g.summary}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Something wrong or missing?{" "}
          <a href="https://github.com/Kzamd2014/talentz/issues" className={linkClass}>
            Tell us on GitHub
          </a>{" "}
          or{" "}
          <a href={`${SOURCE}/${guide.slug}.md`} className={linkClass}>
            suggest a change to this guide
          </a>
          . Please leave out names and survey answers: anyone can read what you post there.
        </p>
      </footer>
    </article>
  );
}
