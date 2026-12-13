/** `npm run retention`: apply every organization's retention settings once. */
import { runRetention } from "../lib/data/retention";
import { createDb } from "./index";

async function main() {
  const { db, client } = createDb();
  try {
    const t = await runRetention(db);
    console.log(
      `Retention cleanup done for ${t.organizations} organizations: ${t.drafts} unsent saved answers, ${t.invites} survey emails and links, ${t.comments} comments deleted.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Retention cleanup failed:", error);
  process.exit(1);
});
