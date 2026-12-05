// The jets, built in code from simple solids: a lathed fuselage, extruded wings and fins, canopy, intakes, nozzles
// with an afterburner flame, and missiles on the rails that disappear as they are fired. Nose toward -z, up +y,
// right wing +x. Each shape is a little table of measurements (metres).
import * as THREE from '../lib/three.module.min.js';
import { JETS } from './data.js?v=2';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.12, ...o });
// a body of revolution along z: prof = [[z, radius], ...] from nose (−z) to tail
function lathe(prof, seg = 20) {
  const pts = prof.map(([z, r]) => new THREE.Vector2(Math.max(0.001, r), -z)).reverse(); // y = −z so the nose ends up at −z; tail first so the faces point out
  const g = new THREE.LatheGeometry(pts, seg); g.rotateX(-Math.PI / 2);
  return g;
}
// a flat plate from a half planform (x ≥ 0) mirrored: pts = [[x, z], ...] going round one half, root first
function plate(pts, thick, mirror = true) {
  const s = new THREE.Shape(); const all = mirror ? [...pts, ...pts.slice().reverse().map(([x, z]) => [-x, z])] : pts;
  all.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, thick / 2, 0);
  return g;
}
// a fin standing up (in the y–z plane): pts = [[z, y], ...]
function fin(pts, thick) {
  const s = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-thick / 2, 0, 0);
  return g;
}

// ---------------------------------------------------------------- the shapes
const SHAPES = {
  f16: { body: [[-7.6, 0], [-6.6, 0.32], [-5.2, 0.6], [-3.5, 0.72], [0, 0.78], [4.5, 0.72], [6.6, 0.55], [7.2, 0.5]],
    wing: [[0.6, -2.8], [1.3, -1.6], [4.95, 1.9], [4.95, 3.0], [0.6, 3.2]], strake: [[0.5, -5.2], [1.05, -2.6], [0.5, -2.6]], wingY: -0.05,
    htail: [[0.6, 4.6], [3.0, 6.3], [3.0, 7.1], [0.6, 7.1]], vtail: [[3.6, 0.5], [6.4, 3.5], [7.3, 3.5], [7.3, 0.5]],
    canopy: [-4.6, 0.62, 1.8], intake: { z: -2.6, y: -0.75, w: 0.95, h: 0.62, len: 4 }, nozzles: [[0, 7.35, 0.5]], rails: [[4.95, 1.9], [3.6, 0.9], [2.4, 0.2]] },
  idf: { body: [[-7.2, 0], [-6.2, 0.3], [-4.8, 0.58], [-3, 0.72], [0, 0.95], [5, 0.95], [6.6, 0.8]],
    wing: [[0.9, -2.2], [1.4, -1.2], [4.5, 1.6], [4.5, 2.6], [0.9, 3.0]], strake: [[0.6, -4.8], [1.2, -2.2], [0.6, -2.2]], wingY: 0,
    htail: [[0.9, 4.6], [3.0, 6.0], [3.0, 6.8], [0.9, 6.8]], vtail: [[3.0, 0.7], [5.9, 3.4], [6.8, 3.4], [6.8, 0.7]],
    canopy: [-4.3, 0.6, 1.7], sideIntakes: { z: -2.4, x: 0.95, y: -0.25, len: 3.6 }, nozzles: [[-0.45, 6.75, 0.42], [0.45, 6.75, 0.42]], rails: [[4.5, 1.6], [3.3, 0.9], [2.2, 0.4]] },
  m2000: { body: [[-7.3, 0], [-6.4, 0.25], [-4.9, 0.55], [-3, 0.75], [0, 0.85], [5, 0.8], [6.9, 0.55]],
    wing: [[0.7, -3.0], [4.55, 3.9], [4.55, 4.4], [0.7, 5.6]], wingY: -0.1,
    vtail: [[2.2, 0.6], [5.6, 4.4], [6.4, 4.4], [6.9, 0.6]],
    canopy: [-4.4, 0.62, 1.8], sideIntakes: { z: -2.2, x: 0.9, y: 0, len: 3.6, cone: true }, nozzles: [[0, 7.0, 0.55]], rails: [[4.4, 3.9], [2.8, 1.8]] },
  f5: { body: [[-7.4, 0], [-6.0, 0.25], [-4.4, 0.5], [-2, 0.62], [3, 0.7], [6.6, 0.6], [7.0, 0.55]],
    wing: [[0.6, -0.6], [4.05, 2.0], [4.05, 2.6], [0.6, 2.8]], strake: [[0.5, -3.4], [0.95, -0.6], [0.5, -0.6]], wingY: -0.2,
    htail: [[0.6, 5.2], [2.4, 6.5], [2.4, 7.0], [0.6, 7.0]], vtail: [[3.6, 0.5], [6.0, 2.9], [6.8, 2.9], [6.8, 0.5]],
    canopy: [-4.0, 0.52, 1.5], sideIntakes: { z: -1.4, x: 0.62, y: 0, len: 2.6 }, nozzles: [[-0.3, 7.05, 0.3], [0.3, 7.05, 0.3]], rails: [[4.05, 2.1]] },
  kestrel: { body: [[-11, 0], [-9.8, 0.4], [-8, 0.8], [-5.5, 1.05], [-2, 1.3], [3, 1.4], [8, 1.3], [10, 1.0]],
    wing: [[1.4, -4.5], [2.5, -2.4], [7.35, 2.6], [7.35, 4.4], [1.4, 5.5]], strake: [[1.0, -8.8], [2.2, -4.5], [1.0, -4.5]], wingY: 0,
    htail: [[1.6, 7.0], [5.0, 9.5], [5.0, 10.9], [1.6, 10.9]], vtails: { x: 1.9, cant: 0.25, pts: [[4.0, 0.9], [8.6, 4.3], [9.9, 4.3], [10.2, 0.9]] },
    canopy: [-7.0, 0.95, 2.4], intake: { z: -3.2, y: -1.25, w: 2.6, h: 0.9, len: 6, twin: true }, nozzles: [[-1.0, 10.6, 0.68], [1.0, 10.6, 0.68]], rails: [[7.35, 2.6], [5.6, 1.6], [3.8, 0.9]] },
  drone: { body: [[-4, 0], [-3.5, 0.35], [-2.5, 0.48], [2, 0.45], [3.8, 0.22], [4.1, 0.1]],
    wing: [[0.3, -0.6], [6.0, -0.2], [6.0, 0.5], [0.3, 0.6]], wingY: 0.2,
    vee: [[2.6, 0.3], [3.9, 2.0], [4.3, 2.0], [4.2, 0.3]], prop: 4.15 },
  cruise: { body: [[-3.1, 0], [-2.8, 0.22], [-2.2, 0.3], [2.8, 0.3], [3.1, 0.2]],
    wing: [[0.2, -0.2], [1.3, 0.3], [1.3, 0.6], [0.2, 0.6]], wingY: 0.1, cross: [[0.2, 2.4], [0.7, 2.9], [0.7, 3.1], [0.2, 3.1]] },
};
// liveries: the main colour, the darker underside / pattern, the fin's band
const LIVERY = {
  blue: { main: '#8d99a6', dark: '#6b7684', band: '#2d5fa8', glass: '#2a3644' },
  ace: { main: '#24272c', dark: '#16181c', band: '#c8202a', glass: '#4a1a1a' },
  red: { main: '#8c8a76', dark: '#5e5f50', band: '#b0302a', glass: '#3a3020' },
  aggr: { main: '#b8a27a', dark: '#6c7a5a', band: '#c84030', glass: '#2a3644' },
  drone: { main: '#c8ccd0', dark: '#9aa0a6', band: '#c8ccd0', glass: '#202428' },
};

export function makeJet(id, side) {
  const T = JETS[id], S = SHAPES[T.shape], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const L = LIVERY[T.black ? 'ace' : T.drone || T.missile ? 'drone' : side === 'blue' ? 'blue' : id === 'f5' ? 'aggr' : 'red'];
  const main = std(L.main), dark = std(L.dark), band = std(L.band, { roughness: 0.5 }), metal = std('#3c3e42', { metalness: 0.8, roughness: 0.35 });
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o; };
  add(lathe(S.body), main);
  if (S.wing) add(plate(S.wing, T.missile ? 0.04 : 0.16), main, 0, S.wingY || 0, 0);
  if (S.strake) add(plate(S.strake, 0.1), main, 0, (S.wingY || 0) + 0.02, 0);
  if (S.htail) add(plate(S.htail, 0.1), dark, 0, 0.05, 0);
  if (S.vtail) { add(fin(S.vtail, 0.14), main); const tip = S.vtail[2]; add(new THREE.BoxGeometry(0.16, 0.5, Math.abs(S.vtail[2][0] - S.vtail[1][0]) + 0.1), band, 0, tip[1] - 0.3, (S.vtail[1][0] + S.vtail[2][0]) / 2); }
  if (S.vtails) for (const sx of [-1, 1]) { const f = add(fin(S.vtails.pts, 0.16), main, sx * S.vtails.x, 0.4, 0); f.rotation.z = -sx * S.vtails.cant; const b = add(new THREE.BoxGeometry(0.18, 0.6, 1.4), band, sx * (S.vtails.x + 1.0), 4.0, 9.2); b.rotation.z = -sx * S.vtails.cant; }
  if (S.vee) for (const sx of [-1, 1]) { const f = add(fin(S.vee, 0.08), main); f.rotation.z = sx * 0.75; }
  if (S.cross) { add(plate(S.cross, 0.05), main); const v = add(fin(S.cross.map(([x, z]) => [z, x]), 0.05), main); v.position.y = -0.05; const v2 = add(fin(S.cross.map(([x, z]) => [z, -x]), 0.05), main); void v2; }
  // the canopy: a stretched dark bubble
  if (S.canopy) { const [cz, cy, cl] = S.canopy; const c = add(new THREE.SphereGeometry(0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(L.glass, { metalness: 0.9, roughness: 0.08, envMapIntensity: 1 }), 0, cy - 0.1, cz); c.scale.set(1.05, 1.0, cl); }
  // intakes
  if (S.intake) { const I = S.intake; const box = add(new THREE.BoxGeometry(I.w, I.h, I.len), dark, 0, I.y + 0.25, I.z + I.len / 2); void box; add(new THREE.BoxGeometry(I.w * 0.9, I.h * 0.8, 0.05), std('#101214'), 0, I.y + 0.25, I.z - 0.01); }
  if (S.sideIntakes) for (const sx of [-1, 1]) { const I = S.sideIntakes; const g = new THREE.CylinderGeometry(0.42, 0.48, I.len, 12, 1, false, 0, Math.PI * 2); g.rotateX(Math.PI / 2); add(g, dark, sx * I.x, I.y, I.z + I.len / 2); if (I.cone) { const cg = new THREE.ConeGeometry(0.28, 0.9, 12); cg.rotateX(-Math.PI / 2); add(cg, metal, sx * I.x, I.y, I.z - 0.2); } }
  // nozzles and their afterburner flames
  const flames = [];
  for (const [nx, nz, nr] of S.nozzles || []) {
    const g = new THREE.CylinderGeometry(nr * 0.9, nr, 1.1, 16, 1, true); g.rotateX(Math.PI / 2); add(g, metal, nx, 0, nz);
    const fg = new THREE.ConeGeometry(nr * 0.82, 1, 16, 1, true); fg.rotateX(Math.PI / 2); fg.translate(0, 0, 0.5);
    const fm = new THREE.MeshBasicMaterial({ color: '#ffb060', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const fl = new THREE.Mesh(fg, fm); fl.position.set(nx, 0, nz + 0.5); body.add(fl);
    const core = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: '#8ab0ff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); core.scale.set(0.55, 0.55, 0.5); fl.add(core);
    flames.push(fl);
  }
  // a propeller on the drone
  let prop = null; if (S.prop) { prop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.06), metal); prop.position.z = S.prop; body.add(prop); }
  // missiles on the rails: IR ones on the outside, radar ones inside
  const rails = [];
  const mk = (radar) => { const g = new THREE.Group(), r = radar ? 0.1 : 0.065, l = radar ? 3.6 : 2.9; const b = new THREE.Mesh(lathe([[-l / 2, 0], [-l / 2 + 0.25, r], [l / 2, r]], 10), std('#e8e8e4', { metalness: 0.2 })); g.add(b); for (const a of [0, Math.PI / 2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(radar ? 0.5 : 0.4, 0.02, 0.35), std('#d0d0cc')); f.rotation.z = a; f.position.z = l / 2 - 0.25; g.add(f); } return g; };
  if (S.rails && !T.missile && !T.drone) {
    const slots = [];
    for (const [x, z] of S.rails) for (const sx of [1, -1]) slots.push([sx * x, z]);
    let ir = T.ir, rad = T.rad;
    for (const [x, z] of slots) {
      if (!ir && !rad) break; const radar = ir === 0 || (rad > 0 && Math.abs(x) < S.rails[0][0] - 0.1 && rad >= ir);
      const m = mk(radar); m.position.set(x, (S.wingY || 0) - (Math.abs(x) > S.rails[0][0] - 0.1 ? 0 : 0.28), z + (radar ? -0.6 : -0.3)); body.add(m);
      rails.push({ m, radar }); if (radar) rad--; else ir--;
    }
  }
  // the size of the model: scale the shape table to the jet's real length
  const box = new THREE.Box3().setFromObject(body), len = box.max.z - box.min.z; body.scale.setScalar(T.len / len);
  root.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });
  return {
    root, flames,
    update(J, t) {
      const ab = J.ab ? 1 : 0, on = J.alive ? 0.35 + J.thr * 0.5 : 0;
      for (const f of flames) { const k = ab ? 3.4 + Math.sin(t * 60 + f.position.x) * 0.3 : on * 0.9; f.scale.set(1, 1, Math.max(0.01, k)); f.material.opacity = ab ? 0.85 : 0.35 * on; f.visible = k > 0.05; f.children[0].visible = ab > 0; }
      if (prop) prop.rotation.z = t * 60;
      // the missiles still on the rails
      let ir = J.ir, rad = J.rad; for (const r of rails) { if (r.radar) r.m.visible = rad-- > 0; else r.m.visible = ir-- > 0; }
    },
  };
}
// a missile in flight (the same as on the rail, a bit bigger so it can be seen)
export function makeMissile(radar) {
  const g = new THREE.Group(), r = radar ? 0.1 : 0.065, l = radar ? 3.6 : 2.9;
  const b = new THREE.Mesh(lathe([[-l / 2, 0], [-l / 2 + 0.25, r], [l / 2, r]], 10), std('#e8e8e4', { metalness: 0.2 })); g.add(b);
  for (const a of [0, Math.PI / 2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(radar ? 0.5 : 0.4, 0.02, 0.35), std('#d0d0cc')); f.rotation.z = a; f.position.z = l / 2 - 0.25; g.add(f); }
  const fl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe0a0', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); fl.position.z = l / 2 + 0.2; fl.scale.set(1, 1, 2.5); g.add(fl);
  g.scale.setScalar(1.6); g.userData.flame = fl;
  return g;
}
