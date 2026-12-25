import { CalendarPlus } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";

/**
 * Downloads a calendar file, which opens in Outlook, Apple Calendar or Google
 * Calendar. `mayChange` adds a note for dates the reader's organization can
 * move: a calendar entry that is already saved stays where it was. Hidden in print.
 */
export function AddToCalendar({ href, label, mayChange = false }: { href: string; label: string; mayChange?: boolean }) {
  const noteId = useId();
  const button = (
    <Button asChild variant="outline" className="h-auto min-h-11 max-w-full shrink whitespace-normal print:hidden">
      <a href={href} download aria-describedby={mayChange ? noteId : undefined}>
        <CalendarPlus aria-hidden="true" />
        {label}
      </a>
    </Button>
  );
  if (!mayChange) return button;
  return (
    <div className="space-y-1 print:hidden">
      {button}
      <p id={noteId} className="text-xs text-muted-foreground">
        If this date changes, add it again. Calendars don&apos;t update by themselves.
      </p>
    </div>
  );
}
