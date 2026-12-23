# Explainer video

The home page has a tour of Talentz of under three minutes: a screen
recording of the demo with a synthetic spoken guide, quiet background music,
closed captions and a transcript. It is made by a script, so it can be made again whenever the app
or the words change.

## What it covers

Title card, starting the demo, the home page, creating an assessment from a
template, adding people, access codes and Slack or Teams reminders, what people
see in the survey, results (scores against targets, gaps, comment themes, the
5-answer floor), the action plan, running it again to show change, 360
feedback, talent reviews, fairness checks, succession, the impact page, the
manager view, and an end card.

## Files

| File | What it is |
| --- | --- |
| `src/content/explainer.ts` | The words the guide says, scene by scene. Also the transcript on the home page and the caption text. |
| `scripts/explainer/record.ts` | What happens on screen in each scene, and the recording and encoding. |
| `scripts/explainer/voice.py` | Makes the voice with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (model Apache 2.0, library MIT). Runs offline on the CPU. |
| `scripts/explainer/music.py` | Makes the background music from code: a calm original track, the same every time. It is part of Talentz (MIT), so there is no music licence or credit to track. |
| `src/lib/explainer/captions.ts` | Turns the narration and its timing into WebVTT captions. |
| `public/explainer/` | The video (MP4), captions (WebVTT) and poster image the home page uses. |
| `src/components/home/tour-lightbox.tsx` | The pop-up player and transcript, opened by "Play the tour" on the home page. |

## Accessibility (Section 508)

- Closed captions: a WebVTT track, on by default and switchable in the player,
  timed to the voice. Each caption is at most two lines of 42 characters.
- The captions are made from the same text the voice reads, and a unit test
  checks they match the script word for word.
- A full transcript sits under the video in the pop-up, in a "Read the transcript" panel.
- The browser's own player controls (keyboard-accessible). The video never
  plays by itself.
- Soft background music sits about 20 dB under the voice and dips further
  while the guide speaks (WCAG 1.4.7, low background audio), so it never gets
  in the way of the words.

## Make it again

The quickest way: **Actions > Re-record explainer video > Run workflow** on
GitHub. It records against a fresh demo build and opens a pull request with the
new files. Watch the video in the pull request before merging.

To make it on your own machine you need Node 22, Python 3, ffmpeg and a demo
build:

```sh
docker compose up -d db
cp .env.example .env          # then set DEMO_MODE=on and BETTER_AUTH_SECRET
npm run db:migrate && npm run build
npm run start &               # leave it running
pip install -r scripts/explainer/requirements.txt
npm run video
```

The first run downloads the voice model (about 340 MB) into `.cache/explainer/`.
Settings, all optional: `EXPLAINER_URL` (default `http://localhost:3000`),
`PYTHON` (default `python3`), `PLAYWRIGHT_CHROMIUM_PATH`.

## Changing it

- **Change the words:** edit `src/content/explainer.ts` and record again. Scenes
  last as long as their narration, so longer sentences mean a longer scene.
- **Change what happens on screen:** edit the scene with the same id in
  `scripts/explainer/record.ts`. If a scene's steps take longer than its voice,
  the script warns; shorten the steps or add words.
- **Change the voice:** `VOICE` in `scripts/explainer/voice.py` (for example
  `af_bella`, `bf_emma`, `am_michael`).
- Keep narration plain-language and original; never reuse wording from other
  products' videos.
