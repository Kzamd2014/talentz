import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackToDashboard } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { templateSummary } from "@/components/template-contents";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type LibraryTemplate, listLibrary } from "@/lib/data/template-library";
import { PACK_LIMITS } from "@/lib/packs/format";

export const metadata: Metadata = { title: "Templates · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const DONE = {
  deleted: "Template deleted. Assessments made from it keep their questions.",
  choose: `Tick between 1 and ${PACK_LIMITS.templates} templates, then download them.`,
} as const;

export default function TemplatesPage({ searchParams }: PageProps<"/dashboard/templates">) {
  return (
    <div className="space-y-8">
      <BackToDashboard />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <header className="space-y-3">
          <h1 className="text-3xl font-semibold">Templates</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Survey and 360 question sets you can use again, or share with someone at another organization as a file. A file
            holds only questions and suggested actions, never people, answers or results.
          </p>
        </header>
        <Button asChild>
          <Link href="/dashboard/templates/import">Add from a file</Link>
        </Button>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Library searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Library({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const practitioner = await requirePractitioner();
  const { done } = await searchParams;
  const message = typeof done === "string" && done in DONE ? DONE[done as keyof typeof DONE] : "";
  const library = await listLibrary(getDb(), practitioner.orgId);
  return (
    <form action="/dashboard/templates/download" method="get" className="space-y-8">
      {message ? (
        <>
          <p id="templates-done" tabIndex={-1} className="text-sm font-medium outline-none" data-testid="templates-done">
            {message}
          </p>
          <FocusOnMount id="templates-done" />
        </>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Tick up to {PACK_LIMITS.templates} templates to download them as one file. To read one first, open it.
      </p>
      <Group
        id="own"
        title="Your organization's templates"
        templates={library.filter((t) => t.own)}
        empty="None yet. Open an assessment's Questions page and choose “Save as a template”, or add one from a file."
      />
      <Group id="bundled" title="Templates that come with Talentz" templates={library.filter((t) => !t.own)} empty="" />
      <Button type="submit" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal">
        Download ticked templates as one file
      </Button>
    </form>
  );
}

function Group({ id, title, templates, empty }: { id: string; title: string; templates: LibraryTemplate[]; empty: string }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-3" data-testid={`templates-${id}`}>
      <h2 id={`${id}-heading`} className="text-xl font-semibold">
        {title}
      </h2>
      {templates.length ? (
        <ul className="divide-y rounded-xl border bg-card shadow-sm">
          {templates.map((t) => (
            <li key={t.id} className="flex items-start gap-4 p-5">
              <input
                type="checkbox"
                name="id"
                value={t.id}
                aria-label={`Include ${t.name} in the file`}
                className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <div className="min-w-0 space-y-1">
                <h3 className="font-medium wrap-anywhere">
                  <Link href={`/dashboard/templates/${t.id}`} className={linkClass}>
                    {t.name}
                  </Link>
                </h3>
                <p className="text-sm">{templateSummary(t)}</p>
                {t.description ? <p className="text-sm text-muted-foreground wrap-anywhere">{t.description}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
