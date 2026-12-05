// The fight: every jet (yours, your wingman's, theirs), the bullets, missiles and flares, and the pilots flying the
// computer's jets. No three.js scene here, only the numbers, so it can run headless in a test.
//
// The pilots: pick the nearest enemy; bank so the lift points at him and pull (lead pursuit when he is ahead, lag
// when about to overshoot); break hard across a missile's path and drop flares; pull up before the ground; shoot the
// gun when the pipper is on, a missile when it has a lock. Skill sets how hard they pull, how fast they react, how
// well they aim and whether they see a missile coming.
import * as THREE from '../lib/three.module.min.js';
import { WEAPONS, KT } from './data.js?v=2';
import { createJet, damage, clamp, G, D2R, basis } from './flight.js?v=2';

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), qi = new THREE.Quaternion();
const W = WEAPONS;
export const ARENA = 42000;                                                  // beyond this from the airport: turn back

export function createCombat(o = {}) {
  const C = { jets: [], bullets: [], missiles: [], flares: [], events: [], t: 0, rnd: o.rnd || Math.random, goal: o.goal, leaked: 0, shots: { gun: 0, hit: 0, msl: 0, mslHit: 0 } };
  C.add = (id, opt) => { const J = createJet(id, opt); J.skill = opt.skill ?? 0.5; J.ai = opt.ai !== false; J.brain = { react: 0, mode: 'fight', lock: 0, lockT: null, fireCd: 2 + C.rnd() * 3, gunCd: 0, flareCd: 0, jink: 0, wp: opt.wp || null }; J.lockOn = 0; J.locked = false; J.target = null; J.hits = 0; J.kills = 0; J.player = !!opt.player; J.flareT = 0; J.gunT = 0; J.warn = null; J.alt0 = opt.pos.y; C.jets.push(J); return J; };
  C.enemiesOf = (J) => C.jets.filter((k) => k.side !== J.side && k.alive);
  C.step = (dt, inputs) => step(C, dt, inputs);
  // player actions
  C.fireMissile = (J, kind) => fireMissile(C, J, kind);
  C.dropFlares = (J) => dropFlares(C, J);
  C.cycleTarget = (J) => { const list = sortedTargets(C, J); if (!list.length) { J.target = null; return; } const i = list.indexOf(J.target); J.target = list[(i + 1) % list.length]; J.lockOn = 0; J.locked = false; };
  return C;
}
// targets in front first, then by distance
function sortedTargets(C, J) {
  return C.enemiesOf(J).map((k) => { v1.subVectors(k.pos, J.pos); const d = v1.length(); return { k, s: d * (1.6 - v1.normalize().dot(J.f)) }; }).sort((a, b) => a.s - b.s).map((e) => e.k);
}
export function offBore(J, P) { v1.subVectors(P, J.pos); const d = v1.length(); return d < 1 ? 0 : Math.acos(clamp(v1.dot(J.f) / d, -1, 1)); }
// where to point the nose so the bullets meet the target: its position after the bullets' flight, less gravity drop
export function leadPoint(J, T, out = new THREE.Vector3()) {
  let t = J.pos.distanceTo(T.pos) / (W.gun.speed + 50);
  for (let i = 0; i < 3; i++) { out.copy(T.pos).addScaledVector(T.vel, t).addScaledVector(J.vel, -t); t = out.distanceTo(J.pos) / W.gun.speed; }
  out.y += 0.5 * G * t * t; return out;
}

function step(C, dt, inputs) {
  C.t += dt;
  for (const J of C.jets) {
    if (J.ai && J.alive) think(C, J, dt);
    const I = J.ai ? J.brain.I || {} : inputs || {};
    const wasAlive = J.alive; J.step(dt, I);
    if (wasAlive && !J.alive && J.crashed) C.events.push({ k: 'crash', J, sea: true });
    if (!J.alive && !J.crashed && J.agl < 4) { J.crashed = true; C.events.push({ k: 'crash', J }); }
    // the gun
    J.gunT -= dt;
    if (J.alive && (I.gun) && J.ammo > 0 && J.gunT <= 0) {
      while (J.gunT <= 0 && J.ammo > 0) {
        J.gunT += 1 / W.gun.rate; J.ammo--; if (J.player) C.shots.gun++;
        const s = W.gun.spread * (J.player ? 1 : 1.5 + (1 - J.skill) * 3);
        const dir = v2.copy(J.f).add(v3.set((C.rnd() - 0.5) * s, (C.rnd() - 0.5) * s, (C.rnd() - 0.5) * s)).normalize();
        // easy mode: the bullets bend onto a target that is almost under the cross
        if (J.aimAssist && J.target && J.target.alive && J.pos.distanceTo(J.target.pos) < 1600) { const lp = leadPoint(J, J.target, new THREE.Vector3()); if (offBore(J, lp) < 7 * D2R) dir.subVectors(lp, J.pos).normalize().add(v3.set((C.rnd() - 0.5) * s, (C.rnd() - 0.5) * s, (C.rnd() - 0.5) * s)).normalize(); }
        const muzzle = J.pos.clone().addScaledVector(J.f, J.T.len * 0.3).addScaledVector(J.right, J.T.shape === 'f16' ? 0.6 : 0);
        C.bullets.push({ p: muzzle, v: dir.clone().multiplyScalar(W.gun.speed).add(J.vel), life: W.gun.life, from: J, tracer: (J.ammo % 3) === 0 });
      }
      J.firing = true;
    } else J.firing = false;
    // locking: the seeker (or radar) on the chosen target
    if (J.alive) lockStep(C, J, dt, I);
    J.flareT = Math.max(0, J.flareT - dt);
    // the edge of the area: the computer's jets just turn back; yours is told to
    J.out = Math.hypot(J.pos.x, J.pos.z) > ARENA;
  }
  // bullets: move, test against every other jet along the segment
  for (const b of C.bullets) {
    const a = b.p.clone(); b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); b.life -= dt; b.prev = a;
    for (const J of C.jets) {
      if (J === b.from || !J.alive || J.side === b.from.side) continue;
      const r = J.T.len * 0.42 + 2; if (J.pos.distanceToSquared(b.p) > (b.v.length() * dt + r) ** 2) continue;
      // closest approach of the segment a→b.p to the jet
      v1.subVectors(b.p, a); const L2 = v1.lengthSq(); v2.subVectors(J.pos, a); const t = clamp(v2.dot(v1) / L2, 0, 1); v3.copy(a).addScaledVector(v1, t);
      if (v3.distanceTo(J.pos) < r) { b.life = 0; hit(C, J, W.gun.dmg, b.from, 'gun', v3.clone()); if (b.from.player) C.shots.hit++; break; }
    }
  }
  C.bullets = C.bullets.filter((b) => b.life > 0 && b.p.y > 0);
  // flares: fall and burn out
  for (const f of C.flares) { f.v.y -= G * dt; f.v.multiplyScalar(Math.exp(-dt * 1.2)); f.p.addScaledVector(f.v, dt); f.life -= dt; }
  C.flares = C.flares.filter((f) => f.life > 0);
  // missiles
  for (const m of C.missiles) missileStep(C, m, dt);
  C.missiles = C.missiles.filter((m) => m.life > 0);
  // the threat warning on each jet: missiles guiding on it
  for (const J of C.jets) { J.warn = null; for (const m of C.missiles) if (m.target === J && m.guiding && m.life > 0) { const d = m.p.distanceTo(J.pos); if (!J.warn || d < J.warn.d) J.warn = { d, m }; } }
  // the drones and cruise missiles reaching the coast or the airport
  for (const J of C.jets) if (J.alive && J.brain.wp && J.brain.goalHit && J.brain.goalHit(J)) { J.alive = false; J.hp = 0; J.leaked = true; C.leaked++; C.events.push({ k: 'leak', J }); }
}

function hit(C, J, dmg, from, how, at) {
  const killed = damage(J, dmg); C.events.push({ k: 'hit', J, from, how, at });
  if (killed) { from.kills++; C.events.push({ k: 'kill', J, from, how }); }
}

// ---------------------------------------------------------------- locks
function lockStep(C, J, dt, I) {
  const kind = J.ai ? J.brain.wpn : I.wpn; J.lockKind = kind;
  if (J.target && !J.target.alive) { J.target = null; J.lockOn = 0; J.locked = false; }
  if (J.player && !J.target) { const s = sortedTargets(C, J); J.target = s[0] || null; }
  if (J.autoTarget) { J.retarget = (J.retarget || 0) - dt; if (J.retarget <= 0) { J.retarget = 0.5; const best = sortedTargets(C, J)[0]; if (best && best !== J.target && (!J.target || offBore(J, best.pos) + 0.15 < offBore(J, J.target.pos))) { J.target = best; J.lockOn = 0; J.locked = false; } } }
  if (!J.target || (kind !== 'ir' && kind !== 'rad')) { J.lockOn = 0; J.locked = false; return; }
  const w = W[kind], d = J.pos.distanceTo(J.target.pos), ang = offBore(J, J.target.pos) / D2R;
  const inCone = ang < w.cone && d < w.range && d > w.min * 0.5;
  if (inCone) J.lockOn = Math.min(1, J.lockOn + dt / w.lock); else J.lockOn = Math.max(0, J.lockOn - dt * 2);
  J.locked = J.lockOn >= 1;
  J.inRange = d < w.range && d > w.min;
}

// ---------------------------------------------------------------- missiles
function fireMissile(C, J, kind) {
  if (!J.alive) return null;
  if (kind === 'ir' && J.ir <= 0) return null; if (kind === 'rad' && J.rad <= 0) return null;
  const w = W[kind]; if (kind === 'ir') J.ir--; else J.rad--;
  const tgt = J.locked && J.target ? J.target : null;
  const m = { kind, w, p: J.pos.clone().addScaledVector(J.up, -1.2), v: J.vel.clone().addScaledVector(J.up, -8), dir: J.f.clone(), t: 0, life: w.life, from: J, target: tgt, guiding: !!tgt, decoyed: false, seenFlares: new Set() };
  C.missiles.push(m); if (J.player) C.shots.msl++;
  C.events.push({ k: 'launch', J, m, kind });
  J.lockOn = 0; J.locked = false;
  return m;
}
function missileStep(C, m, dt) {
  m.t += dt; m.life -= dt;
  if (m.life <= 0) { C.events.push({ k: 'expire', m }); return; }
  const V = m.v.length(), burning = m.t < m.w.burn;
  // thrust along its nose while the motor burns, drag always
  const rho = 1.225 * Math.exp(-Math.max(0, m.p.y) / 8500);
  let acc = v1.copy(m.dir).multiplyScalar(burning ? m.w.accel : 0);
  acc.addScaledVector(m.v, -(0.0001 * rho / 1.225) * V);                    // drag ~ V² (about 60 m/s² at Mach 2.4 low down)
  acc.y -= G * 0.4;                                                          // (it flies some lift against gravity)
  // guidance: proportional navigation toward the target (or a flare it has been fooled by)
  const T = m.decoyed ? m.decoyed : m.target;
  if (T && m.guiding && m.t > 0.25) {
    const tp = T.pos ?? T.p, tv = T.vel ?? T.v;           // a jet (pos, vel) or a flare (p, v)
    const r = v2.subVectors(tp, m.p), dist = r.length(), vr = v3.subVectors(tv, m.v);
    // the seeker's field of view: lose the target if it gets behind the missile's nose
    if (r.dot(m.dir) / dist < Math.cos(70 * D2R)) { m.guiding = false; C.events.push({ k: 'lost', m, dist }); }
    else {
      const omega = new THREE.Vector3().crossVectors(r, vr).divideScalar(Math.max(1, dist * dist));
      // a = N * Vc * (omega × r̂) — the classic form
      const rhat = r.clone().normalize(), Vc = -vr.dot(rhat);
      const a = new THREE.Vector3().crossVectors(omega, rhat).multiplyScalar(-4 * Math.max(Vc, 100)).negate();
      a.addScaledVector(m.dir, -a.dot(m.dir));
      const amax = m.w.g * G * clamp(V / 400, 0.3, 1); if (a.length() > amax) a.setLength(amax);
      acc.add(a);
      // proximity fuse
      if (dist < m.w.fuse || (dist < m.w.fuse * 3 && r.dot(m.v) < 0)) {
        m.life = 0;
        if (!m.decoyed && T.alive !== undefined) {
          const dmg = m.w.dmg * (dist < m.w.fuse ? 1 : 0.55) * (T.player ? 0.8 : 1);
          if (T.alive) { hit(C, T, dmg, m.from, m.kind, m.p.clone()); if (m.from.player) C.shots.mslHit++; }
        }
        C.events.push({ k: 'det', m, at: m.p.clone(), hitJet: !m.decoyed });
        return;
      }
    }
  }
  // flares: each new flare the seeker sees may pull it off
  if (m.target && !m.decoyed && m.guiding) {
    for (const f of C.flares) {
      if (f.owner !== m.target || m.seenFlares.has(f)) continue; m.seenFlares.add(f);
      if (f.p.distanceTo(m.p) > 6000) continue;
      if (C.rnd() < m.w.decoy * (m.target.ai ? 0.5 + m.target.skill * 0.7 : 1.2)) { m.decoyed = f; C.events.push({ k: 'decoy', m }); break; }
    }
  }
  m.v.addScaledVector(acc, dt);
  if (m.v.length() > m.w.top) m.v.setLength(m.w.top);
  m.dir.copy(m.v).normalize();
  m.p.addScaledVector(m.v, dt);
  if (m.p.y < 1 || (!burning && V < 160)) { m.life = 0; C.events.push({ k: 'det', m, at: m.p.clone(), ground: m.p.y < 1 }); }
}
function dropFlares(C, J) {
  if (!J.alive || J.flares <= 0 || J.flareT > 0) return false;
  J.flares--; J.flareT = 0.45;
  for (let i = 0; i < 2; i++) C.flares.push({ p: J.pos.clone().addScaledVector(J.up, -1), v: J.vel.clone().multiplyScalar(0.6).addScaledVector(J.up, -25).addScaledVector(J.right, (i ? 1 : -1) * 18), life: 3.2, owner: J });
  C.events.push({ k: 'flare', J });
  return true;
}

// ---------------------------------------------------------------- the computer's pilots
// steer toward a world point: bank so the point lies "above" the canopy, and pull in proportion to the angle off the nose
function steerTo(J, P, gUse, out) {
  qi.copy(J.quat).invert();
  const loc = v1.subVectors(P, J.pos).applyQuaternion(qi);             // in the jet's frame: x right, y up, −z ahead
  const d = loc.length() || 1; const ahead = -loc.z / d, ang = Math.acos(clamp(ahead, -1, 1));
  let rollErr = Math.atan2(loc.x, loc.y);                               // 0 when the point is straight up from the canopy
  if (ang < 8 * D2R) rollErr = Math.atan2(loc.x, Math.abs(loc.y) + d * 0.02) * 0.5; // nearly ahead: small corrections
  out.roll = clamp(rollErr * 2.2, -1, 1);
  const align = Math.cos(clamp(rollErr, -Math.PI / 2, Math.PI / 2));
  out.pitch = clamp((ang / (25 * D2R)) * align, -0.3, 1) * gUse * (Math.abs(rollErr) < 1.2 ? 1 : 0.25);
  return ang;
}
function think(C, J, dt) {
  const B = J.brain, I = B.I || (B.I = { pitch: 0, roll: 0, yaw: 0, thr: 0.9, gun: false, wpn: 'gun' });
  const sk = J.skill;
  B.react -= dt; B.fireCd -= dt; B.gunCd -= dt; B.flareCd -= dt;
  I.gun = false;
  // ---- the drones and cruise missiles: fly to the goal, low, weaving a little
  if (B.wp) {
    const want = v3.copy(B.wp); want.y = B.wpAlt; const tmp = {};
    steerTo(J, want, 0.35, tmp); I.roll = tmp.roll; I.pitch = tmp.pitch * 0.6 + clamp((B.wpAlt - J.pos.y) / 300, -0.3, 0.3);
    I.thr = 0.9; return;
  }
  // ---- choose a target every couple of seconds
  if (!J.target || !J.target.alive || B.react <= 0) {
    const foes = C.enemiesOf(J).filter((k) => !k.T.drone || J.side === 'blue');
    let best = null, bs = 1e12; for (const k of foes) { const s = J.pos.distanceTo(k.pos) * (k.player ? 0.8 : 1) * (k.T.missile ? 0.5 : 1); if (s < bs) { bs = s; best = k; } }
    J.target = best; B.react = 2 + C.rnd() * 2;
  }
  const T = J.target, gUse = 0.55 + sk * 0.45;
  // ---- survival first: the ground, the edge of the area
  const fallT = J.vel.y < 0 ? J.agl / -J.vel.y : 99;
  if (J.agl < 500 || fallT < 6) { const up = v3.copy(J.pos).addScaledVector(J.vel, 1).setY(J.pos.y + 3000); const o = {}; steerTo(J, up, 1, o); I.roll = o.roll; I.pitch = Math.max(0.6, o.pitch); I.thr = 1; return; }
  if (Math.hypot(J.pos.x, J.pos.z) > ARENA * 0.92) { const o = {}; steerTo(J, v3.set(0, 3500, 0), gUse, o); I.roll = o.roll; I.pitch = o.pitch; I.thr = 1; return; }
  // ---- a missile coming: break across it, flares, full power
  if (J.warn && C.rnd() < 0.3 + sk * 0.7 && J.warn.d < 2500 + sk * 3000) {
    const m = J.warn.m; v2.subVectors(m.p, J.pos).normalize(); const side = v3.crossVectors(v2, J.up).normalize();
    const away = J.pos.clone().addScaledVector(side, 3000).addScaledVector(J.up, 400);
    const o = {}; steerTo(J, away, 1, o); I.roll = o.roll; I.pitch = 1; I.thr = 1;
    if (B.flareCd <= 0 && J.warn.d < 1800 + sk * 1500) { if (dropFlares(C, J)) B.flareCd = 0.6 + (1 - sk) * 1.2; }
    return;
  }
  if (!T) { const o = {}; steerTo(J, v3.set(0, 3500, 0), 0.4, o); I.roll = o.roll; I.pitch = o.pitch; I.thr = 0.8; return; }
  // ---- the fight
  const d = J.pos.distanceTo(T.pos), off = offBore(J, T.pos);
  const tAspect = Math.acos(clamp(v1.subVectors(J.pos, T.pos).normalize().dot(T.f), -1, 1)); // 0 = I am behind him... (angle off his tail)
  const behindHim = tAspect > 2.3;                                           // he is pointing away from me
  let aim;
  if (d < 1500 && off < 0.6) aim = leadPoint(J, T, new THREE.Vector3());     // lead pursuit: guns
  else if (d < 700 && behindHim) aim = T.pos.clone().addScaledVector(T.vel, -0.6); // lag to avoid the overshoot
  else aim = T.pos.clone().addScaledVector(T.vel, Math.min(2.5, d / 600));
  // weave a little when he is pointing at me
  if (!behindHim && d < 2500) { B.jink -= dt; if (B.jink < -2) B.jink = 1.5 + C.rnd(); if (B.jink > 0) aim.addScaledVector(J.right, 600 * Math.sin(C.t * 1.3)); }
  const o = {}; const ang = steerTo(J, aim, gUse, o); I.roll = o.roll; I.pitch = o.pitch;
  // aim is noisier for weaker pilots
  I.pitch += (C.rnd() - 0.5) * (1 - sk) * 0.25;
  // throttle: keep corner speed (about 330 kt), burner when slow
  const kt = J.spdKt; I.thr = kt < 330 ? 1 : kt > 480 && d < 1500 ? 0.55 : 0.9; I.brake = kt > 520 && d < 900 && behindHim;
  // ---- shooting
  if (J.ammo > 0 && d < 900 && B.gunCd <= 0) { const lp = leadPoint(J, T, new THREE.Vector3()); if (offBore(J, lp) < (2.2 - sk) * D2R * 1.4) { I.gun = true; } }
  B.wpn = J.ir > 0 && d < W.ir.range ? 'ir' : J.rad > 0 ? 'rad' : 'gun';
  if (B.wpn !== 'gun' && J.locked && J.inRange && B.fireCd <= 0 && (C.allowMissiles ?? true)) {
    if (fireMissile(C, J, B.wpn)) B.fireCd = 9 + (1 - sk) * 10 + C.rnd() * 6;
  }
  void ang; void KT;
}

// where the jets start
export function setupMission(C, M, playerJet, rnd = Math.random) {
  const P = C.add(playerJet, { side: 'blue', player: true, ai: false, pos: new THREE.Vector3(), hdg: 0, speed: 230, name: 'CLOUD 1' });
  const foesN = M.foes.reduce((s, f) => s + f[2], 0);
  const spot = (i, n, base, across, along, alt, hdg) => { const k = i - (n - 1) / 2; return { pos: new THREE.Vector3(base.x + across.x * k * 450 + along.x * Math.abs(k) * 220, alt + (i % 2) * 120, base.z + across.z * k * 450 + along.z * Math.abs(k) * 220), hdg }; };
  if (M.start === 'merge') {
    // over Linkou, head-on, 10 km apart
    const c = new THREE.Vector3(9000, 0, 6000), h = 140 * D2R; // the merge happens around here
    const fw = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h)), rt = new THREE.Vector3(Math.cos(h), 0, Math.sin(h));
    P.pos.copy(c).addScaledVector(fw, -5500).setY(3500); setHdg(P, h, 230);
    let i = 0; for (const [id, sk, n] of M.allies) for (let j = 0; j < n; j++, i++) C.add(id, { side: 'blue', skill: sk, pos: P.pos.clone().addScaledVector(rt, 380 * (i + 1)).addScaledVector(fw, -260 * (i + 1)).setY(3500 + 40), hdg: h, speed: 230, name: 'CLOUD ' + (i + 2) });
    i = 0; for (const [id, sk, n] of M.foes) for (let j = 0; j < n; j++, i++) { const s = spot(i, foesN, c.clone().addScaledVector(fw, 5500), rt, fw, 3500 + (rnd() - 0.5) * 600, h + Math.PI); C.add(id, { side: 'red', skill: sk, pos: s.pos, hdg: s.hdg, speed: 230, name: nameOf(id, i) }); }
  } else {
    // out over the strait: you climb out from Taoyuan toward them; they head for the coast (or the airport)
    const h = (53 - 90) * D2R + Math.PI * 0 - 0.0, out = new THREE.Vector3(-Math.cos(53 * D2R), 0, -Math.sin(53 * D2R)); // north-west, out to sea
    void h; const hOut = Math.atan2(out.x, -out.z), along = new THREE.Vector3(Math.sin(53 * D2R), 0, -Math.cos(53 * D2R));
    P.pos.set(0, 2500, 0).addScaledVector(out, 2000); setHdg(P, hOut, 250);
    let i = 0; for (const [id, sk, n] of M.allies) for (let j = 0; j < n; j++, i++) C.add(id, { side: 'blue', skill: sk, pos: P.pos.clone().addScaledVector(along, 400 * (i + 1)).addScaledVector(out, -250).setY(2550), hdg: hOut, speed: 250, name: 'CLOUD ' + (i + 2) });
    i = 0;
    for (const [id, sk, n] of M.foes) for (let j = 0; j < n; j++, i++) {
      const T0 = id === 'cruise' ? 60 : id === 'drone' ? 1200 + rnd() * 600 : 3500 + rnd() * 800;
      const base = new THREE.Vector3(0, 0, 0).addScaledVector(out, 26000 + rnd() * 4000).addScaledVector(along, (j - (n - 1) / 2) * 2200 + (id === 'kestrel' ? 1500 : 0));
      const J = C.add(id, { side: 'red', skill: sk, pos: base.setY(T0), hdg: hOut + Math.PI, speed: id === 'cruise' ? 240 : id === 'drone' ? 75 : 240, name: nameOf(id, i) });
      if (id === 'cruise' || id === 'drone') {
        J.brain.wp = id === 'cruise' ? new THREE.Vector3((rnd() - 0.5) * 600, 0, (rnd() - 0.5) * 600) : J.pos.clone().addScaledVector(out, -40000);
        J.brain.wpAlt = T0; J.thr = 0.9;
        J.brain.goalHit = id === 'cruise' ? (k) => Math.hypot(k.pos.x, k.pos.z) < 900 : (k) => coastAcross(k.pos) > 0;
      }
    }
  }
  P.name = 'CLOUD 1';
  // the mission's rules: no missiles in guns-only training, and so on (for everyone)
  for (const J of C.jets) { if (!M.weapons.includes('ir')) J.ir = 0; if (!M.weapons.includes('rad')) J.rad = 0; if (J.side === 'red') J.brain.fireCd = 7 + rnd() * 6; }
  return P;
}
// + inland of the coast, − out to sea (the same coast as the world's)
import { coastAt } from './world.js?v=2';
import { U, RGT } from './data.js?v=2';
export function coastAcross(p) { const a = p.x * U[0] + p.z * U[1], c = p.x * RGT[0] + p.z * RGT[1]; return c - coastAt(a); }
function setHdg(J, h, speed) { J.quat.setFromEuler(new THREE.Euler(0, -h, 0, 'YXZ')); basis(J); J.vel.copy(J.f).multiplyScalar(speed); }
const NAMES = { kestrel: ['BANDIT 1', 'BANDIT 2', 'BANDIT 3', 'BANDIT 4', 'BANDIT 5', 'BANDIT 6'], f5: ['RED 51', 'RED 52', 'RED 53', 'RED 54'] };
function nameOf(id, i) { if (id === 'ghost') return 'WRAITH'; if (id === 'drone') return 'UAV ' + (i + 1); if (id === 'cruise') return 'CRUISE ' + (i + 1); return (NAMES[id] || NAMES.kestrel)[i % 6]; }
