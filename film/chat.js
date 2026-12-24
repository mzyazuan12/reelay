import { THREE, Panel, T, box, shadow, clamp, lerp, spring, seg, E, P } from './common.js';
const m = document.createElement('canvas').getContext('2d');
// a message: grows out of its tail corner. right edge given for yours, left edge for Claude's
export function bubble(parent, { x, y, lines, me = false, size = 32, k = 3.2, order = 12, color }) {
  m.font = `500 ${size}px Geist`; const w = Math.max(...lines.map(l => m.measureText(l).width)) + size * 1.5, lh = size * 1.32, h = lines.length * lh + size * .95, fill = color || (me ? P.cyan : '#1d2127');
  const p = new Panel({ parent, x: me ? x - w : x, y, w, h, k, pad: 40, order, flash: me ? P.cyan : P.orange, draw: c => { const r = size * .85, R = me ? [r, r, 8, r] : [r, r, r, 8]; shadow(c, () => { c.fillStyle = fill; c.beginPath(); c.roundRect(0, 0, w, h, R); c.fill(); }, 20, 'rgba(0,0,0,.6)', 10); box(c, 0, 0, w, h, R, fill, me ? null : 'rgba(255,255,255,.12)'); lines.forEach((l, i) => T(c, l, size * .75, size * 1.28 + i * lh, { size, weight: 500, color: me ? '#04191d' : '#EEF1F3' })); } });
  p.pop = (t, a) => { const q = t - a, s = spring(q, 3.6, .58); p.a = clamp(q / .05); p.scale.setScalar(lerp(.6, 1, s)); p.position.set(p.home.x + (me ? 1 : -1) * w / 2 * (1 - lerp(.6, 1, s)), p.home.y - h / 2 * (1 - s) * .8 - (1 - s) * 40, 6); p.u.flash.value = q > 0 ? .7 * Math.exp(-q * 9) : 0; return p; }; return p;
}
