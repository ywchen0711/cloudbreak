// A mission from start to the debrief: every enemy is shot down by hand, then the report is captured. And one lost.
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.PUPPETEER_FROM || 'C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.setRequestInterception(true);
p.on('request', (r) => { const u = new URL(r.url()); if (u.host === 'cb.test') { const f = join(ROOT, decodeURIComponent(u.pathname === '/' ? 'index.html' : u.pathname)); return existsSync(f) ? r.respond({ body: readFileSync(f), contentType: TYPES[extname(f)] || 'application/octet-stream' }) : r.respond({ status: 404, body: '' }); } r.continue(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://cb.test/index.html', { waitUntil: 'load' }); await sleep(2500);
console.log('fps', await p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res((n / 2).toFixed(1)); }; requestAnimationFrame(f); })));
for (const mis of ['guns', 'drones', 'free']) {
  await p.evaluate((mis) => { CB.save.mis = mis; CB.start(); }, mis); await sleep(1500);
  await p.evaluate(() => { for (const J of CB.C.jets) if (J.side === 'red') { J.hp = 1; J.alive = false; J.hp = 0; CB.P.kills++; CB.C.events.push({ k: 'kill', J, from: CB.P, how: 'gun' }); } });
  await sleep(22000);
  const r = await p.evaluate(() => ({ mode: CB.mode, title: document.getElementById('rTitle').textContent, score: document.getElementById('rScore').textContent, next: !document.getElementById('nextBtn').hidden }));
  console.log(mis, JSON.stringify(r));
  if (mis === 'guns') await p.screenshot({ path: join(ROOT, 'shots/report.png') });
}
// a lost one: fly into the ground
await p.evaluate(() => { CB.save.mis = 'ace'; CB.start(); }); await sleep(1000);
await p.evaluate(() => { CB.P.pos.y = 30; CB.P.vel.set(0, -100, 100); }); await sleep(22000);
console.log('crash', await p.evaluate(() => ({ mode: CB.mode, title: document.getElementById('rTitle').textContent, score: document.getElementById('rScore').textContent })));
console.log('errors', errors.slice(0, 8));
await b.close();
