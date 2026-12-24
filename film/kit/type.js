// Lettering: one quad per letter, so a line can rise, focus, scatter, bend and carry on into the next shot.
import { THREE, clamp, seg, E, col, rnd } from './film.js';
const cache = new Map();
function glyph(ch, font, px) {
  const id = ch + font + px; if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas'), x = c.getContext('2d'), pad = Math.ceil(px * .45); x.font = font.replace('$', px); const w = Math.ceil(x.measureText(ch).width); c.width = w + pad * 2; c.height = Math.ceil(px * 1.3) + pad * 2;
  x.font = font.replace('$', px); x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.fillText(ch, pad, pad + px); const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16; const g = { t, w: c.width / px, h: c.height / px, pad: pad / px }; cache.set(id, g); return g;
}
const VS = 'varying vec2 u;varying vec2 q;void main(){u=uv;q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const FS = 'varying vec2 u;varying vec2 q;uniform sampler2D m;uniform vec3 c;uniform float a,b,lo,hi;void main(){float k=texture2D(m,u,b).a*a;k*=step(lo,q.y)*step(q.y,hi);if(k<.003)discard;gl_FragColor=vec4(c,k);}';
export class Line extends THREE.Group {
  // size: cap to baseline em in scene units (px in the HUD). align: center | left
  constructor(text, { size = 90, weight = 500, family = 'Geist', color = '#fff', tracking = -.03, align = 'center', res = 200, depthTest = false } = {}) {
    super(); Object.assign(this, { text, size, glyphs: [] }); const font = `${weight} $px ${family}`, x = document.createElement('canvas').getContext('2d'); x.font = font.replace('$', res);
    let n = 0; const total = x.measureText(text).width / res * size + tracking * size * (text.length - 1); this.width = total; let word = 0;
    [...text].forEach((ch, i) => {
      if (ch === ' ') { word++; return; } const g = glyph(ch, font, res), left = (x.measureText(text.slice(0, i + 1)).width - x.measureText(ch).width) / res * size + i * tracking * size;
      const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthTest, depthWrite: false, side: THREE.DoubleSide, uniforms: { m: { value: g.t }, c: { value: col(color) }, a: { value: 1 }, b: { value: 0 }, lo: { value: -1e6 }, hi: { value: 1e6 } } });
      const geo = new THREE.PlaneGeometry(g.w * size, g.h * size); const o = new THREE.Mesh(geo, mat), cx = left + (g.w / 2 - g.pad) * size - (align === 'center' ? total / 2 : 0), cy = (1 + g.pad - g.h / 2) * size - size * .36;
      o.position.set(cx, cy, 0); o.renderOrder = 10; Object.assign(o, { x0: cx, y0: cy, i: n++, word, ch, u: mat.uniforms, baseColor: col(color) }); this.glyphs.push(o); this.add(o);
    }); this.n = n;
  }
  // fn(glyph) -> {x, y, z, r, s, a, blur, lo, color}: offsets from the set position
  each(fn) { for (const g of this.glyphs) { const p = fn(g) || {}; g.position.set(g.x0 + (p.x || 0), g.y0 + (p.y || 0), p.z || 0); g.rotation.set(p.rx || 0, p.ry || 0, p.r || 0); g.scale.setScalar(p.s ?? 1); g.u.a.value = p.a ?? 1; g.u.b.value = p.blur || 0; g.u.lo.value = p.lo ?? -1e6; g.u.c.value.copy(p.color ? col(p.color) : g.baseColor); g.visible = g.u.a.value > .003; } return this; }
  tint(from, to, c) { this.glyphs.forEach(g => { if (g.i >= from && g.i < to) g.baseColor = col(c); }); return this; }
}
// rise out of a hidden edge, letter by letter; leaves the same way. The usual way a line arrives.
export function rise(line, t, a, b = 1e9, { stagger = .016, dur = .42, up = .9, outDur = .22, blur = 2.2 } = {}) {
  const S = line.size; line.visible = t >= a && t < b + outDur + stagger * line.n; if (!line.visible) return line;
  return line.each(g => { const k = seg(t, a + g.i * stagger, a + g.i * stagger + dur, E.out5), o = seg(t, b + g.i * stagger * .4, b + g.i * stagger * .4 + outDur, E.in); const y = -(1 - k) * S * up + o * S * up * .8; return { y, a: clamp(k * 2.4) * (1 - o), lo: -S * .64 - g.y0 - y, blur: (1 - k) * blur + o * blur }; });
}
// arrive nearly in place, from soft to sharp
export function focus(line, t, a, b = 1e9, { stagger = .02, dur = .34, shift = .22, outDur = .16 } = {}) {
  line.visible = t >= a && t < b + outDur + .3; if (!line.visible) return line;
  return line.each(g => { const k = seg(t, a + g.i * stagger, a + g.i * stagger + dur, E.expo), o = seg(t, b, b + outDur, E.in); return { x: (1 - k) * line.size * shift - o * line.size * .3, a: k * (1 - o), blur: (1 - k) * 5 + o * 4 }; });
}
export const typed = (line, t, a, cps = 22) => { const n = Math.floor((t - a) * cps) + 1; line.visible = n > 0; return line.each(g => ({ a: g.i < n ? 1 : 0 })); };
export async function fonts(list) { await Promise.all(list.map(async ([name, url, d]) => { const f = new FontFace(name, `url(${url})`, d); await f.load(); document.fonts.add(f); })); }
