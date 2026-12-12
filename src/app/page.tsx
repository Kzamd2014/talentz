import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand";
import { GapChart } from "@/components/report/gap-chart";

/** Set once the team photo is added to public/images. */
const HOME_PHOTO: string | null = null;
const HOME_PHOTO_ALT = "";
import { isDemo } from "@/lib/demo";
import { DemoButton } from "./demo/demo-button";

// Example figures for the picture of a report on the home page.
const SAMPLE_GAPS = [
  { name: "Direction", score: 3.88, target: 4 },
  { name: "Trust", score: 4.16, target: 4 },
  { name: "Change", score: 3.13, target: 4 },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold">
          <BrandMark className="size-7" />
          Talentz
        </h1>
        <Button asChild variant="outline">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </header>
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-14 px-6 pt-6 pb-20 lg:grid-cols-[1fr_1.05fr]">
        <div className="space-y-7">
          <p className="font-serif text-4xl leading-[1.08] font-medium tracking-tight text-balance sm:text-5xl">
            Find out how your team is really doing, then show what changed.
          </p>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Talentz is a free, open-source tool for in-house OD and talent
            practitioners. Send a short survey through private links, get scores,
            gaps, comment themes and an action plan your leaders can read in
            minutes, and run it again later to show what changed.
          </p>
          <Suspense fallback={null}>
            <DemoOffer />
          </Suspense>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline" size="lg">
              <a href="https://github.com/Kzamd2014/talentz">
                Read the project on GitHub
              </a>
            </Button>
          </div>
        </div>
        <HeroPicture />
      </div>
    </main>
  );
}

/** A team photo with a piece of a real report over it. */
function HeroPicture() {
  return (
    <div className="relative pb-10 lg:pb-0">
      <div
        className="aspect-[5/4] w-full rounded-2xl bg-secondary bg-cover bg-center"
        style={HOME_PHOTO ? { backgroundImage: `url(${HOME_PHOTO})` } : undefined}
        role={HOME_PHOTO ? "img" : undefined}
        aria-label={HOME_PHOTO ? HOME_PHOTO_ALT : undefined}
      />
      <div className="absolute bottom-0 left-4 w-[min(22rem,calc(100%-2rem))] rounded-xl border bg-card p-5 shadow-[0_12px_30px_-12px_rgb(23_48_45/0.3)] lg:-bottom-8 lg:-left-6">
        <p className="mb-2 font-serif font-semibold">Gap to target</p>
        <GapChart rows={SAMPLE_GAPS} compact showAxis={false} />
      </div>
    </div>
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
