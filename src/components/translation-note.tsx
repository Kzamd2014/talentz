import { Languages } from "lucide-react";
import { type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { en, type RespondentWords } from "@/lib/i18n/respondent/en";
import { cn } from "@/lib/utils";

/**
 * Says that Talentz's own words were translated by a computer, for languages
 * no fluent speaker has checked yet. In that language and in English, because
 * the point is that the translation may be wrong.
 */
export function TranslationNote({ language, words, className }: { language: LanguageCode; words: RespondentWords; className?: string }) {
  if (LANGUAGES[language].reviewed) return null;
  return (
    <div className={cn("flex gap-3 text-xs leading-relaxed text-muted-foreground", className)} data-testid="translation-note">
      <Languages aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p>{words.computerTranslated}</p>
        <p lang="en" dir="ltr">
          {en.computerTranslated}
        </p>
      </div>
    </div>
  );
}
