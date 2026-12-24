#!/usr/bin/env python3
"""Soundtrack for a film: real recordings placed by their attack, music that breathes, voice on top.
A film's sound.py makes a Mix, adds to it, and calls render(). Needs numpy, scipy, soundfile, ffmpeg."""
import json, re, subprocess, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly
SR = 48000; db = lambda x: 10 ** (x / 20)

def times(path):
    """T from the film's time.js, so picture and sound cannot drift apart."""
    out = subprocess.run(['node', '--input-type=module', '-e', f"import*as m from 'file://{path}';console.log(JSON.stringify({{T:m.T,B:m.B}}))"], capture_output=True, text=True, check=True).stdout
    d = json.loads(out); return d['T'], d['B']
def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
def band(x, lo=None, hi=None, order=2):
    if lo: x = sosfiltfilt(butter(order, lo, 'highpass', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfiltfilt(butter(order, hi, 'lowpass', fs=SR, output='sos'), x, axis=0)
    return x
def speed(x, r):
    """r > 1 plays faster and higher, like tape"""
    n = int(len(x) / r); i = np.arange(n) * r; return np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in range(2)], 1)
def room(seconds=.5, bright=6000, seed=1):
    n = int(SR * seconds); g = np.random.default_rng(seed).standard_normal((n, 2)) * np.exp(-6.9 * np.arange(n) / n)[:, None]; g[:int(.006 * SR)] = 0; g = band(g, 250, bright); return g / np.sqrt((g ** 2).sum(0))

class Mix:
    def __init__(self, seconds, library=None):
        self.n = int(seconds * SR); self.sec = seconds; z = lambda: np.zeros((self.n, 2)); self.fx, self.vo, self.mus, self.send, self.big = z(), z(), z(), z(), z(); self.cache = {}; self.gaps = []; self.hits = []; self.log = []; self.depth = -24; self.lib = library
    def sample(self, name):
        if name not in self.cache: self.cache[name] = load(f'{self.lib}/{name}')
        return self.cache[name]
    def _add(self, bus, x, t):
        i = int(round(t * SR)); a = max(0, -i); b = min(len(x), self.n - i)
        if b > a: bus[i + a:i + b] += x[a:b]
    def play(self, t, name, at, a, b, level=-14, pan=0, rate=1, lo=None, hi=None, wet=.12, fade=.02, attack=.0015, bus='fx', what=''):
        """at: where in the file the attack (or loudest point of a pass) is. It lands on film time t.
        a, b: the part of the file used. level: peak in dBFS. pan: -1..1."""
        x = self.sample(name)[int(max(0, a) * SR):int(b * SR)].copy(); x = speed(x, rate) if rate != 1 else x; x = band(x, lo, hi) if lo or hi else x
        n1, n2 = max(1, int(attack * SR)), max(1, int(fade * SR)); x[:n1] *= np.linspace(0, 1, n1)[:, None]; x[-n2:] *= (np.linspace(1, 0, n2) ** 1.5)[:, None]
        x *= db(level) / (np.abs(x).max() + 1e-9); m = x.mean(1); th = (pan + 1) * np.pi / 4; w = np.stack([m * np.cos(th), m * np.sin(th)], 1) * 1.414; x = w * .75 + x * .25 if pan else x
        t0 = t - (at - max(0, a)) / rate; self._add(getattr(self, bus), x, t0); self._add(self.send, x * wet, t0); self.log.append((round(t, 3), what or name.split('/')[-1], level))
    def boom(self, t, f0=95, f1=42, dur=.55, level=-7, click=True):
        """the weight under a main hit: a falling sine, because small speakers and phones need a body to hear"""
        n = int(dur * SR); k = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-k * 26); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-k * 5.5 / dur * .9); x = np.tanh(x * 2.2) / np.tanh(2.2); x[:48] *= np.linspace(0, 1, 48); x[-960:] *= np.linspace(1, 0, 960); self._add(self.big, np.stack([x, x], 1) * db(level), t)
    def hit(self, t, gap=.075, duck=5):
        """a main hit: the music and the room stop just before it, then give way to it"""
        self.gaps.append((t - gap, t, 1)); self.hits.append((t, duck))
    def gap(self, a, b, fx=True): self.gaps.append((a, b, fx))
    def voice(self, t, path, start, length, level=-17, pan=0):
        """level: RMS of the spoken part in dBFS. t is when the first sound is heard."""
        x = load(path)[int(max(0, start - .03) * SR):int((start + length + .12) * SR)]; x = band(x, 85); x = x + .5 * band(x, 2600, 6500, 1)
        e = np.sqrt(np.convolve((x ** 2).mean(1), np.ones(960) / 960, 'same')); g = np.minimum(1, (db(-22) / (e / (e.max() + 1e-9) * db(-12) + 1e-6)) ** .35); x = x * g[:, None]; r = x[np.abs(x).max(1) > .02 * np.abs(x).max()]; x *= db(level) / (np.sqrt((r ** 2).mean()) + 1e-9)
        x[:240] *= np.linspace(0, 1, 240)[:, None]; x[-1440:] *= np.linspace(1, 0, 1440)[:, None]; th = (pan + 1) * np.pi / 4; x = x * np.array([np.cos(th), np.sin(th)]) * 1.414; self._add(self.vo, x, t - .03); self._add(self.send, x * .035, t - .03); self.log.append((round(t, 3), 'VOICE ' + str(path).split('/')[-1], level))
    def music(self, path, drop, at, rate=1, a=0, b=None, level=-17, fade_in=.02, fade_out=.3, lo=None, hi=None):
        """puts the file's `drop` (seconds) on film time `at`, and plays film time a..b"""
        x = speed(load(path), rate); b = b or self.sec; s = drop / rate - (at - a); i = int(s * SR); x = x[max(0, i):i + int((b - a) * SR)].copy(); x = band(x, lo, hi) if lo or hi else x
        n1, n2 = int(fade_in * SR), int(fade_out * SR); x[:n1] *= np.linspace(0, 1, n1)[:, None]; x[-n2:] *= np.linspace(1, 0, n2)[:, None]; x *= db(level) / np.sqrt((x ** 2).mean()); self._add(self.mus, x, a + max(0, -i) / SR)
    def render(self, out, lufs=-14.2, peak=-1.2, duck=9.5, stems=None):
        t = np.arange(self.n) / SR; e = np.sqrt(np.convolve((self.vo ** 2).mean(1), np.ones(4800) / 4800, 'same')); on = np.clip(e / db(-34), 0, 1); k = sosfiltfilt(butter(1, 5, fs=SR, output='sos'), on).clip(0, 1); g = db(-duck * k); gm = np.ones(self.n)
        for a, b, _ in self.gaps: # near silence, not digital silence; 6 ms ramps so nothing clicks
            i, j, r = int(a * SR), int(b * SR), int(.006 * SR); gm[max(0, i):j] = np.minimum(gm[max(0, i):j], db(self.depth)); gm[max(0, i - r):max(0, i)] = np.minimum(gm[max(0, i - r):max(0, i)], np.linspace(1, db(self.depth), r)[-max(0, min(i, r)):] if i > 0 else [])
        for h, d in self.hits: gm *= db(-d * np.where(t >= h, np.exp(-(t - h) * 9), 0))
        wet = fftconvolve(self.send, room(.55), axes=0)[:self.n]; m = self.mus * (g * gm)[:, None]; fxg = np.ones(self.n)
        for a, b, f in self.gaps: i, j = int(a * SR), int(b * SR); fxg[max(0, i):j] = db(self.depth * .55) if f else 1
        fx = (self.fx + wet) * np.convolve(fxg, np.ones(192) / 192, 'same')[:, None]; x = m + fx + self.big + self.vo
        if stems: [sf.write(f'{stems}_{n}.wav', s, SR) for n, s in (('music', m), ('fx', fx), ('voice', self.vo), ('low', self.big))]
        for _ in range(4): # loudness first, then a look-ahead limiter; repeat until both are right
            x = x * db(lufs - loud(x)[0]); x = limit(x, peak)
        sf.write(out, x, SR, subtype='PCM_24'); I, L, P = loud(x); print(f'{out}: {I:.1f} LUFS, range {L:.1f} LU, true peak {P:.1f} dBTP'); return x
def limit(x, peak):
    up = np.abs(resample_poly(x, 4, 1, axis=0)).max(1); up = np.pad(up, (0, -len(up) % 4)).reshape(-1, 4).max(1)[:len(x)]; need = np.minimum(1, db(peak - .15) / (up + 1e-9)); w = int(.004 * SR)
    from scipy.ndimage import minimum_filter1d; m = minimum_filter1d(need, w * 2 + 1); a = np.exp(-1 / (.07 * SR)); g = np.empty_like(m); y = 1.
    for i, v in enumerate(m): y = v if v < y else v + (y - v) * a; g[i] = y
    return x * np.convolve(np.pad(g, w, 'edge'), np.ones(w) / w, 'same')[w:-w][:, None]
def loud(x):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-af', 'ebur128=peak=true', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode(); s = p[p.rfind('Summary'):]; f = lambda k: float(re.search(k + r':\s+(-?[\d.]+|-inf)', s).group(1)); return f('I'), f('LRA'), f('Peak')
