import Link from "next/link";
import { Button } from "@/components/ui/button";

type StepLink = { label: string; href: string };

/** The one next thing to do, at the top of an assessment's or a change's page. */
export function StepCard({ title, text, action, secondary }: { title: string; text: string; action?: StepLink; secondary?: StepLink }) {
  return (
    <section
      aria-labelledby="next-step-heading"
      className="space-y-3 rounded-xl border border-l-4 border-l-brass bg-card p-5 shadow-sm"
      data-testid="next-step"
    >
      <p className="text-xs font-semibold tracking-wide text-brass-foreground uppercase">Next step</p>
      <h2 id="next-step-heading" className="text-xl font-semibold">
        {title}
      </h2>
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{text}</p>
      {action || secondary ? (
        <div className="flex flex-wrap gap-3 pt-1">
          {action ? (
            <Button asChild>
              <Link href={action.href}>{action.label}</Link>
            </Button>
          ) : null}
          {secondary ? (
            <Button asChild variant="outline">
              <Link href={secondary.href}>{secondary.label}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
