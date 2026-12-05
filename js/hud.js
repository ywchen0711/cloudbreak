// What the pilot reads, drawn on a 2D canvas over the picture: the pitch ladder (in the world, so it works from any
// camera), speed, altitude, Mach and G, heading, the weapon and what is left, the target box and its distance, the
// seeker circle and lock diamond, the gun pipper, every other jet as a small marker, arrows to what is off screen, the
// radar scope, incoming-missile warnings, the jet's damage, and the messages of the fight.
import * as THREE from '../lib/three.module.min.js';
import { KT, FT, WEAPONS } from './data.js?v=2';
import { R2D, D2R, clamp, heading } from './flight.js?v=2';
import { leadPoint, offBore } from './combat.js?v=2';

const GREEN = '#86ffa8', RED = '#ff5a4a', BLUE = '#7ac8ff', AMBER = '#ffcf5a', WHITE = '#f4f8ff';
const v = new THREE.Vector3(), w = new THREE.Vector3();
// o: { cam, P, C, wpn, msgs: [{text, t, col}], big: {text, col}, T (lang fn), out, warnText, time }
export function drawHUD(g, Wd, Hd, o) {
  const { cam, P, C } = o; g.clearRect(0, 0, Wd, Hd);
  if (!P) return;
  const S = Math.min(Wd, Hd), k = clamp(S / 720, 0.6, 1.5), cx = Wd / 2, cy = Hd / 2;
  // a world point on the screen: [x, y, onScreen, inFront]
  const proj = (p) => { w.copy(p).project(cam); const front = v.copy(p).sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3())) > 0; return [(w.x * 0.5 + 0.5) * Wd, (-w.y * 0.5 + 0.5) * Hd, front && Math.abs(w.x) < 1 && Math.abs(w.y) < 1, front]; };
  const far = (dir) => proj(v.copy(cam.position).addScaledVector(dir, 20000));
  g.save(); g.lineWidth = 1.6 * k; g.font = `${Math.round(13 * k)}px ui-monospace, Menlo, Consolas, monospace`; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 3;
  const col = (c) => { g.strokeStyle = c; g.fillStyle = c; };
  col(GREEN);
  const inside = o.view === 'cockpit';
  // ---- the pitch ladder: lines at every 10° of pitch, a little either side of the jet's heading
  if (P.alive) {
    const h = heading(P);
    for (let th = -80; th <= 80; th += 10) {
      const t = th * D2R, half = (th === 0 ? 7 : 3.4) * D2R / Math.max(0.2, Math.cos(t)), gap = 1.1 * D2R / Math.max(0.2, Math.cos(t));
      const dirAt = (hh) => w.set(Math.sin(hh) * Math.cos(t), Math.sin(t), -Math.cos(hh) * Math.cos(t)).clone();
      const pts = [far(dirAt(h - half)), far(dirAt(h - gap)), far(dirAt(h + gap)), far(dirAt(h + half))];
      if (!pts.every((p) => p[3])) continue;
      if (pts.every((p) => p[0] < -50 || p[0] > Wd + 50 || p[1] < -50 || p[1] > Hd + 50)) continue;
      g.globalAlpha = th === 0 ? 0.9 : 0.6; g.setLineDash(th < 0 ? [6 * k, 5 * k] : []);
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.moveTo(pts[2][0], pts[2][1]); g.lineTo(pts[3][0], pts[3][1]); g.stroke();
      if (th !== 0) { g.setLineDash([]); g.textAlign = 'right'; g.fillText(String(Math.abs(th)), pts[0][0] - 4 * k, pts[0][1]); }
    }
    g.setLineDash([]); g.globalAlpha = 1;
    // the boresight cross (where the nose, and the gun, points) and the flight-path marker
    const bs = far(P.f);
    if (bs[3]) { g.beginPath(); const r = 9 * k; g.moveTo(bs[0] - r * 2, bs[1]); g.lineTo(bs[0] - r * 0.6, bs[1]); g.moveTo(bs[0] + r * 0.6, bs[1]); g.lineTo(bs[0] + r * 2, bs[1]); g.moveTo(bs[0], bs[1] - r * 1.4); g.lineTo(bs[0], bs[1] - r * 0.6); g.stroke(); }
    const fpv = far(w.copy(P.vel).normalize().clone());
    if (fpv[3]) { const r = 6 * k; g.beginPath(); g.arc(fpv[0], fpv[1], r, 0, 7); g.moveTo(fpv[0] - r * 2.2, fpv[1]); g.lineTo(fpv[0] - r, fpv[1]); g.moveTo(fpv[0] + r, fpv[1]); g.lineTo(fpv[0] + r * 2.2, fpv[1]); g.moveTo(fpv[0], fpv[1] - r); g.lineTo(fpv[0], fpv[1] - r * 2); g.stroke(); }
    o.bs = bs;
  }
  // ---- speed, altitude, Mach, G, throttle
  const box = (x, y, txt, align, c = GREEN) => { col(c); g.textAlign = align; g.font = `bold ${Math.round(18 * k)}px ui-monospace, Menlo, Consolas, monospace`; const tw = g.measureText(txt).width + 14 * k; const bx = align === 'right' ? x - tw : x; g.strokeRect(bx, y - 13 * k, tw, 26 * k); g.fillText(txt, align === 'right' ? x - 7 * k : x + 7 * k, y); g.font = `${Math.round(13 * k)}px ui-monospace, Menlo, Consolas, monospace`; };
  const lx = cx - S * 0.36, rx = cx + S * 0.36;
  box(lx, cy, String(Math.round(P.spdKt)), 'right', P.spdKt < 160 ? RED : GREEN);
  box(rx, cy, String(Math.round(P.pos.y / FT / 10) * 10), 'left', P.agl < 300 && P.vel.y < -10 ? RED : GREEN);
  col(GREEN); g.textAlign = 'right';
  g.fillText(`M ${P.mach.toFixed(2)}`, lx, cy + 28 * k);
  col(P.g > P.T.gmax - 0.6 ? AMBER : GREEN); g.fillText(`G ${P.g.toFixed(1)}`, lx, cy + 46 * k); col(GREEN); g.fillText(`max ${P.maxG.toFixed(1)}`, lx, cy + 62 * k);
  g.fillText(o.T({ zh: '速度 kt', en: 'KT' }), lx, cy - 26 * k);
  g.textAlign = 'left'; g.fillText(o.T({ zh: '高度 ft', en: 'FT' }), rx, cy - 26 * k);
  g.fillText(`${P.ab ? 'AB ' : 'THR'} ${Math.round(P.thr * 100)}%`, rx, cy + 28 * k);
  if (P.ab) { col(AMBER); g.fillText('▲▲ AFTERBURNER', rx, cy + 46 * k); col(GREEN); }
  if (o.brake) g.fillText('SPD BRK', rx, cy + 62 * k);
  // ---- heading tape
  { const hd = (heading(P) * R2D + 360) % 360, y0 = 26 * k, span = S * 0.4; g.textAlign = 'center';
    for (let d = Math.ceil((hd - 30) / 5) * 5; d <= hd + 30; d += 5) { const x = cx + ((d - hd) / 30) * span / 2; g.beginPath(); g.moveTo(x, y0 + 14 * k); g.lineTo(x, y0 + (d % 10 === 0 ? 6 : 10) * k); g.stroke(); if (d % 10 === 0) g.fillText(String(((d + 360) % 360) / 10 | 0).padStart(2, '0'), x, y0); }
    g.beginPath(); g.moveTo(cx, y0 + 16 * k); g.lineTo(cx - 5 * k, y0 + 24 * k); g.lineTo(cx + 5 * k, y0 + 24 * k); g.closePath(); g.fill(); }
  // ---- other jets: markers, names, distance; the target in a box; arrows to what is off screen
  const tgt = P.target;
  for (const J of C.jets) {
    if (J === P || !J.alive) continue;
    const p = proj(J.pos), d = J.pos.distanceTo(P.pos), friend = J.side === P.side, c = friend ? BLUE : RED;
    if (p[2]) {
      col(c);
      if (J === tgt) {
        const r = clamp(J.T.len * 400 / Math.max(50, d), 9, 60) * k; g.lineWidth = 2 * k; g.strokeRect(p[0] - r, p[1] - r, r * 2, r * 2); g.lineWidth = 1.6 * k;
        g.textAlign = 'left'; g.fillText(`${J.name}`, p[0] + r + 5 * k, p[1] - 8 * k); g.fillText(`${(d / 1000).toFixed(1)} km`, p[0] + r + 5 * k, p[1] + 8 * k);
        // closure (knots, + closing)
        const cl = -w.subVectors(J.vel, P.vel).dot(v.subVectors(J.pos, P.pos).normalize()) / KT; g.fillText(`${cl > 0 ? '+' : ''}${Math.round(cl)} kt`, p[0] + r + 5 * k, p[1] + 24 * k);
        // health of the target
        g.fillRect(p[0] - r, p[1] + r + 4 * k, (2 * r) * (J.hp / J.T.hp), 3 * k);
      } else {
        const r = 6 * k; g.beginPath(); if (friend) g.arc(p[0], p[1], r, 0, 7); else { g.moveTo(p[0], p[1] - r); g.lineTo(p[0] + r, p[1]); g.lineTo(p[0], p[1] + r); g.lineTo(p[0] - r, p[1]); g.closePath(); } g.stroke();
        if (d < 15000) { g.textAlign = 'center'; g.globalAlpha = 0.85; g.fillText(friend ? J.name : (d / 1000).toFixed(1), p[0], p[1] - 14 * k); g.globalAlpha = 1; }
      }
    } else if (J === tgt || (!friend && d < 6000)) {
      // an arrow round the edge of the screen toward it
      let dx = p[0] - cx, dy = p[1] - cy; if (!p[3]) { dx = -dx; dy = -dy; } const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const R = S * 0.42, ax = cx + dx * R * (Wd / S) * 0.95, ay = cy + dy * R;
      col(J === tgt ? RED : 'rgba(255,90,74,.6)'); g.save(); g.translate(clamp(ax, 30, Wd - 30), clamp(ay, 30, Hd - 30)); g.rotate(Math.atan2(dy, dx));
      g.beginPath(); g.moveTo(14 * k, 0); g.lineTo(-6 * k, -9 * k); g.lineTo(-6 * k, 9 * k); g.closePath(); J === tgt ? g.fill() : g.stroke(); g.restore();
      if (J === tgt) { g.textAlign = 'center'; g.fillText(`${(d / 1000).toFixed(1)} km`, clamp(ax, 30, Wd - 30), clamp(ay, 30, Hd - 30) + 20 * k); }
    }
  }
  // ---- the weapon: seeker circle and lock, or the gun's pipper
  const wpn = o.wpn;
  if (P.alive && tgt && tgt.alive) {
    const tp = proj(tgt.pos), d = tgt.pos.distanceTo(P.pos);
    if (wpn === 'gun' || o.easy) {
      if (d < 2200) { const lp = proj(leadPoint(P, tgt, new THREE.Vector3())); if (lp[3]) { col(d < 1100 ? GREEN : 'rgba(134,255,168,.55)'); const r = 16 * k; g.beginPath(); g.arc(lp[0], lp[1], r, 0, 7); g.stroke(); g.beginPath(); g.arc(lp[0], lp[1], 2.2 * k, 0, 7); g.fill();
        // range arc: how much of the ring is left = distance (full = 1100 m)
        g.lineWidth = 3 * k; g.beginPath(); g.arc(lp[0], lp[1], r + 4 * k, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(d / 1100, 0, 1)); g.stroke(); g.lineWidth = 1.6 * k;
        if (d < 1100 && o.bs && Math.hypot(o.bs[0] - lp[0], o.bs[1] - lp[1]) < r * 1.4) { g.textAlign = 'center'; g.font = `bold ${Math.round(16 * k)}px ui-monospace, Menlo, Consolas, monospace`; g.fillText(o.T({ zh: '開火！', en: 'SHOOT' }), lp[0], lp[1] + r + 18 * k); g.font = `${Math.round(13 * k)}px ui-monospace, Menlo, Consolas, monospace`; } } }
    }
    if (wpn !== 'gun' && P[wpn] > 0) {
      const W = WEAPONS[wpn], bs = o.bs;
      // the seeker's field: a big circle round the nose (its cone)
      const coneR = Math.tan(W.cone * D2R) / Math.tan((cam.fov * D2R) / 2) * Hd / 2;
      if (bs && bs[3] && inside) { col('rgba(134,255,168,.35)'); g.beginPath(); g.arc(bs[0], bs[1], coneR, 0, 7); g.stroke(); }
      if (tp[2] && bs) {
        const lk = P.lockOn, sx = bs[0] + (tp[0] - bs[0]) * lk, sy = bs[1] + (tp[1] - bs[1]) * lk;
        col(P.locked ? RED : GREEN);
        if (P.locked) { const r = 22 * k; g.lineWidth = 2.4 * k; g.beginPath(); g.moveTo(tp[0], tp[1] - r); g.lineTo(tp[0] + r, tp[1]); g.lineTo(tp[0], tp[1] + r); g.lineTo(tp[0] - r, tp[1]); g.closePath(); g.stroke(); g.lineWidth = 1.6 * k;
          g.textAlign = 'center'; g.font = `bold ${Math.round(16 * k)}px ui-monospace, Menlo, Consolas, monospace`; g.fillText(P.inRange ? o.T({ zh: '鎖定 · 發射！', en: 'LOCK · SHOOT' }) : d < W.min ? o.T({ zh: '太近', en: 'TOO CLOSE' }) : o.T({ zh: '鎖定 · 距離太遠', en: 'LOCK · OUT OF RANGE' }), tp[0], tp[1] + r + 18 * k); g.font = `${Math.round(13 * k)}px ui-monospace, Menlo, Consolas, monospace`; }
        else if (lk > 0) { g.beginPath(); g.arc(sx, sy, 14 * k, 0, 7); g.stroke(); }
      }
      // the missile's range on a scale under the target box: min, max, and where the target is
      const ry = Hd - 132 * k, rx0 = cx - 70 * k, rw = 140 * k; col(GREEN); g.strokeRect(rx0, ry, rw, 6 * k);
      const f = (m) => rx0 + rw * clamp(m / (W.range * 1.3), 0, 1); g.fillRect(f(W.min), ry, f(W.range) - f(W.min), 6 * k);
      col(WHITE); g.beginPath(); g.moveTo(f(d), ry - 4 * k); g.lineTo(f(d) - 5 * k, ry - 12 * k); g.lineTo(f(d) + 5 * k, ry - 12 * k); g.closePath(); g.fill();
      if (offBore(P, tgt.pos) > W.cone * D2R && !P.locked) { col(AMBER); g.textAlign = 'center'; g.fillText(o.T({ zh: '把目標放進圓圈裡', en: 'Put the target inside the circle' }), cx, ry - 22 * k); }
    }
  }
  // ---- the weapons panel (bottom left) and the jet's damage
  { const x0 = 18 * k, y0 = Hd - 110 * k; g.textAlign = 'left';
    const rows = [['gun', 'GUN', P.ammo], ['ir', WEAPONS.ir.short, P.ir], ['rad', WEAPONS.rad.short, P.rad]].filter((r) => o.allowed.includes(r[0]));
    rows.forEach(([id, name, n], i) => { const y = y0 + i * 20 * k, on = id === wpn; col(n > 0 ? (on ? WHITE : GREEN) : 'rgba(134,255,168,.35)'); if (on) g.fillText('▶', x0, y); g.fillText(`${name.padEnd(4)} ${String(n).padStart(3)}`, x0 + 16 * k, y); });
    col(P.flares > 0 ? GREEN : RED); g.fillText(`FLR  ${String(P.flares).padStart(3)}`, x0 + 16 * k, y0 + rows.length * 20 * k);
    const hp = P.hp / P.T.hp, hy = y0 - 26 * k; col(hp > 0.6 ? GREEN : hp > 0.3 ? AMBER : RED); g.strokeRect(x0 + 16 * k, hy - 5 * k, 110 * k, 10 * k); g.fillRect(x0 + 16 * k, hy - 5 * k, 110 * k * hp, 10 * k);
    g.fillText(o.T({ zh: '機體', en: 'DMG' }), x0 + 132 * k, hy); }
  // ---- radar scope (bottom right): you in the middle, heading up, 20 km to the edge
  { const R = 70 * k, x0 = Wd - R - 18 * k, y0 = Hd - R - 18 * k, range = o.radarRange || 20000, h = heading(P);
    g.fillStyle = 'rgba(10,30,18,.45)'; g.beginPath(); g.arc(x0, y0, R, 0, 7); g.fill(); col('rgba(134,255,168,.6)'); g.beginPath(); g.arc(x0, y0, R, 0, 7); g.stroke(); g.beginPath(); g.arc(x0, y0, R / 2, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(x0, y0 - 5 * k); g.lineTo(x0 - 4 * k, y0 + 4 * k); g.lineTo(x0 + 4 * k, y0 + 4 * k); g.closePath(); g.fill();
    const dot = (p, c, r = 3, shape = 0) => { const dx = p.x - P.pos.x, dz = p.z - P.pos.z, ex = dx * Math.cos(h) + dz * Math.sin(h), ny = -dx * Math.sin(h) + dz * Math.cos(h); let sx = ex / range * R, sy = ny / range * R; const L = Math.hypot(sx, sy); if (L > R) { sx *= R / L; sy *= R / L; } col(c); g.beginPath(); if (shape) g.rect(x0 + sx - r * k, y0 + sy - r * k, 2 * r * k, 2 * r * k); else g.arc(x0 + sx, y0 + sy, r * k, 0, 7); g.fill(); };
    for (const J of C.jets) if (J !== P && J.alive) dot(J.pos, J.side === P.side ? BLUE : RED, J === tgt ? 4.5 : 3, J === tgt);
    for (const m of C.missiles) dot(m.p, m.target === P ? '#fff' : 'rgba(255,255,255,.5)', 1.6);
    if (o.goalPos) dot(o.goalPos, AMBER, 3, 1);
    g.textAlign = 'center'; col(GREEN); g.fillText(`${range / 1000 | 0} km`, x0, y0 - R - 9 * k); }
  // ---- the mouse pointer (easy controls): where the jet is steering
  if (o.mouse && P.alive) { col('rgba(255,255,255,.85)'); g.lineWidth = 2 * k; const mx = o.mouse.x, my = o.mouse.y; g.beginPath(); g.arc(mx, my, 10 * k, 0, 7); g.stroke(); g.beginPath(); g.moveTo(mx - 16 * k, my); g.lineTo(mx - 6 * k, my); g.moveTo(mx + 6 * k, my); g.lineTo(mx + 16 * k, my); g.moveTo(mx, my - 16 * k); g.lineTo(mx, my - 6 * k); g.moveTo(mx, my + 6 * k); g.lineTo(mx, my + 16 * k); g.stroke();
    if (o.bs) { g.setLineDash([4 * k, 6 * k]); col('rgba(255,255,255,.35)'); g.beginPath(); g.moveTo(o.bs[0], o.bs[1]); g.lineTo(mx, my); g.stroke(); g.setLineDash([]); } g.lineWidth = 1.6 * k; }
  // ---- warnings
  let warnY = cy - S * 0.2; const warnLine = (txt, c) => { col(c); g.textAlign = 'center'; g.font = `bold ${Math.round(22 * k)}px ui-monospace, Menlo, Consolas, monospace`; g.fillText(txt, cx, warnY); warnY -= 28 * k; g.font = `${Math.round(13 * k)}px ui-monospace, Menlo, Consolas, monospace`; };
  const blink = Math.sin(o.time * 12) > -0.2;
  if (P.warn && blink) {
    warnLine(o.T({ zh: `飛彈來襲！${(P.warn.d / 1000).toFixed(1)} km`, en: `MISSILE ${(P.warn.d / 1000).toFixed(1)} km` }), RED);
    // where it comes from: a red arrow round the middle
    const mp = proj(P.warn.m.p); let dx = mp[0] - cx, dy = mp[1] - cy; if (!mp[3]) { dx = -dx; dy = -dy; } const L = Math.hypot(dx, dy) || 1; col(RED); g.save(); g.translate(cx + dx / L * S * 0.18, cy + dy / L * S * 0.18); g.rotate(Math.atan2(dy, dx)); g.beginPath(); g.moveTo(20 * k, 0); g.lineTo(-8 * k, -12 * k); g.lineTo(-8 * k, 12 * k); g.closePath(); g.fill(); g.restore();
  }
  if (P.alive && P.agl < 450 && P.vel.y < -15 && blink) warnLine(o.T({ zh: '拉起來！', en: 'PULL UP' }), RED);
  if (P.alive && P.stall && P.spdKt < 220) warnLine(o.T({ zh: '速度太低', en: 'LOW SPEED' }), AMBER);
  if (o.out && blink) warnLine(o.T({ zh: '離開作戰區域，請返回', en: 'LEAVING THE AREA · TURN BACK' }), AMBER);
  // ---- messages: the feed (top left) and the big one in the middle
  g.textAlign = 'left'; g.font = `${Math.round(14 * k)}px system-ui, sans-serif`;
  o.msgs.forEach((m, i) => { col(m.col || WHITE); g.globalAlpha = clamp(m.t, 0, 1); g.fillText(m.text, 18 * k, 70 * k + i * 20 * k); }); g.globalAlpha = 1;
  if (o.big) { col(o.big.col || WHITE); g.textAlign = 'center'; g.font = `bold ${Math.round(34 * k)}px system-ui, sans-serif`; g.globalAlpha = clamp(o.big.t, 0, 1); g.fillText(o.big.text, cx, cy + S * 0.2); g.globalAlpha = 1; }
  if (o.objective) { col(WHITE); g.textAlign = 'center'; g.font = `${Math.round(14 * k)}px system-ui, sans-serif`; g.fillText(o.objective, cx, 70 * k); }
  g.restore();
}
