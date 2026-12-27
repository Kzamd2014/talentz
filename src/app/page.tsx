import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import practitionerDesk from "@/assets/photos/practitioner-desk.webp";
import teamWorkshop from "@/assets/photos/team-workshop.webp";
import { BrandMark } from "@/components/brand";
import { Examples } from "@/components/home/examples";
import { HeroChart } from "@/components/home/hero-chart";
import { TextLink } from "@/components/home/text-link";
import { WatchTourLink } from "@/components/home/tour-button";
import { TourLightbox } from "@/components/home/tour-lightbox";
import { Button } from "@/components/ui/button";
import { isDemo } from "@/lib/demo";
import { QUESTIONS_URL } from "@/lib/report/limits";
import { cn } from "@/lib/utils";
import { DemoButton } from "./demo/demo-button";

const GITHUB_URL = "https://github.com/Kzamd2014/talentz";
const WRAP = "mx-auto w-full max-w-6xl px-6";
const BAND = "py-14 lg:py-24";
const H2 = "text-3xl leading-tight font-semibold sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]";
const NAV_LINK =
  "rounded-sm py-1 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

/** Guides picked for the home page. Titles match the guides themselves. */
const GUIDES = [
  {
    kind: "Surveys",
    title: "Read your results",
    text: "What the scores, gaps, groups and comment themes mean, and how far to trust them.",
    guide: "read-results",
  },
  {
    kind: "Change",
    title: "Spot groups with too much change",
    text: "See which groups face several changes at once, and where go-live dates bunch up.",
    guide: "change-load",
  },
  {
    kind: "Change",
    title: "Rehearse an announcement",
    text: "See how each group may react to a message before you send it.",
    guide: "rehearse-an-announcement",
  },
  {
    kind: "Surveys",
    title: "Close a survey and run it again",
    text: "Freeze the results, then ask the same questions later to show change.",
    guide: "close-and-rerun",
  },
];

/** What Talentz covers beyond one survey. Each links to a how-to guide anyone can read. */
const AREAS = [
  {
    title: "Employee surveys",
    text: "Ask once, repeat every few months, or keep a survey open for people joining and leaving. Offer it in up to 7 languages.",
    guide: "create-a-survey",
  },
  {
    title: "Change projects",
    text: "See who is affected and how ready they are, check the sponsor and the risks, and plan the messages.",
    guide: "change-projects",
  },
  {
    title: "Training",
    text: "Ask before a program, right after it and some weeks later, and see what moved.",
    guide: "training-impact",
  },
  {
    title: "360 feedback and growth",
    text: "Collect feedback from the people someone works with, then build a development plan they own.",
    guide: "run-a-360",
  },
  {
    title: "Talent reviews and succession",
    text: "Use a 9-box grid with a fairness check, and see which key roles have cover.",
    guide: "talent-reviews",
  },
  {
    title: "Actions with an owner and a date",
    text: "Follow every action in one list, give managers a talk guide, and download slides for leaders.",
    guide: "action-plan",
  },
];

const FOOTER_LINKS = [
  {
    title: "Surveys",
    links: [
      { text: "Run your first survey", href: "/help/getting-started" },
      { text: "Read your results", href: "/help/read-results" },
      { text: "How answers stay anonymous", href: "/help/anonymity" },
    ],
  },
  {
    title: "Change and talent",
    links: [
      { text: "Change projects", href: "/help/change-projects" },
      { text: "360 feedback", href: "/help/run-a-360" },
      { text: "Talent reviews", href: "/help/talent-reviews" },
    ],
  },
  {
    title: "Talentz",
    links: [
      { text: "All guides", href: "/help" },
      { text: "Source code", href: GITHUB_URL },
    ],
  },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-card">
      <div className="border-b border-[#3a3d3c] bg-ink">
        <header className={cn(WRAP, "dark flex items-center justify-between gap-4 py-5 text-foreground")}>
          <p className="flex items-center gap-2.5 font-serif text-2xl font-semibold">
            <BrandMark className="size-7" onDark />
            Talentz
          </p>
          <nav aria-label="Main" className="flex items-center gap-5 lg:gap-8">
            <a href="#what-it-does" className={cn(NAV_LINK, "hidden md:inline")}>
              What it does
            </a>
            <a href="#examples" className={cn(NAV_LINK, "hidden md:inline")}>
              Examples
            </a>
            <a href="#open-source" className={cn(NAV_LINK, "hidden md:inline")}>
              Open source
            </a>
            <Link href="/help" className={NAV_LINK}>
              Help
            </Link>
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </nav>
        </header>
      </div>
      <Opening />
      <section aria-labelledby="ask-again" className={cn(WRAP, BAND, "grid gap-8 lg:grid-cols-[7fr_5fr] lg:gap-20")}>
        <h2 id="ask-again" className={H2}>
          Ask your team, act on what they say, then ask again
        </h2>
        <div>
          <p className="text-lg leading-relaxed">
            A survey only helps if something happens next. Talentz keeps the questions, the plan and the next round in
            one place, so leaders can see whether things got better.
          </p>
          <LinkRow>
            <TextLink href="/help/getting-started">Run your first survey</TextLink>
            <TextLink href="/help/anonymity">How answers stay anonymous</TextLink>
          </LinkRow>
        </div>
      </section>
      <Strip className="bg-primary">Guides</Strip>
      <Guides />
      <Strip className="bg-brass-foreground">Examples</Strip>
      <section aria-labelledby="examples" className={cn(WRAP, BAND)}>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-2 lg:mb-11">
          <h2 id="examples" className={cn(H2, "scroll-mt-6")}>
            What a report shows you
          </h2>
          <p className="text-muted-foreground">Made-up teams with sample figures</p>
        </div>
        <Examples />
      </section>
      <Strip className="bg-[#0b6e78]">What it does</Strip>
      <WhatItDoes />
      <OpenSource />
      <Closing />
      <TourLightbox />
    </main>
  );
}

/** A line of solid color that opens a section. The section's own heading follows, so screen readers skip this one. */
function Strip({ className, children }: { className: string; children: string }) {
  return (
    <div aria-hidden="true" className={cn("text-white", className)}>
      <p className={cn(WRAP, "py-3 font-semibold")}>{children}</p>
    </div>
  );
}

function LinkRow({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap gap-x-8 gap-y-1">{children}</div>;
}

/** The headline and the ways in, beside a large chart of what changed between two rounds. */
function Opening() {
  return (
    <div className="overflow-hidden bg-ink" data-testid="opening">
      <div className={cn(WRAP, "grid items-center gap-12 py-12 lg:grid-cols-2 lg:gap-16 lg:py-16")}>
        <div className="dark text-foreground">
          <h1
            className="text-4xl leading-[1.06] font-semibold tracking-tight text-balance sm:text-5xl xl:text-[3.4rem]"
            data-testid="headline"
          >
            Find out how your team is really doing, then show what changed
          </h1>
          <p className="mt-6 mb-8 max-w-xl text-lg leading-relaxed text-[#d6d8d7]">
            Talentz is a free change tool for talent practitioners. Send a short survey through private links and get
            scores, gaps and an action plan your leaders can read in minutes.
          </p>
          {/* White main button. Set inside the dark panel, whose own green would win on the same element. */}
          <div className="[--primary-foreground:#000000] [--primary:#ffffff]">
            <Suspense fallback={<StartButtons />}>
              <DemoOffer />
            </Suspense>
          </div>
        </div>
        <HeroChart />
      </div>
    </div>
  );
}

/** Who can check the project and its questions, with the team photo running to the edge of the screen. */
function OpenSource() {
  return (
    <section aria-labelledby="open-source" className="grid lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-14 lg:py-24 lg:pr-16 lg:pl-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]">
        <h2 id="open-source" className={cn(H2, "scroll-mt-6")}>
          Free, and open for anyone to check
        </h2>
        <p className="mt-5 text-lg leading-relaxed" data-testid="template-limits">
          The code is public under the MIT license, and you can run Talentz on your own servers, so your data stays
          yours. Talentz&apos;s own statements are not yet validated.
        </p>
        <LinkRow>
          <TextLink href={GITHUB_URL}>
            <GitHubMark className="mr-2 inline size-4 align-[-0.15em]" />
            Read the project on GitHub
          </TextLink>
          <TextLink href={QUESTIONS_URL}>See where the questions come from</TextLink>
        </LinkRow>
      </div>
      <div className="relative order-first h-72 sm:h-96 lg:order-none lg:h-auto lg:min-h-[34rem]">
        <Image
          src={teamWorkshop}
          alt="Five colleagues around a meeting table, one pointing at a printed chart while the others listen."
          placeholder="blur"
          fill
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="object-cover object-[50%_60%]"
        />
      </div>
    </section>
  );
}

function Guides() {
  return (
    <section aria-labelledby="guides" className="bg-background">
      <div className={cn(WRAP, BAND)}>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-2 lg:mb-11">
          <h2 id="guides" className={H2}>
            Guides for the work you do
          </h2>
          <TextLink href="/help">See all guides</TextLink>
        </div>
        <div className="grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <div className="relative h-80 sm:h-96 lg:h-auto">
            <Image
              src={practitionerDesk}
              alt="Someone at a desk by a window, reading a printed report with a pen in hand."
              placeholder="blur"
              fill
              sizes="(min-width: 1024px) 440px, 100vw"
              className="object-cover object-[50%_40%]"
            />
          </div>
          <ul>
            {GUIDES.map((g) => (
              <li key={g.guide} className="border-t border-input/60 py-6">
                <p className="text-sm text-brass-foreground">{g.kind}</p>
                <RowTitle href={`/help/${g.guide}`}>{g.title}</RowTitle>
                <p className="mt-1.5 text-muted-foreground">{g.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** The rest of the product, so nobody has to open the demo to find out it is there. */
function WhatItDoes() {
  return (
    <section aria-labelledby="what-it-does" className="bg-secondary">
      <div className={cn(WRAP, BAND)}>
        <h2 id="what-it-does" className={cn(H2, "mb-8 max-w-2xl scroll-mt-6 lg:mb-11")}>
          Start with one survey. The rest is there when you need it.
        </h2>
        <ul className="grid gap-x-16 md:grid-cols-2">
          {AREAS.map((area) => (
            <li key={area.guide} className="border-t border-chart-3 py-6">
              <RowTitle href={`/help/${area.guide}`}>{area.title}</RowTitle>
              <p className="mt-1.5 text-muted-foreground">{area.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function RowTitle({ href, children }: { href: string; children: ReactNode }) {
  return (
    <h3 className="font-serif text-xl leading-snug font-semibold sm:text-2xl">
      <Link
        href={href}
        className="rounded-sm underline decoration-1 underline-offset-[5px] hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {children}
      </Link>
    </h3>
  );
}

/** Links to the main guides, above the footer every page has. */
function Closing() {
  return (
    <nav aria-label="More about Talentz" className="bg-ink text-white">
      <div className={cn(WRAP, "grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]")}>
        <p className="flex items-center gap-2.5 self-start font-serif text-2xl font-semibold">
          <BrandMark className="size-7" onDark />
          Talentz
        </p>
        {FOOTER_LINKS.map((group) => (
          <div key={group.title}>
            <h2 className="font-sans text-base font-semibold tracking-normal">{group.title}</h2>
            <ul className="mt-2">
              {group.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-block rounded-sm py-1.5 text-[#d6d8d7] underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    {l.text}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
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
