import Link from "next/link";

type Survey = { id: string; name: string; round: number; createdAt: Date };

/** Finished surveys to show before the older ones are folded away. */
const NEWEST = 5;

/** A manager's finished surveys, newest first. */
export function SurveyList({ surveys }: { surveys: Survey[] }) {
  const older = surveys.length - NEWEST;
  return (
    <>
      <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-surveys">
        <Items surveys={surveys.slice(0, NEWEST)} />
      </ul>
      {older > 0 ? (
        <details>
          <summary className="w-fit cursor-pointer py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {older} older {older === 1 ? "survey" : "surveys"}
          </summary>
          <ul className="mt-2 divide-y rounded-xl border bg-card shadow-sm">
            <Items surveys={surveys.slice(NEWEST)} />
          </ul>
        </details>
      ) : null}
    </>
  );
}

function Items({ surveys }: { surveys: Survey[] }) {
  return surveys.map((s) => (
    <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
      <Link
        href={`/manager/results/${s.id}`}
        className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {s.name}
        {s.round > 1 ? ` (survey ${s.round})` : ""}
      </Link>
      <span className="text-sm text-muted-foreground">
        Finished · started {s.createdAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}
      </span>
    </li>
  ));
}
