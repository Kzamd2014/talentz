import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TextLink } from "./text-link";

// Made-up figures for the example reports on the home page.
const GAPS = [
  { name: "Priorities", score: 3.6, target: 4.2 },
  { name: "Feedback", score: 3.3, target: 4.2 },
  { name: "Trust", score: 3.9, target: 4.2 },
  { name: "Workload", score: 2.8, target: 4.2 },
  { name: "Teamwork", score: 4.0, target: 4.2 },
];
const READY = { score: 3.38, answered: 11 };
const RISES = [
  { name: "Leading change", rise: 0.62 },
  { name: "Delivering results", rise: 0.53 },
  { name: "Setting direction", rise: 0.47 },
  { name: "Developing people", rise: 0.47 },
  { name: "Communicating", rise: 0.22 },
];

/** Three example results. The pictures are hidden from screen readers, which get the same figures as a sentence. */
export function Examples() {
  return (
    <ul className="grid gap-10 lg:grid-cols-3 lg:gap-8">
      <Example
        className="bg-secondary"
        picture={<GapPicture />}
        says={GAPS.map((g) => `${g.name}: ${g.score.toFixed(1)} against a target of ${g.target.toFixed(1)}.`).join(" ")}
        title="A team survey, run again in March"
        text="Priorities are clearer than in autumn, but workload is still the biggest gap."
        guide="read-results"
        link="How to read results"
      />
      <Example
        className="bg-ink text-white"
        picture={<ReadyPicture />}
        says={`Readiness ${READY.score} out of 5, getting there. ${READY.answered} people answered. Capacity and support are lowest.`}
        title="Is the team ready for a new scheduling system?"
        text="A mid-point check shows which areas need help before go-live."
        guide="readiness"
        link="How readiness checks work"
      />
      <Example
        className="bg-[#dcf0f8]"
        picture={<RisePicture />}
        says={RISES.map((r) => `${r.name}: up ${r.rise.toFixed(2)}.`).join(" ")}
        title="A leader’s second round of 360 feedback"
        text="Raters’ scores went up in all five areas since the first round."
        guide="run-a-360"
        link="How to run a 360"
      />
    </ul>
  );
}

type ExampleProps = {
  className: string;
  picture: ReactNode;
  says: string;
  title: string;
  text: string;
  guide: string;
  link: string;
};

function Example({ className, picture, says, title, text, guide, link }: ExampleProps) {
  return (
    <li className="flex flex-col">
      <div aria-hidden="true" className={cn("flex min-h-64 flex-col justify-center gap-4 p-6 text-sm", className)}>
        {picture}
      </div>
      <h3 className="mt-5 font-serif text-2xl leading-snug font-semibold text-balance">{title}</h3>
      <p className="sr-only">Example figures. {says}</p>
      <p className="mt-2 mb-2 text-muted-foreground">{text}</p>
      <div className="mt-auto">
        <TextLink href={`/help/${guide}`}>{link}</TextLink>
      </div>
    </li>
  );
}

/** Where a 1 to 5 score sits along its track. */
const along = (score: number) => `${((score - 1) / 4) * 100}%`;

function GapPicture() {
  return (
    <>
      {GAPS.map((g) => (
        <div key={g.name} className="grid grid-cols-[5rem_1fr_2.5rem] items-center gap-3">
          <span>{g.name}</span>
          <span className="relative h-4">
            <span className="absolute inset-x-0 top-[7px] h-0.5 bg-chart-3" />
            <span
              className="absolute top-1.5 h-1 bg-brass-foreground"
              style={{ left: along(g.score), width: `${((g.target - g.score) / 4) * 100}%` }}
            />
            <span className="absolute top-px size-3.5 -translate-x-1/2 rounded-full bg-primary" style={{ left: along(g.score) }} />
            <span
              className="absolute top-px size-3.5 -translate-x-1/2 rounded-full border-[3px] border-brass-foreground bg-card"
              style={{ left: along(g.target) }}
            />
          </span>
          <span className="text-right font-semibold text-brass-foreground">{(g.score - g.target).toFixed(1).replace("-", "−")}</span>
        </div>
      ))}
      <p className="flex flex-wrap gap-x-5 gap-y-1">
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-primary" /> Team score
        </span>
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full border-[3px] border-brass-foreground bg-card" /> Target
        </span>
      </p>
    </>
  );
}

function ReadyPicture() {
  const r = 38;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-6">
      <svg viewBox="0 0 96 96" className="size-28 shrink-0">
        <circle cx="48" cy="48" r={r} fill="none" strokeWidth="9" className="stroke-white/20" />
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeDasharray={`${(READY.score / 5) * c} ${c}`}
          transform="rotate(-90 48 48)"
          className="stroke-[#4fb8e8]"
        />
        <text x="48" y="56" textAnchor="middle" className="fill-white font-serif text-[23px] font-semibold">
          {READY.score}
        </text>
      </svg>
      <div>
        <p className="font-serif text-xl font-semibold">Getting there</p>
        <p className="mt-1.5 text-[#d6d8d7]">{READY.answered} people answered. Capacity and support are lowest.</p>
      </div>
    </div>
  );
}

function RisePicture() {
  const most = Math.max(...RISES.map((r) => r.rise));
  return RISES.map((r) => (
    <div key={r.name} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3">
      <span>{r.name}</span>
      <span className="h-4 bg-primary" style={{ width: `${(r.rise / most) * 100}%` }} />
      <span className="text-right font-semibold">+{r.rise.toFixed(2)}</span>
    </div>
  ));
}
