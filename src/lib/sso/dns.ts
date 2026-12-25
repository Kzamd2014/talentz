/**
 * Looking up the DNS record that proves an organization controls an email
 * domain. "none" (the record isn't there) is kept apart from "failed" (nobody
 * answered), so a DNS outage is never read as "they no longer own it".
 */
import { Resolver } from "node:dns/promises";

/** Where the record goes, under the domain being proved. */
export const PROOF_HOST = "_talentz-challenge";
export const proofRecordName = (domain: string) => `${PROOF_HOST}.${domain}`;

export type TxtLookup = { state: "found"; values: string[] } | { state: "none" } | { state: "failed" };
export type TxtResolver = (name: string) => Promise<TxtLookup>;

/** DNS_SERVERS (optional): comma-separated addresses to ask instead of the server's own. */
export function dnsServers(env: Record<string, string | undefined> = process.env): string[] {
  return (env.DNS_SERVERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export const lookUpTxt: TxtResolver = async (name) => {
  try {
    const resolver = new Resolver({ timeout: 3000, tries: 2 });
    const servers = dnsServers();
    if (servers.length) resolver.setServers(servers);
    // Long records arrive in pieces that belong together.
    const values = (await resolver.resolveTxt(name)).map((pieces) => pieces.join(""));
    return values.length ? { state: "found", values } : { state: "none" };
  } catch (error) {
    const code = (error as { code?: string }).code;
    return { state: code === "ENOTFOUND" || code === "ENODATA" ? "none" : "failed" };
  }
};
