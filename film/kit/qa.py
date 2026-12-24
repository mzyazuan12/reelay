#!/usr/bin/env python3
"""Measure a finished film against the reference edit. python qa.py film.mp4 [cues.json] [--sheet out.jpg --step 0.2]
cues.json is what mix.py's sound.py writes: [[time, name, level], ...]; names in CAPITALS are main hits."""
import sys, json, subprocess, re, numpy as np
A = sys.argv[1:]; f = A[0]; cues = json.load(open(A[1])) if len(A) > 1 and A[1].endswith('.json') else []
REF = dict(strong=.83, still=.06, mean=6.4, bright=29, gap=1.61, lufs=-14.1, lra=2.2, hold=2.0)
p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,nb_frames,duration,pix_fmt', '-of', 'json', f], capture_output=True, text=True).stdout)['streams']; v = next(s for s in p if s['codec_type'] == 'video'); fps = eval(v['r_frame_rate'])
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', 'scale=160:90,format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout; g = np.frombuffer(raw, np.uint8).reshape(-1, 90, 160).astype(float); d = np.r_[0, np.abs(np.diff(g, axis=0)).mean((1, 2))]; n = len(d); dur = n / fps
tail = next((i for i in range(n) if d[n - 1 - i] > .15), n) / fps; body = d[:int(n - tail * fps)] if tail < dur else d
runs, r = [], 0
for i, x in enumerate(np.r_[d < .15, False]):
    if x: r += 1
    else:
        if r >= fps * .25 and i < n - 2: runs.append((round((i - r) / fps, 2), round(r / fps, 2)))
        r = 0
pk = [i for i in range(3, n - 3) if d[i] == d[max(0, i - int(fps * .3)):i + int(fps * .3)].max() and d[i] > 6]
print(f"{v['width']}x{v['height']} {fps:g} fps {dur:.2f} s {n} frames {v['pix_fmt']}")
row = lambda k, a, b, w='': print(f'  {k:34s} {a!s:>8}   reference {b!s:>6}  {w}')
row('frames in strong motion', f'{(d > 1).mean():.0%}', '83%'); row('frames nearly still', f'{(d < .05).mean():.0%}', '6%'); row('mean change a frame', round(float(d.mean()), 1), REF['mean']); row('median gap between motion peaks', f'{np.median(np.diff(pk)) / fps:.2f}s', '1.0s', '(peaks > 6)'); row('mean brightness of 255', round(float(np.median(g.mean((1, 2))))), REF['bright']); row('still hold at the end', f'{tail:.2f}s', '1.98s')
print('  quiet stretches (start, seconds):', runs or 'none', '| mean change by second:', [round(float(d[int(s * fps):int((s + 1) * fps)].mean()), 1) for s in range(int(dur))])
if any(s['codec_type'] == 'audio' for s in p):
    SR = 48000; a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32).astype(float); e = np.array([20 * np.log10(np.sqrt((a[i:i + 480] ** 2).mean()) + 1e-6) for i in range(0, len(a) - 480, 240)])
    s = subprocess.run(['ffmpeg', '-hide_banner', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; s = s[s.rfind('Summary'):]; q = lambda k: float(re.search(k + r':\s+(-?[\d.]+)', s).group(1)); row('loudness LUFS', q('I'), REF['lufs']); row('loudness range LU', q('LRA'), REF['lra']); row('true peak dBTP', q('Peak'), 'max -1')
    for t, name, _ in cues:
        if not re.match(r'[A-Z]{3}', name) or name.startswith('VOICE'): continue
        i = int(t * 200); k0 = max(1, i - 6); w = e[k0:i + 10]; j = k0 + int(np.argmax(np.diff(e[k0 - 1:i + 10]))); pre = e[max(0, i - 16):max(1, i - 3)].min(); print(f'  hit {t:6.2f}s {name:8s} attack {5 * (j - i):+4d} ms   quiet before {pre:5.0f} dB   rise {w.max() - pre:+4.0f} dB')
if '--sheet' in A:
    out = A[A.index('--sheet') + 1]; step = float(A[A.index('--step') + 1]) if '--step' in A else .2; a, b = (float(A[A.index('--from') + 1]) if '--from' in A else 0), (float(A[A.index('--to') + 1]) if '--to' in A else dur); c = 9; rows = int(np.ceil((b - a) / step / c))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-i', f, '-frames:v', '1', '-vf', f"fps={1 / step},scale=300:-2,drawtext=text='%{{pts\\:hms}}':fontsize=1:fontcolor=white@0,tile={c}x{rows}:padding=3", '-q:v', '3', out]); print('sheet', out)
