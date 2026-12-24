// The product interface as a film set. One world unit = one interface pixel; x runs right, y runs DOWN in every
// call here (as in a design file). Panels are drawn once at high density, then a real camera flies over them.
import { THREE, clamp, lerp, seg, E, spring, knock, rnd, col } from './film.js';
import { Line, rise } from './type.js';
export const at = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const VS = 'varying vec2 u;varying vec2 q;void main(){u=uv;q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const shader = (fragmentShader, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...o });
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation };

/* ---------- camera ---------- */
// view = {x, y: the point looked at, w: how many interface pixels fit across the frame, yaw, pitch, roll (radians)}
export function look(cam, v, { fov = 28 } = {}) {
  const { x, y, w, yaw = 0, pitch = 0, roll = 0, z = 0 } = v, d = w / 2 / (Math.tan(fov * Math.PI / 360) * cam.aspect);
  cam.fov = fov; cam.near = d * .04; cam.far = d * 40; cam.up.set(0, 1, 0); const p = at(x, y, z);
  cam.position.set(p.x + Math.sin(yaw) * Math.cos(pitch) * d, p.y + Math.sin(pitch) * d, p.z + Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(p); cam.rotateZ(roll); cam.userData.d = d; return d;
}
// moves: [[t, view, ease?], ...]. Zoom is even to the eye (log), and a big push stays on one straight line to its target.
export function fly(t, k) {
  const full = v => ({ x: 0, y: 0, w: 1920, yaw: 0, pitch: 0, roll: 0, z: 0, ...v }); if (t <= k[0][0]) return full(k[0][1]);
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const a = full(k[i - 1][1]), b = full(k[i][1]), e = (k[i][2] || E.io)(clamp((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))), w = Math.exp(lerp(Math.log(a.w), Math.log(b.w), e)), m = Math.abs(Math.log(a.w / b.w)) > .12 ? (w - a.w) / (b.w - a.w) : e;
    return { x: lerp(a.x, b.x, m), y: lerp(a.y, b.y, m), z: lerp(a.z, b.z, m), w, yaw: lerp(a.yaw, b.yaw, e), pitch: lerp(a.pitch, b.pitch, e), roll: lerp(a.roll, b.roll, e) };
  }
  return full(k[k.length - 1][1]);
}
// a kick on impact: v is changed in place
export const kick = (v, t, a, amp = .012, f = 10, d = 9) => { const q = knock(t - a, f, d) * amp; v.y += q * v.w; v.roll += q * .25; v.w *= 1 - Math.abs(q) * .5; return v; };
// never fully still: a slow breath under every hold
export const drift = (v, t, amp = 1) => { v.x += Math.sin(t * .9) * v.w * .004 * amp; v.y += Math.cos(t * .7) * v.w * .003 * amp; v.yaw += Math.sin(t * .5 + 1) * .012 * amp; v.pitch += Math.cos(t * .6) * .008 * amp; return v; };

/* ---------- backdrop: near-black, a breath of colour in one corner ---------- */
export function backdrop(scene, { base = '#050308', tint = '#0b1c22', x = 0, y = 1, reach = .75 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { a: { value: col(base) }, b: { value: col(tint) }, g: { value: col('#000') }, gp: { value: new THREE.Vector3(.5, .5, .5) }, p: { value: new THREE.Vector3(x, y, reach) } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,.9999,1.);}', fragmentShader: 'varying vec2 u;uniform vec3 a,b,g,p,gp;void main(){vec2 q=(u-p.xy)*vec2(1.78,1.);float k=exp(-dot(q,q)/(p.z*p.z));vec2 r=(u-gp.xy)*vec2(1.78,1.);gl_FragColor=vec4(mix(a,b,k)+g*exp(-dot(r,r)/(gp.z*gp.z)),1.);}' }));
  m.frustumCulled = false; m.renderOrder = -1000; scene.add(m); m.glow = (c, k, gx = .5, gy = .5, r = .5) => { m.material.uniforms.g.value = col(c).multiplyScalar(k); m.material.uniforms.gp.value.set(gx, gy, r); }; return m;
}

/* ---------- panels ---------- */
const PF = 'varying vec2 u;uniform sampler2D m;uniform float a,flash,wipe,soft,bias,gain,dy;uniform vec3 fc;void main(){vec2 uu=u+vec2(0.,dy);if(uu.y>1.||uu.y<0.)discard;vec4 c=texture2D(m,uu,bias);float w=1.-smoothstep(wipe*(1.+soft)-soft,wipe*(1.+soft),u.x);float edge=wipe<.999?exp(-pow((u.x-wipe)/.045,2.))*step(.001,wipe):0.;c.rgb=c.rgb*gain+fc*(flash+edge*1.6);c.a*=a*w;if(c.a<.002)discard;gl_FragColor=c;}';
export class Panel extends THREE.Mesh {
  // x, y = top left. k = texels per interface pixel: closest view needs about 1920 / view.w
  constructor({ x = 0, y = 0, w, h, k = 3, pad = 0, z = 0, order = 0, draw, key = 0, flash = '#ffffff', parent }) {
    const c = document.createElement('canvas'); c.width = Math.ceil((w + pad * 2) * k); c.height = Math.ceil((h + pad * 2) * k); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    super(new THREE.PlaneGeometry(w + pad * 2, h + pad * 2), shader(PF, { m: { value: tex }, a: { value: 1 }, flash: { value: 0 }, wipe: { value: 1 }, soft: { value: .06 }, bias: { value: 0 }, gain: { value: 1 }, dy: { value: 0 }, fc: { value: col(flash) } }));
    Object.assign(this, { w, h, k, pad, c, ctx: c.getContext('2d'), tex, u: this.material.uniforms, fn: draw }); this.renderOrder = order; this.place(x, y, z); if (draw) this.draw(key, draw); parent?.add(this);
  }
  // slides the picture down inside its own frame, by a part of its height: a sheet, a page
  set slide(v) { this.u.dy.value = v; }
  place(x, y, z = this.position.z) { this.position.set(x + this.w / 2, -(y + this.h / 2), z); this.home = this.position.clone(); return this; }
  draw(key, fn = this.fn) { if (key === this.key) return this; this.key = key; const x = this.ctx; x.save(); x.clearRect(0, 0, this.c.width, this.c.height); x.scale(this.k, this.k); x.translate(this.pad, this.pad); fn(x, this.w, this.h, key); x.restore(); this.tex.needsUpdate = true; return this; }
  set a(v) { this.u.a.value = v; this.visible = v > .003; } get a() { return this.u.a.value; }
}
export const T = (x, s, a, b, { size = 28, weight = 400, color = '#E8ECEF', font = 'Geist', align = 'left', track = 0 } = {}) => { x.font = `${weight} ${size}px "${font}"`; x.letterSpacing = track * size + 'px'; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(s, a, b); const w = x.measureText(s).width; x.letterSpacing = '0px'; x.textAlign = 'left'; return w; };
export const box = (x, a, b, w, h, r = 14, fill = '#111317', stroke = 'rgba(255,255,255,.09)', lw = 1.5) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); } };
export const shadow = (x, f, blur = 60, c = 'rgba(0,0,0,.75)', dy = 24) => { x.save(); x.shadowColor = c; x.shadowBlur = blur * x.getTransform().a; x.shadowOffsetY = dy * x.getTransform().a; f(); x.restore(); };

/* ---------- light ---------- */
export function pool(color, r, power = 1) { // a soft pool of light laid on whatever is under it
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader('varying vec2 q;uniform vec3 c;uniform float p;void main(){float d=length(q);float k=pow(max(0.,1.-d),2.6);gl_FragColor=vec4(c*k*p,0.);}', { c: { value: col(color) }, p: { value: power } }, ADD));
  m.scale.setScalar(r); m.renderOrder = 60; m.power = v => { m.material.uniforms.p.value = v; m.visible = v > .002; return m; }; return m;
}
export class Beam extends THREE.Mesh { // a line of light with a hot core. draw(from, to) shows part of it, with a bright head
  constructor(points, { width = 6, halo = 7, color = '#7cf0ff', power = 1, dash = 0, order = 70, additive = true, n = 0 } = {}) {
    const N = n || Math.max(points.length, 2), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 4), 2)); const ix = []; for (let i = 0; i < N - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    super(g, shader(`varying vec2 u;uniform vec3 c;uniform float p,a,b,hw,dash,len,head;void main(){if(u.x<a||u.x>b)discard;float v=abs(u.y-.5)*2.;float core=smoothstep(hw*1.25,hw*.75,v);float gl=pow(max(0.,1.-v),3.);float hd=exp(-(b-u.x)*len/60.)*head;
      if(dash>0.)core*=step(.42,fract(u.x*len/dash));vec3 o=c*(core*(1.+hd*3.)+gl*(.16+hd*1.1))+vec3(1.)*core*hd*1.5;gl_FragColor=vec4(o*p,0.);}`, { c: { value: col(color) }, p: { value: power }, a: { value: 0 }, b: { value: 1 }, hw: { value: 1 / halo }, dash: { value: dash }, len: { value: 1 }, head: { value: 0 } }, additive ? ADD : {}));
    this.N = N; this.half = width * halo / 2; this.u = this.material.uniforms; this.frustumCulled = false; this.renderOrder = order; this.shape(points);
  }
  shape(pts) { const P = this.geometry.attributes.position.array, V = this.geometry.attributes.uv.array; let L = 0; const l = [0]; for (let i = 1; i < pts.length; i++) l.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) || 1e-4); this.len = L; this.u.len.value = L;
    for (let i = 0; i < this.N; i++) { const p = pts[Math.min(i, pts.length - 1)], a = pts[clamp(i - 1, 0, pts.length - 2)], b = pts[Math.min(pts.length - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m; const h = this.half * (p[3] ?? 1); P.set([p[0] - dy * h, -(p[1] + dx * h), p[2] || 0, p[0] + dy * h, -(p[1] - dx * h), p[2] || 0], i * 6); const u = (l[i] ?? L) / L; V.set([u, 0, u, 1], i * 4); }
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.uv.needsUpdate = true; return this; }
  draw(a, b, head = b < 1 ? 1 : 0) { this.u.a.value = a; this.u.b.value = b; this.u.head.value = head; this.visible = b > a + 1e-4 && this.u.p.value > .002; return this; }
  power(v) { this.u.p.value = v; return this; }
}
export const curve = (pts, n = 60) => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2] || 0)), false, 'centripetal').getPoints(n).map(p => [p.x, p.y, p.z]);
export const poly = (pts, step = 20) => { const o = []; pts.forEach((p, i) => { if (!i) return o.push(p); const a = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step)); for (let j = 1; j <= n; j++) o.push([lerp(a[0], p[0], j / n), lerp(a[1], p[1], j / n)]); }); return o; };

export class Sparks extends THREE.InstancedMesh { // each spark is a pure function of time since the burst
  constructor(n, { color = '#ffb067', speed = 900, up = .5, gravity = 1500, life = .9, len = .03, size = 3, seed = 1, cone = 6.283, aim = -1.57 } = {}) {
    super(new THREE.PlaneGeometry(1, 1), shader('varying vec2 q;uniform vec3 c;void main(){float k=(1.-abs(q.y)*2.)*(.4+q.x+.5);gl_FragColor=vec4(c*k*3.2,0.);}', { c: { value: col(color) } }, ADD).clone(), n); this.material.vertexShader = 'varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}'; Object.assign(this, { n, o: { speed, up, gravity, life, len, size, seed, cone, aim }, frustumCulled: false, renderOrder: 80 });
  }
  burst(t, x, y, z = 0, spread = 0, flow = 0) { const { speed, gravity, life, len, size, seed, cone, aim } = this.o, m = new THREE.Matrix4(), e = new THREE.Object3D(); this.visible = false;
    for (let i = 0; i < this.n; i++) { const r = s => rnd(i, seed + s), b = r(9) * flow, a = t - b, L = life * (.35 + r(1) * .65), an = aim + (r(2) - .5) * cone, v = speed * (.2 + r(3) ** 2 * .9); if (a <= 0 || a > L) { e.scale.setScalar(0); e.updateMatrix(); this.setMatrixAt(i, e.matrix); continue; } this.visible = true;
      const drag = (1 - Math.exp(-3.2 * a)) / 3.2, vx = Math.cos(an) * v, vy = Math.sin(an) * v, X = x + (r(5) - .5) * spread + vx * drag, Y = y + (r(6) - .5) * spread * .2 + vy * drag + gravity * a * a / 2, cx = vx * Math.exp(-3.2 * a), cy = vy * Math.exp(-3.2 * a) + gravity * a, k = 1 - a / L;
      e.position.set(X, -Y, z + (r(7) - .5) * v * .8 * drag); e.rotation.set(0, 0, Math.atan2(-cy, cx)); e.scale.set(Math.max(size, Math.hypot(cx, cy) * len) * k + size, size * k * (.5 + r(8)), 1); e.updateMatrix(); this.setMatrixAt(i, e.matrix); } this.instanceMatrix.needsUpdate = true; return this; }
}

/* ---------- characters: cursors ---------- */
const arrowPath = (x, s = 1) => { x.beginPath(); [[0, 0], [0, 25.5], [6.2, 20.1], [10.3, 29.6], [14.6, 27.8], [10.6, 18.6], [18.4, 18.2]].forEach(([a, b], i) => (i ? x.lineTo(a * s, b * s) : x.moveTo(a * s, b * s))); x.closePath(); };
export class Arrow extends Panel { constructor(o = {}) { super({ w: 40, h: 50, k: o.k || 6, pad: 26, order: 95, draw: x => { x.lineJoin = 'round'; shadow(x, () => { arrowPath(x, 1.5); x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); }, 10, 'rgba(0,0,0,.8)', 4); arrowPath(x, 1.5); x.fillStyle = '#08090b'; x.fill(); }, ...o }); }
  tip(x, y, s = 1, z = 6) { this.scale.setScalar(s); this.position.set(x + 20 * s, -(y + 25 * s), z); return this; } }
export class Hand extends Panel { constructor(o = {}) { super({ w: 44, h: 52, k: o.k || 6, pad: 14, order: 95, draw: x => { const p = new Path2D('M14 3c-2 1-3 3-2.800 5L12.500 26l-3-3.500c-1.700-2-4.500-2.200-5.700-.6-1.100 1.500-.6 3.200.4 4.900L10 40c1.800 3 3.400 5 3.400 8h20c0-3 3.600-7 4.200-12.500.5-4.500.3-10.500-.4-13-.7-2.400-4.600-2.500-5.200-.2-.6-2.900-5.400-3.200-6.200-.2-.7-2.700-5.300-2.900-6-.1L19.600 4C19.500 1.300 16 1 14 3z'); shadow(x, () => { x.fillStyle = '#fff'; x.fill(p); }, 8, 'rgba(0,0,0,.8)', 3); x.strokeStyle = '#0b0c0e'; x.lineWidth = 2.4; x.lineJoin = 'round'; x.stroke(p); x.beginPath(); for (const a of [20.400, 26.200, 32]) { x.moveTo(a, 24); x.lineTo(a, 32); } x.lineWidth = 1.8; x.stroke(); }, ...o }); }
  tip(x, y, s = 1, z = 6) { this.scale.setScalar(s); this.position.set(x + 7 * s, -(y + 24 * s), z); return this; } }
export class Named extends THREE.Group { // a glowing cursor with a name: a character with a job
  constructor(name, color, { k = 5, size = 34 } = {}) {
    super(); const m = document.createElement('canvas').getContext('2d'); m.font = `600 ${size}px Geist`; const w = m.measureText(name).width + size * 1.5, h = size * 1.72, mix = (c, a) => '#' + col(c).lerp(col('#fff'), a).getHexString();
    this.halo = pool(color, 150, .5); this.halo.position.set(48, -38, -1); this.halo.scale.set(w * 1.05, h * 2.6, 1); this.halo.position.set(34 + w / 2, -(34 + h / 2), -1); this.add(this.halo);
    const lit = (x, f) => { x.save(); x.shadowColor = color; for (const b of [34, 14]) { x.shadowBlur = b * k; f(); } x.restore(); };
    this.body = new Panel({ x: 0, y: 0, w: w + 40, h: h + 40, k, pad: 60, order: 90, flash: color, draw: x => { const g = x.createRadialGradient(34 + w / 2, 34 + h / 2, 2, 34 + w / 2, 34 + h / 2, w * .62); g.addColorStop(0, mix(color, .82)); g.addColorStop(1, mix(color, .18)); const tri = () => { x.beginPath(); x.moveTo(0, 0); x.lineTo(30, 12.500); x.lineTo(12.500, 30); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 4; x.fillStyle = x.strokeStyle = mix(color, .55); x.fill(); x.stroke(); }; lit(x, tri); tri(); lit(x, () => { x.fillStyle = color; x.beginPath(); x.roundRect(34, 34, w, h, h / 2); x.fill(); }); x.fillStyle = g; x.beginPath(); x.roundRect(34, 34, w, h, h / 2); x.fill(); T(x, name, 34 + w / 2, 34 + h * .69, { size, weight: 600, color: '#0b0c10', align: 'center', track: -.01 }); } });
    this.add(this.body); this.trail = new Beam([[0, 0], [1, 1]], { width: 7, halo: 6, color, n: 14, order: 65 }); this.w = w; this.color = color;
  }
  join(parent) { parent.add(this.trail, this); return this; }
  // pos(t) -> [x, y]; the trail is where it was over the last moments, so speed shows by itself
  to(t, pos, { s = 1, a = 1, z = 8, click = [] } = {}) { const [x, y] = pos(t); let q = 1; for (const c of click) q -= .16 * Math.exp(-(((t - c) / .035) ** 2)); this.position.set(x, -y, z); this.scale.setScalar(s * q); this.body.a = a; this.halo.power(.42 * a); this.visible = a > .003;
    const P = []; let L = 0; for (let i = 0; i < 14; i++) { const [px, py] = pos(t - (13 - i) * .011); P.push([px + 3 * s, py + 3 * s, z - 1, s * (i / 13) ** 1.3]); if (i) L += Math.hypot(px - P[i - 1][0] + 3 * s, py - P[i - 1][1] + 3 * s); } this.trail.shape(P).power(a * clamp(L / (60 * s) - .25) * .85); this.trail.visible = this.trail.u.p.value > .01; return this; }
}
// how a hand moves a mouse: quick out, soft landing, a slight arc. stops: [[t, x, y, bend?], ...]
export const travel = stops => t => { if (t <= stops[0][0]) return [stops[0][1], stops[0][2]]; for (let i = 1; i < stops.length; i++) if (t < stops[i][0]) { const [a, x0, y0] = stops[i - 1], [b, x1, y1, bend = .08] = stops[i], u = (t - a) / (b - a), e = u < .5 ? 4 * u ** 3 * (1 - u * .0) : 1 - (-2 * u + 2) ** 3.4 / 2 / 2 ** .4, o = Math.sin(clamp(e) * Math.PI) * bend; return [lerp(x0, x1, e) - (y1 - y0) * o, lerp(y0, y1, e) + (x1 - x0) * o]; } const l = stops[stops.length - 1]; return [l[1], l[2]]; };

/* ---------- annotations ---------- */
export class Scan extends THREE.Group { // a lit frame that draws itself round something
  constructor(x, y, w, h, color, { width = 3, fill = .1 } = {}) { super(); this.r = [x, y, w, h]; this.b = new Beam(poly([[x, y + h], [x, y], [x + w, y], [x + w, y + h], [x, y + h]], 12), { width, halo: 9, color, order: 72 }); this.f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shader('varying vec2 u;uniform vec3 c;uniform float p;void main(){gl_FragColor=vec4(c*p*(.7+.6*u.y),0.);}', { c: { value: col(color) }, p: { value: fill } }, ADD)); this.f.position.set(x + w / 2, -(y + h / 2), 0); this.f.renderOrder = 58; this.k = fill; this.add(this.f, this.b); }
  show(k, a = 1, heat = 0) { this.visible = k > .001 && a > .003; this.b.power(a * (1 + heat)).draw(0, k); this.f.material.uniforms.p.value = this.k * k * a * (1 + heat * 2); return this; } }
export class Tag extends Panel { // a label with a pointer: springs up from the thing it names
  constructor(text, color, { x = 0, y = 0, size = 30, side = 'up', ink = '#0b0c10', k = 5, order = 85 } = {}) { const m = document.createElement('canvas').getContext('2d'); m.font = `500 ${size}px Geist`; const w = m.measureText(text).width + size * 1.1, h = size * 1.75, dn = side === 'up'; super({ w, h, k, pad: 26, order, flash: color, draw: c => { shadow(c, () => { c.fillStyle = color; c.beginPath(); c.roundRect(0, 0, w, h, size * .28); c.fill(); }, 14, 'rgba(0,0,0,.6)', 6); c.fillStyle = color; c.beginPath(); c.roundRect(0, 0, w, h, size * .28); c.fill(); c.beginPath(); const e = dn ? h - 1 : 1, d = dn ? 1 : -1; c.moveTo(w / 2 - 12, e); c.lineTo(w / 2 + 12, e); c.lineTo(w / 2, e + 12 * d); c.fill(); T(c, text, w / 2, h * .67, { size, weight: 500, color: ink, align: 'center', track: -.01 }); } }); this.px = x; this.py = y; this.dir = dn ? 1 : -1; }
  show(t, a, b = 1e9) { const k = spring(t - a, 4.200, .62), o = 1 - seg(t, b, b + .14, E.in); this.a = clamp((t - a) / .05) * o; this.u.wipe.value = seg(t, a, a + .2, E.out); this.u.flash.value = Math.max(0, .7 * (1 - (t - a) / .22)); this.scale.setScalar(lerp(.72, 1, k)); this.position.set(this.px, -(this.py - this.dir * (this.h / 2 + 14) * lerp(.4, 1, k)), 5); return this; } }

/* ---------- lower-left caption: who, then what ---------- */
export class Caption { // hud.add(...caption.parts)
  constructor(who, lines, { accent = '#FFA37A', x = -864, y = -300 } = {}) { this.who = new Line(who, { size: 47, weight: 500, color: accent, align: 'left', tracking: -.03 }); this.who.position.set(x, y, 0); this.lines = lines.map(([a, b, s]) => { const l = new Line(s, { size: 74, weight: 600, align: 'left', tracking: -.04 }); l.position.set(x - 2, y - 72, 0); l.t = [a, b]; return l; }); this.parts = [this.who, ...this.lines]; const g = document.createElement('canvas'); }
  show(t) { const a = this.lines[0].t[0], b = this.lines[this.lines.length - 1].t[1]; rise(this.who, t, a - .07, b + .02, { stagger: .006, dur: .3, outDur: .16 }); this.lines.forEach(l => rise(l, t, l.t[0], l.t[1], { stagger: .007, dur: .34, outDur: .14 })); } }
// a dark floor under a caption, so it reads over anything
export function shade(w = 1920, h = 520, a = .85, curve = 1.5, right = .45) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shader('varying vec2 u;uniform float a,cv,rt;void main(){gl_FragColor=vec4(.012,.012,.018,a*pow(1.-u.y,cv)*(1.-rt*u.x));}', { a: { value: a }, cv: { value: curve }, rt: { value: right } })); m.position.set(0, -540 + h / 2, -5); m.renderOrder = 1; m.power = v => { m.material.uniforms.a.value = v * a; m.visible = v > .003; }; return m; }

/* ---------- the mark as a lit jewel ---------- */
export function jewel(geometry, { hot = '#fff3c4', body = '#ff7a3c', deep = '#5c1500' } = {}) {
  const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ toneMapped: false, uniforms: { h: { value: col(hot) }, b: { value: col(body) }, d: { value: col(deep) }, lit: { value: 1 }, core: { value: new THREE.Vector3(-.08, .02, 0) }, flat_: { value: 0 }, fc: { value: col('#FF6B35') } },
    vertexShader: 'varying vec3 p,n,v;void main(){p=position;n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(position,1.);v=normalize(-q.xyz);gl_Position=projectionMatrix*q;}',
    fragmentShader: `varying vec3 p,n,v;uniform vec3 h,b,d,core,fc;uniform float lit,flat_;
      float l(float x,float w){return smoothstep(w,0.,abs(x));}
      void main(){vec3 N=normalize(n);float f=pow(1.-abs(dot(N,v)),2.5);vec3 r=refract(-v,N,.7);vec2 q=p.xy+r.xy*.3;float dd=length(q-core.xy);
        // cut glass: every facet bends the light inside by its own amount
        float a1=q.x*2.6+q.y*1.5,a2=q.x*1.9-q.y*2.7+.3,a3=q.y*3.1+q.x*.4+.1;float k1=fract(sin(floor(a1)*12.9+floor(a2)*78.2+floor(a3)*37.7)*43758.5);
        float fac=l(abs(fract(a1)-.5)-.5,.05)+l(abs(fract(a2)-.5)-.5,.05)+.6*l(abs(fract(a3)-.5)-.5,.035);
        float g=exp(-dd*dd*(8.+k1*16.));vec3 c=mix(d,b,smoothstep(.62,.02,dd)*(.45+.75*k1));c=mix(c,h,g*lit);c+=b*fac*.5*lit*(1.-dd);c+=mix(b,h,.4)*f*.9*lit;
        float side=1.-smoothstep(.5,.95,abs(N.z));c+=mix(b,h,.5)*side*.35*lit;c*=mix(.2,1.05,lit);c+=h*g*g*lit*1.1;gl_FragColor=vec4(mix(c,fc*(.86+.14*N.z),flat_),1.);}` })); return m;
}
