/**
 * Readiness across a change's rounds: overall readiness per round, then the
 * movement by area between each pair. Figures come from getReadinessOverTime,
 * which reads getResults, so rounds under the floor show no numbers and a step
 * is shown only when both rounds pass it.
 */
import Link from "next/link";
import type { Round, Step } from "@/lib/data/readiness";
import { LEVEL_WORDS, readinessLevel } from "@/lib/readiness/view";

/** A score, or a dash that screen readers hear as words. */
export function Num({ n, none = "No score", sign = false }: { n: number | null; none?: string; sign?: boolean }) {
  if (n === null)
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{none}</span>
      </>
    );
  return <>{sign && n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2)}</>;
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Wrapper for a table that may scroll sideways: focusable so keyboards can scroll it in every browser. */
const scrollClass =
  "overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const levelText = (score: number | null) => {
  const level = readinessLevel(score);
  return level ? LEVEL_WORDS[level] : "Not enough ratings";
};

export function ReadinessRounds({ rounds, steps, current, links = true }: { rounds: Round[]; steps: Step[]; current?: string; links?: boolean }) {
  const roundName = (r: Round) => r.label ?? r.name;
  return (
    <>
      <div
        role="region"
        tabIndex={0}
        aria-label="Table of rounds"
        className={scrollClass}
      >
        <table className="w-full text-sm" data-testid="readiness-rounds">
          <caption className="sr-only">
            Overall readiness in each round of the change
          </caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                Round
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Overall
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Reads as
              </th>
            </tr>
          </thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  {r.id === current || !links ? (
                    roundName(r)
                  ) : (
                    <Link
                      href={`/dashboard/assessments/${r.id}/readiness`}
                      className={linkClass}
                    >
                      {roundName(r)}
                    </Link>
                  )}
                  {r.id === current ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (this one)
                    </span>
                  ) : null}
                </th>
                {r.state === "ready" ? (
                  <>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Num n={r.overall} />
                    </td>
                    <td className="px-4 py-2">{levelText(r.overall)}</td>
                  </>
                ) : (
                  <td colSpan={2} className="px-4 py-2 text-muted-foreground">
                    {r.ongoing ? "Ongoing survey, no results yet" : `Shows at ${r.needed} responses (${r.responses} so far)`}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {steps.map((s) => {
        const from = rounds.find((r) => r.id === s.from)!;
        const to = rounds.find((r) => r.id === s.to)!;
        return (
          <div key={`${s.from}-${s.to}`} className="space-y-2">
            <h3 className="font-semibold">
              From {roundName(from)} to {roundName(to)}
            </h3>
            {s.state === "withheld" ? (
              <p
                className="text-sm text-muted-foreground"
                data-testid="step-withheld"
              >
                Not shown: both rounds need at least 5 responses before they can
                be compared.
              </p>
            ) : (
              <div
                role="region"
                tabIndex={0}
                aria-label={`Table of change from ${roundName(from)} to ${roundName(to)}`}
                className={scrollClass}
              >
                <table className="w-full text-sm" data-testid="readiness-step">
                  <caption className="sr-only">
                    Change in readiness from {roundName(from)} to{" "}
                    {roundName(to)}
                  </caption>
                  <thead>
                    <tr className="border-b bg-secondary/60 text-left">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Area
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Before
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Now
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...s.rows, s.overall].map((row) => (
                      <tr key={row.name} className="border-b last:border-0">
                        <th
                          scope="row"
                          className="px-4 py-2 text-left font-medium"
                        >
                          {row.name}
                        </th>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.before} />
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.after} />
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.change} none="No change figure" sign />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
