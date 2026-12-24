# The setup video

Every frame is drawn by code. You need Node, ffmpeg and Google Chrome.

```bash
node film/kit/render.mjs film --out picture.mp4 --samples 40 --preset slow --crf 16
ffmpeg -i picture.mp4 -i film/soundtrack.m4a -c copy docs/setup.mp4
```

`node film/kit/render.mjs film --serve` opens it in a browser, where you can scrub through it. `time.js` holds the time of every moment, for both the picture and the sound.

`sound.py` builds the soundtrack from the recordings listed in [CREDITS.md](CREDITS.md), which aren't included here.
