import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { hasReadinessView } from "@/lib/data/readiness";
import { isUuid } from "@/lib/ids";
import { TabLinks } from "./tab-links";

export async function AssessmentTabs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/dashboard/assessments/${id}`;
  const practitioner = await requirePractitioner();
  const readiness = isUuid(id) && (await hasReadinessView(getDb(), practitioner.orgId, id));
  return (
    <TabLinks
      links={[
        { href: base, label: "Overview" },
        { href: `${base}/questions`, label: "Questions" },
        { href: `${base}/people`, label: "People and links" },
        { href: `${base}/results`, label: "Results" },
        ...(readiness ? [{ href: `${base}/readiness`, label: "Readiness" }] : []),
        { href: `${base}/plan`, label: "Action plan" },
      ]}
    />
  );
}
