// Pictures: the reels, the phone screen, the sign-in card. All drawn here, nothing borrowed.
import { rr } from '/kit/shapes.js';
export const C = { mint: '#CFE8DB', fern: '#14513D', ink: '#10231C', night: '#0B1713', paper: '#F6F5EF', orange: '#FF6B35', cobalt: '#2F4BFF', sun: '#FFC93C', pink: '#FF9DB8', sky: '#9AD4FF' };
const circ = (x, a, b, r, f) => { x.fillStyle = f; x.beginPath(); x.arc(a, b, Math.max(0, r), 0, 7); x.fill(); };
export const mark = (x, a, b, s, tri = C.orange, bar = C.ink) => { x.fillStyle = tri; x.beginPath(); x.moveTo(a - s * .38, b - s * .36); x.lineTo(a + s * .38, b - s * .36); x.lineTo(a, b + s * .2); x.closePath(); x.fill(); x.fillStyle = bar; x.fillRect(a - s * .38, b + s * .3, s * .76, s * .12); };
const icon = {
  heart(x) { x.beginPath(); x.moveTo(0, 16); x.bezierCurveTo(-34, -6, -18, -28, 0, -12); x.bezierCurveTo(18, -28, 34, -6, 0, 16); x.stroke(); },
  talk(x) { x.beginPath(); x.arc(0, 0, 19, 2.2, 8.0); x.lineTo(-17, 20); x.closePath(); x.stroke(); },
  send(x) { x.beginPath(); x.moveTo(-21, -15); x.lineTo(21, -15); x.lineTo(-1, 20); x.lineTo(-6, 0); x.closePath(); x.moveTo(-6, 0); x.lineTo(20, -14); x.stroke(); },
};
export const SEND = [488, 640]; // where the send icon sits on a 540x960 reel
export function overlay(x, name, title) {
  const g = x.createLinearGradient(0, 700, 0, 960); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = g; x.fillRect(0, 700, 540, 260);
  x.strokeStyle = '#fff'; x.lineWidth = 4.5; x.lineJoin = 'round'; [['heart', 460], ['talk', 550], ['send', 640]].forEach(([k, y]) => { x.save(); x.translate(488, y); icon[k](x); x.restore(); });
  circ(x, 48, 866, 20, '#fff'); x.fillStyle = '#fff'; x.font = '600 25px Geist'; x.fillText(name, 80, 875); x.font = '400 23px Geist'; x.fillText(title, 28, 922);
}
// the hero reel; p runs 0..1 through the little video inside it
export function hero(x, w, h, p = .6, ui = true) {
  x.save(); x.scale(w / 540, h / 960); x.fillStyle = C.fern; x.fillRect(0, 0, 540, 960); circ(x, 420 - p * 60, 180 + p * 30, 190, '#1C6A50'); circ(x, 90, 720, 150, '#0F4030');
  x.fillStyle = '#fff'; x.font = '600 50px Geist'; x.fillText('Better pages', 40, 118); x.fillText('from Claude', 40, 176);
  x.save(); x.translate(40, 240 - Math.sin(p * 3) * 8); rr(x, 0, 0, 400, 330, 22, '#fff'); x.save(); x.beginPath(); x.roundRect(0, 0, 400, 330, 22); x.clip();
  [C.orange, C.sun, C.mint].forEach((c, i) => circ(x, 26 + i * 22, 24, 7, c)); const q = (a, d = .22) => Math.min(1, Math.max(0, (p - a) / d)), e = k => 1 - (1 - k) ** 3;
  rr(x, 24, 52, 352 * e(q(0)), 118, 12, C.orange); circ(x, 306, 112 + 60 * (1 - e(q(.15))), 44, C.sun); x.fillStyle = '#fff'; x.fillRect(44, 82, 150 * e(q(.2)), 16); x.fillRect(44, 112, 100 * e(q(.28)), 12);
  [[C.mint, .3], [C.sky, .4], [C.pink, .5]].forEach(([c, a], i) => rr(x, 24 + i * 121, 188 + 150 * (1 - e(q(a))), 110, 118, 12, c)); x.restore(); x.restore();
  rr(x, 40, 612, 330, 66, 33, C.night); x.fillStyle = '#fff'; x.font = '500 31px "Geist Mono"'; x.fillText('/frontend-design', 62, 656);
  if (ui) overlay(x, 'webcraft', 'The skill I use for every page'); x.restore();
}
export function art(i, x, w, h) {
  x.save(); x.scale(w / 540, h / 960); const bg = [C.sun, C.cobalt, C.pink, C.night, C.sky, C.orange, C.paper, C.fern][i % 8]; x.fillStyle = bg; x.fillRect(0, 0, 540, 960);
  if (i % 8 === 0) { circ(x, 270, 420, 200, C.orange); for (let j = 0; j < 7; j++) { x.fillStyle = C.sun; x.fillRect(40, 440 + j * 30, 460, 5 + j * 3); } }
  if (i % 8 === 1) for (let j = 9; j > 0; j--) circ(x, 270, 430, j * 32, j % 2 ? C.sky : C.cobalt);
  if (i % 8 === 2) { for (let j = 0; j < 8; j++) { x.save(); x.translate(270, 420); x.rotate(j * Math.PI / 4); x.fillStyle = '#FF4F6D'; x.beginPath(); x.ellipse(0, -120, 58, 110, 0, 0, 7); x.fill(); x.restore(); } circ(x, 270, 420, 60, C.sun); }
  if (i % 8 === 3) { x.lineWidth = 9; for (let j = 0; j < 16; j++) { x.strokeStyle = [C.mint, C.orange, C.sky][j % 3]; x.beginPath(); for (let a = 0; a <= 540; a += 12) x.lineTo(a, 200 + j * 34 + Math.sin(a / 60 + j * .6) * 40); x.stroke(); } }
  if (i % 8 === 4) { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(-20, 760); x.lineTo(200, 300); x.lineTo(420, 760); x.fill(); x.fillStyle = C.cobalt; x.beginPath(); x.moveTo(180, 760); x.lineTo(400, 420); x.lineTo(620, 760); x.fill(); circ(x, 410, 220, 62, C.sun); }
  if (i % 8 === 5) for (let a = 0; a < 9; a++) for (let c = 0; c < 13; c++) circ(x, 40 + a * 58, 90 + c * 58, 4 + 20 * Math.abs(Math.sin(a * .5 + c * .42)), C.paper);
  if (i % 8 === 6) { for (let a = 0; a < 6; a++) for (let c = 0; c < 8; c++) if ((a + c) % 2) { x.fillStyle = C.ink; x.fillRect(a * 90, 80 + c * 90, 90, 90); } circ(x, 270, 440, 140, C.orange); }
  if (i % 8 === 7) { circ(x, 270, 420, 190, C.sun); circ(x, 205, 380, 20, C.ink); circ(x, 335, 380, 20, C.ink); x.strokeStyle = C.ink; x.lineWidth = 18; x.lineCap = 'round'; x.beginPath(); x.arc(270, 420, 105, .5, 2.64); x.stroke(); }
  overlay(x, ['sunday.film', 'loopclub', 'petal.co', 'noisebox', 'highcamp', 'dotwork', 'checkmate', 'goodmood'][i % 8], ['Wait for it', 'Watch the middle', 'Day 12', 'Sound on', 'Made it', 'Part 3', 'Try this one', 'You needed this'][i % 8]); x.restore();
}
export function phoneUI(x, w, h, press = 0) {
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = `600 ${w * .055}px Geist`; x.textAlign = 'center'; x.fillText('9:41', w * .17, h * .043); rr(x, w * .35, h * .018, w * .3, h * .034, 40, '#111'); x.textAlign = 'left';
  rr(x, w * .05, h * .93, w * .74, h * .042, 60, '#1c1c1e'); x.fillStyle = '#8a8a8e'; x.font = `400 ${w * .045}px Geist`; x.fillText('Add comment…', w * .1, h * .957);
}
export function login(x, w, h, on) {
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = C.ink; x.font = '600 74px Geist'; x.fillText('your-claude', 470, 210); x.font = '400 46px Geist'; x.fillStyle = '#60756b'; x.fillText('Claude’s own account', 470, 286);
  rr(x, 470, 340, 330, 92, 46, on ? C.fern : '#dfe7e3'); x.font = '500 42px Geist'; x.fillStyle = on ? '#fff' : '#8b9b94'; x.fillText(on ? 'Signed in  ✓' : 'Signing in', on ? 526 : 540, 400);
}
export const CHECKS = ['Claude Code installed', 'Claude signed in', 'ffmpeg (sees the video)', 'git (downloads skills)', 'Google Chrome', 'yt-dlp (downloads the video)'];
export function row(x, w, h, s) { x.fillStyle = '#16302600'; rr(x, 0, 0, w, h, h * .28, '#F6F5EF'); rr(x, 26, 22, h - 44, h - 44, 26, C.fern); x.strokeStyle = '#fff'; x.lineWidth = 11; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(50, h * .52); x.lineTo(68, h * .66); x.lineTo(98, h * .36); x.stroke(); x.fillStyle = C.ink; x.font = '500 58px Geist'; x.textBaseline = 'middle'; x.fillText(s, h + 14, h * .53); }
export function face(x, w, h, claude) {
  x.fillStyle = claude ? C.fern : C.sun; x.fillRect(0, 0, w, h); if (claude) return mark(x, w / 2, h / 2 - h * .01, w * .62, C.orange, '#fff'); circ(x, w * .37, h * .42, w * .05, C.ink); circ(x, w * .63, h * .42, w * .05, C.ink); x.strokeStyle = C.ink; x.lineWidth = w * .045; x.lineCap = 'round'; x.beginPath(); x.arc(w / 2, h * .5, w * .22, .4, 2.74); x.stroke();
}
