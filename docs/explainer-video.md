# Explainer video

The home page has a tour of Talentz of about a minute and a half: real pages of
the demo with camera moves, short bold phrases and animated charts, a
synthetic spoken guide, music that follows the scenes, closed captions and a
transcript. It is made by a script, so it can be made again whenever the app or
the words change.

## What it covers

Four quick looks at results, a title card, starting from a template, inviting
people (email, access codes, Slack or Teams), the survey, results, the action
plan, 360 feedback, talent reviews, fairness checks, succession, the impact
page, the manager view, and an end card.

The pages, words and figures on screen are the demo's own. The script only
animates how they arrive: scores count up, bars and lines draw in, and on the
9-box grid names start in the box the page says they were in last time.

## Files

| File | What it is |
| --- | --- |
| `src/content/explainer.ts` | The words the guide says, scene by scene. Also the transcript on the home page and the caption text. |
| `scripts/explainer/scenes.ts` | What each scene shows: pages, camera moves, what animates and when, and the mood of the music. |
| `scripts/explainer/stage.ts` | How a moment of a scene is drawn, in the browser. |
| `scripts/explainer/record.ts` | Puts it together: times scenes to the voice, draws every frame, encodes, writes captions and poster. |
| `scripts/explainer/voice.py` | Makes the voice with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (model Apache 2.0, library MIT). Runs offline on the CPU. |
| `scripts/explainer/music.py` | Makes the background music from code: a calm original track that changes with the scenes, the same every time. It is part of Talentz (MIT), so there is no music licence or credit to track. |
| `src/lib/explainer/captions.ts` | Turns the narration and its timing into WebVTT captions. |
| `public/explainer/` | The video (MP4), captions (WebVTT) and poster image the home page uses. |
| `src/components/home/tour-lightbox.tsx` | The pop-up player and transcript, opened by "Play the tour" on the home page. |

## Accessibility (Section 508)

- Closed captions: a WebVTT track, on by default and switchable in the player,
  timed to the voice. Each caption is at most two lines of 42 characters.
- The captions are made from the same text the voice reads, and a unit test
  checks they match the script word for word.
- A full transcript sits under the video in the pop-up, in a "Read the transcript" panel.
- Motion is gentle: slow eased camera moves, soft fades and no flashing.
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
  `scripts/explainer/scenes.ts`. Times are seconds from the start of the scene.
  Scenes end on a beat of the music, soon after their voice.
- **Try a few scenes quickly:** `EXPLAINER_ONLY=results,talent npm run video`
  writes a short video to `.cache/explainer/try/` and leaves the real one alone.
- **Change the voice:** `VOICE` in `scripts/explainer/voice.py` (for example
  `af_bella`, `bf_emma`, `am_michael`).
- Keep narration plain-language and original; never reuse wording from other
  products' videos.
