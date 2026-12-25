import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TaskPlan, TaskTool } from "@/lib/tasks/file";

const TOOLS: { tool: TaskTool; name: string; steps: string[] }[] = [
  {
    tool: "asana",
    name: "Asana",
    steps: [
      "Open the Asana project, choose the arrow beside its name, then Import and CSV. For a new project, choose Import spreadsheet when you create it.",
      "Choose the file you downloaded.",
      "Choose Make changes to check the columns, then Continue to project.",
    ],
  },
  {
    tool: "jira",
    name: "Jira",
    steps: [
      "In Jira, choose Filters, then Search work items. Open More actions (•••) and choose Import work items from CSV.",
      "Choose the file you downloaded. Set the date format to yyyy-MM-dd.",
      "Match Summary, Description, Due date and any other columns to the Jira fields with the same names.",
      "Choose Validate to check for problems, then Begin import.",
    ],
  },
];

const summaryClass =
  "w-fit cursor-pointer rounded-sm py-2 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Downloads a saved plan as a file Asana or Jira can import, with the steps for each. Hidden in print. */
export function SendToTasks({ kind, id, saved, count, leftOut = [] }: { kind: TaskPlan; id: string; saved: boolean; count: number; leftOut?: string[] }) {
  return (
    <section aria-labelledby="send-to-tasks" className="max-w-3xl space-y-3 rounded-xl border bg-card p-5 text-sm shadow-sm print:hidden" data-testid="send-to-tasks">
      <h2 id="send-to-tasks" className="text-xl font-semibold">
        Use this plan in Asana or Jira
      </h2>
      {!saved ? (
        <p>Save the plan first. Then you can download it as a file that Asana or Jira can import as tasks.</p>
      ) : (
        <>
          {count > 0 ? (
            <>
              <p>
                Download the plan as you last saved it, then import the file. Talentz sends nothing itself, and later changes here
                won&rsquo;t update the tasks.
              </p>
              <p>
                Everyone who can open the project can read the tasks, including any scores, comment counts or names in the details.
                Check the plan before you import it.
              </p>
            </>
          ) : (
            <p>There is nothing to download yet.</p>
          )}
          {leftOut.length > 0 ? (
            <div className="space-y-1" data-testid="tasks-left-out">
              <p>
                {leftOut.length === 1 ? "1 action is" : `${leftOut.length} actions are`} left out for being about the sponsor or someone on the private
                stakeholder map, or using a word from their name:
              </p>
              <ul className="list-disc pl-5">
                {leftOut.map((title, n) => (
                  <li key={n}>{title}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {count > 0 ? (
            <>
              <div className="flex flex-wrap gap-3">
                {TOOLS.map(({ tool, name }) => (
                  <Button key={tool} asChild variant="outline" className="min-h-11">
                    <a href={`/dashboard/task-files/${tool}/${kind}/${id}`} download>
                      <Download aria-hidden="true" />
                      Download for {name}
                    </a>
                  </Button>
                ))}
              </div>
              <div>
                {TOOLS.map(({ tool, name, steps }) => (
                  <details key={tool}>
                    <summary className={summaryClass}>How to import into {name}</summary>
                    <ol className="list-decimal space-y-1 pb-2 pl-5">
                      {steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </details>
                ))}
              </div>
              <p className="text-muted-foreground">
                A due date is filled in when it is a full date, such as 1 March 2027. Anything else, such as &ldquo;end of March&rdquo;,
                goes in the task&rsquo;s description. So does the person&rsquo;s name, unless you typed their email address.
              </p>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
