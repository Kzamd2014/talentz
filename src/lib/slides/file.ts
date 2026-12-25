export const SLIDES_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** A plain file name from a report's name: "Team pulse (sample)" becomes "team-pulse-sample.pptx". */
export function slidesFileName(name: string): string {
  const plain = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
  return `${plain || "report"}.pptx`;
}
