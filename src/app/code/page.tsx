import type { Metadata } from "next";
import { CenteredCard } from "@/components/centered-card";
import { CodeForm } from "./code-form";

export const metadata: Metadata = {
  title: "Enter your code · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Where a person without email types the access code from their card. No sign-in. */
export default function CodePage() {
  return (
    <CenteredCard
      title="Enter your code"
      description="Type the code from the card you were given to start the survey."
    >
      <CodeForm />
      <div className="space-y-2 text-sm text-muted-foreground" data-testid="code-help">
        <p>
          Cards are handed out at random, so nobody can see which card you got. Your answers are combined with everyone
          else&apos;s, and results are only shown when at least 5 people have answered.
        </p>
        <p>
          Each code works once. Answers aren&apos;t saved part way, so answer in one go and send them when
          you&apos;re done.
        </p>
        <p>Lost your card, or the code won&apos;t work? Ask the person who gave it to you for a new one.</p>
      </div>
    </CenteredCard>
  );
}
