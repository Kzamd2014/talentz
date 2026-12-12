import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/lib/guide/next-step";

/** Where each step's action lives, relative to the assessment. */
const href = (base: string, tab: NonNullable<NextStep["action"]>["tab"]) =>
  tab === "status" ? `${base}#status-heading` : `${base}/${tab}`;

/** The one next thing to do on an assessment, at the top of its Overview. */
export function NextStepCard({ step, base }: { step: NextStep; base: string }) {
  return (
    <section
      aria-labelledby="next-step-heading"
      className="space-y-3 rounded-xl border border-l-4 border-l-brass bg-card p-5 shadow-sm"
      data-testid="next-step"
    >
      <p className="text-xs font-semibold tracking-wide text-brass-foreground uppercase">Next step</p>
      <h2 id="next-step-heading" className="text-xl font-semibold">
        {step.title}
      </h2>
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{step.text}</p>
      {step.action || step.secondary ? (
        <div className="flex flex-wrap gap-3 pt-1">
          {step.action ? (
            <Button asChild>
              <Link href={href(base, step.action.tab)}>{step.action.label}</Link>
            </Button>
          ) : null}
          {step.secondary ? (
            <Button asChild variant="outline">
              <Link href={href(base, step.secondary.tab)}>{step.secondary.label}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
