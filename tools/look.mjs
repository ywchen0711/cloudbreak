// Screenshots in headless Chrome: the menu, and moments of a fight. Pages served from the folder by interception.
//   node tools/look.mjs [mission] [jet]
import { createRequire } from 'node:module';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.PUPPETEER_FROM || 'C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
mkdirSync(join(ROOT, 'shots'), { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
await p.setRequestInterception(true);
p.on('request', (r) => { const u = new URL(r.url()); if (u.host === 'cb.test') { const f = join(ROOT, decodeURIComponent(u.pathname === '/' ? 'index.html' : u.pathname)); return existsSync(f) ? r.respond({ body: readFileSync(f), contentType: TYPES[extname(f)] || 'application/octet-stream' }) : r.respond({ status: 404, body: '' }); } r.continue(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => p.screenshot({ path: join(ROOT, `shots/${n}.png`) });
await p.goto('http://cb.test/index.html', { waitUntil: 'load' });
await sleep(4000); await shot('menu');
const mis = process.argv[2] || 'wolves', jet = process.argv[3] || 'f16';
await p.evaluate((mis, jet) => { CB.save.mis = mis; CB.save.jet = jet; CB.save.keys = true; CB.start(); }, mis, jet);
await sleep(2500); await shot('fly1');
// put the nearest enemy just ahead of us to see the target box, the lock and a missile
await p.evaluate(() => { const P = CB.P, E = CB.C.jets.find((j) => j.side === 'red'); E.pos.copy(P.pos).addScaledVector(P.f, 1500).addScaledVector(P.up, 60); E.quat.copy(P.quat); E.vel.copy(P.vel); P.target = E; E.ai = false; E.brain.I = { thr: 0.8 }; CB.wpn = 'ir'; });
await sleep(2500); await shot('lock');
await p.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' })));
await sleep(900); await shot('missile');
await sleep(2500); await shot('after');
// guns: an enemy close ahead, fire
await p.evaluate(() => { const P = CB.P, E = CB.C.jets.find((j) => j.side === 'red' && j.alive); if (!E) return; E.pos.copy(P.pos).addScaledVector(P.f, 450).addScaledVector(P.up, 5); E.quat.copy(P.quat); E.vel.copy(P.vel); P.target = E; E.ai = false; E.brain.I = { thr: 0.8 }; CB.wpn = 'gun'; CB.keys.add('Space'); });
await sleep(700); await shot('guns');
await p.evaluate(() => { CB.keys.delete('Space'); CB.setCam('cockpit'); });
await sleep(800); await shot('cockpit');
await p.evaluate(() => { CB.setCam('target'); });
await sleep(800); await shot('target');
await p.evaluate(() => { CB.setCam('chase'); CB.keys.add('KeyS'); CB.keys.add('KeyD'); });
await sleep(1500); await shot('turn');
const st = await p.evaluate(() => ({ mode: CB.mode, hp: CB.P.hp, alt: CB.P.pos.y | 0, kt: CB.P.spdKt | 0, reds: CB.C.jets.filter((j) => j.side === 'red' && j.alive).length, msl: CB.C.shots }));
console.log(JSON.stringify(st));
console.log('errors', errors.slice(0, 10));
await b.close();
