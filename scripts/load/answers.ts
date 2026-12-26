/**
 * Many people sending their answers at once, straight at the data layer, to a
 * made-up survey from scripts/load/seed.ts (LOCAL database only):
 *   npx tsx --env-file=.env scripts/load/answers.ts '<the line seed.ts printed>' 20
 */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { createDb } from "@/db";
import { invite, item } from "@/db/schema";
import { submitResponse } from "@/lib/data/survey";

const org = JSON.parse(process.argv[2]) as { size: number; open: string };
const people = Number(process.argv[3] ?? 20);
if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname)) throw new Error("Only a database on this computer can be load tested.");

const token = (n: number) => createHash("sha256").update(`${org.open}-${n}`).digest("base64url");

async function main() {
  const { db, client } = createDb();
  const items = await db.select().from(item).where(eq(item.assessmentId, org.open));
  const answers = Object.fromEntries(items.filter((i) => i.type === "rating").map((i) => [i.id, { rating: 4 }]));
  // The tokens are known only because seed.ts made them this way.
  const used = await db.$count(invite, and(eq(invite.assessmentId, org.open), eq(invite.used, true)));
  const times: number[] = [];
  const start = performance.now();
  await Promise.all(
    Array.from({ length: people }, async (_, n) => {
      const r = await submitResponse(db, token(used + n + 1), answers).catch((e: Error) => ({ ok: false as const, reason: e.message.slice(0, 200) }));
      if (!r.ok) console.log("Refused:", r.reason);
      times.push((performance.now() - start) / 1000);
    }),
  );
  times.sort((a, b) => a - b);
  console.log(`${org.size} invited, ${used} answered already, ${people} more at once: first ${times[0].toFixed(2)}s, middle ${times[Math.floor(people / 2)].toFixed(2)}s, last ${times[people - 1].toFixed(2)}s`);
  await client.end();
}
main();
