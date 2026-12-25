/**
 * Talentz database schema (Drizzle ORM, Postgres).
 *
 * Anonymity rules built into the shape of these tables (see docs/architecture.md):
 * - `response` has no link to `invite` or to any email address.
 * - `invite` records only whether it was used, never when.
 * - `response` stores only the submit date, never the time, so invites and
 *   responses can't be matched up by timing.
 * - In-progress answers (`draft_answer`) belong to the invite until submit;
 *   on submit they are copied into a new, unlinked response and deleted.
 *
 * The `user`, `session`, `account` and `verification` tables belong to
 * Better Auth (practitioner sign-in). Respondents never get a user row.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ImpactSizes } from "../lib/affected/validate";
import type { CheckAnswers, CheckKind } from "../lib/checks/questions";
import type { CommKind } from "../lib/comms/validate";
import type { ExtraReadings } from "../lib/privacy/extras";
import type { Pieces, Reading } from "../lib/privacy/history";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const templateKind = pgEnum("template_kind", ["competency", "pulse"]);
export const assessmentStatus = pgEnum("assessment_status", [
  "draft",
  "open",
  "closed",
]);
/**
 * How a question is answered: agreement from 1 to 5, in people's own words, a
 * 0-10 "would you recommend" score, or one choice from a list.
 */
export const itemType = pgEnum("item_type", ["rating", "comment", "recommend", "choice"]);
/** A team survey, or 360 feedback about one named person (Release 4). */
export const assessmentKind = pgEnum("assessment_kind", ["survey", "feedback_360"]);
export const planSource = pgEnum("plan_source", ["template", "ai"]);
/**
 * Owners manage colleagues and AI settings; practitioners do everything else
 * in the dashboard. Managers sign in to a separate, read-only manager view of
 * their own teams and never reach the dashboard (V3).
 */
export const memberRole = pgEnum("member_role", ["owner", "practitioner", "manager"]);
/** Used by development plan actions and by actions in survey and change plans. */
export const devActionStatus = pgEnum("dev_action_status", ["not_started", "in_progress", "done"]);
export const channelKind = pgEnum("channel_kind", ["slack", "teams"]);

export const organization = pgTable("organization", {
  id: id(),
  name: text("name").notNull(),
  // Optional AI settings. The org brings its own key; the app works without it.
  // Provider is "anthropic", "openai", "gemini", "deepseek" or "openai-compatible"
  // (any other service with an OpenAI-style API). Only "openai-compatible" uses ai_base_url.
  aiProvider: text("ai_provider"),
  aiBaseUrl: text("ai_base_url"),
  aiModel: text("ai_model"),
  aiKeyEncrypted: text("ai_key_encrypted"),
  // Shown in the privacy notice on every survey (V3). Both optional: without
  // them the notice tells respondents to ask whoever sent the survey.
  privacyContact: text("privacy_contact"),
  privacyPolicyUrl: text("privacy_policy_url"),
  // How long data is kept (V3). A daily cleanup applies these; see
  // src/lib/data/retention.ts. Results always stay.
  /** Days after an assessment closes before respondent emails and links are deleted. */
  retentionInviteDays: integer("retention_invite_days").notNull().default(30),
  /** Months after an assessment closes before word-for-word comments are deleted (themes stay). */
  retentionCommentMonths: integer("retention_comment_months").notNull().default(24),
  /** Months after a development plan is closed before it is deleted. */
  retentionPlanMonths: integer("retention_plan_months").notNull().default(12),
  /** Months after a talent review is closed before it and its placements are deleted (Release 4). */
  retentionReviewMonths: integer("retention_review_months").notNull().default(24),
  /**
   * The spread the organization aims for across low, medium and high, as
   * percentages, for performance and for potential. Information only in
   * calibration: nothing forces a distribution. Null means no guide.
   */
  talentSpreadGuide: jsonb("talent_spread_guide").$type<SpreadGuide>(),
  /** Talent reviews: whether managers can propose placements for their own people (Release 4). */
  managersCanPropose: boolean("managers_can_propose").notNull().default(true),
  /**
   * Whether a person sees their own agreed placement from their latest closed
   * talent review on their plan page. Off by default. Succession never shows.
   */
  sharePlacementWithPerson: boolean("share_placement_with_person").notNull().default(false),
  /**
   * Pseudonymous mode (V3): people and stakeholders show as codes (P-0142,
   * S-0317) everywhere on the dashboard and in practitioner emails. Only an
   * owner can reveal a name. See src/lib/data/pseudonyms.ts.
   */
  pseudonymous: boolean("pseudonymous").notNull().default(false),
  /**
   * Optional Slack or Teams incoming webhooks (Release 5), stored encrypted
   * like the AI key and never shown again in full: one for the team channel
   * (survey opening, reminder, closing soon) and one for practitioners' own
   * notices. Messages never carry a link, a code, a name or a figure.
   */
  channelKind: channelKind("channel_kind"),
  channelWebhookEncrypted: text("channel_webhook_encrypted"),
  practitionerWebhookEncrypted: text("practitioner_webhook_encrypted"),
  createdAt: createdAt(),
});

// --- Practitioner accounts (Better Auth) ---------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // Demo site visitors (Better Auth's anonymous sign-in). Always false elsewhere.
  isAnonymous: boolean("is_anonymous").default(false),
  // Set on first sign-in, when the practitioner names their organization.
  // One organization per person (V2). Set with the role.
  organizationId: uuid("organization_id").references(() => organization.id, {
    onDelete: "set null",
  }),
  organizationRole: memberRole("organization_role"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (t) => [index("user_organization").on(t.organizationId)]);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  /** Set when the person came in through this organization's own sign-in service. Such sessions last a day (src/lib/auth/session.ts). */
  companyOrgId: uuid("company_org_id"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user").on(t.userId)]);

/**
 * Better Auth's sign-in rate limits, kept in the database so they hold
 * across serverless instances (e.g. on Vercel).
 */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (t) => [index("account_user").on(t.userId)]);

/** Short-lived values such as sign-in link tokens (stored hashed). */
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * An invitation for a colleague to join an organization. Only a hash of the
 * link's token is stored, like respondent links. Single use and expiring.
 */
export const colleagueInvite = pgTable("colleague_invite", {
  id: id(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  role: memberRole("role").notNull().default("practitioner"),
  invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  accepted: boolean("accepted").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("colleague_invite_organization").on(t.organizationId)]);

/**
 * An email domain an organization says is its own (company sign-in). It counts
 * for nothing until a DNS record proves it, and only one organization can hold
 * a proven domain: others may list the same name, but can't prove it as well.
 */
export const organizationDomain = pgTable(
  "organization_domain",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Lower case, in DNS form (xn-- for other alphabets). */
    domain: text("domain").notNull(),
    /** What the DNS record must say. Not a secret: DNS is public. */
    proof: text("proof").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    /** When the daily check last got an answer about a proved domain. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    /** Since when the daily check has found the record gone. A domain gone for a week is no longer proved. */
    missingSince: timestamp("missing_since", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("organization_domain_org_domain").on(t.orgId, t.domain),
    uniqueIndex("organization_domain_proven").on(t.domain).where(sql`${t.verifiedAt} is not null`),
  ],
);

/**
 * An organization's own sign-in service (Okta, Microsoft Entra ID and others),
 * over OpenID Connect. One per organization, and off until an owner has tried
 * it. It is only believed about addresses at the organization's proved domains,
 * and only ever signs people in to accounts in that organization.
 */
export const companyConnection = pgTable("company_connection", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  /** The service's own address, e.g. https://acme.okta.com. */
  issuer: text("issuer").notNull(),
  clientId: text("client_id").notNull(),
  /** Encrypted like the AI key. Never shown again or sent anywhere but the service. */
  clientSecretEncrypted: text("client_secret_encrypted").notNull(),
  /** Changes on every save, so a sign-in started before a change can't finish after it. */
  version: uuid("version").notNull().defaultRandom(),
  /** When an owner last completed a trial sign-in with these exact settings. */
  testedAt: timestamp("tested_at", { withTimezone: true }),
  enabled: boolean("enabled").notNull().default(false),
  /** People at a proved domain may only sign in this way. Never applies to owners. */
  required: boolean("required").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Which account a person at the sign-in service uses. Made the first time they
 * sign in, by their confirmed address; after that the service's own lasting id
 * decides, so changing an address there can't open someone else's account.
 */
export const companyIdentity = pgTable(
  "company_identity",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => companyConnection.orgId, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.subject] }), unique("company_identity_org_user").on(t.orgId, t.userId)],
);

/**
 * Who did what in an organization, for practitioners to see. Never records
 * respondents, survey invite emails or answers: only practitioners' own
 * actions, with the assessment's name or the colleague concerned.
 */
export const activityAction = pgEnum("activity_action", [
  "assessment_created",
  "assessment_opened",
  "invitations_sent",
  "reminders_sent",
  "assessment_closed",
  "assessment_reopened",
  "assessment_rerun",
  "assessment_deleted",
  "colleague_invited",
  "colleague_invite_withdrawn",
  "colleague_joined",
  "colleague_removed",
  "colleague_made_owner",
  "ai_settings_changed",
  // V3. Neither names the person concerned.
  "person_removed",
  "retention_cleanup",
  "retention_changed",
  // Reports: read-only share links for leaders. The subject is the assessment.
  "report_shared",
  "report_share_turned_off",
  // Pseudonymous mode. The subject is the code, never the name.
  "pseudonymous_turned_on",
  "pseudonymous_turned_off",
  "name_revealed",
  // An owner downloaded one person's data while pseudonymous mode was on. The subject is the code.
  "person_exported",
  // Release 4: people import and the open API. The subject is the key's name or the file's counts.
  "people_imported",
  "api_key_created",
  "api_key_revoked",
  "api_called",
  // Talent reviews. The subject is the review's name, never a person.
  "talent_review_opened",
  "talent_review_closed",
  "talent_placement_changed",
  "talent_proposal_sent",
  "talent_settings_changed",
  // Release 5: access codes for people without email. The subject is the assessment; never a code.
  "access_codes_added",
  "access_codes_withdrawn",
  // Slack or Teams channel messages (Release 5). Never the message, the address or a person.
  "channel_settings_changed",
  "channel_post_failed",
  // Optional fairness fields (Release 5). The subject is the field's name; never a value or a person.
  "fairness_field_added",
  "fairness_field_changed",
  "fairness_field_removed",
  // Opening the fairness check (Release 5). The subject is the review's name; never a group or a person.
  "fairness_check_viewed",
  // Opening the 360 fairness check. The subject is the cohort's name or "the whole organization"; never a group or a person.
  "fairness_360_viewed",
  // Impact share links (Release 5). The subject is the link's label.
  "impact_shared",
  "impact_share_turned_off",
  // The staff directory connection (Release 6). The subject is Microsoft 365 or Google Workspace; never a person.
  "directory_connected",
  "directory_disconnected",
  "directory_departments",
  "directory_applied",
  // Company sign-in. The subject is the email domain; never a person.
  "domain_added",
  "domain_verified",
  "domain_removed",
  // The daily check found the record gone for a week.
  "domain_lapsed",
  // Company sign-in itself. No subject, except the colleague who joined through it.
  "company_sign_in_saved",
  "company_sign_in_on",
  "company_sign_in_off",
  "company_sign_in_removed",
  "company_sign_in_unlinked",
  "company_sign_in_required",
  "company_sign_in_optional",
  "signed_in",
  "activity_exported",
]);

export const activity = pgTable("activity", {
  id: id(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  // Kept so the record still says who, after a colleague leaves.
  actorEmail: text("actor_email").notNull(),
  action: activityAction("action").notNull(),
  // The assessment's name, or the colleague's email. Never a respondent.
  subject: text("subject"),
  createdAt: createdAt(),
}, (t) => [index("activity_user").on(t.userId), index("activity_org_created").on(t.organizationId, t.createdAt)]);

// --- Assessments ----------------------------------------------------------

/**
 * Template content, copied into an assessment when one is created from it.
 * Rating items use the fixed 1-5 scale; "Don't know" is allowed unless turned off.
 */
export type TemplateContent = {
  /** "360": statements about one person, with {name} for their first name (Release 4). Default: a team survey. */
  audience?: "team" | "360";
  competencies: {
    name: string;
    description?: string;
    /** Target on the 1-5 scale. */
    targetLevel?: number;
    /** Rating statements, answered on the 1-5 scale. */
    items: { text: string; allowDontKnow?: boolean }[];
    /** Suggested actions used when drafting an action plan without AI. */
    suggestions?: string[];
  }[];
  /** An assessment made from it starts as an ongoing survey (src/lib/survey/ongoing.ts). */
  ongoing?: boolean;
  /** 0-10 recommend scores and single-choice questions, for team surveys only. */
  extraQuestions?: ExtraQuestion[];
  /** Open questions answered in the respondent's own words. */
  commentQuestions: string[];
};

/** Asked after the statements. People can always choose "Prefer not to say". */
export type ExtraQuestion = { type: "recommend"; text: string } | { type: "choice"; text: string; options: string[] };

export const template = pgTable("template", {
  id: id(),
  // Null for templates bundled with Talentz.
  orgId: uuid("org_id").references(() => organization.id, {
    onDelete: "cascade",
  }),
  // Stable key for bundled templates (e.g. "engagement-pulse"); null otherwise.
  key: text("key").unique(),
  name: text("name").notNull(),
  description: text("description"),
  kind: templateKind("kind").notNull(),
  license: text("license"),
  content: jsonb("content").$type<TemplateContent>().notNull(),
  createdAt: createdAt(),
}, (t) => [index("template_org").on(t.orgId)]);

/**
 * A change: one initiative (a new system, a restructure, a new way of
 * working) that groups the assessments run for it. Holds nothing about
 * respondents.
 */
export const change = pgTable("change", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  startDate: date("start_date").notNull(),
  goLiveDate: date("go_live_date"),
  /** The change report leaves the private stakeholder map out unless the practitioner turns this on. */
  reportShowsMap: boolean("report_shows_map").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("change_org").on(t.orgId)]);

/**
 * A person or role the practitioner tracks for a change, placed on an
 * influence by support grid. Entered by hand and visible only to the
 * organization's practitioners. Never linked to invites, responses or answers.
 */
export const stakeholder = pgTable(
  "stakeholder",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changeId: uuid("change_id")
      .notNull()
      .references(() => change.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    group: text("group"),
    notes: text("notes"),
    /** 1 (very low) to 5 (very high). */
    influence: integer("influence").notNull(),
    /** 1 (resisting) to 5 (championing). */
    support: integer("support").notNull(),
    action: text("action"),
    actionOwner: text("action_owner"),
    /** Shown in place of the name in pseudonymous mode. Random, never derived from the name. */
    code: text("code").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("stakeholder_change").on(t.changeId), unique("stakeholder_org_code").on(t.orgId, t.code)],
);

/**
 * How a change affects one group: how many people, what changes for them and
 * how much. Typed by the practitioner about a group, never about a person,
 * and never worked out from invites, responses or answers.
 */
export const changeImpact = pgTable(
  "change_impact",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changeId: uuid("change_id")
      .notNull()
      .references(() => change.id, { onDelete: "cascade" }),
    group: text("group").notNull(),
    /** Roughly how many people, as the practitioner knows it. */
    people: integer("people"),
    /** Only the parts that change, each 1 (small) to 3 (large). */
    sizes: jsonb("sizes").$type<ImpactSizes>().notNull(),
    before: text("before"),
    after: text("after"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("change_impact_group").on(t.changeId, sql`lower(${t.group})`)],
);

/**
 * A short check the practitioner fills in about a change: its sponsor's
 * support, or its risk. One row per change and kind, holding answers only: no
 * names, notes or survey data. `previous` is the last time it was filled in on
 * an earlier day, to show what moved.
 */
export const changeCheck = pgTable(
  "change_check",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changeId: uuid("change_id")
      .notNull()
      .references(() => change.id, { onDelete: "cascade" }),
    kind: text("kind").$type<CheckKind>().notNull(),
    answers: jsonb("answers").$type<CheckAnswers>().notNull(),
    checkedOn: date("checked_on").notNull(),
    previous: jsonb("previous").$type<{ on: string; answers: CheckAnswers }>(),
  },
  (t) => [unique("change_check_change_kind").on(t.changeId, t.kind)],
);

/**
 * A message or training session planned for a change: who it's for, what it
 * says, who gives it, how and when. Typed or accepted by the practitioner.
 */
export const changeComm = pgTable(
  "change_comm",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changeId: uuid("change_id")
      .notNull()
      .references(() => change.id, { onDelete: "cascade" }),
    kind: text("kind").$type<CommKind>().notNull(),
    /** A group, or "Everyone". */
    audience: text("audience").notNull(),
    title: text("title").notNull(),
    sender: text("sender"),
    channel: text("channel"),
    onDate: date("on_date"),
    body: text("body"),
    /** The day it was marked done, or null while it's still to do. */
    doneOn: date("done_on"),
    createdAt: createdAt(),
  },
  (t) => [index("change_comm_change").on(t.changeId, t.onDate)],
);

/** Each place a stakeholder has been put on the grid, so shifts show over time. */
export const stakeholderMove = pgTable(
  "stakeholder_move",
  {
    id: id(),
    stakeholderId: uuid("stakeholder_id")
      .notNull()
      .references(() => stakeholder.id, { onDelete: "cascade" }),
    influence: integer("influence").notNull(),
    support: integer("support").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("stakeholder_move_stakeholder").on(t.stakeholderId, t.recordedAt)],
);

/**
 * A measure of how far a change has been taken up, such as "teams using the
 * new process". Figures are entered by the practitioner for the whole
 * organization or a team, never per respondent or per named person.
 */
export const adoptionMeasure = pgTable(
  "adoption_measure",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changeId: uuid("change_id")
      .notNull()
      .references(() => change.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Shown after each value, such as "%" or "teams". */
    unit: text("unit"),
    target: doublePrecision("target"),
    createdAt: createdAt(),
  },
  (t) => [index("adoption_measure_org").on(t.orgId), index("adoption_measure_change").on(t.changeId)],
);

/** One recorded value of a measure. One value per measure per day. */
export const adoptionValue = pgTable(
  "adoption_value",
  {
    id: id(),
    measureId: uuid("measure_id")
      .notNull()
      .references(() => adoptionMeasure.id, { onDelete: "cascade" }),
    recordedOn: date("recorded_on").notNull(),
    value: doublePrecision("value").notNull(),
  },
  (t) => [unique("adoption_value_day").on(t.measureId, t.recordedOn)],
);

export const assessment = pgTable("assessment", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  templateId: uuid("template_id").references(() => template.id, {
    onDelete: "set null",
  }),
  name: text("name").notNull(),
  /** The language the questions are written in (src/lib/i18n/languages.ts). People see Talentz's own words in it too. */
  language: text("language").notNull().default("en"),
  status: assessmentStatus("status").notNull().default("draft"),
  // Release 4: 360 feedback is an assessment about one person on the people
  // list, with raters in fixed groups (src/lib/feedback/groups.ts). Deleted
  // with the person. Nothing links the person to a rater's invite or answers.
  kind: assessmentKind("kind").notNull().default("survey"),
  subjectPersonId: uuid("subject_person_id").references((): AnyPgColumn => person.id, { onDelete: "cascade" }),
  // The person's own private 360 page (/f/[token]): only a hash, as for survey links.
  subjectLinkHash: text("subject_link_hash").unique(),
  subjectLinkSentAt: timestamp("subject_link_sent_at", { withTimezone: true }),
  // When the person last sent their own ratings (selfRating). Null until then.
  selfRatedAt: timestamp("self_rated_at", { withTimezone: true }),
  // The person's choice to share their 360 report with the managers of the
  // team they were on when they shared it (like dev_plan sharing): moving team
  // stops it. Off by default.
  reportSharedWithManager: boolean("report_shared_with_manager").notNull().default(false),
  reportSharedTeamId: uuid("report_shared_team_id").references((): AnyPgColumn => team.id, { onDelete: "set null" }),
  reportSharingChangedAt: timestamp("report_sharing_changed_at", { withTimezone: true }),
  round: integer("round").notNull().default(1),
  // Earlier round this one reruns, for comparisons over time.
  parentAssessmentId: uuid("parent_assessment_id").references(
    (): AnyPgColumn => assessment.id,
    { onDelete: "set null" },
  ),
  closeAt: timestamp("close_at", { withTimezone: true }),
  /** Stays open while people are added a few at a time (joiners, leavers). See src/lib/survey/ongoing.ts. */
  ongoing: boolean("ongoing").notNull().default(false),
  /**
   * A round that opens by itself (src/lib/data/schedule.ts). On a draft,
   * `opensOn` is the day the daily job opens it. The rest say how it repeats
   * and stay on the round once it is open, with the day it opened.
   */
  opensOn: date("opens_on"),
  /** The first day chosen. Later rounds are counted from it, so the 31st doesn't become the 28th for good. */
  repeatFrom: date("repeat_from"),
  openedOn: date("opened_on"),
  repeatMonths: integer("repeat_months"),
  openDays: integer("open_days"),
  repeatPeople: boolean("repeat_people"),
  /** The opening day practitioners were last told about, so each is announced once. */
  scheduleNoticeFor: date("schedule_notice_for"),
  // The change this assessment belongs to, if any, and its place in it
  // (for example "Baseline" or "After go-live").
  changeId: uuid("change_id").references(() => change.id, { onDelete: "set null" }),
  roundLabel: text("round_label"),
  // Results are frozen when the assessment closes (or its close date passes),
  // so a report already shown can't change. Reopening clears both. The
  // snapshot is exactly what getResults returned, floor already applied.
  resultsFrozenAt: timestamp("results_frozen_at", { withTimezone: true }),
  frozenResults: jsonb("frozen_results").$type<FrozenResults>(),
  // Each team's figures for managers (V3), worked out once from all the
  // organization's teams as they were at the first read after freezing, so
  // later team edits or reassignments can't be compared against them. Keyed
  // to resultsFrozenAt; reopening clears it.
  frozenTeamResults: jsonb("frozen_team_results").$type<FrozenTeamResults>(),
  /** Release 5: also post opening, reminder and closing-soon messages in the team channel (Slack or Teams). */
  channelReminders: boolean("channel_reminders").notNull().default(false),
  /** When the "closing soon" channel message went out, so the daily job sends it once. */
  channelClosingSoonAt: timestamp("channel_closing_soon_at", { withTimezone: true }),
  /** When practitioners were told in their channel that it closed, so it is said once. */
  channelClosedNoticeAt: timestamp("channel_closed_notice_at", { withTimezone: true }),
  // Set by the retention cleanup (V3) when respondent emails and links, or
  // word-for-word comments, were deleted. Results stay.
  invitesDeletedAt: timestamp("invites_deleted_at", { withTimezone: true }),
  commentsDeletedAt: timestamp("comments_deleted_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("assessment_org").on(t.orgId), index("assessment_change").on(t.changeId), index("assessment_template").on(t.templateId), index("assessment_parent").on(t.parentAssessmentId), index("assessment_subject").on(t.subjectPersonId)]);

/**
 * A training program and the surveys that check whether it worked: one before
 * it starts, one right after, one some weeks later, and one that asks the
 * managers of the people who took part. Each is an ordinary survey with its
 * own links and floor. Nothing here, or in the surveys, links one person's
 * answers in one survey to their answers in another. Deleting a program keeps
 * its surveys; deleting a survey leaves a gap that can be filled again.
 */
export const trainingProgram = pgTable(
  "training_program",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** What people should do differently at work afterwards. */
    goal: text("goal"),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    /** Days after the program ends when the later survey is due. */
    followUpDays: integer("follow_up_days").notNull().default(60),
    beforeId: uuid("before_id").references(() => assessment.id, { onDelete: "set null" }),
    afterId: uuid("after_id").references(() => assessment.id, { onDelete: "set null" }),
    laterId: uuid("later_id").references(() => assessment.id, { onDelete: "set null" }),
    managersId: uuid("managers_id").references(() => assessment.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("training_program_org").on(t.orgId),
    check("training_program_dates", sql`${t.endsOn} >= ${t.startsOn}`),
    check("training_program_follow_up", sql`${t.followUpDays} BETWEEN 7 AND 365`),
  ],
);

/** A results snapshot. `version` changes when the shape of results changes. */
export type FrozenResults = {
  version: number;
  results: unknown;
  /**
   * Server-only, never returned: every count anyone has been shown for this
   * assessment, at the last time it was shown (total, each group, ratings per
   * statement, people behind each pair of linked themes), so figures only move on when each moved by 0 or the floor.
   */
  seen?: Record<string, number>;
  /** Server-only, never returned: the responses the figures were worked out from, so team views use the same ones. */
  included?: string[];
  /**
   * Server-only, never returned: how many people each set of figures added, by
   * group and statement, and which groups it showed (Reading in
   * src/lib/privacy/history.ts). Counts only, never which responses. Not kept
   * for ongoing surveys, where it could give away when someone answered.
   */
  history?: Reading[];
  /**
   * Server-only, never returned: in a survey offered in several languages, the
   * responses whose comments are shown, by language (commentWritersToShow).
   */
  commentWriters?: Record<string, string[]>;
  /** Server-only, never returned: which responses the recommend and choice figures have counted (src/lib/privacy/extras.ts). */
  extras?: ExtraReadings;
};
export type FrozenTeamResults = {
  version: number;
  frozenAt: string;
  teams: Record<string, unknown>;
  /** Which sets of survey groups the team figures showed, and beside which reading of the results (its place in FrozenResults.history). */
  readings?: { at: number; pieces: Pieces }[];
};

/** A competency (competency templates) or theme (pulse templates). */
export const competency = pgTable(
  "competency",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // Target on the 1-5 scale; gap = target minus score.
    targetLevel: numeric("target_level", { precision: 3, scale: 2 }),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    index("competency_assessment").on(t.assessmentId),
    check(
      "competency_target_level_range",
      sql`${t.targetLevel} IS NULL OR (${t.targetLevel} >= 1 AND ${t.targetLevel} <= 5)`,
    ),
  ],
);

export const item = pgTable("item", {
  id: id(),
  assessmentId: uuid("assessment_id")
    .notNull()
    .references(() => assessment.id, { onDelete: "cascade" }),
  competencyId: uuid("competency_id").references(() => competency.id, {
    onDelete: "set null",
  }),
  type: itemType("type").notNull(),
  text: text("text").notNull(),
  allowDontKnow: boolean("allow_dont_know").notNull().default(true),
  /** The choices of a single-choice question, in order. Null for every other type. */
  options: jsonb("options").$type<string[]>(),
  position: integer("position").notNull().default(0),
}, (t) => [index("item_assessment").on(t.assessmentId), index("item_competency").on(t.competencyId)]);

/**
 * One sentence of a translation: the original it was made from, so a later
 * edit to the question shows, and whether the words are still the AI's.
 */
export type TranslationEntry = { from: string; text: string; ai?: boolean };
/** Keyed "title", "c:<competency id>", "i:<item id>" or "o:<item id>:<place of the option>" (src/lib/i18n/translation.ts). */
export type TranslationContent = Record<string, TranslationEntry>;

/**
 * A survey's questions in another language. People can choose it only once a
 * person has marked it as reviewed (`reviewed_at`) and nothing is missing.
 */
export const surveyTranslation = pgTable(
  "survey_translation",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    content: jsonb("content").$type<TranslationContent>().notNull().default({}),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("survey_translation_language").on(t.assessmentId, t.language)],
);

/**
 * How a person got their private link: by email, or as a printed access code
 * (Release 5) for people without email. A code invite has no email (empty)
 * and is never tied to a name.
 */
export const inviteKind = pgEnum("invite_kind", ["email", "code"]);

export const invite = pgTable("invite", {
  id: id(),
  assessmentId: uuid("assessment_id")
    .notNull()
    .references(() => assessment.id, { onDelete: "cascade" }),
  kind: inviteKind("kind").notNull().default("email"),
  // Empty for an access code, and once the retention cleanup has run.
  email: text("email").notNull(),
  groupTag: text("group_tag"),
  // Only a hash of the private link's token (or the access code) is stored.
  tokenHash: text("token_hash").notNull().unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  // Used yes/no only. Never store when it was used.
  used: boolean("used").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("invite_assessment").on(t.assessmentId)]);

/** In-progress answers, deleted when the response is submitted. */
export const draftAnswer = pgTable(
  "draft_answer",
  {
    id: id(),
    inviteId: uuid("invite_id")
      .notNull()
      .references(() => invite.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    rating: integer("rating"),
    dontKnow: boolean("dont_know").notNull().default(false),
    comment: text("comment"),
    /** The 0-10 recommend score, or the place of the option picked in a single-choice question (0 is the first). */
    choice: integer("choice"),
  },
  (t) => [
    index("draft_answer_item").on(t.itemId),
    check("draft_answer_choice_range", sql`${t.choice} IS NULL OR (${t.choice} >= 0 AND ${t.choice} <= 10)`),
    unique("draft_answer_invite_item").on(t.inviteId, t.itemId),
    check(
      "draft_answer_rating_range",
      sql`${t.rating} IS NULL OR (${t.rating} >= 1 AND ${t.rating} <= 5)`,
    ),
  ],
);

/** A submitted response. Deliberately has no invite, email or submit time. */
export const response = pgTable("response", {
  id: id(),
  assessmentId: uuid("assessment_id")
    .notNull()
    .references(() => assessment.id, { onDelete: "cascade" }),
  groupTag: text("group_tag"),
  /** The day it was sent. For an ongoing survey, the first day of that quarter, and a fixed date once it is in the results. */
  submittedOn: date("submitted_on").notNull(),
}, (t) => [index("response_assessment").on(t.assessmentId)]);

export const answer = pgTable(
  "answer",
  {
    id: id(),
    responseId: uuid("response_id")
      .notNull()
      .references(() => response.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    rating: integer("rating"),
    dontKnow: boolean("dont_know").notNull().default(false),
    comment: text("comment"),
    /** The 0-10 recommend score, or the place of the option picked in a single-choice question (0 is the first). */
    choice: integer("choice"),
  },
  (t) => [
    index("answer_item").on(t.itemId),
    check("answer_choice_range", sql`${t.choice} IS NULL OR (${t.choice} >= 0 AND ${t.choice} <= 10)`),
    unique("answer_response_item").on(t.responseId, t.itemId),
    check(
      "answer_rating_range",
      sql`${t.rating} IS NULL OR (${t.rating} >= 1 AND ${t.rating} <= 5)`,
    ),
  ],
);

/** `due` is a yyyy-mm-dd date; plans saved before due dates were dates may hold a phrase. `id` is the action's own id within the plan. */
export type ActionPlanContent = {
  items: { id?: string; title: string; detail?: string; owner?: string; due?: string }[];
};

export const actionPlan = pgTable("action_plan", {
  id: id(),
  assessmentId: uuid("assessment_id")
    .notNull()
    .unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<ActionPlanContent>().notNull(),
  generatedBy: planSource("generated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ChangePlanStage = "prepare" | "launch" | "sustain";

export type ChangePlanContent = {
  /** stakeholder marks an action about the sponsor or someone on the private stakeholder map; the change report leaves it out unless the map is included. */
  items: { id?: string; stage: ChangePlanStage; title: string; detail?: string; owner?: string; due?: string; stakeholder?: boolean }[];
  /** Saved in pseudonymous mode, so any name in it was typed there and is never matched to a code. */
  savedWithCodes?: boolean;
};

/** The plan for a change: actions by stage, drafted from its data and edited by the practitioner. */
export const changePlan = pgTable("change_plan", {
  id: id(),
  changeId: uuid("change_id")
    .notNull()
    .unique()
    .references(() => change.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<ChangePlanContent>().notNull(),
  generatedBy: planSource("generated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * How far each action in a saved plan has got. Kept out of the plan's content
 * so that saving an edited plan never overwrites a status set elsewhere.
 * `actionId` is the action's id within its plan; no row means not started.
 */
export const planActionProgress = pgTable(
  "plan_action_progress",
  {
    id: id(),
    actionPlanId: uuid("action_plan_id").references(() => actionPlan.id, { onDelete: "cascade" }),
    changePlanId: uuid("change_plan_id").references(() => changePlan.id, { onDelete: "cascade" }),
    actionId: text("action_id").notNull(),
    status: devActionStatus("status").notNull(),
    doneOn: date("done_on"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("plan_action_progress_action_plan").on(t.actionPlanId, t.actionId),
    unique("plan_action_progress_change_plan").on(t.changePlanId, t.actionId),
    check("plan_action_progress_one_plan", sql`num_nonnulls(${t.actionPlanId}, ${t.changePlanId}) = 1`),
  ],
);

export type AiThemesContent = {
  themes: { name: string; summary: string; count: number; quotes: string[] }[];
};

/**
 * Comment themes written by the organization's AI provider, kept so the
 * report doesn't call the AI on every view. Only written once the assessment
 * passes the anonymity floor, and only from overall comments. Ignored when
 * the number of responses has changed since.
 */
export const aiThemes = pgTable("ai_themes", {
  id: id(),
  assessmentId: uuid("assessment_id")
    .notNull()
    .unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  responses: integer("responses").notNull(),
  content: jsonb("content").$type<AiThemesContent>().notNull(),
  createdAt: createdAt(),
});

// --- People and teams (V3) ------------------------------------------------
//
// Named on purpose: the people an organization builds development plans for,
// and the teams its managers look after. Kept apart from survey data: no
// table here references an invite, response or answer, and no survey table
// references these. A team lines up with survey results only through the
// group tags it lists, which are labels, never people.

/**
 * A team: a name and the survey group tags that make it up. Each group tag
 * belongs to at most one team in an organization (checked when saving), so
 * team figures can't overlap.
 */
export const team = pgTable(
  "team",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    groupTags: text("group_tags").array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(),
  },
  (t) => [unique("team_org_name").on(t.orgId, t.name)],
);

/** Which teams a manager looks after. Owners assign them. */
export const managerTeam = pgTable(
  "manager_team",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.teamId] })],
);

/**
 * The one action a manager agreed with a team after talking through a
 * survey's results. Written by the manager, read by practitioners. Holds no
 * link to who answered.
 */
export const teamAction = pgTable(
  "team_action",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    dueOn: date("due_on"),
    status: devActionStatus("status").notNull().default("not_started"),
    doneOn: date("done_on"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("team_action_one_each").on(t.assessmentId, t.teamId), index("team_action_team").on(t.teamId)],
);

/**
 * Someone in the organization a practitioner may build a development plan
 * for. Not a respondent record: adding people never creates survey invites,
 * and pasting survey respondents never creates people.
 */
export const person = pgTable(
  "person",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    /** Shown in place of the name in pseudonymous mode. Random, never derived from the name or email. */
    code: text("code").notNull(),
    teamId: uuid("team_id").references(() => team.id, { onDelete: "set null" }),
    jobTitle: text("job_title"),
    /** Release 5 fairness check: free text, such as "Manager" or "Leeds". */
    level: text("level"),
    location: text("location"),
    /** The staff directory's own id for them (Release 6), so a changed email is still the same person. Never shown; cleared on disconnect. */
    directoryId: text("directory_id"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("person_org_directory").on(t.orgId, t.directoryId),
    unique("person_org_email").on(t.orgId, t.email),
    unique("person_org_code").on(t.orgId, t.code),
    index("person_team").on(t.teamId),
  ],
);

/**
 * Optional fairness fields (Release 5): up to three per organization, made
 * by an owner, with their own choices (for example gender or age band). Off
 * unless an owner adds one. Never in the open API, never sent to AI, never
 * shown to managers. Removing a field deletes every value.
 */
export const fairnessField = pgTable(
  "fairness_field",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    choices: jsonb("choices").$type<string[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("fairness_field_org_name").on(t.orgId, t.name)],
);

export const fairnessValue = pgTable(
  "fairness_value",
  {
    fieldId: uuid("field_id")
      .notNull()
      .references(() => fairnessField.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.fieldId, t.personId] }), index("fairness_value_person").on(t.personId)],
);

// --- Development plans (V3) -----------------------------------------------
// Named on purpose: a plan is about one person on the people list. Nothing
// here links to survey invites, responses or answers, and nothing in a plan
// is ever filled from survey results.

export const devPlanStatus = pgEnum("dev_plan_status", ["open", "closed"]);
export const devActionKind = pgEnum("dev_action_kind", ["on_the_job", "with_others", "learning"]);
export const devCheckInRhythm = pgEnum("dev_check_in_rhythm", ["none", "monthly", "quarterly", "review_date"]);

/** A development plan for one person. Deleted with the person. */
export const devPlan = pgTable(
  "dev_plan",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    reviewOn: date("review_on"),
    status: devPlanStatus("status").notNull().default("open"),
    // When it was last closed; the retention cleanup deletes closed plans a set time after this.
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // The person's private link: only a hash, as for survey links. Cleared when the plan closes.
    linkTokenHash: text("link_token_hash").unique(),
    linkSentAt: timestamp("link_sent_at", { withTimezone: true }),
    // "email" or "copy": a copied link may have been opened by someone else, so the plan page says so.
    linkKind: text("link_kind"),
    // How the link was given when the notice was read.
    noticeAcceptedVia: text("notice_accepted_via"),
    // When the person read the plan notice and opened their plan (their consent, per plan).
    noticeAcceptedAt: timestamp("notice_accepted_at", { withTimezone: true }),
    // Off until the person turns it on, on their own page.
    sharedWithManager: boolean("shared_with_manager").notNull().default(false),
    // The person's team when they turned sharing on. Consent covers that
    // team's managers only: if the person moves team, sharing stops.
    sharedTeamId: uuid("shared_team_id").references(() => team.id, { onDelete: "set null" }),
    sharingChangedAt: timestamp("sharing_changed_at", { withTimezone: true }),
    // Check-ins (V3 task 7): how often, the next one, and which date a reminder was last sent for.
    checkInRhythm: devCheckInRhythm("check_in_rhythm").notNull().default("none"),
    nextCheckInOn: date("next_check_in_on"),
    reminderSentFor: date("reminder_sent_for"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("dev_plan_org").on(t.orgId), index("dev_plan_person").on(t.personId)],
);

/** One goal in a plan: a competency, where the person is now and where they aim to be (1-5). */
export const devGoal = pgTable(
  "dev_goal",
  {
    id: id(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => devPlan.id, { onDelete: "cascade" }),
    competency: text("competency").notNull(),
    currentLevel: integer("current_level").notNull(),
    targetLevel: integer("target_level").notNull(),
    why: text("why").notNull().default(""),
    // The person's own view of where they are now, from their plan page.
    selfLevel: integer("self_level"),
    // The manager's view of where the person is now (V3 task 11), only while the plan is shared with them.
    managerLevel: integer("manager_level"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("dev_goal_plan").on(t.planId),
    check("dev_goal_levels", sql`${t.currentLevel} BETWEEN 1 AND 5 AND ${t.targetLevel} BETWEEN 1 AND 5`),
    check("dev_goal_self_level", sql`${t.selfLevel} IS NULL OR ${t.selfLevel} BETWEEN 1 AND 5`),
    check("dev_goal_manager_level", sql`${t.managerLevel} IS NULL OR ${t.managerLevel} BETWEEN 1 AND 5`),
  ],
);

/** A step towards a goal. */
export const devAction = pgTable(
  "dev_action",
  {
    id: id(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => devGoal.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    kind: devActionKind("kind").notNull(),
    dueOn: date("due_on"),
    status: devActionStatus("status").notNull().default("not_started"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("dev_action_goal").on(t.goalId)],
);

export const devNoteAuthor = pgEnum("dev_note_author", ["person", "practitioner", "manager"]);

/** A check-in note on a plan, labelled with who wrote it. */
export const devNote = pgTable(
  "dev_note",
  {
    id: id(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => devPlan.id, { onDelete: "cascade" }),
    author: devNoteAuthor("author").notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("dev_note_plan").on(t.planId, t.createdAt)],
);

/** A check-in: held on a date, with a short note and an updated level for each goal. */
export const devCheckIn = pgTable(
  "dev_check_in",
  {
    id: id(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => devPlan.id, { onDelete: "cascade" }),
    heldOn: date("held_on").notNull(),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("dev_check_in_plan").on(t.planId, t.heldOn)],
);

/** The level agreed for one goal at one check-in. */
export const devCheckInLevel = pgTable(
  "dev_check_in_level",
  {
    checkInId: uuid("check_in_id")
      .notNull()
      .references(() => devCheckIn.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => devGoal.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.checkInId, t.goalId] }),
    index("dev_check_in_level_goal").on(t.goalId),
    check("dev_check_in_level_range", sql`${t.level} BETWEEN 1 AND 5`),
  ],
);

/**
 * A read-only link to an assessment's report, for leaders (docs/reports-plan.md).
 * Like survey links, only a hash of the token is kept. A link works until its
 * expiry date or until it is turned off, and shows results only through
 * getResults, so the 5-response floor holds.
 */
export const reportShare = pgTable(
  "report_share",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** Who the link is for, in the practitioner's words, e.g. "Leadership team". */
    label: text("label").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    turnedOffAt: timestamp("turned_off_at", { withTimezone: true }),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
  },
  (t) => [index("report_share_org").on(t.orgId), index("report_share_assessment_idx").on(t.assessmentId)],
);

/**
 * What share links show for an assessment, published in steps. A new version
 * is published only once 5 or more responses have come in since the last, so
 * comparing two readings of a share link always covers at least 5 people.
 * One per assessment, shared by all its links, so two links can't be
 * compared either. Holds only figures, theme names and counts: never comments.
 */
export const reportShareSnapshot = pgTable("report_share_snapshot", {
  assessmentId: uuid("assessment_id")
    .primaryKey()
    .references(() => assessment.id, { onDelete: "cascade" }),
  responses: integer("responses").notNull(),
  content: jsonb("content").$type<Record<string, unknown>>().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A read-only link to the impact dashboard, for leaders (Release 5 task 7).
 * Like report links, only a hash of the token is kept, and a link works until
 * its expiry date or until it is turned off. It shows `content`: the impact
 * figures as they were when the link was made (src/lib/data/impact-share.ts),
 * never live ones. Figures only: no names, comments or links to the dashboard.
 */
export const impactShare = pgTable(
  "impact_share",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** Who the link is for, in the practitioner's words, e.g. "Leadership team". */
    label: text("label").notNull(),
    /** What was chosen when the link was made, in words, e.g. "Last 12 months · Everyone". */
    filterText: text("filter_text").notNull(),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    turnedOffAt: timestamp("turned_off_at", { withTimezone: true }),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    /** Times opened, counted at most once a minute. */
    views: integer("views").notNull().default(0),
  },
  (t) => [index("impact_share_org_idx").on(t.orgId)],
);

// --- Open API (Release 4) -----------------------------------------------------

export const apiKeyScope = pgEnum("api_key_scope", ["read", "read_write"]);

/**
 * An organization's key for the open API (docs/api.md). Shown once when
 * created; only its scrypt hash is kept. Owners create and revoke keys.
 * The window columns hold a simple per-key rate limit.
 */
export const apiKey = pgTable(
  "api_key",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    /** The first characters of the key, so an owner can tell keys apart. Not enough to use it. */
    prefix: text("prefix").notNull(),
    scope: apiKeyScope("scope").notNull().default("read"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }),
    windowCount: integer("window_count").notNull().default(0),
  },
  (t) => [index("api_key_org").on(t.orgId)],
);

// --- 360 feedback (Release 4) ---------------------------------------------------

export const raterSuggestionStatus = pgEnum("rater_suggestion_status", ["pending", "approved", "declined"]);

/**
 * A rater the person suggested on their own 360 page. A practitioner approves
 * (which adds a rater invite) or declines it. Deleted when the 360 closes.
 */
export const raterSuggestion = pgTable(
  "rater_suggestion",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    groupTag: text("group_tag").notNull(),
    status: raterSuggestionStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
  },
  (t) => [unique("rater_suggestion_email").on(t.assessmentId, t.email)],
);

/**
 * The person's own view in their 360: named on purpose, and kept apart from
 * raters' answers. Never in `response` or `answer`, never counted in rater figures.
 */
export const selfRating = pgTable(
  "self_rating",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    rating: integer("rating"),
    dontKnow: boolean("dont_know").notNull().default(false),
  },
  (t) => [
    index("self_rating_item_id").on(t.itemId),
    unique("self_rating_item").on(t.assessmentId, t.itemId),
    check("self_rating_range", sql`${t.rating} IS NULL OR (${t.rating} >= 1 AND ${t.rating} <= 5)`),
  ],
);

// --- 360 cohorts (Release 4) ----------------------------------------------
// A named group of people, such as everyone in a leadership program, whose
// 360s are rolled up. Only cohort-level figures are ever shown.

export const cohort = pgTable("cohort", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, (t) => [index("cohort_org").on(t.orgId)]);

export const cohortMember = pgTable(
  "cohort_member",
  {
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohort.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.cohortId, t.personId] }), index("cohort_member_person").on(t.personId)],
);

/**
 * Every set of 360s whose combined figures have been shown in the
 * organization, kept even after the cohort changes or is deleted, so no mix
 * of shown roll-ups can be added and subtracted down to fewer than 5
 * people's 360s.
 */
export const cohortView = pgTable(
  "cohort_view",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /**
     * The 360s behind the figures, sorted, each as "<id>@<when its figures
     * were frozen>", so a 360 whose figures moved after a reopen counts as new.
     */
    keys: text("keys").array().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("cohort_view_org").on(t.orgId)],
);

// --- Talent reviews (Release 4) ---------------------------------------------
// Named on purpose: placements are about people on the people list. Nothing
// here reads survey or 360 answers.

export type SpreadGuide = { low: number; medium: number; high: number };

export const talentReviewStatus = pgEnum("talent_review_status", ["open", "closed"]);
export const talentLevel = pgEnum("talent_level", ["low", "medium", "high"]);

export const talentReview = pgTable(
  "talent_review",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    reviewOn: date("review_on").notNull(),
    status: talentReviewStatus("status").notNull().default("open"),
    /** The closed review this one started from, for movement between reviews. */
    previousReviewId: uuid("previous_review_id").references((): AnyPgColumn => talentReview.id, { onDelete: "set null" }),
    /** Calibration (task 10): managers in the meeting see every person in the review, not only their own teams. */
    sharedView: boolean("shared_view").notNull().default(false),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /**
     * The fairness check as first worked out after the review closed (Release 5).
     * Figures only, no names. Kept so that later changes (a leaver removed, a
     * level or fairness value edited) can't be compared with an earlier printout.
     */
    frozenFairness: jsonb("frozen_fairness").$type<{ version: number; closedAt: string; check: Record<string, unknown> }>(),
    createdAt: createdAt(),
  },
  (t) => [index("talent_review_org").on(t.orgId)],
);

export const talentReviewTeam = pgTable(
  "talent_review_team",
  {
    reviewId: uuid("review_id")
      .notNull()
      .references(() => talentReview.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.teamId] })],
);

/**
 * One person in one review: the agreed placement (set by practitioners) and,
 * separately, their manager's proposal. Deleted with the person.
 */
export const talentPlacement = pgTable(
  "talent_placement",
  {
    id: id(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => talentReview.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    /** The team they were on when added, so a closed review keeps its shape. */
    teamId: uuid("team_id").references(() => team.id, { onDelete: "set null" }),
    performance: talentLevel("performance"),
    potential: talentLevel("potential"),
    note: text("note").notNull().default(""),
    proposedPerformance: talentLevel("proposed_performance"),
    proposedPotential: talentLevel("proposed_potential"),
    proposedNote: text("proposed_note").notNull().default(""),
    proposedBy: text("proposed_by").references(() => user.id, { onDelete: "set null" }),
    proposedAt: timestamp("proposed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("talent_placement_team").on(t.teamId), unique("talent_placement_person").on(t.reviewId, t.personId), index("talent_placement_person_id").on(t.personId)],
);

/**
 * Every move made in a calibration meeting: who moved whom, from where to
 * where, and why. Kept with the review; practitioners and owners only.
 */
export const calibrationMove = pgTable(
  "calibration_move",
  {
    id: id(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => talentReview.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    movedBy: text("moved_by").references(() => user.id, { onDelete: "set null" }),
    /** Kept so the log still says who, after a colleague leaves. */
    movedByEmail: text("moved_by_email").notNull(),
    fromPerformance: talentLevel("from_performance"),
    fromPotential: talentLevel("from_potential"),
    toPerformance: talentLevel("to_performance").notNull(),
    toPotential: talentLevel("to_potential").notNull(),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("calibration_move_review").on(t.reviewId), index("calibration_move_person").on(t.personId)],
);

// --- Succession (Release 4) ------------------------------------------------------

export const readiness = pgEnum("successor_readiness", ["ready_now", "one_to_two_years", "three_plus_years"]);

/**
 * A key role to plan succession for. The holder is optional; removing the
 * holder from People leaves the role with no holder. Named judgements, never
 * built from survey or 360 answers.
 */
export const keyRole = pgTable(
  "key_role",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    teamId: uuid("team_id").references(() => team.id, { onDelete: "set null" }),
    holderPersonId: uuid("holder_person_id").references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("key_role_org").on(t.orgId), index("key_role_team").on(t.teamId)],
);

/** A possible successor for a key role, with readiness only (no flight-risk fields). */
export const successor = pgTable(
  "successor",
  {
    id: id(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => keyRole.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    readiness: readiness("readiness").notNull(),
    /** Practitioners and owners only. */
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("successor_role_person").on(t.roleId, t.personId), index("successor_person").on(t.personId)],
);

/**
 * A talent pool: people being developed for a type of role, such as "Future
 * team leads", rather than for one key role. `readyAim` is how many ready-now
 * people the practitioner wants; a pool with fewer is shown as thin.
 */
export const talentPool = pgTable(
  "talent_pool",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** What the pool is for, in the practitioner's words. */
    purpose: text("purpose").notNull().default(""),
    readyAim: integer("ready_aim").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("talent_pool_org").on(t.orgId), check("talent_pool_ready_aim", sql`${t.readyAim} BETWEEN 1 AND 99`)],
);

/** Someone in a talent pool, with readiness for that type of role only. A named judgement, like `successor`. */
export const talentPoolMember = pgTable(
  "talent_pool_member",
  {
    id: id(),
    poolId: uuid("pool_id")
      .notNull()
      .references(() => talentPool.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    readiness: readiness("readiness").notNull(),
    /** Practitioners and owners only. */
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("talent_pool_member_pool_person").on(t.poolId, t.personId), index("talent_pool_member_person").on(t.personId)],
);

// --- Role profiles and career paths -------------------------------------------
// About roles, never about a person: nothing here points at a person.

/**
 * What a role asks for, written by a practitioner: a title, an optional job
 * family ("Operations"), a short summary and the competencies below. Titles
 * are unique in an organization, ignoring case.
 */
export const roleProfile = pgTable(
  "role_profile",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    family: text("family").notNull().default(""),
    summary: text("summary").notNull().default(""),
    createdAt: createdAt(),
    /** Also the version an editor started from, so two people can't overwrite each other. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("role_profile_org_title").on(t.orgId, sql`lower(${t.title})`)],
);

/** One competency a role needs, with the level (1-5) and what that looks like in the role. */
export const roleProfileCompetency = pgTable(
  "role_profile_competency",
  {
    id: id(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => roleProfile.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    level: integer("level").notNull(),
    looksLike: text("looks_like").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    uniqueIndex("role_profile_competency_name").on(t.profileId, sql`lower(${t.name})`),
    check("role_profile_competency_level", sql`${t.level} BETWEEN 1 AND 5`),
  ],
);

/** A career path step: `toId` is a possible next role from `fromId`. Both are in one organization (checked when saving). */
export const rolePathStep = pgTable(
  "role_path_step",
  {
    fromId: uuid("from_id")
      .notNull()
      .references(() => roleProfile.id, { onDelete: "cascade" }),
    toId: uuid("to_id")
      .notNull()
      .references(() => roleProfile.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.fromId, t.toId] }),
    index("role_path_step_to").on(t.toId),
    check("role_path_step_not_self", sql`${t.fromId} <> ${t.toId}`),
  ],
);

/**
 * Bench strength over time (Release 5 impact): counts only, taken when a
 * talent review closes and once a month by the daily job. No names.
 */
export const benchSnapshot = pgTable(
  "bench_snapshot",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    takenAt: timestamp("taken_at", { withTimezone: true }).notNull().defaultNow(),
    roles: integer("roles").notNull(),
    /** Roles with at least one successor ready now. */
    readyNow: integer("ready_now").notNull(),
    /** Roles with no successor named. */
    noSuccessor: integer("no_successor").notNull(),
  },
  (t) => [index("bench_snapshot_org_taken").on(t.orgId, t.takenAt)],
);

export const directoryProvider = pgEnum("directory_provider", ["microsoft", "google"]);
export const directoryStatus = pgEnum("directory_status", ["connected", "needs_reconnect"]);

/**
 * An organization's connection to its Microsoft 365 or Google Workspace staff
 * directory (Release 6). Optional, one per organization, and deleted on
 * disconnect. Nothing here refers to survey invites, responses or answers.
 */
export const directoryConnection = pgTable("directory_connection", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  provider: directoryProvider("provider").notNull(),
  /** Which organization's directory it is at the provider, so reconnecting can't switch to another. */
  directoryOrgId: text("directory_org_id").notNull(),
  /** The provider's lasting key, encrypted like the AI key. Never shown, logged or sent anywhere but the provider. */
  refreshTokenEncrypted: text("refresh_token_encrypted").notNull(),
  /** The departments to bring in. Null until an owner chooses. */
  departments: jsonb("departments").$type<string[]>(),
  connectedBy: text("connected_by").references(() => user.id, { onDelete: "set null" }),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  status: directoryStatus("status").notNull().default("connected"),
  /** When it was last read: by the daily check, or by an owner looking. */
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  /** Why the last daily check didn't work: one of our own short reasons. Null when it did. */
  problem: text("problem"),
  /** How many people changes wait for an owner. Numbers only, never who. */
  waiting: jsonb("waiting").$type<{ added: number; changed: number; left: number }>(),
  /** A keyed fingerprint of what an owner last decided to leave as it is, so it isn't counted again. */
  leftAsIs: text("left_as_is"),
});
