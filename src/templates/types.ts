import type { TemplateContent } from "@/db/schema";

/** A template that ships with Talentz (CC BY 4.0). */
export type BundledTemplate = {
  key: string;
  name: string;
  description: string;
  kind: "competency" | "pulse";
  license: string;
  content: TemplateContent;
};
