import { TabLinks } from "./tab-links";

export async function AssessmentTabs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/dashboard/assessments/${id}`;
  return (
    <TabLinks
      links={[
        { href: base, label: "Overview" },
        { href: `${base}/questions`, label: "Questions" },
        { href: `${base}/people`, label: "People and links" },
        { href: `${base}/results`, label: "Results" },
        { href: `${base}/plan`, label: "Action plan" },
      ]}
    />
  );
}
