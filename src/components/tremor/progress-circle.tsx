// Adapted from Tremor ProgressCircle [v0.0.3], Apache-2.0. See ./README.md.

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const trackVariants = cva("transition-colors ease-linear", {
  variants: {
    variant: {
      default: "stroke-secondary",
      accent: "stroke-brass/25",
      /** For the dark report cover. Prints like default. */
      onDark: "stroke-white/15 print:stroke-border",
    },
  },
  defaultVariants: { variant: "default" },
});

const arcVariants = cva("transition-colors ease-linear", {
  variants: {
    variant: {
      default: "stroke-primary",
      accent: "stroke-brass",
      onDark: "stroke-[#f08a3e] print:stroke-primary",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface ProgressCircleProps
  extends Omit<React.SVGProps<SVGSVGElement>, "value">,
    VariantProps<typeof arcVariants> {
  value?: number;
  max?: number;
  /** Drawing size in SVG units; set the rendered size with className. */
  radius?: number;
  strokeWidth?: number;
  showAnimation?: boolean;
  /** Spoken name, such as "Overall score 3.60 out of 5". */
  label: string;
  /** Shown in the middle of the circle. */
  children?: React.ReactNode;
}

/**
 * A ring that fills clockwise from the top to show value out of max. Exposed
 * to screen readers as an image with the given label, since it shows a
 * reading rather than something still in progress.
 */
export function ProgressCircle({
  value = 0,
  max = 100,
  radius = 60,
  strokeWidth = 11,
  showAnimation = false,
  variant,
  label,
  className,
  children,
  ...props
}: ProgressCircleProps) {
  const safeValue = Math.min(max, Math.max(value, 0));
  const r = radius - strokeWidth / 2;
  const circumference = r * 2 * Math.PI;
  const offset = circumference - (safeValue / max) * circumference;
  return (
    <div className={cn("@container relative", className)} role="img" aria-label={label} data-value={safeValue} data-max={max}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${radius * 2} ${radius * 2}`}
        className="size-full -rotate-90"
        {...props}
      >
        <circle r={r} cx={radius} cy={radius} strokeWidth={strokeWidth} fill="transparent" className={trackVariants({ variant })} />
        {safeValue > 0 ? (
          <circle
            r={r}
            cx={radius}
            cy={radius}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
            className={cn(arcVariants({ variant }), showAnimation && "transition-all duration-300 ease-in-out motion-reduce:transition-none")}
          />
        ) : null}
      </svg>
      {children ? (
        <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center">
          {children}
        </div>
      ) : null}
    </div>
  );
}
