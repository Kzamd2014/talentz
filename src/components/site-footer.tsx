import { HelpLink } from "@/components/help/help-link";

/**
 * Shown at the foot of every page except printouts. Says who is responsible
 * for the data collected with Talentz: the organization that uses it, not the
 * project. An organization's own privacy contact and policy link appear in the
 * privacy notice on the survey and plan pages.
 */
export const FOOTER_RESPONSIBILITY =
  "Each organization that uses Talentz decides what to collect and is responsible for the personal data it holds, for following privacy law (including consent, the legal basis for collecting data, and how long it is kept) and for how it uses the results. Questions about your data should go to that organization.";

export function SiteFooter() {
  return (
    <footer lang="en" dir="ltr" className="border-t bg-background print:hidden">
      <div className="mx-auto w-full max-w-6xl space-y-2 px-6 py-6 text-xs leading-relaxed text-muted-foreground">
        <p className="text-sm empty:hidden">
          <HelpLink publicOnly icon className="py-2.5" />
        </p>
        <p className="max-w-3xl">{FOOTER_RESPONSIBILITY}</p>
        <p className="max-w-3xl">
          Talentz is free, open-source software under the{" "}
          <a
            href="https://github.com/Kzamd2014/talentz/blob/main/LICENSE"
            className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          >
            MIT license
          </a>
          , provided as is, without warranty of any kind.
        </p>
      </div>
    </footer>
  );
}
