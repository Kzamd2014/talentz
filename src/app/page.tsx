import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand";
import { GapChart } from "@/components/report/gap-chart";
import Image from "next/image";
import teamWorkshop from "@/assets/photos/team-workshop.webp";
import { isDemo } from "@/lib/demo";
import { ClipboardList, GraduationCap, Grid3x3, Link2, ListChecks, MessagesSquare, Route, Sprout, UsersRound } from "lucide-react";
import { QUESTIONS_URL } from "@/lib/report/limits";
import { DemoButton } from "./demo/demo-button";
import { HeroReport } from "@/components/home/hero-report";
import { WatchTourLink } from "@/components/home/tour-button";
import { TourLightbox } from "@/components/home/tour-lightbox";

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

/** What Talentz covers beyond one survey. Each links to a how-to guide anyone can read. */
const AREAS = [
  {
    icon: UsersRound,
    title: "Employee surveys",
    text: "Ask once, repeat every few months, or keep a survey open for people joining and leaving. Offer it in up to 7 languages.",
    guide: "create-a-survey",
    link: "How surveys work",
  },
  {
    icon: Route,
    title: "Change projects",
    text: "See who is affected and how ready they are, check the sponsor and the risks, plan the messages, and follow whether people use the change.",
    guide: "change-projects",
    link: "How change projects work",
  },
  {
    icon: GraduationCap,
    title: "Training",
    text: "Ask before a program, right after it and some weeks later, and see what moved.",
    guide: "training-impact",
    link: "How to measure training",
  },
  {
    icon: Sprout,
    title: "360 feedback and growth",
    text: "Collect feedback from the people someone works with, then build a development plan they own.",
    guide: "run-a-360",
    link: "How to run a 360",
  },
  {
    icon: Grid3x3,
    title: "Talent reviews and succession",
    text: "Use a 9-box grid with a fairness check, see which key roles have cover, and describe career paths.",
    guide: "talent-reviews",
    link: "How talent reviews work",
  },
  {
    icon: ListChecks,
    title: "Actions with an owner and a date",
    text: "Follow survey and change actions in one list, give managers a talk guide for their team, and download slides for leaders.",
    guide: "action-plan",
    link: "How action plans work",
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
      <div className="theme-peach overflow-x-clip">
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold">
            <BrandMark className="size-7" />
            Talentz
          </h1>
          <div className="flex items-center gap-5">
            <Link
              href="/help"
              className="rounded-sm py-1 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              Help
            </Link>
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
        </header>
        <div className="mx-auto grid w-full max-w-6xl items-center gap-14 px-6 pt-6 pb-16 lg:grid-cols-[1fr_1fr] lg:pt-10 lg:pb-20">
          <div className="space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
              Free change tool for talent practitioners
            </p>
            <p
              className="font-serif text-4xl leading-[1.06] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.6rem]"
              data-testid="headline"
            >
              Find out how your team is really doing, then show{" "}
              <span className="bg-[linear-gradient(90deg,#6f35d6,#b8459e_50%,#c4561a)] bg-clip-text text-transparent">
                what changed.
              </span>
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              Talentz is free and open source. Send a short survey through
              private links, get scores, gaps, comment themes and an action plan
              your leaders can read in minutes, then run it again to show what
              changed.
            </p>
            <Suspense fallback={<StartButtons />}>
              <DemoOffer />
            </Suspense>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground" aria-label="Why you can trust it">
              <li className="flex items-center gap-2">
                <Check /> Open source
              </li>
              <li className="flex items-center gap-2">
                <Check /> MIT license
              </li>
              <li className="flex items-center gap-2">
                <Check /> Your data stays yours
              </li>
            </ul>
            <a
              href="https://github.com/Kzamd2014/talentz"
              className="inline-flex items-center gap-2 rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              <GitHubMark className="size-4" />
              Read the project on GitHub
            </a>
          </div>
          <HeroReport />
        </div>
      </div>
      <HowItWorks />
      <WhatYouCanDo />
      <TourLightbox />
    </main>
  );
}

/** A team photo with a piece of a real report over it. */
function HeroPicture() {
  return (
    <div className="relative pb-10 lg:pb-8">
      <Image
        src={teamWorkshop}
        alt="Five colleagues around a meeting table, one pointing at a printed chart while the others listen."
        placeholder="blur"
        sizes="(min-width: 1024px) 560px, 100vw"
        className="aspect-[5/4] w-full rounded-2xl object-cover"
      />
      <div className="absolute bottom-0 left-4 w-[min(22rem,calc(100%-2rem))] rounded-xl border bg-card p-5 shadow-[0_12px_30px_-12px_rgb(30_22_51/0.3)] lg:bottom-0 lg:-left-6">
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
        <div className="mt-6 grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
          <ol className="grid gap-6">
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
          <HeroPicture />
        </div>
        <p className="mt-10 max-w-3xl text-sm text-muted-foreground" data-testid="template-limits">
          Open templates, honest about their limits: Talentz&apos;s own statements are not yet validated.{" "}
          <a
            href={QUESTIONS_URL}
            className="underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            See where the questions come from
          </a>
        </p>
      </div>
    </section>
  );
}

/** The rest of the product, so nobody has to open the demo to find out it is there. */
function WhatYouCanDo() {
  return (
    <section aria-labelledby="what-you-can-do" className="border-t">
      <div className="mx-auto w-full max-w-6xl px-6 py-12">
        <h2 id="what-you-can-do" className="font-serif text-2xl font-semibold">
          What you can do with it
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">Start with one survey. The rest is there when you need it, and all of it is free.</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {AREAS.map((area) => (
            <li key={area.title} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <area.icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="mt-3 font-semibold">{area.title}</h3>
              <p className="mt-1 mb-3 text-sm leading-relaxed text-muted-foreground">{area.text}</p>
              <Link
                href={`/help/${area.guide}`}
                className="mt-auto inline-block self-start py-1 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {area.link}
              </Link>
            </li>
          ))}
        </ul>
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

/** Without the demo: start for real, or watch the tour. */
function StartButtons() {
  return (
    <div className="flex flex-wrap gap-3">
      <Button asChild>
        <Link href="/sign-in">Get started free</Link>
      </Button>
      <WatchTourLink />
    </div>
  );
}

/** Read at request time, so DEMO_MODE can change without a new build. */
async function DemoOffer() {
  await connection();
  if (!isDemo()) return <StartButtons />;
  return (
    <div className="space-y-3" data-testid="demo">
      <DemoButton>
        <WatchTourLink />
      </DemoButton>
      <p className="text-sm text-muted-foreground">
        The demo is your own sample organization with answers, a report and an
        action plan. No email needed, and it is deleted after a day.
      </p>
    </div>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
      <circle cx="8" cy="8" r="8" className="fill-secondary" />
      <path d="M4.5 8.2l2.2 2.2 4.8-4.8" className="stroke-primary" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}
