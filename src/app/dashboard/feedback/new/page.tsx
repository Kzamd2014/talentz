import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { list360Templates } from "@/lib/data/feedback";
import { listPeople } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { Start360Form } from "./start-form";

export const metadata: Metadata = { title: "Start a 360 · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function NewFeedbackPage({ searchParams }: PageProps<"/dashboard/feedback/new">) {
  return (
    <div className="space-y-8">
      <Link href="/dashboard/feedback" className={`text-sm ${linkClass}`}>
        Back to 360 feedback
      </Link>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Start a 360</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose who it is for and the competencies raters will answer on. You can edit the statements before opening it,
          then add raters and send their links.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const practitioner = await requirePractitioner();
  const { person, template } = await searchParams;
  const db = getDb();
  const [people, templates] = await Promise.all([listPeople(db, practitioner.orgId), list360Templates(db, practitioner.orgId)]);
  if (!people.length) {
    return (
      <p className="text-sm" data-testid="no-people-for-360">
        Add the person to your{" "}
        <Link href="/dashboard/people" className={linkClass}>
          people list
        </Link>{" "}
        first.
      </p>
    );
  }
  return (
    <Start360Form
      people={people.map((p) => ({ id: p.id, label: p.teamName ? `${p.name} (${p.teamName})` : p.name }))}
      templates={templates.map((t) => ({ id: t.id, name: t.own ? `${t.name} (your organization's)` : t.name, description: t.description }))}
      defaultTemplate={templates.find((t) => t.id === template)?.id ?? templates[0]?.id ?? ""}
      defaultPerson={typeof person === "string" && isUuid(person) ? person : ""}
    />
  );
}
