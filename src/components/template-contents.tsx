import type { PackTemplate } from "@/lib/packs/format";
import { countStatements } from "@/lib/packs/format";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "360 feedback, 24 statements, 2 open questions" */
export function templateSummary(t: Pick<PackTemplate, "content">) {
  const open = t.content.commentQuestions.length;
  const extras = t.content.extraQuestions ?? [];
  const scores = extras.filter((q) => q.type === "recommend").length;
  const choices = extras.length - scores;
  return [
    t.content.audience === "360" ? "360 feedback" : "Survey",
    count(countStatements(t.content), "statement", "statements"),
    ...(scores ? [count(scores, "recommend score", "recommend scores")] : []),
    ...(choices ? [count(choices, "choice question", "choice questions")] : []),
    ...(open ? [count(open, "open question", "open questions")] : []),
  ].join(", ");
}

/** How a recommend or choice question is answered. */
export function ExtraDetail({ type, options }: { type: "recommend" | "choice"; options: string[] }) {
  return type === "recommend" ? (
    <span className="text-muted-foreground">(0 to 10)</span>
  ) : (
    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground wrap-anywhere">
      {options.map((o, n) => (
        <li key={n}>{o}</li>
      ))}
    </ul>
  );
}

/** Every word in a template, as plain text, so it can be read through before it is used or shared. */
export function TemplateContents({ template: t, level = 2 }: { template: PackTemplate; level?: 2 | 3 | 4 }) {
  const Heading = `h${level}` as "h2" | "h3" | "h4";
  return (
    <div className="space-y-5" data-testid="template-contents">
      {t.content.competencies.map((c, i) => (
        <section key={i} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Heading className="font-semibold wrap-anywhere">{c.name}</Heading>
            <span className="text-sm text-brass-foreground tabular-nums">
              {c.targetLevel === undefined ? "No target" : `Target ${c.targetLevel.toFixed(1)}`}
            </span>
          </div>
          {c.description ? <p className="text-sm text-muted-foreground wrap-anywhere">{c.description}</p> : null}
          <ol className="list-decimal space-y-1.5 pl-5 text-sm wrap-anywhere">
            {c.items.map((item, n) => (
              <li key={n}>
                {item.text}
                {item.allowDontKnow === false ? <span className="text-muted-foreground"> (no “Don&apos;t know”)</span> : null}
              </li>
            ))}
          </ol>
          {c.suggestions?.length ? (
            <div className="space-y-1.5 pt-1 text-sm">
              <p className="font-medium">Suggested actions for the action plan</p>
              <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground wrap-anywhere">
                {c.suggestions.map((s, n) => (
                  <li key={n}>{s}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ))}
      {t.content.extraQuestions?.length ? (
        <section className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
          <Heading className="font-semibold">Recommend and choice questions</Heading>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm wrap-anywhere">
            {t.content.extraQuestions.map((q, n) => (
              <li key={n}>
                {q.text} <ExtraDetail type={q.type} options={q.type === "choice" ? q.options : []} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {t.content.commentQuestions.length ? (
        <section className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
          <Heading className="font-semibold">Open questions</Heading>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm wrap-anywhere">
            {t.content.commentQuestions.map((q, n) => (
              <li key={n}>{q}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** What was taken out before sharing, and what to look at. */
export function CleaningNotes({ replaced, check }: { replaced: number; check: string[] }) {
  if (!replaced && !check.length) return null;
  return (
    <div className="space-y-2 rounded-xl border border-l-4 border-l-brass bg-card px-5 py-4 text-sm shadow-sm" data-testid="cleaning-notes">
      {replaced ? (
        <p>
          {count(replaced, "detail that could identify people or your organization was", "details that could identify people or your organization were")}{" "}
          replaced, for example with “[name]” or “our organization”. You can see it below.
        </p>
      ) : null}
      {check.map((c) => (
        <p key={c}>{c}</p>
      ))}
    </div>
  );
}
