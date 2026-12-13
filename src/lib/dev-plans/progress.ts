/**
 * How each goal has moved: the level set at the start, then the level agreed
 * at each check-in. Pure; the pages draw it as a chart and a table.
 */
import { isOverdue } from "./check-ins";

export type ProgressPoint = { date: string; level: number; label: string };
export type GoalProgress = { goalId: string; competency: string; target: number; start: number; latest: number; gap: number; points: ProgressPoint[] };

type Goal = { id: string; competency: string; currentLevel: number; targetLevel: number; actions: { dueOn: string | null; status: string }[] };
type CheckIn = { heldOn: string; levels: Record<string, number> };

/** `startedOn` is the day the plan began. A goal added later starts from its first check-in. */
export function goalProgress(goals: Goal[], checkIns: CheckIn[], startedOn: string): GoalProgress[] {
  return goals.map((g) => {
    const points: ProgressPoint[] = [{ date: startedOn, level: g.currentLevel, label: "Start" }];
    checkIns.forEach((c, n) => {
      const level = c.levels[g.id];
      if (level !== undefined) points.push({ date: c.heldOn, level, label: `Check-in ${n + 1}` });
    });
    const latest = points[points.length - 1].level;
    return { goalId: g.id, competency: g.competency, target: g.targetLevel, start: g.currentLevel, latest, gap: g.targetLevel - latest, points };
  });
}

/** Done, overdue and still to do, across every goal's actions. */
export function actionCounts(goals: Goal[], today: string) {
  const all = goals.flatMap((g) => g.actions);
  const done = all.filter((a) => a.status === "done").length;
  const overdue = all.filter((a) => isOverdue(a, today)).length;
  return { total: all.length, done, overdue, open: all.length - done };
}
