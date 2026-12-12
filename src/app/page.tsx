import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand";
import { isDemo } from "@/lib/demo";
import { DemoButton } from "./demo/demo-button";

export default function Home() {
  return (
    <main className="flex flex-1 items-center px-6 py-16">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <h1 className="flex items-center gap-3 text-3xl font-semibold">
          <BrandMark className="size-8" />
          Talentz
        </h1>
        <p className="font-serif text-3xl leading-snug text-foreground sm:text-4xl">
          Team assessments for in-house OD and talent practitioners.
        </p>
        <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">
          Set up an assessment, collect private responses from your team, and
          get scores, gaps, comment themes and an action plan. Run it again
          later to show what changed.
        </p>
        <Suspense fallback={null}>
          <DemoOffer />
        </Suspense>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline" size="lg">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <a href="https://github.com/Kzamd2014/talentz">
              Read the project on GitHub
            </a>
          </Button>
        </div>
      </div>
    </main>
  );
}

/** Read at request time, so DEMO_MODE can change without a new build. */
async function DemoOffer() {
  await connection();
  if (!isDemo()) return null;
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm" data-testid="demo">
      <p className="text-sm">
        Try it with sample data: you get your own demo organization with a team
        pulse that already has answers, a report and an action plan. No email
        needed. Demo data is deleted after a day, and no emails are sent from
        the demo.
      </p>
      <DemoButton />
    </div>
  );
}
