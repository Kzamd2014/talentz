import { Suspense } from "react";
import { AssessmentTabs } from "./tabs";
import { BackToDashboard } from "@/components/back-link";

export default function AssessmentLayout({ children, params }: LayoutProps<"/dashboard/assessments/[id]">) {
  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        <BackToDashboard />
        <Suspense fallback={null}>
          <AssessmentTabs params={params} />
        </Suspense>
      </div>
      {children}
    </div>
  );
}
