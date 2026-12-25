import nodemailer, { type Transporter } from "nodemailer";
import { fill } from "@/lib/i18n/fill";
import { type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { RESPONDENT_WORDS, wordsFor } from "@/lib/i18n/respondent";

let transporter: Transporter | undefined;

/** SMTP transport from the SMTP_* settings. Locally this is Mailpit. */
function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" }
      : undefined,
    // A stalled mail server fails an email rather than holding up everyone after it.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return transporter;
}

export type Email = { to: string; subject: string; text: string; html: string };

export async function sendEmail(email: Email) {
  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM ?? "Talentz <no-reply@talentz.local>",
    ...email,
  });
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The sign-in email a practitioner receives. */
export function signInEmail(to: string, url: string, minutesValid: number): Email {
  const text = [
    "Hello,",
    "",
    "Use this link to sign in to Talentz:",
    url,
    "",
    `The link works once and expires in ${minutesValid} minutes.`,
    "If you didn't ask to sign in, you can ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello,</p>
  <p>Use this button to sign in to Talentz:</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Sign in to Talentz</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>
  <p>The link works once and expires in ${minutesValid} minutes. If you didn't ask to sign in, you can ignore this email.</p>
</body></html>`;

  return { to, subject: "Your Talentz sign-in link", text, html };
}

/** Sent instead of a sign-in link to someone whose organization requires company sign-in. */
export function companySignInEmail(to: string, url: string): Email {
  const text = [
    "Hello,",
    "",
    "Your organization asks you to sign in to Talentz with your work account, so we can't send you a sign-in link. Sign in here:",
    url,
    "",
    "If that doesn't work, ask an owner of your organization's Talentz.",
    "If you didn't ask to sign in, you can ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello,</p>
  <p>Your organization asks you to sign in to Talentz with your work account, so we can't send you a sign-in link.</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Use company sign-in</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>
  <p>If that doesn't work, ask an owner of your organization's Talentz. If you didn't ask to sign in, you can ignore this email.</p>
</body></html>`;

  return { to, subject: "Sign in to Talentz with your work account", text, html };
}

/** The email a colleague receives when an owner invites them. */
export function colleagueInviteEmail(opts: {
  to: string;
  url: string;
  orgName: string;
  inviterEmail: string;
  days: number;
  role?: "practitioner" | "manager";
}): Email {
  const { to, url, orgName, inviterEmail, days, role = "practitioner" } = opts;
  const why =
    role === "manager"
      ? "as a manager, to see results for your own teams"
      : "to share its assessments and reports";
  const text = [
    "Hello,",
    "",
    `${inviterEmail} invited you to join ${orgName} on Talentz, ${why}.`,
    "",
    "Use this link to join:",
    url,
    "",
    `The link works once and expires in ${days} days.`,
    "If you weren't expecting this, you can ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello,</p>
  <p>${escapeHtml(inviterEmail)} invited you to join <strong>${escapeHtml(orgName)}</strong> on Talentz, ${escapeHtml(why)}.</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Join ${escapeHtml(orgName)}</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>
  <p>The link works once and expires in ${days} days. If you weren't expecting this, you can ignore this email.</p>
</body></html>`;

  return { to, subject: `Join ${orgName} on Talentz`, text, html };
}

/** "Friday, March 5" in the practitioner's time zone, in the reader's language. */
function closeDay(closeAt: Date, timeZone: string, language: LanguageCode) {
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  return closeAt.toLocaleDateString(language === "en" ? "en-US" : language, { weekday: "long", month: "long", day: "numeric", timeZone: zone });
}

/** "It closes on Friday, March 5." in the practitioner's time zone. */
export function closeDateText(closeAt: Date | null, timeZone = "UTC", language: LanguageCode = "en") {
  if (!closeAt) return "";
  return fill(RESPONDENT_WORDS[language].emailCloses, { date: closeDay(closeAt, timeZone, language) });
}

/** The invitation or reminder a respondent receives. Plain language, no HR jargon. */
export function surveyEmail(opts: {
  to: string;
  url: string;
  orgName: string;
  assessmentName: string;
  closeAt: Date | null;
  reminder: boolean;
  /** The practitioner's time zone, for showing the close date. */
  timeZone?: string;
  /** The survey's language. */
  language?: LanguageCode;
  /** The survey stays open as people come and go. */
  ongoing?: boolean;
}): Email {
  const { to, url, orgName, assessmentName, closeAt, reminder, timeZone, language = "en", ongoing = false } = opts;
  const words = wordsFor(language, { ongoing });
  const names = { org: orgName, title: assessmentName };
  const intro = fill(reminder ? words.emailReminder : words.emailInvite, names);
  const linkNote = reminder ? words.emailReminderLinkNote : words.emailLinkNote;
  const closing = closeDateText(closeAt, timeZone, language);

  const text = [words.emailHello, "", intro, "", words.emailAnswerHere, url, "", words.promise, linkNote, closing]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n")
    .trim();

  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html lang="${language}" dir="${LANGUAGES[language].dir}"><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>${escapeHtml(words.emailHello)}</p>
  <p>${escapeHtml(intro)}</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">${escapeHtml(words.emailButton)}</a></p>
  <p>${escapeHtml(words.emailCopyLink)}<br><a href="${safeUrl}" dir="ltr">${safeUrl}</a></p>
  <p>${escapeHtml(words.promise)}</p>
  <p>${escapeHtml(linkNote)} ${escapeHtml(closing)}</p>
</body></html>`;

  return { to, subject: fill(reminder ? words.emailReminderSubject : words.emailSubject, names), text, html };
}

/** The private link to a person's own development plan. */
export function planLinkEmail(opts: { to: string; url: string; orgName: string; name: string }): Email {
  const { to, url, orgName, name } = opts;
  const intro = `${orgName} has started a development plan with you in Talentz.`;
  const what = "On your plan page you can see your goals and actions, give your own view of each goal, mark actions done and add notes. No account or password is needed.";
  const privacy = "Your plan is not anonymous, unlike surveys. The page explains who can see it before it opens.";
  const linkNote = "This link is just for you, so please don't forward it. It replaces any earlier link.";
  const text = ["Hello " + name + ",", "", intro, "", "Open your plan here:", url, "", what, privacy, linkNote].join("\n");
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello ${escapeHtml(name)},</p>
  <p>${escapeHtml(intro)}</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Open your plan</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>
  <p>${escapeHtml(what)}</p>
  <p>${escapeHtml(privacy)} ${escapeHtml(linkNote)}</p>
</body></html>`;
  return { to, subject: `Your development plan at ${orgName}`, text, html };
}

const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });

/**
 * A check-in reminder to the person in a plan. With `url` it carries their
 * new private link (it replaces the earlier one); without, it points them to
 * the link they were given.
 */
export function personCheckInEmail(opts: { to: string; name: string; orgName: string; dueOn: string; url: string | null }): Email {
  const { to, name, orgName, dueOn, url } = opts;
  const intro = `A check-in on your development plan at ${orgName} is coming up on ${longDay(dueOn)}.`;
  const ask = "Before then, you might mark the actions you've done, give your own view of each goal and add a note about how it's going.";
  const linkNote = url
    ? "This link is just for you, so please don't forward it. It replaces the link in earlier emails."
    : "Open your plan with the private link you were given. If you can't find it, ask the person who set up your plan for a new one.";
  const text = ["Hello " + name + ",", "", intro, "", ask, "", ...(url ? ["Open your plan here:", url, ""] : []), linkNote].join("\n");
  const safeUrl = url ? escapeHtml(url) : "";
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello ${escapeHtml(name)},</p>
  <p>${escapeHtml(intro)}</p>
  <p>${escapeHtml(ask)}</p>
  ${
    url
      ? `<p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Open your plan</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>`
      : ""
  }
  <p>${escapeHtml(linkNote)}</p>
</body></html>`;
  return { to, subject: `Your plan check-in on ${longDay(dueOn)}`, text, html };
}

/** To a manager whose team member shares their plan: a check-in is coming up. */
export function managerCheckInEmail(opts: { to: string; personName: string; planTitle: string; dueOn: string; url: string }): Email {
  const { to, personName, planTitle, dueOn, url } = opts;
  const intro = `A check-in on ${personName}'s development plan "${planTitle}" is due on ${longDay(dueOn)}. ${personName} shares this plan with you.`;
  const how = "Before you meet, look at their goals and notes. You can add a note and your own view of each goal's level.";
  const text = [intro, "", how, "", url].join("\n");
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>${escapeHtml(intro)}</p>
  <p>${escapeHtml(how)}</p>
  <p><a href="${safeUrl}">Open the plan</a></p>
</body></html>`;
  return { to, subject: `Check-in due: ${personName}, ${longDay(dueOn)}`, text, html };
}

/** A check-in reminder to a practitioner, with a link to the plan in the dashboard. */
export function practitionerCheckInEmail(opts: { to: string; personName: string; planTitle: string; dueOn: string; url: string }): Email {
  const { to, personName, planTitle, dueOn, url } = opts;
  const intro = `A check-in on ${personName}'s plan "${planTitle}" is due on ${longDay(dueOn)}.`;
  const how = "After you meet, record the check-in on the plan with a short note and the level you agree for each goal.";
  const text = [intro, "", how, "", url].join("\n");
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>${escapeHtml(intro)}</p>
  <p>${escapeHtml(how)}</p>
  <p><a href="${safeUrl}">Open the plan</a></p>
</body></html>`;
  return { to, subject: `Check-in due: ${personName}, ${longDay(dueOn)}`, text, html };
}

/** To practitioners, a week before a repeating survey opens by itself. */
export function scheduledRoundEmail(opts: { to: string; name: string; opensOn: string; late: boolean; people: number; url: string }): Email {
  const { to, name, opensOn, late, people, url } = opts;
  const intro = late
    ? `"${name}" was due to open on ${longDay(opensOn)}, but it isn't ready.`
    : `The next round of "${name}" opens by itself on ${longDay(opensOn)}.`;
  const what =
    people === 0
      ? "Nobody is on its list yet. Add the people you want to ask. If its day has passed, it opens the day after you add them."
      : `${people} ${people === 1 ? "person is" : "people are"} on its list and will be emailed a private link that day. Take off anyone who has left, and add anyone new.${people < 5 ? " Results only show once 5 people have answered, so add more people if you can." : ""}`;
  const stop = "You can also change the day or stop repeating it on its Overview page.";
  const text = [intro, "", what, stop, "", url].join("\n");
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>${escapeHtml(intro)}</p>
  <p>${escapeHtml(what)} ${escapeHtml(stop)}</p>
  <p><a href="${escapeHtml(url)}">Check the list</a></p>
</body></html>`;
  return { to, subject: `${late ? "Waiting for you" : "Opening soon"}: ${name}`, text, html };
}

/** The person's link to their own 360 page (Release 4). */
export function feedbackLinkEmail(opts: { to: string; url: string; orgName: string; name: string }): Email {
  const { to, url, orgName, name } = opts;
  const intro = `${orgName} is gathering 360 feedback for you in Talentz: colleagues you work with will answer a short survey about how you work.`;
  const what = "On your page you can suggest people to ask, and rate yourself on the same statements. No account or password is needed.";
  const privacy = "Your colleagues' answers are anonymous: you'll see them combined, by group, only where at least 5 people answered, and comments as themes, never word for word.";
  const linkNote = "This link is just for you, so please don't forward it. It replaces any earlier link.";
  const text = ["Hello " + name + ",", "", intro, "", "Open your 360 page here:", url, "", what, privacy, linkNote].join("\n");
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; color: #171717; line-height: 1.5;">
  <p>Hello ${escapeHtml(name)},</p>
  <p>${escapeHtml(intro)}</p>
  <p><a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 10px 16px; border-radius: 6px; text-decoration: none;">Open your 360 page</a></p>
  <p>Or copy this link into your browser:<br><a href="${safeUrl}">${safeUrl}</a></p>
  <p>${escapeHtml(what)}</p>
  <p>${escapeHtml(privacy)} ${escapeHtml(linkNote)}</p>
</body></html>`;
  return { to, subject: `Your 360 feedback at ${orgName}`, text, html };
}
