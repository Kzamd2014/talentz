import type { RespondentWords } from "@/lib/i18n/respondent";

/** What the action can answer: the name of a sentence, which the page shows in the reader's language. */
export type CodeError = Extract<keyof RespondentWords, "codeEmpty" | "codeFormat" | "codeWrong" | "codeUsed" | "closed" | "tooMany">;
