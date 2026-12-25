/** Checks for a planned message or training session, as typed by a practitioner. Never trusts the shape of the input. */
import { cleanDate } from "@/lib/changes/validate";
import { DRAFT_LIMITS } from "@/lib/rehearsal/concerns";

export const COMM_KINDS = ["message", "training"] as const;
export type CommKind = (typeof COMM_KINDS)[number];
export const KIND_WORDS: Record<CommKind, string> = { message: "Message", training: "Training" };

/** What a message says is as long as a draft the rehearsal accepts. */
export const COMM_LIMITS = { audience: 80, title: 160, sender: 120, channel: 80, body: DRAFT_LIMITS.max } as const;
/** Per change, so a plan stays readable. */
export const MAX_COMMS = 100;

/** Offered while typing. Anything else is fine too. */
export const CHANNELS = ["Team meeting", "All-staff meeting", "One-to-one", "Email", "Chat", "Notice board", "Hands-on session", "Online course"] as const;
export const EVERYONE = "Everyone";

export type CommInput = {
  kind: CommKind;
  audience: string;
  title: string;
  sender: string | null;
  channel: string | null;
  onDate: string | null;
  body: string | null;
};
export type CommField = keyof CommInput;
export type CommFieldErrors = Partial<Record<CommField, string>>;

const tidy = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

/** What a message says, or an error when it is too long. */
export function cleanBody(value: unknown): { ok: true; body: string | null } | { ok: false; error: string } {
  const body = typeof value === "string" ? value.normalize("NFC").replace(/\r\n?/g, "\n").trim() : "";
  if (body.length > COMM_LIMITS.body) return { ok: false, error: `Keep the text under ${COMM_LIMITS.body.toLocaleString("en")} characters.` };
  return { ok: true, body: body || null };
}

export function validateComm(input: Partial<Record<CommField, unknown>>):
  | { ok: true; comm: CommInput }
  | { ok: false; errors: string[]; fieldErrors: CommFieldErrors } {
  const fieldErrors: CommFieldErrors = {};
  const text = (field: "audience" | "title" | "sender" | "channel", label: string, missing?: string) => {
    const value = tidy(input[field]);
    if (!value && missing) fieldErrors[field] = missing;
    else if (value.length > COMM_LIMITS[field]) fieldErrors[field] = `Keep ${label} under ${COMM_LIMITS[field]} characters.`;
    return value;
  };
  const kind = COMM_KINDS.find((k) => k === input.kind);
  if (!kind) fieldErrors.kind = "Choose message or training.";
  const title = text("title", "the title", "Say what it's about.");
  const audience = text("audience", "who it's for", "Say who it's for.");
  const sender = text("sender", "who gives it");
  const channel = text("channel", "how");
  const typedDate = tidy(input.onDate);
  const onDate = typedDate ? cleanDate(typedDate) : null;
  if (typedDate && !onDate) fieldErrors.onDate = "The date doesn't look right.";
  const body = cleanBody(input.body);
  if (!body.ok) fieldErrors.body = body.error;

  const errors = Object.values(fieldErrors);
  if (errors.length || !kind || !body.ok) return { ok: false, errors, fieldErrors };
  return { ok: true, comm: { kind, audience, title, sender: sender || null, channel: channel || null, onDate, body: body.body } };
}
