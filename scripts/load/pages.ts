/**
 * Times every main page for a made-up organization from scripts/load/seed.ts,
 * against a LOCAL server (npm run build, npm run start):
 *   npx tsx scripts/load/pages.ts '<the line seed.ts printed>'
 * Prints seconds, page size and any page that failed or took over 3 seconds.
 */
import postgres from "postgres";

const org = JSON.parse(process.argv[2]) as { size: number; orgId: string; open: string; closed: string; owner: string; manager: string };
const base = process.env.APP_URL ?? "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw new Error("Only a server on this computer can be load tested.");

async function main() {
  const db = postgres(process.env.DATABASE_URL!);
  const one = async (table: string, where = "org_id") => (await db.unsafe(`select id from ${table} where ${where} = $1 limit 1`, [org.orgId]))[0]?.id;
  const [review, role, pool, plan, person, team] = await Promise.all(["talent_review", "key_role", "talent_pool", "dev_plan", "person", "team"].map((t) => one(t)));
  await db.end();
  const a = `/dashboard/assessments/${org.open}`;
  const c = `/dashboard/assessments/${org.closed}`;
  const paths = [
    "/dashboard", "/dashboard/actions", "/dashboard/assessments", a, `${a}/people`, `${a}/results`, `${c}/results`, `${c}/results`, `${c}/plan`, `/dashboard/slides/results/${org.closed}`,
    "/dashboard/people", `/dashboard/people/${person}/edit`, `/dashboard/people/teams/${team}/edit`, "/dashboard/people/import", "/dashboard/plans", `/dashboard/plans/${plan}`,
    "/dashboard/feedback", "/dashboard/feedback/new", "/dashboard/feedback/cohorts", "/dashboard/feedback/fairness", "/dashboard/reviews", `/dashboard/reviews/${review}`, `/dashboard/reviews/${review}/grid`,
    `/dashboard/reviews/${review}/calibrate`, `/dashboard/reviews/${review}/fairness`, "/dashboard/succession", `/dashboard/succession/${role}`, "/dashboard/succession/what-if", "/dashboard/succession/pools",
    `/dashboard/succession/pools/${pool}`, "/dashboard/impact", "/dashboard/changes", "/dashboard/roles", "/dashboard/ask", "/dashboard/training", "/dashboard/settings", "/dashboard/settings/connections",
    "/manager", `/manager/results/${org.closed}`, `/manager/results/${org.closed}`, "/manager/impact", `/manager/reviews/${review}`,
  ];
  const only = process.argv[3];
  console.log(`${org.size} people`);
  for (const path of paths.filter((p) => !only || p.includes(only))) {
    const start = performance.now();
    const r = await fetch(base + path, { headers: { cookie: path.startsWith("/manager") ? org.manager : org.owner }, redirect: "manual" });
    const body = Buffer.from(await r.arrayBuffer());
    const seconds = (performance.now() - start) / 1000;
    const broken = r.status !== 200 || body.includes("Something went wrong") || body.includes("$RX(") || body.includes("This page could not be found.</h");
    const label = path.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => (id === org.open ? "[open]" : id === org.closed ? "[closed]" : "[id]"));
    console.log(`${seconds.toFixed(2).padStart(7)}s ${(body.length / 1024).toFixed(0).padStart(7)} KB  ${r.status}${broken ? " BROKEN" : ""}${seconds > 3 ? " SLOW" : ""}  ${label}`);
  }
}
main();
