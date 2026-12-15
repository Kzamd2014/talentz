import { GapChart } from "@/components/report/gap-chart";
import { TourButton } from "./tour-button";

// Example figures for the picture of a report in the home page opening.
export const HERO_SAMPLE = {
  title: "Team pulse · March rerun · 23 responses",
  headline: "Priorities are clearer than in autumn, but workload is still the biggest gap.",
  overall: 3.6,
  sinceLast: 0.5,
  gaps: [
    { name: "Priorities", score: 3.6, target: 4.2 },
    { name: "Feedback", score: 3.3, target: 4.2 },
    { name: "Trust", score: 3.9, target: 4.2 },
    { name: "Workload", score: 2.8, target: 4.2 },
    { name: "Teamwork", score: 4.0, target: 4.2 },
  ],
  theme: { name: "Workload in busy weeks", quote: "Deadlines stack up at month end and nobody re-plans." },
};

/**
 * A picture of a real Talentz report with a few callouts floating around it,
 * and a card that plays the tour. Decorative apart from the tour card; the
 * screen reader text says what the picture shows.
 */
export function HeroReport() {
  const s = HERO_SAMPLE;
  return (
    <div className="relative mx-auto w-full max-w-xl lg:mt-6 lg:mb-28" data-testid="hero-report">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-16 -z-10 bg-[radial-gradient(closest-side,rgb(111_53_214/0.14),rgb(217_104_26/0.08)_60%,transparent)]"
      />
      <figure className="overflow-hidden rounded-2xl border bg-card shadow-[0_30px_60px_-24px_rgb(30_22_51/0.35)]">
        <figcaption className="sr-only">
          Example report. {s.title}. {s.headline} Overall score {s.overall.toFixed(1)} out of 5, up{" "}
          {s.sinceLast.toFixed(1)} since autumn.{" "}
          {s.gaps.map((g) => `${g.name}: ${g.score.toFixed(1)} against a target of ${g.target.toFixed(1)}.`).join(" ")}{" "}
          Top comment theme: {s.theme.name}, shown only when 5 or more people answered.
        </figcaption>
        <div aria-hidden="true">
          <div className="flex items-center justify-between gap-4 bg-ink px-5 pt-6 pb-6 sm:px-6 lg:pt-14 text-white">
            <div>
              <p className="text-xs tracking-wider text-[#cdbfe8] uppercase">{s.title}</p>
              <p className="mt-2 max-w-xs font-serif text-lg leading-snug sm:text-xl">{s.headline}</p>
            </div>
            <MiniDial score={s.overall} />
          </div>
          <div className="px-5 pt-4 pb-6 sm:px-6 lg:pb-20">
            <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-primary" /> Team score
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-2 border-brass" /> Target
              </span>
              <span className="ml-auto">Gap</span>
            </div>
            <GapChart rows={s.gaps} compact showAxis={false} className="sm:text-base" />
          </div>
        </div>
      </figure>

      <div
        aria-hidden="true"
        className="mt-4 flex items-center gap-4 rounded-xl border bg-card px-4 py-2.5 shadow-[0_18px_40px_-16px_rgb(30_22_51/0.35)] lg:absolute lg:-top-5 lg:-right-8 lg:mt-0"
      >
        <div>
          <p className="text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase">Since autumn</p>
          <p className="font-serif text-2xl font-semibold text-primary">
            +{s.sinceLast.toFixed(1)} <span className="text-sm font-normal text-muted-foreground">overall</span>
          </p>
        </div>
        <svg viewBox="0 0 168 34" className="h-8 w-28">
          <polyline points="4,28 60,24 112,14 164,6" fill="none" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="164" cy="6" r="4" className="fill-brass" />
        </svg>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:contents">
        <TourButton className="lg:absolute lg:-bottom-28 lg:-left-8 lg:w-64" />
        <div
          aria-hidden="true"
          className="rounded-xl border bg-card p-4 text-sm shadow-[0_18px_40px_-16px_rgb(30_22_51/0.35)] lg:absolute lg:-right-6 lg:-bottom-24 lg:w-72"
        >
          <p className="text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase">Top comment theme</p>
          <p className="mt-1 font-serif text-base font-semibold">{s.theme.name}</p>
          <p className="mt-1 leading-snug text-muted-foreground">&ldquo;{s.theme.quote}&rdquo;</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
            <svg viewBox="0 0 12 13" className="size-3">
              <rect x="1" y="6" width="10" height="7" rx="1.5" className="fill-primary" />
              <path d="M3.5 6V4a2.5 2.5 0 015 0v2" className="stroke-primary" strokeWidth="1.6" fill="none" />
            </svg>
            Shown only with 5+ responses
          </p>
        </div>
      </div>
    </div>
  );
}

/** The report cover's score dial, in the opening's accent colors. */
function MiniDial({ score }: { score: number }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 96 96" className="size-20 shrink-0 sm:size-24">
      <circle cx="48" cy="48" r={r} fill="none" strokeWidth="9" className="stroke-white/15" />
      <circle
        cx="48"
        cy="48"
        r={r}
        fill="none"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(score / 5) * c} ${c}`}
        transform="rotate(-90 48 48)"
        className="stroke-[#f08a3e]"
      />
      <text x="48" y="55" textAnchor="middle" className="fill-white font-serif text-[24px] font-semibold">
        {score.toFixed(1)}
      </text>
    </svg>
  );
}
