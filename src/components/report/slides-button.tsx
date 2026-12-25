import { Button } from "@/components/ui/button";

/** Sits beside "Save as PDF" on the dark report header, so its focus ring is white. */
export function SlidesButton({ kind, id }: { kind: "results" | "change"; id: string }) {
  return (
    <Button asChild variant="outline" className="text-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink print:hidden">
      <a href={`/dashboard/slides/${kind}/${id}`} aria-describedby="slides-note">
        Download slides
      </a>
    </Button>
  );
}
