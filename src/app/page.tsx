import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isDemo } from "@/lib/demo";
import { DemoButton } from "./demo/demo-button";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>
            <h1 className="text-2xl font-semibold">Talentz</h1>
          </CardTitle>
          <CardDescription>
            Team assessments for in-house OD and talent practitioners.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Set up an assessment, collect private responses from your team, and
            get scores, gaps, comment themes and an action plan. Run it again
            later to show what changed.
          </p>
          <Suspense fallback={null}>
            <DemoOffer />
          </Suspense>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <a href="https://github.com/Kzamd2014/talentz">
                Read the project on GitHub
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

/** Read at request time, so DEMO_MODE can change without a new build. */
async function DemoOffer() {
  await connection();
  if (!isDemo()) return null;
  return (
    <div className="space-y-2 rounded-lg border p-4" data-testid="demo">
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
