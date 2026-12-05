// Headless: every mission flown by the computer on both sides (your jet too), to see the fights end sensibly.
import { createCombat, setupMission } from '../js/combat.js';
import { MISSIONS } from '../js/data.js';
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
let bad = 0;
for (const M of MISSIONS.filter((m) => !m.custom)) for (const jet of ['f16', 'idf', 'm2000']) {
  const C = createCombat({ rnd, goal: M.goal }); const P = setupMission(C, M, jet, rnd); P.ai = true; P.skill = 0.75;
  C.allowMissiles = true; const dt = 1 / 60; let t = 0, ev = { kill: 0, launch: 0, decoy: 0, crash: 0, leak: 0, hit: 0 };
  while (t < 300) {
    C.step(dt); t += dt;
    for (const e of C.events.splice(0)) ev[e.k] = (ev[e.k] || 0) + 1;
    const reds = C.jets.filter((j) => j.side === 'red' && j.alive).length;
    if (!P.alive || reds === 0) break;
    if (C.jets.some((j) => Number.isNaN(j.pos.x))) { console.log('NaN!'); bad++; break; }
  }
  const reds = C.jets.filter((j) => j.side === 'red' && j.alive).length, blues = C.jets.filter((j) => j.side === 'blue' && j.alive).length;
  console.log(M.id.padEnd(8), jet.padEnd(6), `t=${t.toFixed(0)}s`, `player ${P.alive ? 'alive' : 'down'} hp ${P.hp | 0}`, `reds left ${reds}`, `blues ${blues}`, JSON.stringify(ev));
}
process.exit(bad ? 1 : 0);
