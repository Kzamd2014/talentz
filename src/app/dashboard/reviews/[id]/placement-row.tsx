"use client";

import { PlacementForm } from "@/components/reviews/placement-form";
import { savePlacementAction } from "../actions";

type Level = "low" | "medium" | "high";

export function PractitionerPlacementForm({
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
      id={`place-${personId}`}
      person={person}
      action={savePlacementAction.bind(null, reviewId, personId)}
      values={values}
      submitLabel="Save"
    />
  );
}
