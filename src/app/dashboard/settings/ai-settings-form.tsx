"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AiSettingsView } from "@/lib/data/ai";
import { type AiProvider, PROVIDER_INFO, PROVIDERS } from "@/lib/ai/constants";
import { type AiSettingsState, saveAiSettingsAction } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

export function AiSettingsForm({ view }: { view: AiSettingsView }) {
  const [state, formAction, pending] = useActionState<AiSettingsState, FormData>(saveAiSettingsAction, {});
  const [provider, setProvider] = useState<string>(view.provider ?? "none");
  const keySaved = view.hasKey && provider === view.provider;
  const info = provider === "none" ? null : PROVIDER_INFO[provider as AiProvider];
  // Saved values only belong to the saved provider; switching starts blank.
  const saved = provider === view.provider;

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
          {PROVIDERS.map((p) => (
            <option key={p} value={p}>
              {PROVIDER_INFO[p].label}
            </option>
          ))}
        </select>
      </div>

      {provider === "openai-compatible" ? (
        <div className="space-y-2">
          <Label htmlFor="ai-base-url">API address</Label>
          <Input
            id="ai-base-url"
            name="baseUrl"
            type="url"
            placeholder="https://api.example.com/v1"
            key={`url-${provider}`}
            aria-required="true"
            defaultValue={saved ? (view.baseUrl ?? "") : ""}
            aria-describedby="ai-base-url-help"
          />
          <p id="ai-base-url-help" className="text-xs text-muted-foreground">
            Starts with https://. Use the base address your provider gives you, for example https://api.example.com/v1.
          </p>
        </div>
      ) : null}

      {info ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="ai-model">Model{info.defaultModel ? " (optional)" : ""}</Label>
            <Input
              id="ai-model"
              name="model"
              key={`model-${provider}`}
              placeholder={info.defaultModel ?? "model-name"}
              defaultValue={saved ? (view.model ?? "") : ""}
              aria-describedby="ai-model-help"
              aria-required={info.defaultModel ? undefined : "true"}
            />
            <p id="ai-model-help" className="text-xs text-muted-foreground">
              {info.defaultModel
                ? `Leave blank to use ${info.defaultModel}, a good fit for this work.`
                : "The model name your service gives you."}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ai-key">API key</Label>
            <Input
              id="ai-key"
              name="apiKey"
              type="password"
              autoComplete="off"
              aria-required={keySaved ? undefined : "true"}
              placeholder={keySaved ? "Leave blank to keep the saved key" : ""}
              aria-describedby="ai-key-help"
            />
            <p id="ai-key-help" className="text-xs text-muted-foreground" data-testid="key-status">
              {keySaved
                ? "A key is saved. It is stored encrypted and is never shown again. Enter a new one to replace it."
                : "Stored encrypted. It is never shown again after you save."}
            </p>
            {info.keyUrl ? (
              <p className="text-xs text-muted-foreground">
                No key yet?{" "}
                <a href={info.keyUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  Create one at {info.company} (opens in a new tab)
                </a>
                . Usage is billed to your organization&apos;s account with them.{info.note ? ` ${info.note}` : ""}
              </p>
            ) : null}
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
      <Button type="submit" busy={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
