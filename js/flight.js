// How a fighter flies. A point mass with lift, drag, thrust and weight. The stick commands load factor (G) and roll
// rate, as a fly-by-wire fighter's does: centred, it holds 1 G; pulled, it asks for up to the G limit, but never more
// lift than the wing can give at this speed, so a slow jet cannot turn and starts to sink. Lift acts along the jet's
// own "up"; the nose follows the flight path (plus a little angle of attack, drawn but not flown). Drag grows with G
// (induced drag) and near Mach 1 (the transonic rise). The afterburner above 95% throttle. Thin air up high.
import * as THREE from '../lib/three.module.min.js';
import { JETS, KT, FT } from './data.js?v=2';
import { terrainH } from './world.js?v=2';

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
  J.arcade = o.arcade ?? FLIGHT.arcade; J.assist = false;
  J.step = (dt, I) => (J.easy ? easyStep(J, dt, I) : J.arcade ? arcadeStep(J, dt, I) : step(J, dt, I));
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

// ================================================================ arcade flying (the default)
// Easier and livelier than the real thing: the stick turns the nose at a steady rate, a banked jet turns by itself
// (and, for the player, levels its wings when the stick is let go), the throttle sets the speed, climbing costs a
// little speed and diving gives some back, and there is no stall. G is worked out only for the HUD and the vapour.
export const FLIGHT = { arcade: true };
const tq = new THREE.Quaternion(), WUP = new THREE.Vector3(0, 1, 0), RX = new THREE.Vector3(1, 0, 0), RY = new THREE.Vector3(0, 1, 0);
function arcadeStep(J, dt, I) {
  const T = J.T; J.t += dt; basis(J);
  const alive = J.alive, pIn = alive ? clamp(I.pitch || 0, -1, 1) : -0.25, rIn = alive ? clamp(I.roll || 0, -1, 1) : 0.4, yIn = alive ? clamp(I.yaw || 0, -1, 1) : 0;
  let V = J.vel.length(); const agile = clamp(V / 170, 0.55, 1);
  // the stick: pitch, roll and yaw rates (smoothed so the jet eases in and out of a move)
  J.pr = (J.pr || 0) + ((pIn >= 0 ? pIn : pIn * 0.8) * T.gmax * 5 * D2R * agile - (J.pr || 0)) * Math.min(1, dt * 7);
  J.p += (rIn * T.roll * 0.75 * D2R - J.p) * Math.min(1, dt * 9);
  J.yr = (J.yr || 0) + (yIn * 22 * D2R - (J.yr || 0)) * Math.min(1, dt * 5);
  const bank = Math.asin(clamp(-J.right.y, -1, 1)), upright = J.up.y > 0.15;
  // the player's wing leveller: stick centred, wings come back level (not while pulling through a loop)
  let roll = J.p;
  if (J.assist && alive && Math.abs(rIn) < 0.1 && Math.abs(pIn) < 0.35) roll += (upright ? -bank : (bank > 0 ? 1 : -1) * (Math.PI - Math.abs(bank))) * 2.2;
  tq.setFromAxisAngle(RX, J.pr * dt); J.quat.multiply(tq);                // nose up / down
  tq.setFromAxisAngle(Zp, roll * dt); J.quat.multiply(tq);                // roll
  tq.setFromAxisAngle(RY, -J.yr * dt); J.quat.multiply(tq);               // rudder
  // a banked jet turns round the world's up, as if the pilot held a little back pressure
  const turn = (upright ? Math.sin(bank) : 0) * 0.62 * (T.gmax / 9) * agile;
  tq.setFromAxisAngle(WUP, -turn * dt); J.quat.premultiply(tq);
  J.quat.normalize(); basis(J);
  // speed: what the throttle asks for, less when climbing, more when diving
  const tw = (T.ab / 9.81) / T.mass, vMil = 150 + 150 * clamp(tw / 1.1, 0.5, 1.2), vAb = vMil + 70;
  if (alive) J.thr += clamp((I.thr ?? J.thr) - J.thr, -dt * 0.8, dt * 0.8); else J.thr = 0;
  J.ab = alive && (J.thr > 0.95 || !!I.ab);
  const want = !alive ? V : J.ab ? vAb : 110 + (vMil - 110) * clamp(J.thr / 0.95, 0, 1);
  const climb = -9.81 * J.f.y * 0.55, hard = Math.abs(J.pr) * 18 + Math.abs(turn) * 12;
  V += (clamp(want - V, -30, 22) + climb - hard - (I.brake ? 60 : 0)) * dt;
  V = clamp(V, alive ? 100 : 60, 420);
  if (!alive) J.vel.y -= 9.81 * dt;
  J.vel.copy(J.f).multiplyScalar(V); if (!alive) J.vel.y -= J.deadT * 25;
  J.pos.addScaledVector(J.vel, dt);
  // what the gauges show
  const rho = 1.225 * Math.exp(-Math.max(0, J.pos.y) / 8500);
  J.mach = V / (340.3 - Math.min(45, J.pos.y * 0.004)); J.ias = V * Math.sqrt(rho / 1.225); J.spdKt = J.ias / KT; J.alt = J.pos.y;
  J.n = clamp(1 + (Math.abs(J.pr) + Math.abs(turn)) * V / 9.81 * (J.pr < 0 ? -1 : 1), -3, T.gmax); J.g = J.n; J.maxG = Math.max(J.maxG, J.n); J.stall = false; J.alphaVis = 0;
  const gnd = groundAt(J.pos.x, J.pos.z); J.agl = J.pos.y - gnd;
  if (J.agl < 2) { J.crashed = true; J.alive = false; J.hp = 0; J.pos.y = gnd + 2; J.vel.multiplyScalar(0); }
  if (!J.alive) { J.deadT += dt; J.smoke = 1; }
}

// ================================================================ easy flying (the player's default): like a shooting game
// Up and down climb and dive, left and right turn; the jet banks only for the look and never goes upside down; the
// speed holds by itself (boost / slow); it pulls up on its own before the ground.
// I: { x -1..1 (turn), y -1..1 (+ climb), boost, slow }
function easyStep(J, dt, I) {
  const T = J.T; J.t += dt;
  if (J.h == null) { basis(J); J.h = Math.atan2(J.f.x, -J.f.z); J.th = Math.asin(clamp(J.f.y, -1, 1)); J.bank = 0; J.hr = 0; J.tr = 0; }
  const alive = J.alive, agile = T.gmax / 9;
  let x = alive ? clamp(I.x || 0, -1, 1) : 0.3, y = alive ? clamp(I.y || 0, -1, 1) : -0.6;
  // the ground: pull up by itself
  const gnd = groundAt(J.pos.x, J.pos.z); J.agl = J.pos.y - gnd;
  if (alive && J.agl < 260 && J.th < 0.05) y = Math.max(y, clamp((260 - J.agl) / 120, 0.3, 1));
  J.hr += (x * 62 * D2R * agile - J.hr) * Math.min(1, dt * 6);           // turn rate
  J.tr += (y * 48 * D2R * agile - J.tr) * Math.min(1, dt * 6);           // climb rate
  J.h += J.hr * dt; J.th = clamp(J.th + J.tr * dt, -70 * D2R, 70 * D2R);
  if (Math.abs(J.th) >= 70 * D2R - 1e-3) J.tr = 0;
  J.bank += (J.hr / (62 * D2R) * 1.1 - J.bank) * Math.min(1, dt * 5);   // banked for the look, by how hard it turns
  J.quat.setFromEuler(new THREE.Euler(J.th, -J.h, -J.bank, 'YXZ')); basis(J);
  // speed
  if (alive) J.thr += clamp((I.boost ? 1 : I.slow ? 0.3 : 0.75) - J.thr, -dt * 1.2, dt * 1.2); else J.thr = 0;
  J.ab = alive && J.thr > 0.95;
  const want = 150 + J.thr * 150 + (J.ab ? 50 : 0);
  let V = J.vel.length(); V += clamp(want - V, -60, 45) * dt; V = clamp(V, 120, 400);
  J.vel.copy(J.f).multiplyScalar(V); if (!alive) { J.vel.y -= 30 + J.deadT * 30; }
  J.pos.addScaledVector(J.vel, dt);
  const rho = 1.225 * Math.exp(-Math.max(0, J.pos.y) / 8500);
  J.mach = V / (340.3 - Math.min(45, J.pos.y * 0.004)); J.ias = V * Math.sqrt(rho / 1.225); J.spdKt = J.ias / KT; J.alt = J.pos.y;
  J.n = clamp(1 + Math.hypot(J.hr, J.tr) * V / 9.81, 1, T.gmax); J.g = J.n; J.maxG = Math.max(J.maxG, J.n); J.stall = false; J.p = 0;
  J.agl = J.pos.y - gnd;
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
