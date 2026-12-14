import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand";
import { GapChart } from "@/components/report/gap-chart";
import Image from "next/image";
import teamWorkshop from "@/assets/photos/team-workshop.webp";
import { isDemo } from "@/lib/demo";
import { ClipboardList, Link2, MessagesSquare, CirclePlay } from "lucide-react";
import { DemoButton } from "./demo/demo-button";
import { ExplainerVideo } from "@/components/explainer-video";

const STEPS = [
  {
    icon: Link2,
    title: "Private survey links",
    text: "Pick a template, add your team, and each person gets their own link. No accounts, and nobody sees who said what.",
  },
  {
    icon: MessagesSquare,
    title: "Gaps and comment themes",
    text: "Once 5 people answer, see scores against your targets and what people wrote, grouped into themes.",
  },
  {
    icon: ClipboardList,
    title: "An action plan for leaders",
    text: "Get a report and a draft action plan to share. Run it again later to show what changed.",
  },
];

// Example figures for the picture of a report on the home page.
const SAMPLE_GAPS = [
  { name: "Direction", score: 3.88, target: 4 },
  { name: "Trust", score: 4.16, target: 4 },
  { name: "Change", score: 3.13, target: 4 },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold">
          <BrandMark className="size-7" />
          Talentz
        </h1>
        <Button asChild variant="outline">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </header>
      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 px-6 pt-2 pb-16 lg:grid-cols-[1fr_1.05fr] lg:pt-4">
        <div className="space-y-7">
          <p className="font-serif text-4xl leading-[1.08] font-medium tracking-tight text-balance sm:text-5xl">
            Find out how your team is really doing, then show what changed.
          </p>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Talentz is a free, open-source change tool for talent practitioners.
            Send a short survey through private links, get scores,
            gaps, comment themes and an action plan your leaders can read in
            minutes, and run it again later to show what changed.
          </p>
          <Suspense fallback={null}>
            <DemoOffer />
          </Suspense>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <a
              href="#tour"
              className="inline-flex items-center gap-2 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <CirclePlay aria-hidden="true" className="size-4" />
              Watch the 90-second tour
            </a>
            <a
              href="https://github.com/Kzamd2014/talentz"
              className="inline-flex items-center gap-2 rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <GitHubMark className="size-4" />
              Read the project on GitHub
            </a>
          </div>
        </div>
        <HeroPicture />
      </div>
      <ExplainerVideo />
      <HowItWorks />
    </main>
  );
}

/** A team photo with a piece of a real report over it. */
function HeroPicture() {
  return (
    <div className="relative pb-10 lg:pb-0">
      <Image
        src={teamWorkshop}
        alt="Five colleagues around a meeting table, one pointing at a printed chart while the others listen."
        priority
        placeholder="blur"
        sizes="(min-width: 1024px) 560px, 100vw"
        className="aspect-[5/4] w-full rounded-2xl object-cover"
      />
      <div className="absolute bottom-0 left-4 w-[min(22rem,calc(100%-2rem))] rounded-xl border bg-card p-5 shadow-[0_12px_30px_-12px_rgb(23_48_45/0.3)] lg:-bottom-8 lg:-left-6">
        <p className="mb-2 font-serif font-semibold">Gap to target</p>
        <p className="sr-only">
          Example report.{" "}
          {SAMPLE_GAPS.map((g) => `${g.name}: ${g.score.toFixed(2)} against a target of ${g.target.toFixed(2)}.`).join(" ")}
        </p>
        <GapChart rows={SAMPLE_GAPS} compact showAxis={false} />
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" /> Team score
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border-2 border-brass" /> Target
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-1 w-3.5 rounded bg-brass" /> Points below target
          </li>
        </ul>
      </div>
    </div>
  );
}

/** The three things a practitioner gets, in order. */
function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className="border-t bg-card">
      <div className="mx-auto w-full max-w-6xl px-6 py-12">
        <h2 id="how-it-works" className="font-serif text-2xl font-semibold">
          How it works
        </h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <step.icon aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold">
                  <span className="text-brass-foreground">{i + 1}.</span> {step.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** GitHub's mark (from Primer Octicons, MIT). */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" className={className}>
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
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
