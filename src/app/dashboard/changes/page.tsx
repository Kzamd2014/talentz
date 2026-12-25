import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/page-skeleton";
import { ChangeList } from "../lists";

export const metadata: Metadata = { title: "Change projects · Talentz" };

export default function ChangesPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Change projects</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard/changes/load">See change load</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/changes/new">New change project</Link>
          </Button>
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <ChangeList />
      </Suspense>
    </div>
  );
}
