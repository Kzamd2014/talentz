"""Make the explainer's background music: a calm, original ambient track.

Run by `npm run video` (scripts/explainer/record.ts); not part of the app.
The music is generated here from code, so it is Talentz's own (MIT) and needs
no download or third-party licence. Same input, same track every time.

It follows the picture: each section has a mood, and starts on a beat with its
own first chord, so the music turns when the tour does.

Usage: python3 music.py <seconds> <sections.json text> <out.wav>
Sections are [{"start": seconds, "mood": "open"}, ...]; moods are in MOODS.
"""

import json
import sys

import numpy as np
import soundfile as sf

RATE = 48000
BEAT = 60 / 84  # 84 beats a minute; record.ts starts scenes on this beat
BAR = BEAT * 4

# Chords as MIDI note numbers, all in or near C major so sections join smoothly.
C, AM, F, G = [48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 52, 59]
EM, DM = [40, 47, 55, 59], [38, 50, 53, 60]

# How full each section sounds. notes: chance of a bell note on each half beat.
MOODS = {
    "open": {"chords": [AM, F, C, G], "beat": 0, "brush": 0, "bass": 0.1, "notes": 0.5, "octave": 12},
    "steps": {"chords": [C, G, AM, F], "beat": 0.35, "brush": 0.02, "bass": 0.2, "notes": 0.45, "octave": 12},
    "bright": {"chords": [F, G, C, AM], "beat": 0.45, "brush": 0.035, "bass": 0.24, "notes": 0.65, "octave": 24},
    "warm": {"chords": [AM, EM, F, C], "beat": 0.3, "brush": 0.02, "bass": 0.2, "notes": 0.4, "octave": 12},
    "lift": {"chords": [DM, F, G, C], "beat": 0.5, "brush": 0.04, "bass": 0.26, "notes": 0.75, "octave": 24},
    "close": {"chords": [C, F, C, C], "beat": 0, "brush": 0, "bass": 0.2, "notes": 0.35, "octave": 24},
}


def hz(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def envelope(n: int, attack: float, release: float) -> np.ndarray:
    t = np.arange(n) / RATE
    env = np.minimum(1, t / attack) * np.minimum(1, (n / RATE - t) / release)
    return np.clip(env, 0, 1)


def pad(chord: list[int], seconds: float) -> np.ndarray:
    """Soft sustained chord: slightly detuned sines, slow swell."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    out = np.zeros(n)
    for note in chord:
        for detune in (-0.06, 0.06):
            f = hz(note + detune)
            out += np.sin(2 * np.pi * f * t) + 0.18 * np.sin(4 * np.pi * f * t)
    return out / (len(chord) * 2) * envelope(n, 1.2, 1.4)


def pluck(note: int, seconds: float) -> np.ndarray:
    """A soft bell-like note that fades out."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    f = hz(note)
    tone = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 6)
    return tone * np.exp(-t * 2.2) * np.minimum(1, t / 0.01)


def thump(level: float) -> np.ndarray:
    """A soft low beat, more felt than heard."""
    n = int(0.28 * RATE)
    t = np.arange(n) / RATE
    return level * np.sin(2 * np.pi * (52 * t + 1.6 * (1 - np.exp(-t * 30)))) * np.exp(-t * 14) * np.minimum(1, t / 0.004)


def brush(rng: np.random.Generator, level: float) -> np.ndarray:
    """A light brushed tick."""
    n = int(0.09 * RATE)
    noise = np.diff(rng.standard_normal(n + 1))
    t = np.arange(n) / RATE
    return level * noise * np.exp(-t * 60) * np.minimum(1, t / 0.003)


def swell(rng: np.random.Generator, seconds: float) -> np.ndarray:
    """A breath of air that rises into a new section."""
    n = int(seconds * RATE)
    noise = np.convolve(rng.standard_normal(n), np.ones(24) / 24, mode="same")
    t = np.linspace(0, 1, n)
    return noise * t**2.5 * np.minimum(1, (1 - t) / 0.06)


def make(seconds: float, sections: list[dict]) -> np.ndarray:
    n = int(seconds * RATE)
    # Room for the last notes' tails past the end.
    tail = int(RATE * (BAR + 4))
    left = np.zeros(n + tail)
    right = np.zeros(n + tail)
    rng = np.random.default_rng(7)

    def add(at: float, sound: np.ndarray, pan: float = 0.5) -> None:
        s = max(0, int(at * RATE))
        if s >= n:
            return
        sound = sound[: len(left) - s]
        left[s : s + len(sound)] += sound * (1 - pan) * 2
        right[s : s + len(sound)] += sound * pan * 2

    previous = None
    for i, section in enumerate(sections):
        start = section["start"]
        end = sections[i + 1]["start"] if i + 1 < len(sections) else seconds
        mood = MOODS[section["mood"]]
        chords = mood["chords"]
        if i and section["mood"] != previous:
            add(start - BEAT * 2, 0.5 * swell(rng, BEAT * 2), 0.5)
        previous = section["mood"]
        # Each section starts on its own first chord, so the harmony turns with the picture.
        add(start, 0.2 * pluck(chords[0][0] + 24, 3), 0.4)
        beats = round((end - start) / BEAT)
        for b in range(0, max(1, beats), 4):
            chord = chords[(b // 4) % len(chords)]
            at = start + b * BEAT
            held = min(BAR, end - at) + 0.9
            add(at, 0.5 * pad(chord, held))
            add(at, mood["bass"] * pluck(chord[0] - 12, 2))
        for half in range(beats * 2):
            at = start + half * BEAT / 2
            chord = chords[(half // 8) % len(chords)]
            if half % 4 == 0 and mood["beat"]:
                add(at, thump(mood["beat"]))
            if half % 2 == 1 and mood["brush"]:
                add(at, brush(rng, mood["brush"]), 0.6)
            if rng.random() < mood["notes"]:
                note = chord[(half * 3) % len(chord)] + mood["octave"]
                add(at, 0.2 * pluck(note, 2.2), 0.5 + 0.3 * np.sin(half))

    stereo = np.stack([left[:n], right[:n]], axis=1)
    # Fade in and out.
    fade = np.minimum(1, np.minimum(np.arange(n) / RATE, (n - np.arange(n)) / (RATE * 2.5)))
    stereo *= fade[:, None]
    return 0.8 * stereo / np.max(np.abs(stereo))


def main() -> None:
    seconds, sections, out = float(sys.argv[1]), json.loads(sys.argv[2]), sys.argv[3]
    sf.write(out, make(seconds, sections), RATE)


if __name__ == "__main__":
    main()
