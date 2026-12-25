"use client";

import { useActionState } from "react";
import { selectClass, Status } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type LanguageCode, LANGUAGE_CODES, LANGUAGES } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";
import { type LanguageState, setLanguageAction } from "./actions";

export function MainLanguageForm({ assessmentId, language }: { assessmentId: string; language: LanguageCode }) {
  const [state, formAction, pending] = useActionState<LanguageState, FormData>(setLanguageAction.bind(null, assessmentId), {});
  return (
    <div className="space-y-2">
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="main-language">The questions are written in</Label>
          <select
            key={language}
            id="main-language"
            name="language"
            defaultValue={language}
            aria-describedby="main-language-hint"
            className={cn(selectClass, "w-64 max-w-full")}
          >
            {LANGUAGE_CODES.map((code) => (
              <option key={code} value={code}>
                {LANGUAGES[code].english}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Save language"}
        </Button>
      </form>
      <p id="main-language-hint" className="text-sm text-muted-foreground">
        This doesn&apos;t translate the questions. Write them in this language on the Questions page.
      </p>
      <Status id="language-status" error={state.error} message={state.message} />
    </div>
  );
}
