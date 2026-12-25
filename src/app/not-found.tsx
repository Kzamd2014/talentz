import type { Metadata } from "next";
import Link from "next/link";
import { CenteredCard } from "@/components/centered-card";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found · Talentz" };

export default function NotFound() {
  return (
    <CenteredCard
      title="We can't find that page"
      description="This page could not be found. If you were sent a link, open it again from the message, or check that you copied all of it."
    >
      <Button asChild className="w-full">
        <Link href="/">Go to the home page</Link>
      </Button>
    </CenteredCard>
  );
}
