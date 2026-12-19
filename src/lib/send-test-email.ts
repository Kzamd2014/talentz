/**
 * Send one test email with this install's SMTP settings, to check they work.
 *
 * Run with: npm run email:test -- you@yourcompany.com
 * (With Docker Compose, CI runs it in the migrate container with the app's
 * SMTP settings.)
 */
import { sendEmail } from "./email";

async function main() {
  const to = process.argv[2]?.trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    console.error("Usage: npm run email:test -- you@yourcompany.com");
    process.exit(1);
  }
  await sendEmail({
    to,
    subject: "Talentz test email",
    text: "This is a test email from Talentz. If you can read it, your email settings work.",
    html: "<p>This is a test email from Talentz. If you can read it, your email settings work.</p>",
  });
  console.log(`Sent a test email to ${to}.`);
}

main().catch((error) => {
  console.error("Could not send the test email:", error instanceof Error ? error.message : error);
  process.exit(1);
});
