import { changeReadiness } from "./change-readiness";
import { employeeSurvey } from "./employee-survey";
import { engagementPulse } from "./engagement-pulse";
import { joinerSurvey } from "./joiner";
import { leadershipCompetencies } from "./leadership";
import { leadership360 } from "./leadership-360";
import { leaverSurvey } from "./leaver";
import { readinessPublished } from "./readiness-published";
import { trainingManagersSurvey, trainingProgramSurvey } from "./training";
import type { BundledTemplate } from "./types";

/**
 * Templates bundled with Talentz. Each is copied into the database by
 * `npm run db:migrate` and copied again into every assessment made from it,
 * so editing an assessment never changes the template.
 */
export const bundledTemplates: BundledTemplate[] = [leadershipCompetencies, engagementPulse, employeeSurvey, changeReadiness, readinessPublished, joinerSurvey, leaverSurvey, leadership360, trainingProgramSurvey, trainingManagersSurvey];

export type { BundledTemplate };
