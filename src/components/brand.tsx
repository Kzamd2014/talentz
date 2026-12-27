import { cn } from "@/lib/utils";

/**
 * The Talentz mark: a score dot reaching up to a target ring, the same
 * idea as the gap chart in every report. Decorative; the wordmark carries the name.
 */
export function BrandMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  const green = onDark ? "#86d13c" : "#1f7a14";
  const blue = onDark ? "#4fb8e8" : "#0076a8";
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={cn("size-6 shrink-0", className)}>
      <line x1="8.5" y1="23.5" x2="19.1" y2="12.9" stroke={green} strokeWidth="3" strokeLinecap="round" />
      <circle cx="8.5" cy="23.5" r="5" fill={green} />
      <circle cx="23" cy="9" r="5.5" fill="none" stroke={blue} strokeWidth="3" />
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
