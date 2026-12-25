import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { StageChart } from "@/components/report/stage-chart";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getTraining, getTrainingImpact, type Training, type TrainingImpact } from "@/lib/data/training";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { isUuid } from "@/lib/ids";
import { direction, headline, NOT_PROOF, signed, SMALL_GROUPS, whatChanged } from "@/lib/training/compare";
import { dueOn, PEOPLE_STAGES, setUpBlock, type Stage, STAGE_LABEL, STAGES } from "@/lib/training/stages";
import { SetUpButton } from "../training-forms";

export async function generateMetadata({ params }: PageProps<"/dashboard/training/[id]">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const training = isUuid(id) ? await getTraining(getDb(), practitioner.orgId, id) : null;
  return { title: training ? `${training.name} · Training · Talentz` : "Training · Talentz" };
}

export default function TrainingProgramPage({ params }: PageProps<"/dashboard/training/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Program params={params} />
    </Suspense>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const STATUS = { draft: "Draft, not open yet", open: "Collecting answers", closed: "Closed" } as const;
const linkClass = "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

async function Program({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const db = getDb();
  const training = isUuid(id) ? await getTraining(db, practitioner.orgId, id) : null;
  if (!training) notFound();
  const impact = await getTrainingImpact(db, practitioner.orgId, training);
  const today = isoDay(new Date());
  const later = dueOn("later", training);
  const laterOut = training.surveys.later && training.surveys.later.status !== "draft";

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <BackLink href="/dashboard/training">Training</BackLink>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">{training.name}</h1>
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintPageButton />
            <Button asChild variant="outline">
              <Link href={`/dashboard/training/${id}/edit`}>Edit details</Link>
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {day(training.startsOn)}
          {training.endsOn === training.startsOn ? "" : ` to ${day(training.endsOn)}`}
        </p>
        {training.goal ? (
          <p className="max-w-2xl whitespace-pre-line">
            <span className="font-medium">What people should do differently: </span>
            {training.goal}
          </p>
        ) : null}
      </header>

      <Results training={training} impact={impact} />

      <section aria-labelledby="surveys-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="surveys-heading" className="text-xl font-semibold">
            Surveys
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground print:hidden">
            Each survey starts as a draft for you to check, add people to and open. Add the same people each time: they are not copied over, because
            each person was told their email address is only used for the survey they got.
          </p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-2" data-testid="training-surveys">
          {STAGES.map((stage) => (
            <SurveyCard key={stage} stage={stage} training={training} today={today} />
          ))}
        </ol>
        {!laterOut && later >= today ? (
          <AddToCalendar href={`/dashboard/calendar/training/${id}`} label={`Add ${day(later)}, the later survey, to calendar`} mayChange />
        ) : null}
      </section>
    </div>
  );
}

const ABOUT: Record<Stage, { title: string; text: string; button: string }> = {
  before: {
    title: "Before the program",
    text: "Where people start from: knowing how, confidence, using it and support.",
    button: "Set up the “before” survey",
  },
  after: {
    title: "Right after the program",
    text: "The same statements again, plus what people thought of the program itself.",
    button: "Set up the “right after” survey",
  },
  later: {
    title: "Some weeks later",
    text: "The same statements once more, to see what lasted and whether people use it at work.",
    button: "Set up the later survey",
  },
  managers: {
    title: "Ask their managers (optional)",
    text: "Asks about teams, not named people. Worth it when at least 5 managers have people who took part. Leave out managers with only one person on the program: their comments would be about that person.",
    button: "Set up the managers’ survey",
  },
};

function SurveyCard({ stage, training, today }: { stage: Stage; training: Training; today: string }) {
  const survey = training.surveys[stage];
  const about = ABOUT[stage];
  const due = dueOn(stage, training);
  const blocked = survey ? null : setUpBlock(stage, training.surveys);
  const opened = survey && survey.status !== "draft";
  return (
    <li className="space-y-3 rounded-xl border bg-card p-5 shadow-sm break-inside-avoid" data-testid={`stage-${stage}`}>
      <div className="space-y-1">
        <h3 className="font-semibold">{about.title}</h3>
        <p className="text-sm text-muted-foreground">{about.text}</p>
      </div>
      {survey ? (
        <>
          <p className="text-sm">
            <Link href={`/dashboard/assessments/${survey.id}`} className={linkClass}>
              {survey.name}
            </Link>
          </p>
          <p className="text-sm text-muted-foreground">
            {STATUS[survey.status]}
            {opened ? ` · ${survey.responses} ${survey.responses === 1 ? "answer" : "answers"}` : ` · Send it around ${day(due)}`}
          </p>
        </>
      ) : blocked ? (
        <p className="text-sm">{blocked}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Send it around {day(due)}
            {due < today && stage !== "managers" ? ". That date has passed." : ""}
          </p>
          <SetUpButton id={training.id} stage={stage} label={about.button} primary={stage !== "managers" && due <= today} />
        </>
      )}
    </li>
  );
}

function Results({ training, impact }: { training: Training; impact: TrainingImpact }) {
  const { comparison, shown } = impact;
  const opened = PEOPLE_STAGES.filter((s) => training.surveys[s] && training.surveys[s]!.status !== "draft");
  const waiting = opened.filter((s) => !shown.includes(s));
  const stillOpen = shown.some((s) => training.surveys[s]!.status === "open");
  const stages = PEOPLE_STAGES.filter((s) => comparison.areas.some((a) => a.points.some((p) => p.stage === s)));
  const leftOut = comparison.areas.reduce((n, a) => n + a.leftOut, 0);

  return (
    <section aria-labelledby="results-heading" className="space-y-5">
      <h2 id="results-heading" className="text-xl font-semibold">
        What changed
      </h2>
      {comparison.areas.length === 0 ? (
        <p className="max-w-2xl rounded-xl border bg-card p-5 text-sm shadow-sm" data-testid="no-comparison">
          {shown.length >= 2
            ? "These surveys don't share any statements that can be compared. A statement counts only when it is worded the same and has at least 5 ratings each time."
            : "The before-and-after view shows here once two surveys have at least 5 answers each."}
        </p>
      ) : (
        <div className="space-y-6 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
          <div className="space-y-2">
            <p className="font-serif text-2xl font-semibold" data-testid="training-headline">
              {headline(comparison)}
            </p>
            {whatChanged(comparison).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <p className="border-l-4 border-brass bg-background px-4 py-3 text-sm" data-testid="not-proof">
            {NOT_PROOF} {SMALL_GROUPS}
          </p>
          <StageChart areas={comparison.areas} stages={stages} />
          <ScrollTable className="print-keep" label="Scores by area and survey">
            <table className="w-full text-sm" data-testid="training-table">
              <caption className="pb-2 text-left text-muted-foreground">Average score from 1 (low) to 5 (high), everyone combined</caption>
              <thead>
                <tr className="border-b text-left">
                  <th scope="col" className="py-2 pr-2 sm:pr-4 font-medium">
                    Area
                  </th>
                  {stages.map((s) => (
                    <th key={s} scope="col" className="px-1.5 py-2 sm:px-3 text-right font-medium">
                      {STAGE_LABEL[s]}
                    </th>
                  ))}
                  <th scope="col" className="py-2 pl-1.5 sm:pl-3 text-right font-medium">
                    Change, first to last
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparison.areas.map((a) => (
                  <tr key={a.name} className="border-b last:border-0">
                    <th scope="row" className="py-2 pr-2 sm:pr-4 text-left font-medium">
                      {a.name}
                    </th>
                    {stages.map((s) => (
                      <td key={s} className="px-1.5 py-2 sm:px-3 text-right tabular-nums">
                        {a.points.find((p) => p.stage === s)?.score.toFixed(2) ?? <span className="text-muted-foreground">Not asked</span>}
                      </td>
                    ))}
                    <td className="py-2 pl-1.5 sm:pl-3 text-right sm:whitespace-nowrap tabular-nums">
                      {signed(a.change)} <span className="text-muted-foreground">{{ up: "higher", down: "lower", steady: "about the same" }[direction(a.change)]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>Answers are combined. Talentz never matches one person&apos;s answers from one survey to the next.</p>
            {stillOpen ? <p>A survey is still open, so these figures may move.</p> : null}
            {leftOut ? (
              <p>
                {leftOut} {leftOut === 1 ? "statement is" : "statements are"} left out because {leftOut === 1 ? "it wasn't" : "they weren't"} worded the same, or had fewer than 5
                ratings, in every survey. Scores here can differ a little from each survey&apos;s own results.
              </p>
            ) : null}
            {comparison.notComparable.length ? <p>No statements in common, so not compared: {comparison.notComparable.join(", ")}.</p> : null}
          </div>
        </div>
      )}
      {waiting.length ? (
        <p className="text-sm text-muted-foreground" data-testid="waiting">
          Waiting for at least 5 answers: {waiting.map((s) => STAGE_LABEL[s].toLowerCase()).join(", ")}.
        </p>
      ) : null}
      {comparison.once.length || impact.managers?.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {comparison.once.length ? (
            <ScoreList
              title="Asked once"
              rows={comparison.once.map((o) => ({ name: `${o.name} (${STAGE_LABEL[o.stage].toLowerCase()})`, score: o.score }))}
              testId="asked-once"
            />
          ) : null}
          {impact.managers?.length ? <ScoreList title="What managers say about their teams" rows={impact.managers} testId="managers-say" /> : null}
        </div>
      ) : null}
    </section>
  );
}

function ScoreList({ title, rows, testId }: { title: string; rows: { name: string; score: number }[]; testId: string }) {
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm break-inside-avoid" data-testid={testId}>
      <h3 className="font-semibold">{title}</h3>
      <dl className="space-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.name} className="flex justify-between gap-4">
            <dt>{r.name}</dt>
            <dd className="whitespace-nowrap tabular-nums">{r.score.toFixed(2)} out of 5</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
