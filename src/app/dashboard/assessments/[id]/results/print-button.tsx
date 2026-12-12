"use client";

import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog, where "Save as PDF" is one of the choices. */
export function PrintButton() {
  return (
    <Button type="button" variant="outline" className="text-foreground print:hidden" onClick={() => window.print()}>
      Save as PDF
    </Button>
  );
}
