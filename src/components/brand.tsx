import { cn } from "@/lib/utils";

/**
 * The Talentz mark: a ring with a brass segment, like one score on a dial.
 * Decorative; the wordmark next to it carries the name.
 */
export function BrandMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  // Circumference of r=8 is about 50.3.
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("size-6 shrink-0", className)}>
      <circle cx="12" cy="12" r="8" fill="none" strokeWidth="4.5" stroke={onDark ? "#5fa394" : "#1d5e55"} />
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="none"
        strokeWidth="4.5"
        stroke="#b57a1e"
        strokeDasharray="14 50.3"
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

export function Wordmark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-serif text-xl font-semibold tracking-tight", className)}>
      <BrandMark onDark={onDark} />
      Talentz
    </span>
  );
}
