import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { isDemo } from "@/lib/demo";
import { AiSettingsForm } from "./ai-settings-form";

export const metadata: Metadata = { title: "Settings · Talentz" };

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Settings</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <AiSettings />
      </Suspense>
    </div>
  );
}

async function AiSettings() {
  const practitioner = await requirePractitioner();
  const view = await getAiSettingsView(getDb(), practitioner.orgId);
  return (
    <section aria-labelledby="ai-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="ai-heading" className="text-xl font-semibold">
          AI features (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Talentz works fully without AI. If you add your organization&apos;s own API key, it can also write comment
          themes with short summaries and draft an action plan for you to edit. Names, email addresses and phone
          numbers are removed from comments before they are sent, and nothing is sent until at least 5 people have
          answered. Group breakdowns are never sent.
        </p>
      </div>
      {isDemo() ? (
        <p className="text-sm" data-testid="demo-ai-off">
          AI settings are turned off in the demo. On your own Talentz install, you can add your organization&apos;s key
          here.
        </p>
      ) : (
        <AiSettingsForm view={view} />
      )}
    </section>
  );
}
