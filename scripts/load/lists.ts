/**
 * Times importing people, inviting them and issuing links at the data layer,
 * in a new made-up organization (LOCAL database only):
 *   npx tsx --env-file=.env scripts/load/lists.ts 5000
 */
import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { assessment, organization } from "@/db/schema";
import { createAssessment, listTemplates } from "@/lib/data/builder";
import { addInvites, issueFirstLinks, issueReminderLinks } from "@/lib/data/invites";
import { applyImport, planImport } from "@/lib/data/people-import";
import { createRerun } from "@/lib/data/reruns";

const size = Number(process.argv[2] ?? 1000);
if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname)) throw new Error("Only a database on this computer can be load tested.");

async function main() {
  const { db, client } = createDb();
  const [{ id: orgId }] = await db.insert(organization).values({ name: "Load lists" }).returning();
  const time = async <T>(label: string, run: () => Promise<T>) => {
    const start = performance.now();
    const result = await run().catch((e: Error & { cause?: Error }) => `FAILED ${(e.cause?.message ?? e.message).slice(0, 200)}`);
    console.log(`${((performance.now() - start) / 1000).toFixed(2).padStart(7)}s  ${label}${typeof result === "string" ? `  ${result}` : ""}`);
    return result;
  };
  const rows = (job: string) =>
    Array.from({ length: size }, (_, n) => ({ line: n + 2, name: `Person ${n}`, email: `p${n}@load.test`, teamName: `Team ${n % Math.ceil(size / 25)}`, jobTitle: job, level: "L1", location: "Leeds", managerEmail: null, fairness: {} }));
  try {
    const opts = { owner: true, removeLeavers: false };
    console.log(`${size} people`);
    await time("preview an import of new people", () => planImport(db, orgId, rows("A"), opts));
    await time("import new people", () => applyImport(db, orgId, rows("A"), opts));
    await time("import again, nothing changed", () => applyImport(db, orgId, rows("A"), opts));
    await time("import again, every job title changed", () => applyImport(db, orgId, rows("B"), opts));
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Load"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await time("add people to a survey", () => addInvites(db, orgId, id, rows("A").map((r) => ({ email: r.email, group: r.teamName, line: r.line }))));
    await time("make everyone's link", () => issueFirstLinks(db, orgId, id));
    await time("make reminder links", () => issueReminderLinks(db, orgId, id));
    await time("run it again", () => createRerun(db, orgId, id));
  } finally {
    await time("delete the organization", () => db.delete(organization).where(eq(organization.id, orgId)));
    await client.end();
  }
}
main();
