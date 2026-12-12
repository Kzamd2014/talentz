import { engagementPulse } from "./engagement-pulse";
import { leadershipCompetencies } from "./leadership";
import type { BundledTemplate } from "./types";

/**
 * Templates bundled with Talentz. Each is copied into the database by
 * `npm run db:migrate` and copied again into every assessment made from it,
 * so editing an assessment never changes the template.
 */
export const bundledTemplates: BundledTemplate[] = [leadershipCompetencies, engagementPulse];

export type { BundledTemplate };
