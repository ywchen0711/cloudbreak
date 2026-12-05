// Close-ups of every jet model: they are lined up in a row in the air, the game paused, and the camera put beside each.
import { createRequire } from 'node:module';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.PUPPETEER_FROM || 'C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
mkdirSync(join(ROOT, 'shots'), { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
await p.setRequestInterception(true);
p.on('request', (r) => { const u = new URL(r.url()); if (u.host === 'cb.test') { const f = join(ROOT, decodeURIComponent(u.pathname === '/' ? 'index.html' : u.pathname)); return existsSync(f) ? r.respond({ body: readFileSync(f), contentType: TYPES[extname(f)] || 'application/octet-stream' }) : r.respond({ status: 404, body: '' }); } r.continue(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://cb.test/index.html', { waitUntil: 'load' }); await sleep(2500);
const mis = process.argv[2] || 'defend';
await p.evaluate((mis) => { CB.save.mis = mis; CB.save.time = 'day'; CB.start(); }, mis); await sleep(1200);
const n = await p.evaluate(() => { document.getElementById('pause').hidden = true; return CB.C.jets.length; });
for (let i = 0; i < n; i++) {
  for (const [name, ang, el] of [['a', 0.9, 0.35], ['b', 2.6, -0.2]]) {
    await p.evaluate((i, ang, el) => {
      const J = CB.C.jets[i], P = CB.P; CB.pauseFor && CB.pauseFor();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
      document.getElementById('pause').hidden = true;
      const d = J.T.len * 1.5, f = J.f, r = J.right; const c = CB.camera; c.position.copy(J.pos).addScaledVector(f, Math.cos(ang) * d).addScaledVector(r, Math.sin(ang) * d).addScaledVector(J.up, el * d); c.up.set(0, 1, 0); c.lookAt(J.pos); c.fov = 45; c.updateProjectionMatrix(); void P;
    }, i, ang, el);
    await sleep(700);
    const id = await p.evaluate((i) => CB.C.jets[i].id, i);
    await p.screenshot({ path: join(ROOT, `shots/model_${i}_${id}_${name}.png`) });
    await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' })));
  }
}
console.log('jets', n, 'errors', errors);
await b.close();
