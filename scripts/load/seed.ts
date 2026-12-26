/**
 * Makes a made-up organization of a given size in a LOCAL database, for
 * checking how Talentz copes with thousands of people:
 *   npx tsx --env-file=.env scripts/load/seed.ts 5000
 * Prints what scripts/load/pages.ts needs. Refuses any database that isn't on
 * this computer.
 */
import { createHmac, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { createDb } from "@/db";
import { assessment, organization, session, user } from "@/db/schema";
import { createAssessment, listTemplates } from "@/lib/data/builder";

const size = Number(process.argv[2] ?? 1000);
const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Only a database on this computer can be filled with made-up people.");
if (!process.env.BETTER_AUTH_SECRET) throw new Error("Set BETTER_AUTH_SECRET in .env.");

const { db, client } = createDb();
const tag = `load${size}-${Date.now().toString(36)}`;

async function survey(orgId: string, name: string, status: "open" | "closed") {
  const template = (await listTemplates(db, orgId)).find((t) => t.name.toLowerCase().includes("employee"))!;
  const id = (await createAssessment(db, orgId, template.id, name))!;
  await db.update(assessment).set({ status }).where(eq(assessment.id, id));
  // Everyone invited, one group per team, 70% answered. Invite n's token is made from the survey's id and n, as in answers.ts.
  await db.execute(sql`
    insert into invite (assessment_id, email, group_tag, token_hash, sent_at, used)
    select ${id}, p.email, t.name, encode(sha256(translate(rtrim(encode(sha256((${id} || '-' || row_number() over (order by p.email))::bytea), 'base64'), '='), '+/', '-_')::bytea), 'hex'), now(), row_number() over (order by p.email) <= ${Math.floor(size * 0.7)}
    from person p left join team t on t.id = p.team_id where p.org_id = ${orgId}`);
  await db.execute(sql`
    insert into response (assessment_id, group_tag, submitted_on)
    select ${id}, group_tag, current_date from invite where assessment_id = ${id} and used order by random()`);
  await db.execute(sql`
    insert into answer (response_id, item_id, rating, dont_know, comment)
    select r.id, i.id, case when i.type = 'rating' and random() > 0.03 then 1 + floor(random() * 5)::int end, false,
      case when i.type = 'comment' then (array['More time to plan the work would help', 'My manager listens and gives clear feedback', 'Pay and workload feel out of step', 'Better tools and training please', 'Meetings take too long and decisions are slow'])[1 + floor(random() * 5)::int] || ' ' || substr(md5(random()::text), 1, 6) end
    from response r join item i on i.assessment_id = r.assessment_id
    where r.assessment_id = ${id} and (i.type = 'rating' or random() < 0.4)`);
  return id;
}

async function main() {
  const [{ id: orgId }] = await db.insert(organization).values({ name: tag }).returning();
  const person = async (label: string, role: "owner" | "manager") => {
    const token = randomBytes(24).toString("base64url");
    await db.insert(user).values({ id: `${tag}-${label}`, name: "", email: `${label}@${tag}.test`, emailVerified: true, organizationId: orgId, organizationRole: role });
    await db.insert(session).values({ id: `${tag}-${label}`, token, userId: `${tag}-${label}`, expiresAt: new Date(Date.now() + 7 * 86_400_000) });
    const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
    return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
  };
  const owner = await person("owner", "owner");
  const manager = await person("manager", "manager");
  const teams = Math.ceil(size / 25);
  await db.execute(sql`insert into team (org_id, name, group_tags) select ${orgId}, 'Team ' || lpad(n::text, 4, '0'), array['Team ' || lpad(n::text, 4, '0')] from generate_series(1, ${teams}::int) n`);
  await db.execute(sql`insert into manager_team (user_id, team_id) select ${`${tag}-manager`}, id from team where org_id = ${orgId} order by name limit 5`);
  await db.execute(sql`
    insert into person (org_id, name, email, code, team_id, job_title, level, location)
    select ${orgId}, 'Person ' || lpad(n::text, 5, '0'), 'p' || lpad(n::text, 5, '0') || ${`@${tag}.test`}, 'P-' || lpad(n::text, 5, '0'),
      (select id from team where org_id = ${orgId} and name = 'Team ' || lpad((1 + n % ${teams}::int)::text, 4, '0')),
      'Job ' || n % 60, 'Level ' || n % 6, 'City ' || n % 12
    from generate_series(1, ${size}::int) n`);
  // Talent review with everyone placed, key roles with successors, a pool, plans with goals and actions.
  await db.execute(sql`with r as (insert into talent_review (org_id, name, review_on) values (${orgId}, 'Year review', current_date) returning id),
    rt as (insert into talent_review_team (review_id, team_id) select r.id, t.id from r, team t where t.org_id = ${orgId})
    insert into talent_placement (review_id, person_id, team_id, performance, potential)
    select r.id, p.id, p.team_id, (array['low','medium','high'])[1 + floor(random() * 3)::int]::talent_level, (array['low','medium','high'])[1 + floor(random() * 3)::int]::talent_level from r, person p where p.org_id = ${orgId}`);
  await db.execute(sql`insert into key_role (org_id, title, team_id, holder_person_id) select ${orgId}, 'Role ' || code, team_id, id from person where org_id = ${orgId} order by code limit ${Math.ceil(size / 50)}`);
  await db.execute(sql`insert into successor (role_id, person_id, readiness)
    select k.id, p.id, (array['ready_now','one_to_two_years','three_plus_years'])[1 + floor(random() * 3)::int]::successor_readiness
    from (select id, row_number() over (order by title) n from key_role where org_id = ${orgId}) k
    join (select id, row_number() over (order by code desc) n from person where org_id = ${orgId}) p on p.n between k.n * 3 - 2 and k.n * 3`);
  await db.execute(sql`with t as (insert into talent_pool (org_id, name, ready_aim) values (${orgId}, 'Future leaders', 20) returning id)
    insert into talent_pool_member (pool_id, person_id, readiness) select t.id, p.id, 'ready_now' from t, (select id from person where org_id = ${orgId} order by code limit ${Math.ceil(size / 10)}) p`);
  await db.execute(sql`insert into dev_plan (org_id, person_id, title, check_in_rhythm, next_check_in_on) select ${orgId}, id, 'Growth plan', 'monthly', current_date + 9 from person where org_id = ${orgId} order by code limit ${Math.ceil(size / 2)}`);
  await db.execute(sql`insert into dev_goal (plan_id, competency, current_level, target_level, position) select id, 'Skill ' || n, 2, 4, n from dev_plan, generate_series(1, 2) n where org_id = ${orgId}`);
  await db.execute(sql`insert into dev_action (goal_id, text, kind, due_on, position) select g.id, 'Practise ' || n, 'on_the_job', current_date + n * 7, n from dev_goal g join dev_plan p on p.id = g.plan_id, generate_series(1, 3) n where p.org_id = ${orgId}`);
  // One 360 for every 20 people, with six raters each.
  await db.execute(sql`with a as (insert into assessment (org_id, name, status, kind, subject_person_id) select ${orgId}, '360 for ' || name, 'open', 'feedback_360', id from person where org_id = ${orgId} order by code limit ${Math.ceil(size / 20)} returning id)
    insert into invite (assessment_id, email, group_tag, token_hash, sent_at) select a.id, 'r' || n || ${`@${tag}.test`}, 'peer', encode(sha256((a.id || '-' || n)::bytea), 'hex'), now() from a, generate_series(1, 6) n`);
  const open = await survey(orgId, "Everyone survey (open)", "open");
  const closed = await survey(orgId, "Everyone survey (closed)", "closed");
  await client.unsafe("analyze");
  console.log(JSON.stringify({ size, tag, orgId, open, closed, owner, manager }));
}

main().finally(() => client.end());
