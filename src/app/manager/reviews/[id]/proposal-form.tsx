"use client";

import { PlacementForm } from "@/components/reviews/placement-form";
import { proposePlacementAction } from "./actions";

type Level = "low" | "medium" | "high";

export function ProposalForm({
  reviewId,
  personId,
  person,
  values,
}: {
  reviewId: string;
  personId: string;
  person: string;
  values: { performance: Level | null; potential: Level | null; note: string };
}) {
  return (
    <PlacementForm
      id={`propose-${personId}`}
      person={person}
      action={proposePlacementAction.bind(null, reviewId, personId)}
      values={values}
      submitLabel="Propose"
    />
  );
}
