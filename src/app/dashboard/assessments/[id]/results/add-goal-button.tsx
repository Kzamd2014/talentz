"use client";

import { AddGoalButton as Button } from "@/components/report/add-goal-button";
import { addGoalFrom360Action } from "../feedback-actions";

/** For practitioners: adds to the person's open plan, starting one if they have none. */
export function AddGoalButton({ assessmentId, competencyId, name }: { assessmentId: string; competencyId: string; name: string }) {
  return <Button name={name} action={() => addGoalFrom360Action(assessmentId, competencyId)} />;
}
