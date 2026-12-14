import { EXPLAINER_FILES, EXPLAINER_SCENES } from "@/content/explainer";

/**
 * The home page's tour video: spoken narration, closed captions (on by
 * default, can be turned off) and the full transcript below it. Never plays
 * by itself. Made by `npm run video` (docs/explainer-video.md).
 */
export function ExplainerVideo() {
  return (
    <section id="tour" aria-labelledby="tour-heading" className="scroll-mt-6 border-t">
      <div className="mx-auto w-full max-w-4xl px-6 py-12">
        <h2 id="tour-heading" className="font-serif text-2xl font-semibold">
          Take the tour
        </h2>
        <p className="mt-1 text-muted-foreground">
          About a minute and a half, with a spoken guide and captions.
        </p>
        <video
          controls
          preload="metadata"
          playsInline
          poster={EXPLAINER_FILES.poster}
          aria-labelledby="tour-heading"
          aria-describedby="tour-transcript-intro"
          className="mt-6 aspect-video w-full rounded-xl border bg-card shadow-[0_12px_30px_-12px_rgb(23_48_45/0.3)]"
          data-testid="explainer-video"
        >
          <source src={EXPLAINER_FILES.video} type="video/mp4" />
          <track kind="captions" src={EXPLAINER_FILES.captions} srcLang="en" label="English" default />
          Your browser can&apos;t play this video. The transcript below has everything it says.
        </video>
        <details className="mt-4 rounded-lg border bg-card px-5 py-3 text-sm">
          <summary className="cursor-pointer rounded-sm font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
            Read the transcript
          </summary>
          <p id="tour-transcript-intro" className="mt-3 text-muted-foreground">
            A screen recording of the Talentz demo with a spoken guide and soft background music. What is on screen and what the guide says, scene by scene:
          </p>
          <ol className="mt-3 space-y-3" data-testid="explainer-transcript">
            {EXPLAINER_SCENES.map((scene) => (
              <li key={scene.id}>
                <p className="font-semibold">{scene.title}</p>
                <p className="leading-relaxed">
                  <span className="text-muted-foreground">On screen: </span>
                  {scene.onScreen}
                </p>
                <p className="leading-relaxed">
                  <span className="text-muted-foreground">Guide: </span>
                  {scene.narration}
                </p>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </section>
  );
}
