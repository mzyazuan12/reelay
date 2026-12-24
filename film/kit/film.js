// launch-film engine: every frame is a pure function of time, averaged from many
// sub-frames. That one trick gives true motion blur, depth of field, soft shadows,
// ambient shade and anti-aliasing together. Three.js (MIT) does the drawing.
import * as THREE from './lib/three.module.min.js';
export { THREE };

/* ---------- numbers ---------- */
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const seg = (t, a, b, e = E.io) => e(clamp((t - a) / (b - a || 1e-6)));
export const E = {
  lin: x => x,
  in: x => x * x * x,
  out: x => 1 - (1 - x) ** 3,
  io: x => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
  out5: x => 1 - (1 - x) ** 5,
  in5: x => x ** 5,
  io5: x => (x < .5 ? 16 * x ** 5 : 1 - (-2 * x + 2) ** 5 / 2),
  expo: x => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  sine: x => .5 - .5 * Math.cos(Math.PI * x),
  // fast start, very long settle: most launch-film camera moves
  glide: x => 1 - (1 - x) ** 4 * (1 + 1.2 * x),
  // leaves late, arrives hard: something thrown or dropped
  drop: x => x * x,
  back: x => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2,
};
// damped spring from 0 to 1, closed form (f in Hz, z damping)
export const spring = (t, f = 3, z = .45) => {
  if (t <= 0) return 0; const w = 2 * Math.PI * f, d = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + (z * w / d) * Math.sin(d * t));
};
// a knock that rings down to 0: impacts, squashes, camera kicks
export const knock = (t, f = 7, decay = 9) => (t < 0 ? 0 : Math.exp(-decay * t) * Math.sin(2 * Math.PI * f * t));
export const rnd = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };
// keys: [[t, value|array, ease?], ...]; the ease belongs to the segment that ENDS on that key
export const keys = (t, k) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const [a, b] = [k[i - 1], k[i]], e = (b[2] || E.io)(clamp((t - a[0]) / (b[0] - a[0])));
    return Array.isArray(a[1]) ? a[1].map((v, j) => lerp(v, b[1][j], e)) : lerp(a[1], b[1], e);
  }
  return k[k.length - 1][1];
};
// smooth path through points (Catmull-Rom in time): keeps speed through keys, no stop at each one
export const path = (t, k) => {
  const n = k.length; if (t <= k[0][0]) return [...k[0][1]]; if (t >= k[n - 1][0]) return [...k[n - 1][1]];
  let i = 1; while (t >= k[i][0]) i++; const p = j => k[clamp(j, 0, n - 1)], a = p(i - 1), b = p(i), z = p(i - 2), c = p(i + 1);
  const h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u;
  return a[1].map((v, j) => {
    const m0 = i < 2 ? 0 : (b[1][j] - z[1][j]) / (b[0] - z[0]) * h, m1 = i > n - 2 ? 0 : (c[1][j] - v) / (c[0] - a[0]) * h;
    return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[1][j] + (u3 - u2) * m1;
  });
};
export const col = c => new THREE.Color(c);

/* ---------- light ---------- */
// a dark studio with soft strips: what glossy things reflect
export function studioEnv(renderer, { sky = 0x26302c, floor = 0x0c100e, strips } = {}) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { a: { value: col(sky) }, b: { value: col(floor) } },
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;uniform vec3 a,b;void main(){gl_FragColor=vec4(mix(b,a,smoothstep(-.3,.6,p.y)),1.);}',
  })); s.add(dome);
  for (const [x, y, z, w, h, power, c = 0xffffff] of strips || [
    [0, 11, 2, 9, 5, 9], [-11, 3, 4, 2.2, 10, 7], [11, 4, -2, 1.6, 10, 9], [3, 2, 12, 5, 1.2, 3], [-4, 6, -11, 8, 1.4, 5]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col(c).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  }
  const g = new THREE.PMREMGenerator(renderer), rt = g.fromScene(s, .02); return rt.texture;
}
// key: a lamp of a real size (soft shadow). sky: light from everywhere (soft contact shade).
export function rig(scene, { key = 2.3, keyColor = 0xfff4e6, size = .9, sky = .8, skyColor = 0xdfeee8, range = 8, map = 2048, from = [5, 9, 6] } = {}) {
  const mk = (c, i, m) => {
    const l = new THREE.DirectionalLight(c, i); l.castShadow = i > 0; l.shadow.mapSize.set(m, m);
    Object.assign(l.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: .1, far: 60 });
    l.shadow.bias = -.0004; l.shadow.normalBias = .012 * range / 8; l.shadow.radius = 2; scene.add(l, l.target); return l;
  };
  return { key: mk(keyColor, key, map), sky: mk(skyColor, sky, map / 2), from: new THREE.Vector3(...from), at: new THREE.Vector3(), size, dist: 24 };
}

/* ---------- the film ---------- */
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const FS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';

export class Film {
  // shots: [{from, to, scene, camera, hud?, rig?, update(t, shot)}]; update sets everything from t.
  // a shot may set shot.focus (distance), shot.aperture (lens radius, world units), shot.exposure, shot.shutter.
  constructor({ canvas, width = 1920, height = 1080, fps = 60, duration, shots, shutter = .55, vignette = .16, bloom = .35, grain = .012, toe = 1 }) {
    Object.assign(this, { width, height, fps, duration, shots, shutter });
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(1); r.setSize(width, height, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.autoClear = false;
    r.getContext().getExtension('EXT_float_blend');
    const rt = (w, h, type, depth = false) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.sub = rt(width, height, THREE.HalfFloatType, true); this.acc = rt(width, height, THREE.FloatType);
    this.b1 = rt(width >> 2, height >> 2, THREE.HalfFloatType); this.b2 = rt(width >> 2, height >> 2, THREE.HalfFloatType);
    this.cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.quad);
    const mat = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.mAdd = mat('varying vec2 u;uniform sampler2D m;uniform float k;void main(){vec4 c=texture2D(m,u);gl_FragColor=vec4(min(max(c.rgb,0.),vec3(24.))*k,k);}',
      { m: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
    this.mBlur = mat(`varying vec2 u;uniform sampler2D m;uniform vec2 d;uniform float cut;void main(){vec3 s=vec3(0.);float w=0.;
      for(int i=-9;i<=9;i++){float g=exp(-float(i*i)/36.);vec3 c=texture2D(m,u+d*float(i)).rgb;s+=max(c-cut,0.)*g;w+=g;}gl_FragColor=vec4(s/w,1.);}`, { m: { value: null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } });
    // Khronos neutral tone curve: brand colours below .76 come out exactly as picked
    this.mOut = mat(`varying vec2 u;uniform sampler2D m,b;uniform float ex,vg,bl,gr,seed,fringe,toe;
      vec3 tone(vec3 c){float s=.76,d=.15,x=min(c.r,min(c.g,c.b));float o=(x<.08?x-6.25*x*x:.04)*toe;c-=o;float p=max(c.r,max(c.g,c.b));if(p<s)return c;
        float q=1.-s;float n=1.-q*q/(p+q-s);c*=n/p;float g=1.-1./(d*(p-n)+1.);return mix(c,vec3(n),g);}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+seed)*43758.5453);}
      void main(){vec2 q=(u-.5);vec2 f=q*fringe;vec3 c=vec3(texture2D(m,u+f).r,texture2D(m,u).g,texture2D(m,u-f).b);c+=texture2D(b,u).rgb*bl;c*=ex;
        c*=1.-vg*smoothstep(.25,.95,dot(q,q)*2.2);c=tone(c);c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(h(gl_FragCoord.xy)-.5)*(gr+1./255.);gl_FragColor=vec4(c,1.);}`,
    { m: { value: null }, b: { value: null }, ex: { value: 1 }, vg: { value: vignette }, bl: { value: bloom }, gr: { value: grain }, seed: { value: 0 }, fringe: { value: 0 }, toe: { value: toe } });
    this.base = { vignette, bloom };
    // HUD camera: pixels, centre origin, y up
    this.hudCam = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, -1000, 1000);
  }
  pass(mat, target, clear = true) { this.quad.material = mat; this.r.setRenderTarget(target); if (clear) { this.r.setClearColor(0, 0); this.r.clear(); } this.r.render(this.fsScene, this.cam2); }
  shotAt(t) { return this.shots.find(s => t >= s.from && t < s.to) || this.shots[this.shots.length - 1]; }
  frame(f, samples = 24) {
    const t0 = f / this.fps, shot = this.shotAt(t0 + 1e-6), r = this.r;
    r.setRenderTarget(this.acc); r.setClearColor(0, 0); r.clear();
    for (let k = 0; k < samples; k++) {
      // never sample across a cut
      const t = clamp(t0 + (k + .5) / samples * (shot.shutter ?? this.shutter) / this.fps, shot.from, shot.to - 1e-5);
      shot.update(t, shot);
      const cam = shot.camera; cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const jx = (halton(k + 1, 2) - .5) * 2 / this.width, jy = (halton(k + 1, 3) - .5) * 2 / this.height, P = cam.projectionMatrix.elements;
      let hx = 0, hy = 0;
      if (shot.aperture && cam.isPerspectiveCamera) { // thin lens: move the eye, keep the focus plane still
        const a = 2.39996 * k, q = Math.sqrt((k + .5) / samples) * shot.aperture, fd = shot.focus || cam.position.length(); hx = Math.cos(a) * q; hy = Math.sin(a) * q;
        P[8] -= P[0] * hx / fd; P[9] -= P[5] * hy / fd; cam.translateX(hx); cam.translateY(hy); cam.updateMatrixWorld();
      }
      if (cam.isPerspectiveCamera) { P[8] -= jx; P[9] -= jy; } else { P[12] += jx; P[13] += jy; }
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      if (shot.rig) this.aim(shot.rig, k, samples);
      r.setRenderTarget(this.sub); r.setClearColor(0, 1); r.clear(); r.render(shot.scene, cam);
      if (shot.hud) {
        r.clearDepth(); const h = this.hudCam; h.updateProjectionMatrix(); h.projectionMatrix.elements[12] += jx; h.projectionMatrix.elements[13] += jy;
        h.projectionMatrixInverse.copy(h.projectionMatrix).invert(); r.render(shot.hud, h);
      }
      this.mAdd.uniforms.m.value = this.sub.texture; this.mAdd.uniforms.k.value = 1 / samples; this.pass(this.mAdd, this.acc, false);
    }
    const B = this.mBlur.uniforms; B.m.value = this.acc.texture; B.cut.value = 1.05; B.d.value.set(5 / this.width, 0); this.pass(this.mBlur, this.b1);
    B.m.value = this.b1.texture; B.cut.value = 0; B.d.value.set(0, 5 / this.height); this.pass(this.mBlur, this.b2);
    const o = this.mOut.uniforms; o.m.value = this.acc.texture; o.b.value = this.b2.texture; o.ex.value = shot.exposure ?? 1; o.seed.value = f % 61;
    o.vg.value = shot.vignette ?? this.base.vignette; o.bl.value = shot.bloom ?? this.base.bloom; o.fringe.value = shot.fringe || 0; this.pass(this.mOut, null);
  }
  aim(L, k, n) {
    const a = 2.39996 * k + .5, q = Math.sqrt((k + .5) / n), dir = L.from.clone().normalize(), side = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(side);
    const put = (l, d) => { l.position.copy(L.at).addScaledVector(d, L.dist); l.target.position.copy(L.at); l.target.updateMatrixWorld(); l.updateMatrixWorld(); };
    put(L.key, dir.clone().addScaledVector(side, Math.cos(a) * q * L.size * .16).addScaledVector(up, Math.sin(a) * q * L.size * .16).normalize());
    const e = Math.sqrt((((k * 7) % n) + .5) / n) * .95; put(L.sky, new THREE.Vector3(Math.cos(a) * e, Math.sqrt(1 - e * e), Math.sin(a) * e));
  }
  read(buf) { const g = this.r.getContext(); this.r.setRenderTarget(null); g.readPixels(0, 0, this.width, this.height, g.RGBA, g.UNSIGNED_BYTE, buf); return buf; }
}

/* ---------- running it: preview in a tab, or fed by render.mjs ---------- */
export async function run(film) {
  const q = new URLSearchParams(location.search), post = (p, b) => fetch(p, { method: 'POST', body: b });
  if (q.has('render')) {
    try {
      const n = +q.get('samples') || 24, buf = new Uint8Array(film.width * film.height * 4);
      const list = q.has('at') ? q.get('at').split(',').map(s => Math.round(+s * film.fps)) : null;
      const a = list ? 0 : Math.round((+q.get('from') || 0) * film.fps), b = list ? list.length : Math.round((+q.get('to') || film.duration) * film.fps);
      for (let i = a; i < b; i++) { const f = list ? list[i] : i; film.frame(f, n); await post(`/frame?f=${f}`, film.read(buf)); }
      await post('/done', '');
    } catch (e) { await post('/error', String(e && e.stack || e)); }
    return;
  }
  let t = +q.get('t') || 0, play = !q.has('t'), last = performance.now();
  const bar = document.createElement('input'); Object.assign(bar, { type: 'range', min: 0, max: film.duration, step: 1 / film.fps }); bar.style.cssText = 'position:fixed;left:2%;bottom:14px;width:96%'; document.body.append(bar);
  bar.oninput = () => { play = false; t = +bar.value; film.frame(Math.round(t * film.fps), 8); };
  addEventListener('keydown', e => { if (e.key === ' ') play = !play; });
  const tick = now => { if (play) { t = (t + (now - last) / 1000) % film.duration; bar.value = t; film.frame(Math.round(t * film.fps), 3); } last = now; requestAnimationFrame(tick); };
  film.frame(Math.round(t * film.fps), 12); requestAnimationFrame(tick);
}
