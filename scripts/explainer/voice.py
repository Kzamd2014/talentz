"""Make the explainer's synthetic voice, one WAV file per scene.

Run by `npm run video` (scripts/explainer/record.ts); not part of the app.
Uses Kokoro (Apache 2.0 voice model) through kokoro-onnx (MIT), which runs
offline on the CPU. Setup: docs/explainer-video.md.

Usage: python3 voice.py <lines.json> <model.onnx> <voices.bin> <out dir>
lines.json is a list of {"id": ..., "text": ...}. Writes <out dir>/<id>.wav
and prints {"<id>": seconds, ...} as JSON.
"""

import json
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

VOICE = "af_heart"
SPEED = 1.0


def main() -> None:
    lines_path, model, voices, out_dir = sys.argv[1:5]
    with open(lines_path, encoding="utf-8") as f:
        lines = json.load(f)
    kokoro = Kokoro(model, voices)
    lengths = {}
    for line in lines:
        samples, rate = kokoro.create(line["text"], voice=VOICE, speed=SPEED, lang="en-us")
        sf.write(f"{out_dir}/{line['id']}.wav", samples, rate)
        lengths[line["id"]] = len(samples) / rate
    print(json.dumps(lengths))


if __name__ == "__main__":
    main()
