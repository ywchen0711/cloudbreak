// 破雲戰機 Cloudbreak: fighter combat over northern Taiwan. The menu (your jet, the mission, or a free fight of your
// own), the fight itself (controls, cameras, effects, sounds, the radio), and the debrief.
import * as THREE from '../lib/three.module.min.js';
import { JETS, PLAYER_JETS, MISSIONS, TIMES, WXS, WEAPONS } from './data.js?v=2';
import { buildWorld, updateLights, updateWeather } from './world.js?v=2';
import { makeJet, makeMissile } from './fighters.js?v=2';
import { createFX } from './fx.js?v=2';
import { createCombat, setupMission } from './combat.js?v=2';
import { clamp, FLIGHT } from './flight.js?v=2';
import { drawHUD } from './hud.js?v=2';
import { audioInit, engineSound, sfx, callout, radio, setMute, isMuted, cockpitTones, silenceTones } from './audio.js?v=2';

const $ = (id) => document.getElementById(id);
const canvas = $('view'), hud = $('hud'), hg = hud.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 200000);

// ---------------------------------------------------------------- saves, words
const KEY = 'cloudbreak.v1';
const save = { lang: 'zh', best: {}, jet: 'f16', mis: 'guns', cam: 'chase', invert: false, keys: true, handling: 'easy' };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* none */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* none */ } };
const T = (o) => (typeof o === 'string' ? o : o?.[save.lang] ?? o?.zh ?? '');
const Z = (zh, en) => ({ zh, en });
const custom = { foe: 'kestrel', n: 2, allies: 1, skill: 0.6, time: 'day', wx: 'cloudy' };
const FOES = { f5: JETS.f5.name, kestrel: JETS.kestrel.name, ghost: JETS.ghost.name, drone: JETS.drone.name };
const SKILLS = { 0.35: Z('新手', 'Rookie'), 0.6: Z('老手', 'Veteran'), 0.85: Z('王牌', 'Ace') };

const UI = {
  title: Z('破雲戰機', 'Cloudbreak'), sub: Z('駕駛 F-16V、經國號、幻象 2000 在台灣北部上空空戰', 'Dogfight over northern Taiwan in the F-16V, Ching-kuo and Mirage 2000'),
  h1: Z('戰機', 'Fighter'), h2: Z('任務', 'Mission'), go: Z('起飛迎戰 ✈', 'Take off ✈'), help: Z('操作說明', 'Controls'),
  again: Z('再飛一次', 'Fly it again'), back: Z('回到選單', 'Back to the menu'), resume: Z('繼續', 'Resume'), restart: Z('重新開始', 'Restart'), next: Z('下一個任務 ▶', 'Next mission ▶'),
  helpText: Z('【簡單操控】滑鼠移到哪就飛向哪（或 WASD／方向鍵：W 上升、S 下降、A/D 轉彎）。左鍵或空白鍵＝機砲，會自動瞄準；右鍵或 X＝飛彈，會自動鎖定最近的敵機。Shift 加速、F 減速、Z 熱焰彈。\n\n【街機／擬真操控】拉桿（機頭上）：S 或 ↓　推桿：W 或 ↑　轉彎：A/D 或 ←/→（街機操控會自動轉、放開自動回正）　方向舵：Q/E\n油門：R 加 / F 減（推到底＝後燃器）　減速板：B（按住）\n機砲：空白鍵（按住）　飛彈：X 或 Enter　換武器：V　換目標：T　熱焰彈：Z\n視角：C（追蹤／駕駛艙／看目標）　按住 L：轉頭看目標　暫停：Esc　靜音：M　按鍵表：K\n\n打法：紅框是目標，找不到時跟著紅色箭頭。飛彈要先把目標放進圓圈、等到「鎖定」再按 X。\n機砲要讓機頭十字對上綠色瞄準環，距離 1 公里內按住空白鍵。聽到飛彈警告就急轉並放熱焰彈（Z）。',
    '[Easy controls] The jet flies toward the mouse pointer (or WASD / arrows: W climbs, S dives, A/D turn). Left click or Space = gun, with aim assist; right click or X = missile, locks on by itself. Shift boosts, F slows, Z flares.\n\n[Arcade / realistic] Pull (nose up): S or ↓   Push: W or ↑   Turn: A/D or ←/→ (arcade handling turns by itself and levels when you let go)   Rudder: Q/E\nThrottle: R more / F less (all the way = afterburner)   Speed brake: B (hold)\nGun: Space (hold)   Missile: X or Enter   Weapon: V   Target: T   Flares: Z\nCamera: C (chase / cockpit / target)   Hold L: look at the target   Pause: Esc   Mute: M   Key list: K\n\nHow: the red box is your target; when it is off screen, follow the red arrow. For a missile, put the target in the circle, wait for LOCK, then X.\nFor the gun, put the nose cross on the green ring, inside 1 km, and hold Space. When the missile warning sounds, turn hard and drop flares (Z).'),
};

// ---------------------------------------------------------------- the menu
let mode = 'menu';
function menu() {
  mode = 'menu'; for (const id of ['report', 'pause', 'flyui', 'keys']) $(id).hidden = true; $('sub').hidden = true; $('menu').hidden = false; document.body.classList.remove('flying'); silenceTones();
  if (!C || P) backdrop();
  $('jetrow').innerHTML = PLAYER_JETS.map((id) => { const J = JETS[id]; return `<button class="${id === save.jet ? 'on' : ''}" data-jet="${id}"><b>${T(J.name)}</b><small>${T(J.desc)}</small><i>GUN ${J.gun} · SRM ${J.ir} · MRM ${J.rad} · ${J.gmax} G</i></button>`; }).join('');
  $('misrow').innerHTML = MISSIONS.map((m, i) => { const b = save.best[m.id]; return `<button class="sc ${m.id === save.mis ? 'on' : ''}" data-mis="${m.id}"><b>${i + 1}. ${T(m.name)}</b>${b ? `<i>${'★'.repeat(b.stars)}${'☆'.repeat(3 - b.stars)} ${b.score}</i>` : ''}</button>`; }).join('');
  const M0 = MISSIONS.find((m) => m.id === save.mis) || MISSIONS[0];
  $('brief').textContent = T(M0.brief);
  const opt = (key, list, name) => `<label>${T(name)}<select data-c="${key}">${Object.entries(list).map(([k, v]) => `<option value="${k}" ${String(custom[key]) === String(k) ? 'selected' : ''}>${T(v)}</option>`).join('')}</select></label>`;
  $('custom').hidden = !M0.custom;
  $('custom').innerHTML = opt('foe', FOES, Z('敵機', 'Enemy')) + opt('n', { 1: '1', 2: '2', 3: '3', 4: '4', 6: '6' }, Z('數量', 'How many')) + opt('allies', { 0: '0', 1: '1', 2: '2' }, Z('僚機', 'Wingmen'))
    + opt('skill', SKILLS, Z('敵方程度', 'Enemy skill')) + opt('time', TIMES, Z('時間', 'Time')) + opt('wx', WXS, Z('天氣', 'Weather'));
  document.querySelectorAll('[data-t]').forEach((e) => (e.textContent = T(UI[e.dataset.t])));
  $('langBtn').textContent = save.lang === 'zh' ? 'English' : '中文';
  $('simBtn').textContent = T({ easy: Z('操控：簡單（射擊遊戲）', 'Controls: easy (shooter)'), arcade: Z('操控：街機', 'Controls: arcade'), sim: Z('操控：擬真', 'Controls: realistic') }[save.handling] || Z('操控：簡單', 'Controls: easy'));
  $('invBtn').textContent = T(save.invert ? Z('上下：反轉（↓ 推桿）', 'Pitch: inverted (↓ pushes)') : Z('上下：標準（↓ 拉桿）', 'Pitch: normal (↓ pulls)'));
}
document.addEventListener('click', (e) => {
  const j = e.target.closest('[data-jet]'); if (j) { save.jet = j.dataset.jet; store(); menu(); }
  const m = e.target.closest('[data-mis]'); if (m) { save.mis = m.dataset.mis; store(); menu(); }
});
document.addEventListener('change', (e) => { const c = e.target.closest('[data-c]'); if (!c) return; custom[c.dataset.c] = ['n', 'allies', 'skill'].includes(c.dataset.c) ? +c.value : c.value; });
$('goBtn').onclick = () => { audioInit(); start(); };
$('langBtn').onclick = () => { save.lang = save.lang === 'zh' ? 'en' : 'zh'; store(); menu(); };
$('helpBtn').onclick = () => { $('helpBox').hidden = !$('helpBox').hidden; };
$('invBtn').onclick = () => { save.invert = !save.invert; store(); menu(); };
$('simBtn').onclick = () => { const L = ['easy', 'arcade', 'sim']; save.handling = L[(L.indexOf(save.handling) + 1) % 3]; store(); menu(); };
$('againBtn').onclick = () => start(); $('menuBtn').onclick = () => menu();
$('nextBtn').onclick = () => { const i = MISSIONS.findIndex((m) => m.id === save.mis); save.mis = MISSIONS[Math.min(MISSIONS.length - 1, i + 1)].id; store(); start(); };
$('resumeBtn').onclick = () => pause(false); $('restartBtn').onclick = () => start(); $('quitBtn').onclick = () => menu();

// ---------------------------------------------------------------- the fight
let scene = null, W = null, FX = null, C = null, P = null, M = null, simT = 0;
const models = new Map(), mslModels = new Map();
let msgs = [], big = null, endT = 0, result = null, outT = 0, camMode = save.cam, killCam = null, shake = 0, wpn = 'gun', thrSet = 0.85, hintsSaid = {}, fightT = 0, lookHeld = false;
function missionCfg() {
  const base = MISSIONS.find((m) => m.id === save.mis) || MISSIONS[0];
  if (!base.custom) return base;
  const foe = custom.foe;
  return { ...base, foes: [[foe, foe === 'ghost' ? Math.max(custom.skill, 0.85) : custom.skill, custom.n]], allies: custom.allies ? [['f16', 0.6, custom.allies]] : [], weapons: ['gun', 'ir', 'rad'], time: custom.time, wx: custom.wx, start: foe === 'drone' ? 'intercept' : 'merge', goal: foe === 'drone' ? 'coast' : undefined };
}
function disposeScene() {
  if (!scene) return;
  scene.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) for (const mm of [].concat(m)) { for (const k of ['map', 'emissiveMap']) mm[k]?.dispose(); mm.dispose(); } });
  scene = null; models.clear(); mslModels.clear();
}
function buildScene(cfg) {
  disposeScene(); scene = new THREE.Scene();
  W = buildWorld(scene, renderer, { time: cfg.time, wx: cfg.wx });
  FX = createFX(scene);
}
function addModels() { for (const J of C.jets) { const m = makeJet(J.id, J.side); scene.add(m.root); models.set(J, m); } }
function start() {
  audioInit(); M = missionCfg(); buildScene(M);
  const easy = save.handling !== 'arcade' && save.handling !== 'sim'; FLIGHT.arcade = save.handling !== 'sim';
  C = createCombat({ goal: M.goal }); P = setupMission(C, M, save.jet); addModels();
  P.ai = false; P.assist = save.handling === 'arcade'; P.easy = easy; P.aimAssist = easy; P.autoTarget = easy; buildLegend(); wpn = 'gun'; thrSet = 0.85; P.thr = 0.85;
  msgs = []; big = null; endT = 0; result = null; outT = 0; killCam = null; shake = 0; hintsSaid = {}; fightT = 0; simT = 0; placeCamera.c = null;
  mode = 'fly'; $('menu').hidden = true; $('report').hidden = true; $('pause').hidden = true; $('flyui').hidden = false; document.body.classList.add('flying'); buildLegend(); setKeys(save.keys !== false);
  radio('Cloud one, fight’s on.'); hint(Z(`任務開始：${T(M.brief)}`, `Fight's on: ${T(M.brief)}`));
  if (M.id === 'guns' && !easy) setTimeout(() => mode === 'fly' && hint(Z('紅框是目標，在畫面外時跟著紅色箭頭轉過去。繞到他後面，讓機頭十字對上綠色瞄準環，按住空白鍵開火。', 'The red box is your target; when it is off screen, turn toward the red arrow. Get behind him, put the nose cross on the green ring, and hold Space.')), 9000);
  if (easy) setTimeout(() => mode === 'fly' && hint(Z('滑鼠移到哪就飛向哪（或 WASD）。左鍵／空白鍵開機砲，會自動瞄準；聽到穩定嗶聲＝鎖定，右鍵／X 發射飛彈。', 'Move the mouse to steer (or WASD). Left click / Space fires the gun with aim assist; a steady tone means lock: right click / X fires a missile.')), 2500);
  else if (M.id === 'twovtwo') setTimeout(() => mode === 'fly' && hint(Z('按 V 換成紅外線飛彈（SRM），把目標放進圓圈，聽到穩定的嗶聲＝鎖定，按 X 發射。', 'Press V for the IR missile (SRM), put the target in the circle; a steady tone means LOCK, then X to fire.')), 9000);
  resize();
}
function pause(v) { if (mode !== 'fly' && mode !== 'pause') return; mode = v ? 'pause' : 'fly'; $('pause').hidden = !v; if (v) silenceTones(); }
function msg(z, col) { msgs.unshift({ text: T(z), t: 6, col }); if (msgs.length > 6) msgs.pop(); }
function shout(z, col) { big = { text: T(z), t: 2.4, col }; }
function hint(z) { $('sub').textContent = T(z); $('sub').hidden = false; clearTimeout(hint.t); hint.t = setTimeout(() => ($('sub').hidden = true), 9000); }

// ---------------------------------------------------------------- input
const keys = new Set(), inp = { pitch: 0, roll: 0, yaw: 0, thr: 0.85, gun: false, wpn: 'gun', brake: false, x: 0, y: 0, boost: false, slow: false };
// the mouse (easy controls): the jet flies toward the pointer; left button fires the gun, right button a missile
const mouse = { x: 0, y: 0, on: false, gun: false };
canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; });
canvas.addEventListener('pointerleave', () => { mouse.on = false; mouse.gun = false; });
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || mode !== 'fly') return; audioInit(); mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; if (e.button === 0) mouse.gun = true; if (e.button === 2) shoot(); });
addEventListener('pointerup', (e) => { if (e.button === 0) mouse.gun = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const isEasy = () => !!(P && P.easy);
// easy controls: the best missile for the target, chosen automatically
function autoWeapon() {
  const ok = (w) => allowed().includes(w) && P[w] > 0, d = P.target ? P.target.pos.distanceTo(P.pos) : 1e9;
  if (ok('ir') && (d < WEAPONS.ir.range || !ok('rad'))) return 'ir';
  if (ok('rad')) return 'rad';
  return 'gun';
}
const allowed = () => (M ? M.weapons : ['gun']);
const wname = (w) => (w === 'gun' ? T(Z('機砲', 'Gun')) : T(WEAPONS[w].name));
function cycleWeapon() { const a = allowed().filter((w) => w === 'gun' || P[w] > 0); const i = a.indexOf(wpn); wpn = a[(i + 1) % a.length]; sfx('click'); msg(Z(`武器：${wname(wpn)}`, `Weapon: ${wname(wpn)}`)); }
function shoot() {
  if (!P?.alive) return;
  if (isEasy()) wpn = autoWeapon();
  if (wpn === 'gun') { if (isEasy()) { msg(Z('沒有飛彈了，用機砲（空白鍵／左鍵）', 'No missiles left: use the gun (Space / left click)'), '#ffcf5a'); return; } if (allowed().length > 1) msg(Z('現在是機砲：按住空白鍵開火，或按 V 換飛彈', 'Gun selected: hold Space to fire, or V for a missile'), '#ffcf5a'); return; }
  if (P[wpn] <= 0) { sfx('click'); cycleWeapon(); return; }
  const m = C.fireMissile(P, wpn);
  if (m) { callout(wpn === 'ir' ? 'fox two' : 'fox three', { rate: 1.3 }); if (!m.target) msg(Z('沒有鎖定就發射了，飛彈會直直飛出去', 'Fired without a lock: it will fly straight'), '#ffcf5a'); if (P[wpn] <= 0) cycleWeapon(); }
}
function flares() { if (P && C.dropFlares(P)) sfx('flare'); }
addEventListener('keydown', (e) => {
  const c = e.code; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(c) && mode === 'fly') e.preventDefault();
  if (e.repeat) return; keys.add(c); audioInit();
  if (mode === 'pause' && c === 'Escape') { pause(false); return; }
  if (mode !== 'fly') return;
  if (c === 'KeyX' || c === 'Enter' || (isEasy() && c === 'KeyK')) shoot();
  if (isEasy() && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) mouse.on = false;
  if (c === 'KeyV') cycleWeapon();
  if (c === 'KeyT') { C.cycleTarget(P); sfx('click'); }
  if (c === 'KeyZ') flares();
  if (c === 'KeyC') cycleCam();
  if (c === 'KeyL') lookHeld = true;
  if (c === 'KeyK') setKeys(save.keys === false);
  if (c === 'Escape') pause(true);
  if (c === 'KeyM') setMute(!isMuted());
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyL') lookHeld = false; }); addEventListener('blur', () => keys.clear());
const CAMS = ['chase', 'cockpit', 'target'], CAMNAMES = { chase: Z('追蹤', 'Chase'), cockpit: Z('駕駛艙', 'Cockpit'), target: Z('看目標', 'Target view') };
function setCam(m) { camMode = CAMS.includes(m) ? m : 'chase'; save.cam = camMode; store(); $('camBtn').textContent = '🎥 ' + T(CAMNAMES[camMode]); placeCamera.c = null; }
function cycleCam() { setCam(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]); msg(Z(`視角：${CAMNAMES[camMode].zh}`, `Camera: ${CAMNAMES[camMode].en}`)); }
// touch: a stick on the left, the throttle and the weapons on the right
const touch = { on: false, stick: null, px: 0, py: 0, gun: false };
addEventListener('touchstart', () => { if (!touch.on) { touch.on = true; document.body.classList.add('touch'); setKeys(save.keys); } }, { passive: true });
const yoke = $('yoke'), knob = $('yokeKnob');
yoke.addEventListener('pointerdown', (e) => { touch.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; yoke.setPointerCapture(e.pointerId); });
yoke.addEventListener('pointermove', (e) => { if (!touch.stick || e.pointerId !== touch.stick.id) return; touch.px = clamp((e.clientX - touch.stick.x) / 70, -1, 1); touch.py = clamp((e.clientY - touch.stick.y) / 70, -1, 1); knob.style.transform = `translate(${touch.px * 40}px, ${touch.py * 40}px)`; });
const stickUp = () => { touch.stick = null; touch.px = touch.py = 0; knob.style.transform = ''; }; yoke.addEventListener('pointerup', stickUp); yoke.addEventListener('pointercancel', stickUp);
$('thrSlider').addEventListener('input', (e) => { thrSet = +e.target.value / 100; if (P) P.thrTouch = thrSet; });
const tb = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); audioInit(); if (mode === 'fly') fn(); });
tb('tMsl', shoot); tb('tFlr', flares); tb('tWpn', cycleWeapon); tb('tTgt', () => C.cycleTarget(P));
$('tGun').addEventListener('pointerdown', (e) => { e.preventDefault(); touch.gun = true; if (wpn !== 'gun') wpn = 'gun'; }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('tGun').addEventListener(ev, () => (touch.gun = false));
$('camBtn').onclick = () => cycleCam(); $('pauseBtn').onclick = () => pause(true);
const pad = {};
function readInput(dt) {
  const k = (c) => keys.has(c), ramp = (cur, want, rate) => cur + clamp(want - cur, -rate * dt, rate * dt);
  let p = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0), r = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0), y = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
  if (save.invert) p = -p;
  let gun = k('Space') || touch.gun; const brake = k('KeyB');
  if (k('KeyR')) thrSet = Math.min(1, thrSet + dt * 0.6); if (k('KeyF')) thrSet = Math.max(0, thrSet - dt * 0.6);
  const gp = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (gp) {
    const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v); p += dz(gp.axes[1] || 0) * (save.invert ? -1 : 1); r += dz(gp.axes[0] || 0); y += dz(gp.axes[2] || 0);
    const tr = (gp.buttons[7]?.value || 0) - (gp.buttons[6]?.value || 0); if (tr) thrSet = clamp(thrSet + tr * dt * 0.8, 0, 1);
    const B = (i) => gp.buttons[i]?.pressed, edge = (i, fn) => { if (B(i) && !pad[i]) fn(); pad[i] = B(i); };
    if (B(0)) gun = true; edge(1, shoot); edge(2, flares); edge(3, cycleWeapon); edge(4, () => C.cycleTarget(P)); edge(5, cycleCam); edge(9, () => pause(true));
  }
  if (touch.stick) { p += touch.py * (save.invert ? -1 : 1); r += touch.px; }
  if (isEasy()) {
    // up climbs, down dives, left and right turn; Shift boosts, F slows
    let x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0), y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    if (save.invert) y = -y;
    if (mouse.on) { const dz = (v) => (Math.abs(v) < 0.06 ? 0 : (v - Math.sign(v) * 0.06) / 0.94); x += dz(clamp((mouse.x - innerWidth / 2) / (innerWidth * 0.22), -1, 1)); y += dz(clamp((innerHeight / 2 - mouse.y) / (innerHeight * 0.24), -1, 1)) * (save.invert ? -1 : 1); }
    if (touch.stick) { x += touch.px; y += -touch.py * (save.invert ? -1 : 1); }
    if (gp) { const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v); x += dz(gp.axes[0] || 0); y += -dz(gp.axes[1] || 0) * (save.invert ? -1 : 1); }
    inp.x = clamp(x, -1, 1); inp.y = clamp(y, -1, 1);
    inp.boost = k('ShiftLeft') || k('ShiftRight') || k('KeyR') || (gp && (gp.buttons[7]?.value || 0) > 0.5); inp.slow = k('KeyF') || k('KeyB') || (gp && (gp.buttons[6]?.value || 0) > 0.5);
    inp.gun = gun || mouse.gun || k('KeyJ'); wpn = autoWeapon(); inp.wpn = wpn; inp.brake = false;
    $('thrSlider').value = Math.round(P.thr * 100);
    return inp;
  }
  inp.pitch = ramp(inp.pitch, clamp(p, -1, 1), 4); inp.roll = ramp(inp.roll, clamp(r, -1, 1), 6); inp.yaw = ramp(inp.yaw, clamp(y, -1, 1), 3);
  inp.thr = thrSet; inp.gun = gun && wpn === 'gun'; inp.wpn = wpn; inp.brake = brake;
  if (!$('thrSlider').matches(':active')) $('thrSlider').value = Math.round(thrSet * 100);
  return inp;
}
// the key list on the right
const LEGEND = [['S / W', Z('拉桿／推桿', 'Pull / push')], ['A / D', Z('轉彎（傾斜機身）', 'Turn (bank)')], ['Q / E', Z('方向舵', 'Rudder')], ['R / F', Z('油門（到底＝後燃器）', 'Throttle (max = burner)')], ['B', Z('減速板', 'Speed brake')],
  [Z('空白鍵', 'Space'), Z('機砲（按住）', 'Gun (hold)')], ['X', Z('發射飛彈', 'Fire missile')], ['V', Z('換武器', 'Weapon')], ['T', Z('換目標', 'Next target')], ['Z', Z('熱焰彈', 'Flares')],
  ['C', Z('視角', 'Camera')], ['L', Z('按住看目標', 'Hold: look at target')], ['Esc', Z('暫停', 'Pause')], ['M', Z('靜音', 'Mute')], ['K', Z('隱藏按鍵表', 'Hide this list')]];
const LEGEND_EASY = [[Z('滑鼠', 'Mouse'), Z('移到哪裡就飛向哪裡', 'Fly toward the pointer')], ['W / S', Z('上升／下降', 'Climb / dive')], ['A / D', Z('左轉／右轉', 'Turn left / right')], ['Shift', Z('加速', 'Boost')], ['F', Z('減速', 'Slow down')],
  [Z('空白鍵／左鍵', 'Space / L-click'), Z('機砲（會自動瞄準）', 'Gun (aim assist)')], [Z('X／右鍵', 'X / R-click'), Z('飛彈（自動鎖定）', 'Missile (locks by itself)')], ['Z', Z('熱焰彈', 'Flares')], ['T', Z('換目標', 'Next target')],
  ['C', Z('視角', 'Camera')], ['Esc', Z('暫停', 'Pause')], ['K', Z('隱藏按鍵表', 'Hide this list')]];
function buildLegend() {
  $('keys').innerHTML = `<div class="kh">${T(Z('操作按鍵', 'Controls'))}</div>` + (save.handling !== 'arcade' && save.handling !== 'sim' ? LEGEND_EASY : LEGEND).map(([k, d]) => `<div class="kr"><kbd>${T(k)}</kbd><span>${T(d)}</span></div>`).join('');
  $('yokeTip').textContent = T(Z('搖桿：往下拉＝機頭上', 'Stick: pull down = nose up')); $('thrTip').textContent = T(Z('油門', 'Throttle'));
  for (const [id, z] of Object.entries({ tGun: Z('機砲', 'GUN'), tMsl: Z('飛彈', 'MSL'), tFlr: Z('熱焰彈', 'FLARE'), tWpn: Z('換武器', 'WPN'), tTgt: Z('換目標', 'TGT') })) $(id).textContent = T(z);
  setCam(camMode);
}
function setKeys(v) { save.keys = v; store(); $('keys').hidden = !v || mode !== 'fly' || touch.on; }

// ---------------------------------------------------------------- cameras
const shakeV = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function placeCamera(dt) {
  let fov = 62;
  const J = killCam ? killCam.J : P, len = J.T.len;
  if (killCam) {
    // a moment watching the jet you shot down
    const want = J.pos.clone().add(killCam.off); if (!placeCamera.c) placeCamera.c = want.clone(); placeCamera.c.lerp(want, Math.min(1, dt * 4)); camera.position.copy(placeCamera.c); camera.up.copy(UP); camera.lookAt(J.pos); fov = 50;
  } else if (camMode === 'cockpit' && !lookHeld) {
    camera.position.copy(P.pos).addScaledVector(P.f, len * 0.22).addScaledVector(P.up, 0.85); camera.quaternion.copy(P.quat); fov = 70;
  } else if ((camMode === 'target' || lookHeld) && P.target && P.target.alive) {
    // behind you, looking past you at the target
    const toT = P.target.pos.clone().sub(P.pos).normalize(), want = P.pos.clone().addScaledVector(toT, -len * 2.6).addScaledVector(P.up, len * 0.55);
    if (!placeCamera.c) placeCamera.c = want.clone(); placeCamera.c.lerp(want, Math.min(1, dt * 6)); camera.position.copy(placeCamera.c);
    camera.up.copy(P.up).lerp(UP, 0.5).normalize(); camera.lookAt(P.target.pos.clone().lerp(P.pos, 0.35)); fov = 66;
  } else {
    // chase: behind and a little above, rolling with the jet; it swings out a little when you pull hard
    // behind and above, lagging a little: the jet swings across the picture as it turns and climbs, and the camera
    // rolls only part of the way with it, so the bank is easy to see
    const wantUp = P.up.clone().lerp(UP, P.easy ? 0.8 : P.arcade ? 0.6 : 0.2).normalize();
    if (!placeCamera.up) placeCamera.up = wantUp.clone(); placeCamera.up.lerp(wantUp, Math.min(1, dt * 3)).normalize();
    const want = P.pos.clone().addScaledVector(P.f, -len * 1.75).addScaledVector(placeCamera.up, len * 0.42);
    if (!placeCamera.c) placeCamera.c = want.clone(); placeCamera.c.lerp(want, Math.min(1, dt * (P.easy ? 5 : P.arcade ? 4.5 : 8))); camera.position.copy(placeCamera.c);
    camera.up.copy(placeCamera.up); camera.lookAt(P.pos.clone().addScaledVector(P.f, len * 3).addScaledVector(placeCamera.up, len * 0.15));
    fov = 62 + clamp((P.spdKt - 350) / 30, -4, 10);
  }
  if (shake > 0) { camera.position.add(shakeV.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shake * 1.5)); shake = Math.max(0, shake - dt * 2); }
  if (camera.position.y < 3) camera.position.y = 3;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- what happens in the fight: effects, sounds, words
const near = (p) => clamp(1 - p.distanceTo(camera.position) / 6000, 0.1, 1);
function events() {
  for (const e of C.events.splice(0)) {
    if (e.k === 'hit') {
      if (e.at) FX.hit(e.at);
      if (e.J === P) { sfx('hitme'); shake = Math.max(shake, e.how === 'gun' ? 0.4 : 1.2); if (P.hp < P.T.hp * 0.35 && !hintsSaid.dmg) { hintsSaid.dmg = true; msg(Z('機體嚴重受損！', 'Heavy damage!'), '#ff5a4a'); } }
      else if (e.from === P && e.how === 'gun') sfx('ping', 1);
    }
    if (e.k === 'kill') {
      FX.boom(e.J.pos, e.J.vel, e.J.T.len > 12 ? 1.2 : 0.8); sfx('boom', near(e.J.pos));
      if (e.J === P) { shout(Z('你被擊落了', 'You were shot down'), '#ff5a4a'); end(false, 'down'); }
      else if (e.from === P) {
        shout(Z(`擊落 ${e.J.name}！`, `Splash ${e.J.name}!`), '#86ffa8'); msg(Z(`你擊落了 ${e.J.name}（${e.how === 'gun' ? '機砲' : '飛彈'}）`, `You shot down ${e.J.name} (${e.how === 'gun' ? 'gun' : 'missile'})`), '#86ffa8'); callout('splash one', { rate: 1.2 });
        if (camMode !== 'cockpit' && !e.J.T.drone && !e.J.T.missile) { killCam = { J: e.J, t: 2.2, off: new THREE.Vector3().subVectors(P.pos, e.J.pos).normalize().multiplyScalar(e.J.T.len * 4).add(new THREE.Vector3(0, e.J.T.len, 0)) }; placeCamera.c = null; }
      } else if (e.J.side === 'blue') msg(Z(`${e.J.name} 被擊落了！`, `${e.J.name} is down!`), '#ff5a4a');
      else msg(Z(`${e.from.name} 擊落了 ${e.J.name}`, `${e.from.name} shot down ${e.J.name}`), '#7ac8ff');
    }
    if (e.k === 'launch') {
      if (e.J === P) sfx('launch');
      else {
        if (e.J.pos.distanceTo(camera.position) < 3000) sfx('launch');
        if (e.m.target === P) { msg(Z(`${e.J.name} 對你發射飛彈！`, `${e.J.name} fired a missile at you!`), '#ff5a4a'); if (!hintsSaid.flare) { hintsSaid.flare = true; hint(Z('飛彈來襲！往紅色箭頭的垂直方向急轉，並按 Z 放熱焰彈。', 'Missile! Turn hard across the red arrow and press Z for flares.')); } }
      }
    }
    if (e.k === 'det' && !e.ground) { FX.boom(e.at, null, 0.4); sfx('farboom', near(e.at)); }
    if (e.k === 'decoy' && e.m.target === P) msg(Z('熱焰彈騙走了飛彈！', 'Flares decoyed the missile!'), '#86ffa8');
    if (e.k === 'decoy' && e.m.from === P) msg(Z('飛彈被熱焰彈騙走了', 'Your missile went for a flare'), '#ffcf5a');
    if (e.k === 'crash') { FX.splash(e.J.pos, e.J.pos.y < 5); sfx('boom', near(e.J.pos) * 0.8); if (e.J === P && !result) { shout(Z('墜毀', 'Crashed'), '#ff5a4a'); end(false, 'crash'); } }
    if (e.k === 'leak') {
      FX.boom(e.J.pos, null, e.J.T.missile ? 1.6 : 0.6); sfx('farboom', 1);
      msg(e.J.T.missile ? Z('巡弋飛彈擊中了機場！', 'A cruise missile hit the airport!') : Z(`${e.J.name} 越過了海岸線！`, `${e.J.name} crossed the coast!`), '#ff5a4a');
      if (C.leaked >= 2) end(false, 'leak');
    }
  }
}
function end(win, why) { if (result) return; result = { win, why }; endT = win ? 3.5 : 3; sfx(win ? 'win' : 'lose'); }
function missionState(dt) {
  fightT += dt;
  if (!result && C.jets.filter((j) => j.side === 'red' && j.alive).length === 0) { shout(Z('任務完成！', 'Mission complete!'), '#86ffa8'); end(true, 'clear'); }
  if (P.alive && P.out) { outT += dt; if (outT > 25 && !result) { shout(Z('脫離戰區', 'You left the fight'), '#ffcf5a'); end(false, 'out'); } } else outT = Math.max(0, outT - dt);
  if (result && (endT -= dt) <= 0) report();
}
function objective() {
  const reds = C.jets.filter((j) => j.side === 'red'), left = reds.filter((j) => j.alive).length;
  let s = T(Z(`敵機 ${left}／${reds.length}`, `Enemies ${left}/${reds.length}`));
  if (M.goal) s += T(M.goal === 'coast' ? Z(`　越過海岸 ${C.leaked}／2`, `   past the coast ${C.leaked}/2`) : Z(`　擊中機場 ${C.leaked}／2`, `   airport hits ${C.leaked}/2`));
  return s;
}

// ---------------------------------------------------------------- the debrief
function report() {
  mode = 'report'; $('flyui').hidden = true; $('keys').hidden = true; $('sub').hidden = true; document.body.classList.remove('flying'); silenceTones();
  const kills = P.kills, sh = C.shots, acc = sh.gun ? sh.hit / sh.gun : 0, hp = P.hp / P.T.hp, win = result.win;
  const reds = C.jets.filter((j) => j.side === 'red').length;
  const score = Math.max(0, Math.round(600 * kills / Math.max(1, reds) + (win ? 600 + hp * 300 + Math.max(0, 300 - fightT) : 0) + acc * 300 + (sh.msl ? (sh.mslHit / sh.msl) * 200 : 0) - C.leaked * 250));
  const stars = !win ? 0 : score >= 1750 ? 3 : score >= 1300 ? 2 : 1;
  const best = save.best[M.id]; if (win && (!best || score > best.score)) { save.best[M.id] = { score, stars }; store(); }
  const why = { clear: Z('所有敵機都被擊落了', 'Every enemy is down'), down: Z('你被擊落了', 'You were shot down'), crash: Z('你撞上了地面', 'You hit the ground'), leak: M.goal === 'base' ? Z('太多巡弋飛彈擊中機場', 'Too many cruise missiles hit the airport') : Z('太多無人機越過海岸', 'Too many drones crossed the coast'), out: Z('你離開了作戰區域', 'You left the area') }[result.why];
  $('rTitle').textContent = T(win ? Z('任務完成', 'Mission complete') : Z('任務失敗', 'Mission failed'));
  $('rStars').textContent = win ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '✖';
  $('rScore').textContent = `${T(why)} · ${T(Z('分數', 'Score'))} ${score}`;
  $('rFlight').textContent = `${T(M.name)} · ${T(JETS[save.jet].name)}`;
  const items = [
    [Z('擊落', 'Kills'), String(kills), kills > 0], [Z('機砲命中率', 'Gun accuracy'), sh.gun ? `${Math.round(acc * 100)}% (${sh.hit}/${sh.gun})` : '—', acc > 0.1],
    [Z('飛彈命中', 'Missile hits'), `${sh.mslHit}/${sh.msl}`, sh.msl === 0 || sh.mslHit / sh.msl >= 0.5], [Z('機體狀況', 'Airframe'), `${Math.round(hp * 100)}%`, hp > 0.5],
    [Z('最大 G', 'Max G'), P.maxG.toFixed(1), true], [Z('時間', 'Time'), `${Math.floor(fightT / 60)}:${String(Math.floor(fightT % 60)).padStart(2, '0')}`, true],
  ];
  if (M.goal) items.push([M.goal === 'base' ? Z('擊中機場', 'Airport hits') : Z('越過海岸', 'Past the coast'), String(C.leaked), C.leaked === 0]);
  $('rItems').innerHTML = items.map(([k, v, good]) => `<li class="${good ? 'ok' : 'bad'}"><span>${T(k)}</span><b>${v}</b></li>`).join('');
  const i = MISSIONS.findIndex((m) => m.id === M.id); $('nextBtn').hidden = !win || !MISSIONS[i + 1] || MISSIONS[i + 1].custom;
  $('report').hidden = false;
}

// ---------------------------------------------------------------- every frame
let last = performance.now();
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const d = Math.min(2, devicePixelRatio || 1); hud.width = w * d; hud.height = h * d; hud.style.width = w + 'px'; hud.style.height = h + 'px'; }
addEventListener('resize', resize);
const trc = [];
function visuals(dt) {
  for (const J of C.jets) {
    const m = models.get(J); if (!m) continue;
    m.root.visible = !(J.crashed && J.deadT > 0.2);
    m.root.position.copy(J.pos); m.root.quaternion.copy(J.quat); m.update(J, simT);
    if (!J.alive && !J.crashed) FX.trail(J.pos, true, true);
    else if (J.alive && J.smoke > 0 && Math.random() < 0.6) FX.trail(J.pos.clone().addScaledVector(J.f, -J.T.len * 0.4), false, J.hp < J.T.hp * 0.2);
    if (J.alive && J.n > 6 && !J.T.drone && !J.T.missile && Math.random() < 0.8) { const s = J.T.span * 0.47; FX.vapour(J.pos.clone().addScaledVector(J.right, s).addScaledVector(J.f, -2), J.vel); FX.vapour(J.pos.clone().addScaledVector(J.right, -s).addScaledVector(J.f, -2), J.vel); }
    if (J.alive && J.T.missile) FX.exhaust(J.pos.clone().addScaledVector(J.f, -J.T.len * 0.55), false);
  }
  // missiles: a model each, and a trail of dots along the way since the last frame
  const live = new Set(C.missiles);
  for (const [m, mod] of mslModels) if (!live.has(m)) { scene.remove(mod); mslModels.delete(m); }
  for (const m of C.missiles) {
    let mod = mslModels.get(m); if (!mod) { mod = makeMissile(m.kind === 'rad'); scene.add(mod); mslModels.set(m, mod); m.lastFx = m.p.clone(); }
    mod.position.copy(m.p); mod.lookAt(m.p.clone().sub(m.dir)); const burning = m.t < m.w.burn; mod.userData.flame.visible = burning;
    const steps = Math.min(8, Math.ceil(m.lastFx.distanceTo(m.p) / 12)); for (let i = 1; i <= steps; i++) FX.exhaust(m.lastFx.clone().lerp(m.p, i / steps), burning); m.lastFx.copy(m.p);
  }
  for (const f of C.flares) FX.flare(f.p, f.v);
  trc.length = 0;
  for (const b of C.bullets) if (b.tracer && b.prev) { const blue = b.from.side === 'blue'; trc.push([b.prev.x, b.prev.y, b.prev.z, b.p.x, b.p.y, b.p.z, 1, blue ? 0.9 : 0.4, blue ? 0.5 : 0.3]); }
  FX.tracers(trc); FX.setScale(innerHeight, camera.fov); FX.update(dt);
}
let gunSnd = 0;
function frame(now) {
  const dt = Math.min(1 / 20, (now - last) / 1000); last = now;
  if (mode === 'fly') {
    simT += dt; const I = readInput(dt);
    for (let i = 0; i < 3; i++) C.step(dt / 3, I);
    events(); missionState(dt);
    if (P.firing && (gunSnd -= dt) <= 0) { sfx('gun', 0.8); gunSnd = 0.07; }
    for (const mm of msgs) mm.t -= dt; msgs = msgs.filter((mm) => mm.t > 0); if (big && (big.t -= dt) <= 0) big = null;
    if (killCam && (killCam.t -= dt) <= 0) { killCam = null; placeCamera.c = null; }
    placeCamera(dt); visuals(dt);
    const seeking = wpn !== 'gun' && P[wpn] > 0 && P.alive;
    cockpitTones({ seek: seeking && P.target ? P.lockOn : 0, lock: seeking && P.locked, warn: P.warn && P.alive ? clamp(1 - P.warn.d / 6000, 0.05, 1) : 0, ab: P.ab && camMode !== 'cockpit' });
    engineSound({ n1: P.alive ? 0.5 + P.thr * 0.5 : 0, ias: P.ias, inside: camMode === 'cockpit', rain: !!W.rain, rev: false, ground: false });
  } else if (mode === 'menu' && C) {
    // the menu's backdrop: two jets fighting, watched from nearby
    simT += dt; for (let i = 0; i < 2; i++) C.step(dt / 2); C.events.length = 0;
    const a = C.jets[0], b = C.jets[1];
    if (!a.alive || !b.alive || simT > 90) backdrop();
    else {
      const mid = a.pos.clone().lerp(b.pos, 0.3), want = a.pos.clone().addScaledVector(a.f, -40).addScaledVector(a.up, 9).add(new THREE.Vector3(Math.sin(simT * 0.1) * 30, 0, Math.cos(simT * 0.1) * 30));
      if (!placeCamera.c) placeCamera.c = want.clone(); placeCamera.c.lerp(want, Math.min(1, dt * 2)); camera.position.copy(placeCamera.c); camera.up.copy(UP); camera.lookAt(mid);
      if (Math.abs(camera.fov - 55) > 0.1) { camera.fov = 55; camera.updateProjectionMatrix(); }
      visuals(dt);
    }
  }
  if (scene && W) {
    W.follow(camera.position); updateLights(W, camera, simT, '05L'); updateWeather(W, camera, dt);
    renderer.render(scene, camera);
    if ((mode === 'fly' || mode === 'pause') && P) { const dpr = hud.width / innerWidth; hg.setTransform(dpr, 0, 0, dpr, 0, 0); drawHUD(hg, innerWidth, innerHeight, { cam: camera, P, C, wpn, msgs, big, T, out: P.out, time: simT, view: killCam ? 'kill' : camMode, allowed: allowed(), brake: inp.brake, easy: isEasy(), mouse: isEasy() && mouse.on ? mouse : null, objective: objective(), goalPos: M.goal === 'base' ? new THREE.Vector3(0, 0, 0) : null }); }
    else hg.clearRect(0, 0, hud.width, hud.height);
  }
  requestAnimationFrame(frame);
}
function backdrop() {
  buildScene({ time: 'sunset', wx: 'cloudy' });
  C = createCombat({}); const Mb = { foes: [['kestrel', 0.6, 1]], allies: [], weapons: ['gun'], start: 'merge' };
  const a = setupMission(C, Mb, save.jet); a.ai = true; a.skill = 0.6; a.player = false; addModels(); simT = 0; placeCamera.c = null;
  const b = C.jets[1]; b.pos.copy(a.pos).addScaledVector(a.f, 900).add(new THREE.Vector3(150, 60, 0)); b.quat.copy(a.quat); b.vel.copy(a.vel); P = null;
}
resize(); setCam(save.cam); menu(); requestAnimationFrame(frame);
window.CB = { get C() { return C; }, get P() { return P; }, get mode() { return mode; }, start, save, setCam, keys, inp, camera, report, set wpn(v) { wpn = v; }, get wpn() { return wpn; } };
