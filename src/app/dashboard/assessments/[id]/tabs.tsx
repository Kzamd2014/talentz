import { BackLink } from "@/components/back-link";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment } from "@/lib/data/assessments";
import { hasReadinessView } from "@/lib/data/readiness";
import { isUuid } from "@/lib/ids";
import { TabLinks } from "./tab-links";

export async function AssessmentTabs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/dashboard/assessments/${id}`;
  const practitioner = await requirePractitioner();
  const readiness = isUuid(id) && (await hasReadinessView(getDb(), practitioner.orgId, id));
  const is360 = isUuid(id) && (await getAssessment(getDb(), practitioner.orgId, id))?.kind === "feedback_360";
  return (
    <div className="space-y-6">
      <BackLink href={is360 ? "/dashboard/feedback" : "/dashboard/assessments"}>{is360 ? "360 feedback" : "Assessments"}</BackLink>
      <TabLinks
        links={[
          { href: base, label: "Overview" },
          { href: `${base}/questions`, label: "Questions", also: ["preview", "languages", "template"].map((page) => `${base}/${page}`) },
          { href: `${base}/people`, label: is360 ? "Raters and links" : "People and links" },
          { href: `${base}/results`, label: "Results" },
          ...(readiness ? [{ href: `${base}/readiness`, label: "Readiness" }] : []),
          { href: `${base}/plan`, label: "Action plan" },
        ]}
      />
    </div>
  );
}
