/** Email domains, in one form everywhere, so two spellings can't be two domains. */
import { cleanEmail } from "@/lib/data/colleagues";

const DOMAIN_PATTERN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?=[a-z0-9-]*[a-z])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

/** "Example.com", "@example.com" or "bücher.example" in DNS form, or null if it isn't a domain name. */
export function cleanDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/^@/, "").replace(/\.$/, "");
  if (!text || text.length > 253 || /[\s/@:?#\\%[\]]/.test(text)) return null;
  let host: string;
  try {
    host = new URL(`http://${text}`).hostname;
  } catch {
    return null;
  }
  return DOMAIN_PATTERN.test(host) ? host : null;
}

/** The domain of an email address, or null if the address isn't valid. */
export function emailDomain(rawEmail: unknown): string | null {
  const email = cleanEmail(rawEmail);
  return email ? cleanDomain(email.slice(email.lastIndexOf("@") + 1)) : null;
}
