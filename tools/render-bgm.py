"""Render an instrumental Christmas medley (public-domain melodies) to WAV.

Jingle Bells (chorus) -> We Wish You a Merry Christmas -> Deck the Halls -> Jingle Bells (chorus)
Instruments: music box / celesta lead, soft string pad, plucked bass, sleigh bells, light reverb.
"""
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
from scipy.io import wavfile

SR = 44100
BPM = 126
BEAT = 60.0 / BPM
rng = np.random.default_rng(7)

NOTE = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}


def hz(name):
    n, o = name[:-1], int(name[-1])
    midi = 12 * (o + 1) + NOTE[n]
    return 440.0 * 2 ** ((midi - 69) / 12)


CHORDS = {
    'G': ['G2', 'G3', 'B3', 'D4'], 'C': ['C3', 'G3', 'C4', 'E4'], 'D': ['D3', 'F#3', 'A3', 'D4'],
    'D7': ['D3', 'F#3', 'C4', 'A3'], 'A7': ['A2', 'G3', 'C#4', 'E4'], 'B7': ['B2', 'F#3', 'A3', 'D#4'],
    'Em': ['E3', 'G3', 'B3', 'E4'], 'Am': ['A2', 'E3', 'A3', 'C4'],
}

# ---------- songs: melody = list of (note|None, beats); chords = list of (chord, beats) ----------
JB_MEL = [
    ('B4', 1), ('B4', 1), ('B4', 2), ('B4', 1), ('B4', 1), ('B4', 2),
    ('B4', 1), ('D5', 1), ('G4', 1.5), ('A4', .5), ('B4', 4),
    ('C5', 1), ('C5', 1), ('C5', 1.5), ('C5', .5), ('C5', 1), ('B4', 1), ('B4', 1), ('B4', .5), ('B4', .5),
    ('B4', 1), ('A4', 1), ('A4', 1), ('B4', 1), ('A4', 2), ('D5', 2),
    ('B4', 1), ('B4', 1), ('B4', 2), ('B4', 1), ('B4', 1), ('B4', 2),
    ('B4', 1), ('D5', 1), ('G4', 1.5), ('A4', .5), ('B4', 4),
    ('C5', 1), ('C5', 1), ('C5', 1.5), ('C5', .5), ('C5', 1), ('B4', 1), ('B4', 1), ('B4', .5), ('B4', .5),
    ('D5', 1), ('D5', 1), ('C5', 1), ('A4', 1), ('G4', 4),
]
JB_CH = [('G', 4), ('G', 4), ('G', 4), ('G', 4), ('C', 4), ('G', 4), ('D', 4), ('D7', 4),
         ('G', 4), ('G', 4), ('G', 4), ('G', 4), ('C', 4), ('G', 4), ('D7', 4), ('G', 4)]

WW_MEL = [  # 3/4, starts with a one-beat pickup
    ('D4', 1),
    ('G4', 1), ('G4', .5), ('A4', .5), ('G4', .5), ('F#4', .5),
    ('E4', 1), ('E4', 1), ('E4', 1),
    ('A4', 1), ('A4', .5), ('B4', .5), ('A4', .5), ('G4', .5),
    ('F#4', 1), ('D4', 1), ('D4', 1),
    ('B4', 1), ('B4', .5), ('C5', .5), ('B4', .5), ('A4', .5),
    ('G4', 1), ('E4', 1), ('D4', .5), ('D4', .5),
    ('E4', 1), ('A4', 1), ('F#4', 1),
    ('G4', 2), (None, 1),
]
WW_CH = [('D7', 1), ('G', 3), ('C', 3), ('A7', 3), ('D', 3), ('B7', 3), ('Em', 3), ('C', 1), ('D', 2), ('G', 3)]

DH_PHRASE = [('D5', 1.5), ('C5', .5), ('B4', 1), ('A4', 1), ('G4', 1), ('A4', 1), ('B4', 1), ('G4', 1),
             ('A4', .5), ('B4', .5), ('C5', .5), ('A4', .5), ('B4', 1.5), ('A4', .5), ('G4', 1), ('F#4', 1), ('G4', 2)]
DH_MEL = DH_PHRASE + DH_PHRASE + [
    ('A4', 1.5), ('B4', .5), ('C5', 1), ('A4', 1), ('B4', 1.5), ('C5', .5), ('D5', 1), ('A4', 1),
    ('B4', .5), ('C#5', .5), ('D5', 1), ('E5', .5), ('F#5', .5), ('G5', 1), ('F#5', 1), ('E5', 1), ('D5', 2),
    ('D5', 1.5), ('C5', .5), ('B4', 1), ('A4', 1), ('G4', 1), ('A4', 1), ('B4', 1), ('G4', 1),
    ('E4', .5), ('E4', .5), ('E4', .5), ('E4', .5), ('D4', 1.5), ('C4', .5), ('B3', 1), ('A3', 1), ('G3', 2),
]
DH_PH_CH = [('G', 4), ('G', 2), ('D7', 2), ('C', 2), ('G', 2), ('D7', 2), ('G', 2)]
DH_CH = DH_PH_CH + DH_PH_CH + [('D', 4), ('G', 2), ('D', 2), ('D', 2), ('A7', 2), ('A7', 2), ('D', 2),
                               ('G', 4), ('G', 2), ('Em', 2), ('C', 2), ('G', 2), ('D7', 2), ('G', 2)]

INTRO_MEL = [(None, 8)]
INTRO_CH = [('G', 4), ('D7', 4)]

SECTIONS = [
    (INTRO_MEL, INTRO_CH, 4, 0.0),
    (JB_MEL, JB_CH, 4, 0.0),
    (WW_MEL, WW_CH, 3, 0.0),
    (DH_MEL, DH_CH, 4, 0.0),
    (JB_MEL, JB_CH, 4, 0.0),
]


def total_beats(seq):
    return sum(b for _, b in seq)


for mel, ch, _, _ in SECTIONS:
    assert abs(total_beats(mel) - total_beats(ch)) < 1e-6, (total_beats(mel), total_beats(ch))

TAIL = 2.5  # seconds of ring-out at the end
song_beats = sum(total_beats(m) for m, _, _, _ in SECTIONS)
N = int((song_beats * BEAT + TAIL) * SR)
lead = np.zeros(N)
pad = np.zeros((N, 2))
bass = np.zeros(N)
bells = np.zeros((N, 2))


def env_adsr(n, a, d, s, r, total):
    t = np.arange(n) / SR
    e = np.ones(n) * s
    ai = int(a * SR)
    e[:ai] = np.linspace(0, 1, ai, endpoint=False) if ai else e[:ai]
    di = int(d * SR)
    if di:
        e[ai:ai + di] = np.linspace(1, s, len(e[ai:ai + di]))
    held = int(total * SR)
    if held < n:
        rel = np.linspace(e[held] if held < n else s, 0, n - held)
        e[held:] = rel
    return e


def music_box(f, dur):
    n = int((dur + 1.6) * SR)
    t = np.arange(n) / SR
    tone = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 6)
            + 0.18 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t * 9)
            + 0.08 * np.sin(2 * np.pi * 4.2 * f * t) * np.exp(-t * 14))
    e = np.exp(-t * 2.4) * np.minimum(1, t / 0.004)
    # gentle damping after the written length so fast notes don't smear
    e *= np.where(t < dur + 0.25, 1, np.exp(-(t - dur - 0.25) * 5))
    return tone * e


def flute(f, dur):
    n = int((dur + 0.3) * SR)
    t = np.arange(n) / SR
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.3)
    ph = 2 * np.pi * f * np.cumsum(vib) / SR
    tone = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    breath = sosfilt(butter(2, [f * 0.9, f * 3], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n)) * 0.04
    e = env_adsr(n, 0.04, 0.1, 0.8, 0.2, dur * 0.95)
    return (tone + breath) * e


def strings(freqs, dur):
    n = int((dur + 0.8) * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for i, f in enumerate(freqs):
        for det, pan in ((-0.0035, 0.25), (0.0035, 0.75)):
            ff = f * (1 + det)
            ph = 2 * np.pi * ff * t + rng.uniform(0, 6.28)
            s = sum(np.sin(k * ph) / k ** 1.3 for k in range(1, 7))
            out[:, 0] += s * (1 - pan)
            out[:, 1] += s * pan
    e = env_adsr(n, 0.35, 0.3, 0.85, 0.6, dur)
    out *= e[:, None] / len(freqs)
    return out


def pluck_bass(f, dur):
    n = int((dur + 0.4) * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * f * t) + 0.45 * np.sin(4 * np.pi * f * t) * np.exp(-t * 8) + 0.15 * np.sin(6 * np.pi * f * t) * np.exp(-t * 12)
    e = np.exp(-t * 3.2) * np.minimum(1, t / 0.006)
    e *= np.where(t < dur, 1, np.exp(-(t - dur) * 12))
    return tone * e


_bell_sos = butter(4, 6500, 'highpass', fs=SR, output='sos')


def sleigh(accent):
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    noise = sosfilt(_bell_sos, rng.standard_normal(n))
    jingle = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f in (7100, 8600, 9900, 11800)) * 0.12
    e = np.exp(-t * (22 if accent else 34)) * np.minimum(1, t / 0.002)
    return (noise * 0.5 + jingle) * e * (1.0 if accent else 0.55)


def add(buf, start, sig):
    i = int(start * SR)
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i]


t0 = 0.0
for sec_idx, (mel, chords, meter, _) in enumerate(SECTIONS):
    beats = total_beats(mel)
    # melody: music box, doubled by a soft flute an octave lower on the Deck the Halls + last Jingle Bells
    pos = t0
    for note, b in mel:
        d = b * BEAT
        if note:
            f = hz(note)
            add(lead, pos, music_box(f, d) * 0.55)
            if sec_idx in (3, 4):
                add(lead, pos, flute(f / 2 if f > 600 else f, d) * 0.11)
        pos += d
    # chords: pad + bass on strong beats
    pos = t0
    beat_in_sec = 0.0
    for name, b in chords:
        d = b * BEAT
        voicing = [hz(x) for x in CHORDS[name]]
        add(pad, pos, strings(voicing[1:], d) * 0.22)
        root = voicing[0]
        k = 0.0
        while k < b - 1e-6:
            strong = ((beat_in_sec + k) % meter) == 0
            step = 2 if meter == 4 else 1
            f = root if (strong or meter == 3) else root * 1.5
            if meter == 3 and not strong:
                f = root * (1.5 if int(beat_in_sec + k) % 3 == 1 else 2)
            add(bass, pos + k * BEAT, pluck_bass(f, min(step, b - k) * BEAT * 0.9) * (0.5 if strong else (0.34 if meter == 4 else 0.22)))
            k += step if meter == 4 else 1
        beat_in_sec += b
        pos += d
    # sleigh bells on eighths (quarter pulse in 3/4), accent on 2 & 4
    nsub = int(round(beats * 2))
    for s in range(nsub):
        beat = s / 2
        if meter == 3 and s % 2:
            continue
        accent = (meter == 4 and int(beat) % 2 == 1 and s % 2 == 0) or (meter == 3 and int(beat) % 3 == 0)
        sig = sleigh(accent)
        pan = 0.62 + 0.08 * rng.standard_normal()
        bells[int((t0 + beat * BEAT) * SR):int((t0 + beat * BEAT) * SR) + len(sig), 0] += sig[: max(0, N - int((t0 + beat * BEAT) * SR))] * (1 - pan)
        bells[int((t0 + beat * BEAT) * SR):int((t0 + beat * BEAT) * SR) + len(sig), 1] += sig[: max(0, N - int((t0 + beat * BEAT) * SR))] * pan
    t0 += beats * BEAT

# final chord ring (G) on the last downbeat already covered; add a celesta sparkle
for i, nm in enumerate(['G5', 'B5', 'D6', 'G6']):
    add(lead, t0 - 4 * BEAT + i * 0.09, music_box(hz(nm), 1.5) * 0.18)

mix = np.zeros((N, 2))
mix[:, 0] += lead * 0.95 + bass * 0.8
mix[:, 1] += lead * 0.85 + bass * 0.8
mix += pad + bells * 0.11

# reverb: decaying stereo noise impulse
ir_len = int(1.6 * SR)
ti = np.arange(ir_len) / SR
irL = rng.standard_normal(ir_len) * np.exp(-ti * 3.6)
irR = rng.standard_normal(ir_len) * np.exp(-ti * 3.6)
lp = butter(2, 5200, 'lowpass', fs=SR, output='sos')
irL, irR = sosfilt(lp, irL), sosfilt(lp, irR)
irL /= np.sqrt((irL ** 2).sum()); irR /= np.sqrt((irR ** 2).sum())
wetL = fftconvolve(mix[:, 0], irL)[:N]
wetR = fftconvolve(mix[:, 1], irR)[:N]
out = np.stack([mix[:, 0] * 0.82 + wetL * 0.32, mix[:, 1] * 0.82 + wetR * 0.32], axis=1)

# gentle fade-in (first 40 ms) and fade-out of the tail
fi = int(0.04 * SR)
out[:fi] *= np.linspace(0, 1, fi)[:, None]
fo = int(TAIL * SR)
out[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5

# soft limiter + normalise to -1 dBFS
out = np.tanh(out / np.max(np.abs(out)) * 1.4)
out *= 0.89 / np.max(np.abs(out))
wavfile.write('/home/claude/bgm-build/medley.wav', SR, (out * 32767).astype(np.int16))
print('duration %.1fs' % (N / SR))
