import { countFor } from "@/lib/privacy/floor";

/**
 * A drafted action can say how many comments a theme had. Leaders only get
 * those counts at the anonymity floor or above, so smaller ones are put as
 * "Fewer than 5", the way theme counts are.
 */
export const detailForLeaders = (detail: string) =>
  detail.replace(/\b(\d+) comments? mentions? this\b/g, (whole, count: string) => (countFor(Number(count), "shared") === null ? "Fewer than 5 comments mention this" : whole));
