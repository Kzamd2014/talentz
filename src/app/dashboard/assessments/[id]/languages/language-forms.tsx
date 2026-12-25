"use client";

import { useActionState, useState } from "react";
import { selectClass, Status } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type LanguageCode, LANGUAGE_CODES, LANGUAGES, toLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";
import { addLanguageAction, type LanguageState, setLanguageAction } from "./actions";

export function MainLanguageForm({
  assessmentId,
  language,
  translated,
}: {
  assessmentId: string;
  language: LanguageCode;
  /** Languages with a translation: picking one as the main language deletes that translation. */
  translated: LanguageCode[];
}) {
  const [picked, setPicked] = useState(language);
  const deletes = translated.includes(picked);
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
            onChange={(e) => setPicked(toLanguage(e.target.value))}
            aria-describedby={deletes ? "main-language-deletes" : "main-language-hint"}
            className={cn(selectClass, "w-64 max-w-full")}
          >
            {LANGUAGE_CODES.map((code) => (
              <option key={code} value={code}>
                {LANGUAGES[code].english}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : deletes ? `Save and delete the ${LANGUAGES[picked].english} translation` : "Save language"}
        </Button>
      </form>
      {deletes ? (
        <p id="main-language-deletes" role="status" className="text-sm font-medium">
          You have a {LANGUAGES[picked].english} translation. If the questions themselves are in {LANGUAGES[picked].english}, it isn&apos;t
          needed, so saving this deletes it.
        </p>
      ) : null}
      <p id="main-language-hint" className="text-sm text-muted-foreground">
        This doesn&apos;t translate the questions. Write them in this language on the Questions page.
      </p>
      <Status id="language-status" error={state.error} message={state.message} />
    </div>
  );
}

export function AddLanguageForm({ assessmentId, available }: { assessmentId: string; available: LanguageCode[] }) {
  const [state, formAction, pending] = useActionState<LanguageState, FormData>(addLanguageAction.bind(null, assessmentId), {});
  return (
    <div className="space-y-2">
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="add-language">Add a language</Label>
          <select id="add-language" name="language" className={cn(selectClass, "w-64 max-w-full")}>
            {available.map((code) => (
              <option key={code} value={code}>
                {LANGUAGES[code].english}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Adding…" : "Add and translate"}
        </Button>
      </form>
      <Status id="add-language-status" error={state.error} />
    </div>
  );
}
