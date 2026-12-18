"""Make the explainer's background music: a calm, original ambient track.

Run by `npm run video` (scripts/explainer/record.ts); not part of the app.
The music is generated here from code, so it is Talentz's own (MIT) and needs
no download or third-party licence. Same input, same track every time.

Usage: python3 music.py <seconds> <out.wav>
"""

import sys

import numpy as np
import soundfile as sf

RATE = 48000
BEAT = 60 / 72  # 72 beats a minute
BAR = BEAT * 4

# A gentle progression in C major: Cmaj7, Am7, Fmaj7, G6 (MIDI note numbers).
CHORDS = [
    [48, 55, 59, 64],
    [45, 52, 55, 60],
    [41, 48, 52, 57],
    [43, 50, 52, 59],
]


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


def make(seconds: float) -> np.ndarray:
    n = int(seconds * RATE)
    # Room for the last bar's pad (one bar plus its tail) past the end.
    tail = int(RATE * (BAR + 4))
    left = np.zeros(n + tail)
    right = np.zeros(n + tail)
    rng = np.random.default_rng(7)
    bar = 0
    while bar * BAR < seconds:
        chord = CHORDS[bar % len(CHORDS)]
        start = int(bar * BAR * RATE)
        p = pad(chord, BAR + 1.0)
        left[start : start + len(p)] += 0.55 * p
        right[start : start + len(p)] += 0.55 * p
        # A light arpeggio an octave up, on some beats only.
        for beat in range(8):
            if rng.random() < 0.45:
                continue
            note = chord[(beat * 3) % len(chord)] + 12
            s = start + int(beat * BEAT / 2 * RATE)
            tone = 0.22 * pluck(note, 2.5)
            pan = 0.5 + 0.3 * np.sin(beat)
            left[s : s + len(tone)] += tone * (1 - pan)
            right[s : s + len(tone)] += tone * pan
        bar += 1
    stereo = np.stack([left[:n], right[:n]], axis=1)
    # Fade in and out.
    fade = np.minimum(1, np.minimum(np.arange(n) / (RATE * 2), (n - np.arange(n)) / (RATE * 3)))
    stereo *= fade[:, None]
    return 0.8 * stereo / np.max(np.abs(stereo))


def main() -> None:
    seconds, out = float(sys.argv[1]), sys.argv[2]
    sf.write(out, make(seconds), RATE)


if __name__ == "__main__":
    main()
