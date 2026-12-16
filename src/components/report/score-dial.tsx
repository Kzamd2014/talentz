import { ProgressCircle } from "@/components/tremor/progress-circle";

/** The overall score as a dial out of 5, echoing the Talentz mark. Built on Tremor's progress circle. */
export function ScoreDial({ score, className }: { score: number; className?: string }) {
  return (
    <ProgressCircle
      value={score}
      max={5}
      variant="onDark"
      label={`Overall score ${score.toFixed(2)} out of 5`}
      className={className}
    >
      <span className="font-serif text-[23cqw] leading-none font-semibold text-white print:text-foreground">
        {score.toFixed(2)}
      </span>
      <span className="mt-[2cqw] text-[8.5cqw] text-[#c3b6e0] print:text-muted-foreground">out of 5</span>
    </ProgressCircle>
  );
}
