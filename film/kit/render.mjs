#!/usr/bin/env node
// Render a film page to video or stills through headless Chrome on the GPU.
//   node render.mjs <film dir> --out film.mp4 [--samples 24] [--from s --to s] [--width 1920 --height 1080 --fps 60]
//   node render.mjs <film dir> --at 1.2,3.4,5 --stills outdir [--samples 12]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
const A = process.argv.slice(2), dir = path.resolve(A[0]), o = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const W = +o('width', 1920), H = +o('height', 1080), FPS = +o('fps', 60), stills = o('stills'), out = o('out', 'film.mp4'), at = o('at');
const kit = path.dirname(new URL(import.meta.url).pathname), mime = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
let ff, n = 0, t0 = Date.now(), chrome; const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'film-'));
if (stills) fs.mkdirSync(stills, { recursive: true });
else ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', FPS, '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', o('preset', 'medium'), '-crf', o('crf', '14'),
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const end = code => { chrome?.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 400); };
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.method === 'POST') {
    const c = []; q.on('data', d => c.push(d)); q.on('end', async () => {
      const b = Buffer.concat(c);
      if (u.pathname === '/error') { console.error('PAGE ERROR\n' + b); r.end(); return end(1); }
      if (u.pathname === '/log') { console.log(b.toString()); return r.end(); }
      if (u.pathname === '/done') { r.end(); console.log(`${n} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`); if (!ff) return setTimeout(() => end(0), 300); ff.stdin.end(); ff.on('close', c => end(c)); return; }
      n++; if (n % 120 === 0) console.log(`${n} frames, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      if (stills) { const f = +u.searchParams.get('f'), p = path.join(stills, `${(f / FPS).toFixed(2).padStart(6, '0')}.jpg`); const s = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-', '-vf', 'vflip', '-q:v', '2', p], { stdio: ['pipe', 'inherit', 'inherit'] }); s.stdin.end(b); s.on('close', () => r.end()); }
      else if (ff.stdin.write(b)) r.end(); else ff.stdin.once('drain', () => r.end());
    }); return;
  }
  const p = u.pathname.startsWith('/kit/') ? path.join(kit, u.pathname.slice(5)) : path.join(dir, u.pathname === '/' ? 'index.html' : u.pathname), f = path.normalize(p);
  if (!f.startsWith(kit) && !f.startsWith(dir)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream');
    // a page that fails to load says so instead of hanging
    if (f.endsWith('.html')) d = Buffer.concat([Buffer.from(`<script>if(location.search.includes('render')){const e=m=>fetch('/error',{method:'POST',body:String(m)});addEventListener('error',v=>e((v.message||'could not load '+(v.target?.src||''))+' '+(v.filename||'')+':'+(v.lineno||'')),true);addEventListener('unhandledrejection',v=>e(v.reason?.stack||v.reason))}</script>`), d]);
    r.end(d); });
});
const slow = setInterval(() => { if (n) return clearInterval(slow); if (Date.now() - t0 > 90000) { console.error('No frame after 90 s: the page never started rendering.'); end(1); } }, 5000);
srv.listen(+o('port', 0), '127.0.0.1', () => {
  const port = srv.address().port;
  if (A.includes('--serve')) return console.log(`http://127.0.0.1:${port}/`);
  const q = new URLSearchParams({ render: 1, samples: o('samples', stills ? 12 : 24), width: W, height: H, fps: FPS }); if (at) q.set('at', at); if (o('from')) q.set('from', o('from')); if (o('to')) q.set('to', o('to')); if (o('parts')) q.set('parts', o('parts'));
  const bin = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync);
  chrome = spawn(bin, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--disable-background-timer-throttling', '--enable-logging=stderr', '--log-level=0', `http://127.0.0.1:${port}/?${q}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  chrome.stderr.on('data', d => { for (const l of d.toString().split('\n')) if (/CONSOLE/.test(l) && !/GPU stall|Deprecat/.test(l)) console.error(l.slice(0, 400)); });
});
