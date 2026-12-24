// Turns a reel into things Claude can look at: contact sheets of frames, a transcript and the caption.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { log, paths } from './config.js';
import { has, run } from './run.js';

const MAX_BYTES = 200 * 1024 * 1024;
const FRAMES = 18;
const PER_SHEET = 3;

async function saveVideo(url, file) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(hostname)) throw new Error('unexpected video address');
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000), redirect: 'error' });
  if (!response.ok) throw new Error(`video download failed (HTTP ${response.status})`);
  let size = 0;
  await pipeline(
    Readable.fromWeb(response.body),
    async function* (source) {
      for await (const chunk of source) {
        if ((size += chunk.length) > MAX_BYTES) throw new Error('video is too large');
        yield chunk;
      }
    },
    fs.createWriteStream(file),
  );
}

async function saveWithYtDlp(url, folder, file) {
  const result = await run(
    'yt-dlp',
    ['--ignore-config', '--no-playlist', '--write-info-json', '--max-filesize', '200M', '-f', 'b[height<=1280][ext=mp4]/bv*[height<=1280]+ba/b', '--merge-output-format', 'mp4', '-o', path.join(folder, 'video.%(ext)s'), '--', url],
    { timeout: 180_000 },
  );
  if (result.code !== 0 || !fs.existsSync(file)) throw new Error(result.stderr.trim().split('\n').at(-1) || 'yt-dlp could not get the video');
  const info = JSON.parse(fs.readFileSync(path.join(folder, 'video.info.json'), 'utf8'));
  return { caption: info.description || info.title || '', author: info.uploader || info.channel || '' };
}

/** `refresh` asks the signed-in Instagram window for a fresh link; optional so this works without Instagram. */
async function download(reel, folder, refresh) {
  const file = path.join(folder, 'video.mp4');
  const found = { ...reel };
  const problems = [];
  const attempt = async (step) => {
    try {
      await step();
      return true;
    } catch (error) {
      problems.push(error.message);
      return false;
    }
  };
  if (reel.file) {
    fs.copyFileSync(reel.file, file);
    return { file, found };
  }
  if (reel.videoUrl && (await attempt(() => saveVideo(reel.videoUrl, file)))) return { file, found };
  if (reel.url && (await has('yt-dlp'))) {
    const done = await attempt(async () => {
      const info = await saveWithYtDlp(reel.url, folder, file);
      Object.assign(found, { caption: info.caption || found.caption, author: info.author || found.author });
    });
    if (done) return { file, found };
  }
  if (refresh && reel.url) {
    const done = await attempt(async () => {
      const fresh = await refresh(reel.url);
      if (!fresh?.videoUrl) throw new Error('Instagram gave no video for this post');
      await saveVideo(fresh.videoUrl, file);
      Object.assign(found, { caption: fresh.caption || found.caption, author: fresh.author || found.author });
    });
    if (done) return { file, found };
  }
  return { file: null, found, problem: problems.join('; ') || 'no video link' };
}

async function makeSheets(file, folder) {
  const probe = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const duration = Number(probe.stdout.trim()) || 30;
  const rate = Math.min(2, FRAMES / duration);
  const result = await run(
    'ffmpeg',
    ['-v', 'error', '-y', '-i', file, '-vf', `fps=${rate.toFixed(5)},scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:-1:-1,tile=${PER_SHEET}x1`, '-q:v', '3', path.join(folder, 'frames-%02d.jpg')],
    { timeout: 180_000 },
  );
  if (result.code !== 0) throw new Error(`could not read the video: ${result.stderr.trim().slice(0, 200)}`);
  return fs.readdirSync(folder).filter((name) => /^frames-\d+\.jpg$/.test(name)).sort();
}

export async function transcribe(file, folder) {
  if (!fs.existsSync(paths.model) || !(await has('whisper-cli'))) return '';
  const wav = path.join(folder, 'audio.wav');
  const audio = await run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav], { timeout: 120_000 });
  if (audio.code !== 0) return '';
  try {
    // The graphics chip is quicker but isn't always available to background programs. The processor always is.
    for (const extra of [[], ['--no-gpu']]) {
      const result = await run('whisper-cli', ['-m', paths.model, '-l', 'auto', '-nt', '-np', ...extra, '-f', wav], { timeout: 300_000 }).catch((error) => ({ code: error.message }));
      if (result.code === 0) return result.stdout.trim();
      log('speech to text failed', extra.length ? 'without the graphics chip too' : 'on the graphics chip', `(${result.code})`);
    }
    return '';
  } finally {
    fs.rmSync(wav, { force: true });
  }
}

export async function watchReel(reel, folder, refresh) {
  fs.mkdirSync(folder, { recursive: true });
  const { file, found, problem } = await download(reel, folder, refresh);
  let sheets = [];
  let transcript = '';
  if (file) [sheets, transcript] = await Promise.all([makeSheets(file, folder), transcribe(file, folder)]);
  else if (!found.caption) throw new Error(`I couldn't open that reel (${problem}).`);
  return { url: found.url || '', caption: found.caption || '', author: found.author || '', sheets, transcript };
}
