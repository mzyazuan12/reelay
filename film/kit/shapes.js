// Solid shapes with proper rounded edges, paper that really folds, a keyboard, canvas screens.
import { THREE, clamp, lerp } from './film.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- outlines ---------- */
// convex polygon with rounded corners; returns f(inset) -> [{x,y,nx,ny}] (same count for any inset)
export function roundPoly(pts, r, cs = 10) {
  const n = pts.length, area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); if (area < 0) pts = [...pts].reverse();
  const c = pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const n1 = [u[1] / lu, -u[0] / lu], n2 = [v[1] / lv, -v[0] / lv], m = [n1[0] + n2[0], n1[1] + n2[1]], k = r * 2 / (m[0] ** 2 + m[1] ** 2);
    let a1 = Math.atan2(n1[1], n1[0]), a2 = Math.atan2(n2[1], n2[0]); if (a2 < a1) a2 += 2 * Math.PI; return { x: p[0] - m[0] * k, y: p[1] - m[1] * k, a1, a2 };
  });
  return inset => c.flatMap(k => Array.from({ length: cs + 1 }, (_, i) => { const a = lerp(k.a1, k.a2, i / cs), nx = Math.cos(a), ny = Math.sin(a), q = r - inset; return { x: k.x + nx * q, y: k.y + ny * q, nx, ny }; }));
}
export const roundRect = (w, h, r, cs) => roundPoly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r, cs);

// loft an outline along z. profile: [[inset, z, tilt of the normal toward +z in radians], ...]
export function loft(outline, profile, { dish = 0, capRings = 1, caps = 3 } = {}) {
  const pos = [], nor = [], uv = [], idx = [], O = outline(0), N = O.length; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of O) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const add = (x, y, z, a, b, c) => { pos.push(x, y, z); nor.push(a, b, c); uv.push((x - x0) / (x1 - x0), (y - y0) / (y1 - y0)); return pos.length / 3 - 1; };
  profile.forEach(([ins, z, f]) => { for (const p of outline(ins)) add(p.x, p.y, z, p.nx * Math.cos(f), p.ny * Math.cos(f), Math.sin(f)); });
  for (let j = 0; j + 1 < profile.length; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, b, d, a, d, c); }
  const cap = (ins, z, s) => {
    const o = outline(ins), cx = o.reduce((t, p) => t + p.x, 0) / N, cy = o.reduce((t, p) => t + p.y, 0) / N, R = s > 0 && dish ? Math.max(5, capRings) : 1, st = pos.length / 3;
    for (let q = 0; q < R; q++) { const k = 1 - q / R; for (const p of o) { const x = cx + (p.x - cx) * k, y = cy + (p.y - cy) * k, sl = s > 0 ? 2 * dish * k * k / Math.max(.2, Math.hypot(p.x - cx, p.y - cy)) : 0; const n = V(-(p.x - cx) * sl, -(p.y - cy) * sl, s).normalize(); add(x, y, z - (s > 0 ? dish * (1 - k * k) : 0), n.x, n.y, n.z); } }
    const m = add(cx, cy, z - (s > 0 ? dish : 0), 0, 0, s);
    for (let q = 0; q < R; q++) for (let i = 0; i < N; i++) { const a = st + q * N + i, b = st + q * N + (i + 1) % N; if (q + 1 < R) { const c = a + N, d = b + N; s > 0 ? idx.push(a, b, d, a, d, c) : idx.push(a, d, b, a, c, d); } else s > 0 ? idx.push(a, b, m) : idx.push(a, m, b); }
  };
  if (caps & 1) cap(profile[0][0], profile[0][1], -1); if (caps & 2) cap(profile[profile.length - 1][0], profile[profile.length - 1][1], 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// a slab of any rounded outline, centred on z, with round bevels front and back
export function solid(outline, depth, bevel = .02, steps = 6) {
  const p = [], d = depth / 2; for (let i = 0; i <= steps; i++) { const a = Math.PI / 2 * (1 - i / steps); p.push([bevel * (1 - Math.cos(a)), -d + bevel * (1 - Math.sin(a)), -a]); }
  for (let i = 0; i <= steps; i++) { const a = Math.PI / 2 * i / steps; p.push([bevel * (1 - Math.cos(a)), d - bevel * (1 - Math.sin(a)), a]); }
  return loft(outline, p);
}
// flat rounded rectangle with 0..1 uv, for screens and cards
export function sheet(w, h, r, cs = 10) {
  const o = roundRect(w, h, r, cs)(0), pos = [0, 0, 0], uv = [.5, .5], nor = [0, 0, 1], idx = [];
  o.forEach((p, i) => { pos.push(p.x, p.y, 0); uv.push(p.x / w + .5, p.y / h + .5); nor.push(0, 0, 1); idx.push(0, i + 1, (i + 1) % o.length + 1); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

/* ---------- materials ---------- */
export const plastic = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .42, metalness: 0, clearcoat: 0, envMapIntensity: .8, ...o });
export const gloss = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1, ...o });
export const metal = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .34, metalness: 1, envMapIntensity: 1.1, ...o });
export const paper = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .82, side: THREE.DoubleSide, envMapIntensity: .7, ...o });
// lit = 1 gives a picture its exact colours, like a display. opacity is animatable.
export const screenMat = (map, o = {}) => new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: !!o.transparent, ...o });

/* ---------- canvas pictures ---------- */
// draw(key, fn) repaints only when key changes, so calling it on every sub-frame is free
export class Picture {
  constructor(w, h, { anisotropy = 16 } = {}) {
    this.c = document.createElement('canvas'); this.c.width = this.w = w; this.c.height = this.h = h; this.x = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = anisotropy; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  draw(key, fn) { if (key === this.key) return this; this.key = key; this.x.save(); this.x.clearRect(0, 0, this.w, this.h); fn(this.x, this.w, this.h); this.x.restore(); this.tex.needsUpdate = true; return this; }
}
export const rr = (x, a, b, w, h, r, fill) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } };

/* ---------- a sheet that folds into a paper dart ---------- */
// fold(corners, flaps, body, wings), each 0..1. Nose points to +y, wings lie in the xy plane, keel to -z.
export class PaperPlane extends THREE.Group {
  constructor(w, h, front, back, { keel = .13, thickness = .0045 } = {}) {
    super(); this.w = w; this.h = h; this.keel = keel; this.th = thickness; const nose = h / 2, T = Math.PI / 8, polys = [];
    const clip = (poly, f, keep) => { const out = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = f(p) * keep, b = f(q) * keep; if (a >= -1e-9) out.push(p); if ((a > 1e-9 && b < -1e-9) || (a < -1e-9 && b > 1e-9)) { const k = a / (a - b); out.push([lerp(p[0], q[0], k), lerp(p[1], q[1], k)]); } }); return out.length > 2 ? out : null; };
    const ang = a => p => Math.sin(a) * (nose - p[1]) - Math.cos(a) * p[0]; // >0 nearer the axis than angle a
    const refl = (p, a) => { const x = p[0], y = p[1] - nose, d = [Math.sin(a), -Math.cos(a)], k = 2 * (x * d[0] + y * d[1]); return [k * d[0] - x, k * d[1] - y + nose]; };
    for (const s of [1, -1]) {
      const half = [[0, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [0, h / 2]];
      const bands = [[ang(T), 1, null, 0, 0], [ang(T), -1, [ang(2 * T), 1], 0, 1], [ang(2 * T), -1, [ang(3 * T), 1], 1, 1], [ang(3 * T), -1, null, 1, 0]];
      for (const [f, k, second, A, B] of bands) {
        let p = clip(half, f, k); if (p && second) p = clip(p, second[0], second[1]); if (!p) continue;
        const flat = q => { let r = q; if (A) r = refl(r, 2 * T); if (B) r = refl(r, T); return r; }, edge = q => flat(q)[0] - keel;
        for (const wing of [1, -1]) { const q = clip(p, edge, wing); if (q) polys.push({ s, A, B, W: wing > 0, pts: q.map(v => [v[0], v[1]]) }); }
      }
    }
    this.polys = polys; let n = 0; const uv = [], idx = [];
    for (const p of polys) { p.i = n; for (const v of p.pts) uv.push(p.s * v[0] / w + .5, v[1] / h + .5); for (let i = 1; i + 1 < p.pts.length; i++) p.s > 0 ? idx.push(n, n + i, n + i + 1) : idx.push(n, n + i + 1, n + i); n += p.pts.length; }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    for (const m of [front, back]) { const q = new THREE.Mesh(this.geo, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.add(q); }
    front.side = THREE.FrontSide; back.side = THREE.BackSide; front.shadowSide = back.shadowSide = THREE.DoubleSide; this.fold(0, 0, 0, 0);
  }
  fold(a, b, c, d) {
    const P = this.geo.attributes.position, N = this.geo.attributes.normal, nose = this.h / 2, T = Math.PI / 8, v = V(), O = V(0, nose, 0), ax = V(), q = new THREE.Quaternion(), Y = V(0, 1, 0);
    for (const p of this.polys) {
      const s = p.s, out = p.pts.map(([x, y]) => {
        v.set(s * x, y, 0);
        const turn = (ang, k, lift) => { ax.set(s * Math.sin(ang), -Math.cos(ang), 0).normalize(); q.setFromAxisAngle(ax, s * k * Math.PI * lift); v.sub(O).applyQuaternion(q).add(O); };
        if (p.A && a) turn(2 * T, a, .988); if (p.B && b) turn(T, b, .984);
        if (p.A && p.B) v.z += this.th * b; if (c) { q.setFromAxisAngle(Y, s * c * 1.42); v.applyQuaternion(q); }
        if (p.W && d) { const e = V(s * this.keel, 0, 0).applyQuaternion(q.setFromAxisAngle(Y, s * c * 1.42)); q.setFromAxisAngle(Y, -s * d * (1.42 + .16)); v.sub(e); const yy = v.y; v.y = 0; v.applyQuaternion(q); v.y = yy; v.add(e); }
        return v.clone();
      });
      const n = V().crossVectors(out[1].clone().sub(out[0]), out[2].clone().sub(out[0])); if (n.lengthSq() < 1e-14 && out[3]) n.crossVectors(out[2].clone().sub(out[0]), out[3].clone().sub(out[0])); n.normalize().multiplyScalar(s);
      out.forEach((o, i) => { P.setXYZ(p.i + i, o.x, o.y, o.z); N.setXYZ(p.i + i, n.x, n.y, n.z); });
    }
    P.needsUpdate = N.needsUpdate = true; return this;
  }
}

/* ---------- keys ---------- */
export function keycapGeo(w = 1, { gap = .08, h = .42, r = .13, top = .11, dish = .035 } = {}) {
  const o = roundRect(w - gap, 1 - gap, r, 7), p = [[0, 0, .2], [top * .82, h * .8, .22]];
  for (let i = 1; i <= 6; i++) { const a = i / 6 * Math.PI / 2; p.push([top * .82 + .07 * (1 - Math.cos(a)) + top * .1 * i / 6, h * .8 + (h * .2) * Math.sin(a), lerp(.22, 1.45, i / 6)]); }
  return loft(o, p, { dish, capRings: 5, caps: 2 }).rotateX(-Math.PI / 2); // key tops face +y
}
// list: [{x, z, w, label, sub, color, ink}]. pose(i, {y, rx, rz, s}) then flush().
export class Keyboard extends THREE.Group {
  constructor(list, { h = .42, font = '500 92px Geist', material, geo = {} } = {}) {
    super(); this.list = list; this.h = h; const by = {}; list.forEach((k, i) => { k.w = k.w || 1; (by[k.w] ||= []).push(i); });
    this.m = new THREE.Object3D(); this.groups = [];
    const labels = [...new Set(list.map(k => JSON.stringify([k.label || '', k.w, k.ink || '#fff', k.font || font])))], cell = 256, cols = 8, cw = labels.map(l => Math.ceil(JSON.parse(l)[1])), cells = []; let cx = 0, cy = 0;
    cw.forEach((c, i) => { if (cx + c > cols) { cx = 0; cy++; } cells[i] = [cx, cy, c]; cx += c; });
    const rows = cy + 1, pic = new Picture(cols * cell, rows * cell); pic.draw('k', x => labels.forEach((l, i) => { const [t, w, ink, f] = JSON.parse(l), [a, b, c] = cells[i]; x.font = f; x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; const L = t.split('\n'); L.forEach((s, j) => x.fillText(s, (a + c / 2) * cell, (b + .5) * cell + (j - (L.length - 1) / 2) * 84)); }));
    for (const w in by) {
      const ids = by[w], n = ids.length, cap = new THREE.InstancedMesh(keycapGeo(+w, { h, ...geo }), material || plastic(0xffffff, { roughness: .5 }), n); cap.castShadow = cap.receiveShadow = true; cap.frustumCulled = false;
      const tw = Math.ceil(+w), pg = new THREE.PlaneGeometry(tw * .66, .66).rotateX(-Math.PI / 2), off = new Float32Array(n * 4);
      ids.forEach((id, j) => { const k = list[id], i = labels.indexOf(JSON.stringify([k.label || '', k.w, k.ink || '#fff', k.font || font])), [a, b, c] = cells[i]; off.set([(a + .0) / cols, 1 - (b + 1) / rows, c / cols, 1 / rows], j * 4); cap.setColorAt(j, new THREE.Color(k.color || '#222')); });
      pg.setAttribute('cell', new THREE.InstancedBufferAttribute(off, 4)); const lm = new THREE.MeshStandardMaterial({ map: pic.tex, transparent: true, roughness: .5, envMapIntensity: .5, polygonOffset: true, polygonOffsetFactor: -2 });
      lm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=cell.xy+uv*cell.zw;'); };
      const leg = new THREE.InstancedMesh(pg, lm, n); leg.frustumCulled = false; leg.receiveShadow = true; cap.renderOrder = 0; leg.renderOrder = 1; this.add(cap, leg); this.groups.push({ ids, cap, leg });
    }
    this.at = []; this.groups.forEach(g => g.ids.forEach((id, j) => this.at[id] = [g, j])); list.forEach((_, i) => this.pose(i)); this.flush();
  }
  pose(i, { y = 0, x = 0, z = 0, rx = 0, rz = 0, ry = 0, s = 1 } = {}) {
    const k = this.list[i], [g, j] = this.at[i], m = this.m; m.position.set(k.x + x, y, k.z + z); m.rotation.set(rx, ry, rz); m.scale.setScalar(Math.max(s, 1e-4)); m.updateMatrix(); g.cap.setMatrixAt(j, m.matrix); m.translateY((this.h - .029) * s); m.updateMatrix(); g.leg.setMatrixAt(j, m.matrix);
  }
  tint(i, c) { const [g, j] = this.at[i]; g.cap.setColorAt(j, c); g.cap.instanceColor.needsUpdate = true; }
  flush() { for (const g of this.groups) { g.cap.instanceMatrix.needsUpdate = g.leg.instanceMatrix.needsUpdate = true; } }
}
// a compact 5-row board, 15 units wide, centred on 0,0
export function boardLayout({ dark = '#1b2622', mod = '#121a17', ink = '#dfe9e4' } = {}) {
  const R = [[['esc', 1], ...'1234567890-='.split('').map(c => [c, 1]), ['delete', 2]], [['tab', 1.5], ...'QWERTYUIOP[]'.split('').map(c => [c, 1]), ['\\', 1.5]], [['caps', 1.75], ...'ASDFGHJKL;\''.split('').map(c => [c, 1]), ['return', 2.25]],
    [['shift', 2.25], ...'ZXCVBNM,./'.split('').map(c => [c, 1]), ['shift', 2.75]], [['ctrl', 1.25], ['opt', 1.25], ['cmd', 1.25], ['', 6.25], ['cmd', 1.25], ['fn', 1.25], ['ctrl', 1.25], ['opt', 1.25]]], out = [];
  R.forEach((row, j) => { let x = -7.5; for (const [label, w] of row) { const m = label.length > 1; out.push({ x: x + w / 2, z: j - 2, w, label, row: j, color: m ? mod : dark, ink, font: m ? '500 46px Geist' : '500 92px Geist' }); x += w; } }); return out;
}
