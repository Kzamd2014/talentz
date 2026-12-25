import type { ExtraFigure } from "@/lib/privacy/extras";
import { bandRows, fromSome, HIDDEN_CHOICES, notShown, ofPeople, percent, signedScore, WHAT_THE_SCORE_IS } from "@/lib/report/extras";

/**
 * Recommend scores and single-choice questions in a report, for everyone
 * together. Takes only what src/lib/privacy/extras.ts let through.
 */
export function ExtraResults({ extras, responses, before }: { extras: ExtraFigure[]; responses: number; before?: { round: number; scores: Record<string, number> } }) {
  return (
    <section aria-labelledby="extras-heading" className="space-y-4" data-testid="extra-results">
      <h2 id="extras-heading" className="text-xl font-semibold">
        Recommend and choice questions
      </h2>
      <ul className="grid items-start gap-4 lg:grid-cols-2">
        {extras.map((q) => (
          <li key={q.id} className="print-keep space-y-4 rounded-xl border bg-card p-5 shadow-sm">
            <h3 className="font-semibold wrap-anywhere">{q.text}</h3>
            {q.state !== "ready" ? (
              <p className="text-sm text-muted-foreground">{notShown(q.state)}</p>
            ) : (
              <>
                {q.type === "recommend" ? <Recommend q={q} earlier={before && before.scores[q.text] !== undefined ? { round: before.round, score: before.scores[q.text] } : null} /> : <Choice q={q} />}
                {q.from !== responses ? (
                  <p className="text-sm text-muted-foreground">{fromSome(q.from)}</p>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Recommend({ q, earlier }: { q: Extract<ExtraFigure, { type: "recommend"; state: "ready" }>; earlier: { round: number; score: number } | null }) {
  return (
    <>
      <p>
        <span className="font-serif text-4xl font-semibold tabular-nums">{signedScore(q.score)}</span>{" "}
        <span className="text-sm text-muted-foreground">on a scale from −100 to +100</span>
      </p>
      {earlier ? (
        <p className="text-sm">
          Round {earlier.round} was {signedScore(earlier.score)}.
        </p>
      ) : null}
      {q.bands ? <Bars rows={bandRows(q.bands)} from={q.from} /> : <p className="text-sm text-muted-foreground">How many people gave each answer isn&apos;t shown, because it could point to a few of them.</p>}
      <p className="text-sm text-muted-foreground">{WHAT_THE_SCORE_IS}</p>
    </>
  );
}

function Choice({ q }: { q: Extract<ExtraFigure, { type: "choice"; state: "ready" }> }) {
  return (
    <>
      <Bars rows={q.options} from={q.from} />
      {q.options.some((o) => o.count === null) ? <p className="text-sm text-muted-foreground">{HIDDEN_CHOICES}</p> : null}
    </>
  );
}

/** A plain list with bars. The words hold every figure, so the bars are hidden from screen readers. */
function Bars({ rows, from }: { rows: { label: string; count: number | null }[]; from: number }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="space-y-1.5 text-sm">
          <p className="flex flex-wrap justify-between gap-x-4">
            <span className="min-w-24 flex-1 wrap-anywhere">{r.label}</span>
            <span className="shrink-0 text-right tabular-nums text-muted-foreground">{r.count === null ? "Not shown" : ofPeople(r.count, from)}</span>
          </p>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-border print:border">
            {r.count ? <div className="h-full rounded-full bg-primary print:[print-color-adjust:exact]" style={{ width: `${percent(r.count, from)}%` }} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
