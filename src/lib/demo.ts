/**
 * Demo mode (DEMO_MODE=on), for the public demo site. Visitors press "Try
 * the demo" and get their own organization with sample data, without an
 * email. Survey and reminder emails and AI settings are turned off, and demo
 * organizations are deleted after a day.
 */
export const DEMO_EMAIL_DOMAIN = "demo.talentz.invalid";
export const DEMO_HOURS = 24;

export const isDemo = () => process.env.DEMO_MODE === "on";
export const isDemoEmail = (email: string) => email.endsWith(`@${DEMO_EMAIL_DOMAIN}`);
