/**
 * Adds closed surveys, each with 60 answers and a saved plan of 10 actions, to
 * a made-up organization from scripts/load/seed.ts (LOCAL database only):
 *   npx tsx --env-file=.env scripts/load/plans.ts '<the line seed.ts printed>' 200
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { createDb } from "@/db";
import { actionPlan, assessment } from "@/db/schema";
import { createAssessment, listTemplates } from "@/lib/data/builder";

const org = JSON.parse(process.argv[2]) as { orgId: string };
const surveys = Number(process.argv[3] ?? 200);
if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname)) throw new Error("Only a database on this computer can be filled with made-up plans.");

async function main() {
  const { db, client } = createDb();
  const template = (await listTemplates(db, org.orgId)).find((t) => t.name.toLowerCase().includes("employee"))!;
  for (let n = 1; n <= surveys; n++) {
    const id = (await createAssessment(db, org.orgId, template.id, `Team pulse ${n}`))!;
    await db.execute(sql`insert into response (assessment_id, submitted_on, group_tag) select ${id}, current_date, case when n % 2 = 0 then 'North' else 'South' end from generate_series(1, 60) n`);
    await db.execute(sql`
      insert into answer (response_id, item_id, rating)
      select r.id, i.id, 1 + floor(random() * 5)::int from response r join item i on i.assessment_id = r.assessment_id and i.type = 'rating' where r.assessment_id = ${id}`);
    const items = Array.from({ length: 10 }, (_, i) => ({ id: randomUUID(), title: `Action ${i + 1} from survey ${n}`, owner: "Team lead", due: `2027-0${1 + (i % 9)}-15` }));
    await db.insert(actionPlan).values({ assessmentId: id, content: { items }, generatedBy: "template" });
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
  }
  console.log(`${surveys} surveys with plans added`);
  await client.end();
}
main();
