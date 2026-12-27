import { type ChatGuide, chatGuide } from "@/lib/help/chat";
import { listGuides } from "@/lib/help/guides";

/** The Help guides for the help chat, which looks through them in the reader's browser. The same public text as the Help pages. */
export function GET() {
  return Response.json(listGuides().map(chatGuide) satisfies ChatGuide[]);
}
