/** AI constants safe to import in browser code (no SDK). */
export type AiProvider = "anthropic" | "openai-compatible";
export const PROVIDERS: AiProvider[] = ["anthropic", "openai-compatible"];
export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";
