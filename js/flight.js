// How a fighter flies. A point mass with lift, drag, thrust and weight. The stick commands load factor (G) and roll
// rate, as a fly-by-wire fighter's does: centred, it holds 1 G; pulled, it asks for up to the G limit, but never more
// lift than the wing can give at this speed, so a slow jet cannot turn and starts to sink. Lift acts along the jet's
// own "up"; the nose follows the flight path (plus a little angle of attack, drawn but not flown). Drag grows with G
// (induced drag) and near Mach 1 (the transonic rise). The afterburner above 95% throttle. Thin air up high.
import * as THREE from '../lib/three.module.min.js';
import { JETS, KT, FT } from './data.js';
import { terrainH } from './world.js';

export const D2R = Math.PI / 180, R2D = 180 / Math.PI, G = 9.81;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), Zp = new THREE.Vector3(0, 0, -1);

export const groundAt = (x, z) => (Math.abs(x) < 6000 && Math.abs(z) < 6000 ? 0 : Math.max(0, terrainH(x, z)));

// o: { pos, hdg (rad, 0 = north/-z, + east), pitch, speed (m/s), side: 'blue' | 'red', name }
export function createJet(id, o = {}) {
  const T = JETS[id];
  const J = {
    id, T, side: o.side || 'red', name: o.name || T.short, pos: (o.pos || new THREE.Vector3(0, 3000, 0)).clone(), vel: new THREE.Vector3(),
    quat: new THREE.Quaternion(), f: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(),
    p: 0, thr: o.thr ?? 0.8, ab: false, n: 1, g: 1, alphaVis: 0, ias: 0, mach: 0, alt: 0, agl: 0, stall: false, spdKt: 0,
    hp: T.hp, alive: true, deadT: 0, crashed: false, smoke: 0,
    ammo: T.gun, ir: T.ir, rad: T.rad, flares: T.flares, t: 0, maxG: 1,
  };
  const hdg = o.hdg || 0, pitch = o.pitch || 0;
  J.quat.setFromEuler(new THREE.Euler(pitch, -hdg, 0, 'YXZ'));
  basis(J);
  J.vel.copy(J.f).multiplyScalar(o.speed || 220);
  J.step = (dt, I) => step(J, dt, I);
  return J;
}
export function basis(J) { J.f.set(0, 0, -1).applyQuaternion(J.quat); J.up.set(0, 1, 0).applyQuaternion(J.quat); J.right.set(1, 0, 0).applyQuaternion(J.quat); }
export const heading = (J) => Math.atan2(J.f.x, -J.f.z);                    // where the nose points, 0 = north
export const pitchOf = (J) => Math.asin(clamp(J.f.y, -1, 1));
// bank: + right wing down
export const rollOf = (J) => { const flatR = new THREE.Vector3(-J.f.z, 0, J.f.x); if (flatR.lengthSq() < 1e-6) return 0; flatR.normalize(); const upFlat = new THREE.Vector3().crossVectors(flatR, J.f); return Math.atan2(-J.right.dot(upFlat), J.right.dot(flatR)) * -1; };

// I: { pitch -1..1 (+ pulls), roll -1..1 (+ right), yaw -1..1, thr 0..1 (target), ab (bool), brake (bool) }
function step(J, dt, I) {
  const T = J.T; J.t += dt;
  basis(J);
  const alt = J.pos.y, rho = 1.225 * Math.exp(-Math.max(0, alt) / 8500), V = Math.max(1, J.vel.length()), vhat = tmpV.copy(J.vel).divideScalar(V);
  const q = 0.5 * rho * V * V, wl = T.mass * G;
  J.mach = V / (340.3 - Math.min(45, alt * 0.004)); J.ias = V * Math.sqrt(rho / 1.225); J.spdKt = J.ias / KT; J.alt = alt;
  // ---- controls (a dead jet's controls go limp: it spirals down)
  const pIn = J.alive ? clamp(I.pitch || 0, -1, 1) : -0.2, rIn = J.alive ? clamp(I.roll || 0, -1, 1) : 0.35, yIn = J.alive ? clamp(I.yaw || 0, -1, 1) : 0;
  // ---- the load factor asked for, and what the wing can give
  const nAvail = (q * T.S * T.clmax) / wl, nMax = Math.min(T.gmax, nAvail);
  const nCmd = pIn >= 0 ? 1 + pIn * (T.gmax - 1) : 1 + pIn * 4;             // centred: 1 G; full pull: the G limit; full push: -3 G
  J.stall = nCmd > nAvail && nAvail < T.gmax;
  const n = clamp(nCmd, -Math.min(3, nAvail * 0.6), nMax);
  J.n = n;
  // ---- lift (along the jet's up, square to the airflow), side force from the rudder, gravity, thrust, drag
  const lift = new THREE.Vector3().copy(J.up).addScaledVector(vhat, -J.up.dot(vhat)).normalize().multiplyScalar(n * G);
  const side = new THREE.Vector3().copy(J.right).multiplyScalar(yIn * 0.35 * G * Math.min(1, V / 150));
  const CL = (n * wl) / Math.max(1, q * T.S);
  const transonic = J.mach > 0.88 ? 1 + 2.6 * Math.min(1, (J.mach - 0.88) / 0.35) - 0.9 * Math.max(0, J.mach - 1.23) : 1;
  const D = q * T.S * (T.cd0 * transonic + T.k * CL * CL + (J.alive ? 0 : 0.05) + (I.brake ? 0.06 : 0));
  if (J.alive) J.thr += clamp((I.thr ?? J.thr) - J.thr, -dt * 0.8, dt * 0.8); else J.thr = 0;
  J.ab = J.alive && (J.thr > 0.95 || !!I.ab);
  const thrust = (J.ab ? T.ab : T.mil * clamp(J.thr / 0.95, 0, 1)) * Math.pow(rho / 1.225, 0.7);
  const acc = lift.add(side).addScaledVector(J.f, thrust / T.mass).addScaledVector(vhat, -D / T.mass);
  acc.y -= G;
  J.vel.addScaledVector(acc, dt); J.pos.addScaledVector(J.vel, dt);
  J.g = n; J.maxG = Math.max(J.maxG, n); J.alphaVis = clamp(CL / 5.2, -0.1, 0.45);
  // ---- the attitude: roll at the commanded rate, then swing the nose onto the new flight path
  const rollMax = T.roll * D2R * clamp(V / 130, 0.25, 1);
  J.p += (rIn * rollMax - J.p) * Math.min(1, dt / 0.12);
  tmpQ.setFromAxisAngle(Zp, J.p * dt); J.quat.multiply(tmpQ);
  basis(J);
  const newDir = J.vel.clone().normalize();
  tmpQ.setFromUnitVectors(J.f, newDir); J.quat.premultiply(tmpQ).normalize();
  basis(J);
  // ---- the ground
  const gnd = groundAt(J.pos.x, J.pos.z); J.agl = J.pos.y - gnd;
  if (J.agl < 2) { J.crashed = true; J.alive = false; J.hp = 0; J.pos.y = gnd + 2; J.vel.multiplyScalar(0); }
  if (!J.alive) { J.deadT += dt; J.smoke = 1; }
}

export function damage(J, dmg) {
  if (!J.alive) return false;
  J.hp -= dmg; if (J.hp <= J.T.hp * 0.4) J.smoke = Math.max(J.smoke, 0.5);
  if (J.hp <= 0) { J.hp = 0; J.alive = false; return true; }
  return false;
}
export { KT, FT };
