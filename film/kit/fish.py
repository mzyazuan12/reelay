#!/usr/bin/env python3
"""Record lines with Fish Audio S3 Pro through OpenRouter (free model, counted per day).
python fish.py takes.json out_dir      takes.json: [["file id", "voice id", "[delivery] text"], ...]
Existing files are kept, so a run that hits the daily limit carries on next time. The key is read from OPENROUTER_KEY_FILE."""
import sys, os, json, time, urllib.request, urllib.error, pathlib
MODEL = 'fish-audio/s3-pro:free'; key = pathlib.Path(os.path.expanduser(os.environ['OPENROUTER_KEY_FILE'])).read_text().strip(); out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
for name, voice, text in json.load(open(sys.argv[1])):
    f = out / f'{name}.mp3'
    if f.exists() and f.stat().st_size > 2000: continue
    for go in range(3):
        try:
            r = urllib.request.Request('https://openrouter.ai/api/v1/audio/speech', json.dumps(dict(model=MODEL, voice=voice, input=text, response_format='mp3')).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key}); d = urllib.request.urlopen(r, timeout=90).read(); f.write_bytes(d); print(name, len(d), flush=True); break
        except urllib.error.HTTPError as e:
            m = e.read().decode(errors='replace')[:200].replace(key, '***')
            if e.code == 429 and 'day' in m.lower(): sys.exit(f'daily limit reached at {name}: {m}')
            print(name, e.code, m, flush=True)
            if e.code in (400, 401, 402, 403, 404): break
            time.sleep(6 * (go + 1))
        except Exception as e: print(name, type(e).__name__, flush=True); time.sleep(5)
    time.sleep(1.2)
