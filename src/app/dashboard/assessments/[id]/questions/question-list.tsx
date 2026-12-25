import { ExtraDetail } from "@/components/template-contents";
import type { AssessmentDraft } from "@/lib/builder/draft";

const target = (t: number | null) => (t === null ? "No target" : `Target ${t.toFixed(1)}`);

/** The questions of an opened assessment, as a plain list rather than a locked form. */
export function QuestionList({ draft, sectionLabel }: { draft: AssessmentDraft; sectionLabel: string }) {
  return (
    <div className="space-y-8" data-testid="question-list">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">Questions</h1>
        <p className="text-sm text-muted-foreground">
          This assessment has been opened, so its questions can&apos;t be changed. That keeps everyone&apos;s answers
          comparable. Every statement is answered on a 1 to 5 scale.
        </p>
      </div>
      <section aria-labelledby="sections-heading" className="space-y-4">
        <h2 id="sections-heading" className="text-xl font-semibold">
          {sectionLabel}
        </h2>
        <ol className="space-y-4">
          {draft.competencies.map((c) => (
            <li key={c.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{c.name}</h3>
                <span className="text-sm text-brass-foreground tabular-nums">{target(c.targetLevel)}</span>
              </div>
              {c.description ? <p className="text-sm text-muted-foreground">{c.description}</p> : null}
              <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                {c.items.map((i) => (
                  <li key={i.id}>
                    {i.text}
                    {i.allowDontKnow ? <span className="text-muted-foreground"> (offers “Don&apos;t know”)</span> : null}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </section>
      {draft.extraQuestions.length ? (
        <section aria-labelledby="extras-heading" className="space-y-3">
          <h2 id="extras-heading" className="text-xl font-semibold">
            Recommend and choice questions
          </h2>
          <ol className="list-decimal space-y-3 rounded-xl border bg-card p-5 pl-10 text-sm shadow-sm">
            {draft.extraQuestions.map((q) => (
              <li key={q.id}>
                {q.text} <ExtraDetail type={q.type} options={q.options} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {draft.commentQuestions.length ? (
        <section aria-labelledby="open-heading" className="space-y-3">
          <h2 id="open-heading" className="text-xl font-semibold">
            Open questions
          </h2>
          <p className="text-sm text-muted-foreground">
            People answer these in their own words. Answers are only shown once 5 or more people respond.
          </p>
          <ol className="list-decimal space-y-1.5 rounded-xl border bg-card p-5 pl-10 text-sm shadow-sm">
            {draft.commentQuestions.map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
