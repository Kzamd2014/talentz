"use client";

import { Button } from "@/components/ui/button";

/** Sits on the dark report header, so its focus ring is white. Opens the browser's print dialog, where "Save as PDF" is one of the choices. */
export function PrintButton() {
  return (
    <Button type="button" variant="outline" className="text-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink print:hidden" onClick={() => window.print()}>
      Save as PDF
    </Button>
  );
}
