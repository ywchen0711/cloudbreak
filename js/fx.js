// Particles: smoke trails, afterburner heat, missile exhaust, flares, explosions, sparks from hits. Two point clouds,
// one drawn normally (smoke) and one adding light (fire), each a ring buffer of soft round points that grow, drift
// and fade. And the tracers: short bright streaks drawn as line segments.
import * as THREE from '../lib/three.module.min.js';

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
const VS = `attribute float size; attribute vec4 col; varying vec4 vCol; uniform float uScale;
void main(){ vCol = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(size * uScale / -mv.z, 0.0, 400.0); gl_Position = projectionMatrix * mv;
 #include <logdepthbuf_vertex>
}`;
const FS = `uniform sampler2D uTex; varying vec4 vCol;
#include <logdepthbuf_pars_fragment>
void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vCol.rgb, vCol.a * t.a); if (gl_FragColor.a < 0.004) discard;
 #include <logdepthbuf_fragment>
}`;
class Cloud {
  constructor(scene, N, additive, tex) {
    this.N = N; this.i = 0;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N).fill(1);
    this.s0 = new Float32Array(N); this.s1 = new Float32Array(N); this.c0 = new Float32Array(N * 4); this.c1 = new Float32Array(N * 4); this.drag = new Float32Array(N); this.rise = new Float32Array(N);
    this.size = new Float32Array(N); this.col = new Float32Array(N * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('col', new THREE.BufferAttribute(this.col, 4));
    this.mat = new THREE.ShaderMaterial({ vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\n' + VS, fragmentShader: '#include <common>\n' + FS, uniforms: { uTex: { value: tex }, uScale: { value: 600 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 3 : 2; scene.add(this.pts); this.g = g;
  }
  // p: position, v: velocity, life (s), sizes from → to (m), colours from → to [r,g,b,a]
  add(p, v, life, s0, s1, c0, c1, drag = 0.5, rise = 0) {
    const i = this.i; this.i = (i + 1) % this.N;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v ? v.x : 0; this.vel[i * 3 + 1] = v ? v.y : 0; this.vel[i * 3 + 2] = v ? v.z : 0;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.drag[i] = drag; this.rise[i] = rise;
    this.c0.set(c0, i * 4); this.c1.set(c1, i * 4);
  }
  update(dt) {
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt; const k = 1 - Math.max(0, this.life[i]) / this.max[i], d = Math.exp(-this.drag[i] * dt);
      for (let a = 0; a < 3; a++) { this.vel[i * 3 + a] *= d; this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; }
      this.pos[i * 3 + 1] += this.rise[i] * dt;
      this.size[i] = this.life[i] > 0 ? this.s0[i] + (this.s1[i] - this.s0[i]) * k : 0;
      for (let a = 0; a < 4; a++) this.col[i * 4 + a] = this.c0[i * 4 + a] + (this.c1[i * 4 + a] - this.c0[i * 4 + a]) * k;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.size.needsUpdate = true; this.g.attributes.col.needsUpdate = true;
  }
}

export function createFX(scene) {
  const tex = softDot();
  const smoke = new Cloud(scene, 5000, false, tex), fire = new Cloud(scene, 2500, true, tex);
  // tracers: line segments, a ring buffer the combat code fills each frame
  const TN = 600, tp = new Float32Array(TN * 6), tc = new Float32Array(TN * 6);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  const tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  tracers.frustumCulled = false; scene.add(tracers);
  const v = new THREE.Vector3(), R = () => Math.random() - 0.5;
  const FX = {
    smoke, fire,
    setScale(h, fovV) { const s = h / (2 * Math.tan((fovV * Math.PI / 180) / 2)); smoke.mat.uniforms.uScale.value = s; fire.mat.uniforms.uScale.value = s; },
    update(dt) { smoke.update(dt); fire.update(dt); },
    // tracer segments for this frame: list of [ax, ay, az, bx, by, bz, r, g, b]
    tracers(list) {
      const n = Math.min(TN, list.length);
      for (let i = 0; i < n; i++) { const s = list[i]; tp.set(s.slice(0, 6), i * 6); tc.set([s[6], s[7], s[8], s[6] * 0.5, s[7] * 0.4, s[8] * 0.3], i * 6); }
      tg.setDrawRange(0, n * 2); tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true;
    },
    // a damaged or dying jet: black smoke, and fire if it is going down
    trail(p, heavy, burning) {
      smoke.add(p, v.set(R() * 4, R() * 4, R() * 4), heavy ? 5 : 3, heavy ? 3 : 2, heavy ? 22 : 12, [0.12, 0.12, 0.13, heavy ? 0.75 : 0.45], [0.3, 0.3, 0.32, 0], 0.4, 2);
      if (burning) fire.add(p, v.set(R() * 3, R() * 3, R() * 3), 0.5, 3, 1, [1, 0.6, 0.2, 0.9], [0.8, 0.2, 0.05, 0], 1);
    },
    // a missile's exhaust: a bright core and a long white trail that lingers
    exhaust(p, burning) {
      if (burning) fire.add(p, null, 0.12, 1.8, 0.6, [1, 0.85, 0.5, 1], [1, 0.4, 0.1, 0], 0);
      smoke.add(p, v.set(R() * 2, R() * 2, R() * 2), burning ? 6 : 2, 1.2, burning ? 9 : 4, [0.95, 0.95, 0.95, burning ? 0.55 : 0.2], [0.85, 0.86, 0.88, 0], 0.3, 0.6);
    },
    // wingtip vapour when pulling hard in humid air
    vapour(p, vel) { smoke.add(p, vel ? v.copy(vel).multiplyScalar(0.9) : null, 0.35, 0.5, 1.6, [1, 1, 1, 0.35], [1, 1, 1, 0], 1); },
    flare(p, vel) { fire.add(p, v.copy(vel), 0.16, 5, 3, [1, 0.95, 0.75, 1], [1, 0.6, 0.2, 0.4], 0.6); smoke.add(p, v.copy(vel).multiplyScalar(0.3), 3, 1.5, 6, [0.95, 0.95, 0.95, 0.45], [0.9, 0.9, 0.9, 0], 0.5, 0.5); },
    hit(p) { for (let i = 0; i < 6; i++) fire.add(p, v.set(R() * 60, R() * 60, R() * 60), 0.25, 1.5, 0.3, [1, 0.9, 0.5, 1], [1, 0.4, 0.1, 0], 2); smoke.add(p, null, 1.2, 1, 5, [0.2, 0.2, 0.2, 0.6], [0.4, 0.4, 0.4, 0], 1); },
    boom(p, vel, big = 1) {
      for (let i = 0; i < 26 * big; i++) fire.add(p, v.set(R() * 80, R() * 80, R() * 80).multiplyScalar(big).add(vel ? vel.clone().multiplyScalar(0.3) : new THREE.Vector3()), 0.6 + Math.random() * 0.6, 6 * big, 18 * big, [1, 0.8, 0.4, 1], [0.9, 0.2, 0.05, 0], 2.5);
      for (let i = 0; i < 18 * big; i++) smoke.add(p, v.set(R() * 40, R() * 40, R() * 40).multiplyScalar(big), 4 + Math.random() * 3, 6 * big, 30 * big, [0.1, 0.1, 0.1, 0.85], [0.35, 0.35, 0.35, 0], 1.2, 3);
      for (let i = 0; i < 16; i++) fire.add(p, v.set(R() * 300, R() * 300, R() * 300), 1.2, 1.2, 0.5, [1, 0.8, 0.4, 1], [1, 0.3, 0.1, 0], 0.8, -8);
    },
    // a jet hitting the ground or the sea
    splash(p, sea) {
      if (sea) for (let i = 0; i < 30; i++) smoke.add(p, v.set(R() * 30, 20 + Math.random() * 60, R() * 30), 3, 4, 14, [0.95, 0.97, 1, 0.8], [0.9, 0.95, 1, 0], 1.5, -10);
      FX.boom(p, null, 1.4);
    },
  };
  return FX;
}
