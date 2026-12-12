"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AiSettingsView } from "@/lib/data/ai";
import { DEFAULT_ANTHROPIC_MODEL } from "@/lib/ai/constants";
import { type AiSettingsState, saveAiSettingsAction } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function AiSettingsForm({ view }: { view: AiSettingsView }) {
  const [state, formAction, pending] = useActionState<AiSettingsState, FormData>(saveAiSettingsAction, {});
  const [provider, setProvider] = useState<string>(view.provider ?? "none");
  const keySaved = view.hasKey && provider === view.provider;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="ai-provider">Provider</Label>
        <select
          id="ai-provider"
          name="provider"
          className={selectClass}
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        >
          <option value="none">None (no AI)</option>
          <option value="anthropic">Claude (Anthropic)</option>
          <option value="openai-compatible">OpenAI-compatible service (DeepSeek, OpenAI, others)</option>
        </select>
      </div>

      {provider === "openai-compatible" ? (
        <div className="space-y-2">
          <Label htmlFor="ai-base-url">API address</Label>
          <Input
            id="ai-base-url"
            name="baseUrl"
            type="url"
            placeholder="https://api.deepseek.com/v1"
            defaultValue={view.baseUrl ?? ""}
            aria-describedby="ai-base-url-help"
          />
          <p id="ai-base-url-help" className="text-xs text-muted-foreground">
            The address your provider gives for its chat completions API, without /chat/completions.
          </p>
        </div>
      ) : null}

      {provider !== "none" ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="ai-model">Model{provider === "anthropic" ? " (optional)" : ""}</Label>
            <Input
              id="ai-model"
              name="model"
              placeholder={provider === "anthropic" ? DEFAULT_ANTHROPIC_MODEL : "deepseek-chat"}
              defaultValue={view.model ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ai-key">API key</Label>
            <Input
              id="ai-key"
              name="apiKey"
              type="password"
              autoComplete="off"
              placeholder={keySaved ? "Leave blank to keep the saved key" : ""}
              aria-describedby="ai-key-help"
            />
            <p id="ai-key-help" className="text-xs text-muted-foreground" data-testid="key-status">
              {keySaved
                ? "A key is saved. It is stored encrypted and is never shown again. Enter a new one to replace it."
                : "Stored encrypted. It is never shown again after you save."}
            </p>
          </div>
        </>
      ) : null}

      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
