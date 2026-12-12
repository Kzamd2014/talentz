import Link from "next/link";
import { Suspense } from "react";
import { AssessmentTabs } from "./tabs";

export default function AssessmentLayout({ children, params }: LayoutProps<"/dashboard/assessments/[id]">) {
  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        <Link href="/dashboard" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← All assessments
        </Link>
        <Suspense fallback={null}>
          <AssessmentTabs params={params} />
        </Suspense>
      </div>
      {children}
    </div>
  );
}
