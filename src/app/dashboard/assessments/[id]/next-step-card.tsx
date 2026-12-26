import { StepCard } from "@/components/step-card";
import type { NextStep } from "@/lib/guide/next-step";

/** Where each step's action lives, relative to the assessment. */
const link = (base: string, to: NextStep["action"]) =>
  to && { label: to.label, href: to.tab === "status" ? `${base}#status-heading` : `${base}/${to.tab}` };

/** The one next thing to do on an assessment, at the top of its Overview. */
export function NextStepCard({ step, base }: { step: NextStep; base: string }) {
  return <StepCard title={step.title} text={step.text} action={link(base, step.action)} secondary={link(base, step.secondary)} />;
}
