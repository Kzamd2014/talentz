import nodemailer, { type Transporter } from "nodemailer";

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
