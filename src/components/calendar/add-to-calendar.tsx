import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Downloads a calendar file, which opens in Outlook, Apple Calendar or Google Calendar. Hidden in print. */
export function AddToCalendar({ href, label }: { href: string; label: string }) {
  return (
    <Button asChild variant="outline" className="h-auto min-h-11 max-w-full shrink whitespace-normal print:hidden">
      <a href={href} download>
        <CalendarPlus aria-hidden="true" />
        {label}
      </a>
    </Button>
  );
}
