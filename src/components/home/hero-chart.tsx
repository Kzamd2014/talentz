// Made-up figures for the chart in the home page opening. The March scores match the first example further down.
export const HERO_ROUNDS = {
  headline: "Four themes moved toward target. Workload barely did.",
  target: 4.2,
  themes: [
    { name: "Priorities", autumn: 2.9, march: 3.6 },
    { name: "Feedback", autumn: 2.8, march: 3.3 },
    { name: "Trust", autumn: 3.4, march: 3.9 },
    { name: "Workload", autumn: 2.7, march: 2.8 },
    { name: "Teamwork", autumn: 3.5, march: 4.0 },
  ],
};

/** Where a score sits along its track, which runs from 2 to 5. */
const along = (score: number) => `${((score - 2) / 3) * 100}%`;

/**
 * Five themes moving from their autumn score toward a target, drawn large on deep purple.
 * The dots slide once when the page opens, and simply sit in place with reduced motion.
 * Screen readers get the same figures as a sentence.
 */
export function HeroChart() {
  const { headline, target, themes } = HERO_ROUNDS;
  return (
    <figure data-testid="hero-chart" className="text-white">
      <figcaption>
        <span className="block font-serif text-xl leading-snug font-semibold text-balance sm:text-2xl">{headline}</span>
        <span className="sr-only">
          Sample figures.{" "}
          {themes
            .map((t) => `${t.name}: ${t.autumn.toFixed(1)} in autumn, ${t.march.toFixed(1)} in March, target ${target.toFixed(1)}.`)
            .join(" ")}
        </span>
      </figcaption>
      <div aria-hidden="true">
        <div className="mt-6 space-y-3">
          {themes.map((t) => (
            <div key={t.name}>
              <p className="flex justify-between">
                <span>{t.name}</span>
                <span className="text-[#cdbfe8]">
                  {t.autumn.toFixed(1)} to <span className="font-semibold text-white">{t.march.toFixed(1)}</span>
                </span>
              </p>
              <div className="relative mx-5 h-10">
                {/* The track runs on past the edge of the screen; the section around it clips it. */}
                <span className="absolute top-[19px] -right-[60vw] -left-5 h-0.5 bg-[#4a3f66]" />
                <span
                  className="absolute top-[17px] h-1.5 bg-[#f08a3e]"
                  style={{ left: along(t.march), width: `${((target - t.march) / 3) * 100}%` }}
                />
                <span
                  className="absolute top-2.5 size-5 -translate-x-1/2 rounded-full border-2 border-[#b08cf5] bg-ink"
                  style={{ left: along(t.autumn) }}
                />
                <span
                  className="absolute top-0.5 size-9 -translate-x-1/2 rounded-full border-[6px] border-[#f08a3e] bg-ink"
                  style={{ left: along(target) }}
                />
                <span
                  className="absolute top-1 size-8 -translate-x-1/2 rounded-full bg-[#b08cf5] motion-safe:animate-[score-moves_1.6s_cubic-bezier(0.6,0,0.2,1)_0.5s_backwards]"
                  style={{ left: along(t.march), "--from": along(t.autumn) } as React.CSSProperties}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#e4dcf2]">
          <Key className="border-2 border-[#b08cf5]">Autumn</Key>
          <Key className="bg-[#b08cf5]">March</Key>
          <Key className="border-[3px] border-[#f08a3e]">Target</Key>
          <span>Sample figures</span>
        </p>
      </div>
    </figure>
  );
}

function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`size-3.5 rounded-full ${className}`} />
      {children}
    </span>
  );
}
