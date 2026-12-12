import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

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
          <div className="flex flex-wrap gap-3">
            <Button asChild>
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
