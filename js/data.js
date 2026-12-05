// 破雲戰機 Cloudbreak: the fighters, their weapons and the missions; and, below, the airport the world is built
// around (Taoyuan, from the landing game this one grew out of). Units: metres, seconds, kg, newtons.
export const KT = 0.514444, FT = 0.3048, NM = 1852;
const N = (zh, en) => ({ zh, en });

// ---------------------------------------------------------------- the jets
// mass (kg, combat weight), wing area S (m²), military / afterburner thrust (N), CD0, induced drag k, CLmax, the G
// limit, roll rate (deg/s), the gun's rounds, IR and radar missiles carried, flares, hit points; the model's shape.
export const JETS = {
  f16: { name: N('F-16V 戰隼', 'F-16V Viper'), short: 'F-16V', mass: 12000, S: 27.9, mil: 76000, ab: 129000, cd0: 0.0175, k: 0.11, clmax: 1.55, gmax: 9, roll: 270, gun: 510, ir: 4, rad: 2, flares: 30, hp: 100,
    shape: 'f16', len: 15.0, span: 9.96, desc: N('單發輕型戰機，最敏捷、加速最快。', 'A light single-engine fighter: the most agile, the quickest to accelerate.') },
  idf: { name: N('F-CK-1 經國號', 'F-CK-1 Ching-kuo'), short: 'F-CK-1', mass: 10500, S: 24.3, mil: 54000, ab: 84000, cd0: 0.0165, k: 0.105, clmax: 1.6, gmax: 8.5, roll: 300, gun: 511, ir: 4, rad: 2, flares: 36, hp: 95,
    shape: 'idf', len: 14.2, span: 9.0, desc: N('台灣自製的雙發戰機，滾轉最快、熱焰彈最多。', 'Built in Taiwan, twin-engined: the fastest roll and the most flares.') },
  m2000: { name: N('幻象 2000-5', 'Mirage 2000-5'), short: 'M2000-5', mass: 10800, S: 41.0, mil: 64000, ab: 95000, cd0: 0.0155, k: 0.13, clmax: 1.45, gmax: 9, roll: 250, gun: 250, ir: 2, rad: 4, flares: 28, hp: 100,
    shape: 'm2000', len: 14.4, span: 9.13, desc: N('大面積三角翼，高空高速最強，雷達飛彈最多。', 'A big delta: the best high and fast, and the most radar missiles.') },
  // the other side (aggressors in training; a fictional enemy force in the missions)
  f5: { name: N('F-5E 假想敵', 'F-5E Aggressor'), short: 'F-5E', mass: 7000, S: 17.3, mil: 30000, ab: 44000, cd0: 0.019, k: 0.12, clmax: 1.5, gmax: 7.3, roll: 220, gun: 280, ir: 2, rad: 0, flares: 15, hp: 70, shape: 'f5', len: 14.4, span: 8.1 },
  kestrel: { name: N('紅隼', 'Kestrel'), short: 'KESTREL', mass: 20000, S: 62, mil: 150000, ab: 240000, cd0: 0.02, k: 0.1, clmax: 1.6, gmax: 8.5, roll: 210, gun: 150, ir: 2, rad: 2, flares: 24, hp: 110, shape: 'kestrel', len: 21.9, span: 14.7 },
  ghost: { name: N('幽靈', 'Wraith'), short: 'WRAITH', mass: 19000, S: 62, mil: 160000, ab: 270000, cd0: 0.018, k: 0.095, clmax: 1.75, gmax: 9.5, roll: 260, gun: 200, ir: 4, rad: 2, flares: 40, hp: 160, shape: 'kestrel', len: 22.0, span: 14.7, black: true },
  drone: { name: N('無人機', 'Drone'), short: 'DRONE', mass: 2500, S: 12, mil: 9000, ab: 9000, cd0: 0.025, k: 0.12, clmax: 1.2, gmax: 4, roll: 90, gun: 0, ir: 0, rad: 0, flares: 0, hp: 30, shape: 'drone', len: 8, span: 12, drone: true },
  cruise: { name: N('巡弋飛彈', 'Cruise missile'), short: 'CRUISE', mass: 1300, S: 3, mil: 9000, ab: 9000, cd0: 0.012, k: 0.1, clmax: 1.0, gmax: 3, roll: 90, gun: 0, ir: 0, rad: 0, flares: 0, hp: 18, shape: 'cruise', len: 6.2, span: 2.6, missile: true },
};
export const PLAYER_JETS = ['f16', 'idf', 'm2000'];

// ---------------------------------------------------------------- weapons
// gun: rounds/s, muzzle speed, damage per hit, lifetime, spread. IR: seeker cone (deg), lock time, range, burn time,
// acceleration, top speed, max G, lifetime, proximity fuse, damage, the chance a flare decoys it. Radar: needs a radar
// lock inside the radar cone; longer range; flares fool it less.
export const WEAPONS = {
  gun: { rate: 50, speed: 1050, dmg: 5, life: 1.6, spread: 0.0022 },
  ir: { name: N('紅外線飛彈', 'IR missile'), short: 'SRM', cone: 30, lock: 0.9, range: 7500, min: 300, burn: 2.6, accel: 300, top: 850, g: 50, life: 18, fuse: 14, dmg: 105, decoy: 0.2 },
  rad: { name: N('雷達飛彈', 'Radar missile'), short: 'MRM', cone: 25, lock: 1.6, range: 22000, min: 1200, burn: 4.0, accel: 220, top: 1150, g: 42, life: 40, fuse: 16, dmg: 115, decoy: 0.06 },
};

// ---------------------------------------------------------------- missions
// foes / allies: [jet, skill 0..1, count]; the weapons you may use; where it starts ('merge': head-on over Linkou,
// 'intercept': they come in over the strait); what wins it (all foes down; and for 'coast'/'base', none gets through)
export const MISSIONS = [
  { id: 'guns', name: N('機砲纏鬥訓練', 'Guns-only training'), brief: N('教官駕駛 F-5E 假想敵，在林口上空跟你一對一機砲纏鬥。不准用飛彈：繞到他後面，用機砲打下他（訓練彈）。', 'An instructor in an F-5E aggressor meets you over Linkou, one on one, guns only. No missiles: get behind him and gun him down (training rounds).'),
    foes: [['f5', 0.35, 1]], allies: [], weapons: ['gun'], time: 'day', wx: 'clear', start: 'merge', train: true },
  { id: 'twovtwo', name: N('二對二訓練', 'Two versus two'), brief: N('你和僚機對上兩架假想敵。紅外線飛彈和機砲都可以用，記得照顧你的僚機。', 'You and your wingman against two aggressors. IR missiles and guns are allowed; look after your wingman.'),
    foes: [['f5', 0.45, 2]], allies: [['f16', 0.5, 1]], weapons: ['gun', 'ir'], time: 'day', wx: 'cloudy', start: 'merge', train: true },
  { id: 'drones', name: N('攔截無人機', 'Drone intercept'), brief: N('六架不明無人機從台灣海峽飛向海岸。在牠們越過海岸線前全部擊落。', 'Six unidentified drones are crossing the Taiwan Strait toward the coast. Shoot them all down before they cross the coastline.'),
    foes: [['drone', 0.3, 6]], allies: [], weapons: ['gun', 'ir', 'rad'], time: 'sunset', wx: 'clear', start: 'intercept', goal: 'coast' },
  { id: 'defend', name: N('保衛桃園', 'Defend Taoyuan'), brief: N('巡弋飛彈貼著海面飛向桃園機場，還有兩架紅隼護航。先打巡弋飛彈！', 'Cruise missiles are skimming the sea toward Taoyuan Airport, escorted by two Kestrels. The cruise missiles first!'),
    foes: [['cruise', 0.2, 5], ['kestrel', 0.5, 2]], allies: [['idf', 0.55, 1]], weapons: ['gun', 'ir', 'rad'], time: 'day', wx: 'cloudy', start: 'intercept', goal: 'base' },
  { id: 'wolves', name: N('狼群', 'Wolf pack'), brief: N('四架紅隼組成的戰鬥群闖進來了。你和僚機要在雲層間跟他們纏鬥。', 'Four Kestrels on a fighter sweep. You and your wingman fight them among the clouds.'),
    foes: [['kestrel', 0.6, 4]], allies: [['f16', 0.6, 1]], weapons: ['gun', 'ir', 'rad'], time: 'day', wx: 'cloudy', start: 'merge' },
  { id: 'ace', name: N('王牌對決', 'The ace'), brief: N('敵方王牌「幽靈」點名要找你。一對一：他會閃飛彈、會放熱焰彈，也會等你犯錯。', 'The enemy ace "Wraith" has asked for you by name. One on one: he dodges missiles, drops flares, and waits for your mistake.'),
    foes: [['ghost', 0.92, 1]], allies: [], weapons: ['gun', 'ir', 'rad'], time: 'sunset', wx: 'clear', start: 'merge' },
  { id: 'free', name: N('自由空戰', 'Free fight'), brief: N('自己決定敵機、數量、時間和天氣。', 'Choose the enemies, how many, the time and the weather.'), custom: true },
];
export const TIMES = { day: N('白天', 'Day'), sunset: N('黃昏', 'Sunset'), night: N('夜晚', 'Night') };
export const WXS = { clear: N('晴朗', 'Clear'), cloudy: N('多雲', 'Cloudy'), rain: N('下雨', 'Rain') };

// ================================================================ the airport (from the landing game)
// the four aircraft, roughly to their real size and numbers
// len/span/height (m), fuselage radius, engines' radius, landing mass (kg), wing area (m²), max thrust per engine (N),
// lift with each flap setting (CL at zero alpha) and drag of it, Vref (kt), tail-strike pitch (deg)
export const TYPES = {
  a321: { name: 'Airbus A321neo', short: 'A321neo', len: 44.5, span: 35.8, height: 11.8, r: 2.0, eng: 1.05, mass: 70000, S: 122.6, thrust: 147000, vref: 136, tail: 9.7, wide: false, tip: 'sharklet', flapNames: ['0', '1', '2', '3', 'FULL'], airbus: true, mainX: 1.2, mainH: 3.3, noseX: 17 },
  a350: { name: 'Airbus A350-900', short: 'A350', len: 66.8, span: 64.75, height: 17.1, r: 3.0, eng: 1.6, mass: 190000, S: 442, thrust: 374000, vref: 140, tail: 10.0, wide: true, tip: 'curve', flapNames: ['0', '1', '2', '3', 'FULL'], airbus: true, mainX: 2.0, mainH: 4.7, noseX: 27 },
  b787: { name: 'Boeing 787-10', short: '787-10', len: 68.3, span: 60.1, height: 17.0, r: 2.9, eng: 1.5, mass: 195000, S: 377, thrust: 340000, vref: 151, tail: 8.9, wide: true, tip: 'raked', flapNames: ['UP', '1', '5', '20', '30'], airbus: false, mainX: 2.4, mainH: 4.6, noseX: 29 },
  b777: { name: 'Boeing 777-300ER', short: '777-300ER', len: 73.9, span: 64.8, height: 18.5, r: 3.1, eng: 1.9, mass: 235000, S: 436.8, thrust: 512000, vref: 152, tail: 8.4, wide: true, tip: 'raked', flapNames: ['UP', '1', '5', '20', '30'], airbus: false, mainX: 2.8, mainH: 4.9, noseX: 31 },
};
export const FLAPS = { cl0: [0.22, 0.5, 0.78, 1.02, 1.3], cd: [0, 0.006, 0.016, 0.032, 0.058], vmax: [340, 230, 215, 195, 180] };

export const AIRLINES = {
  cal: { name: N('中華航空', 'China Airlines'), call: 'Dynasty', code: 'CI', types: ['a350', 'b777', 'a321'], tint: '#b04a8a', nums: [5, 6, 31, 103, 931] },
  eva: { name: N('長榮航空', 'EVA Air'), call: 'EVA', code: 'BR', types: ['b787', 'b777', 'a321'], tint: '#1f6a4a', nums: [12, 26, 51, 196, 892] },
  sjx: { name: N('星宇航空', 'STARLUX'), call: 'Starwalker', code: 'JX', types: ['a350', 'a321'], tint: '#8a6a3a', nums: [2, 8, 12, 801, 862] },
};

// Taoyuan (RCTP / TPE): two parallel runways on 053°/233°, the terminals between them. x is east, z is south.
export const HDG = 53;
const rad = (d) => (d * Math.PI) / 180;
export const U = [Math.sin(rad(HDG)), -Math.cos(rad(HDG))]; // along the runways, toward 053
export const RGT = [Math.cos(rad(HDG)), Math.sin(rad(HDG))]; // to the right of 053 (toward 143)
const rw = (off, along, len) => ({ cx: RGT[0] * off + U[0] * along, cz: RGT[1] * off + U[1] * along, len, w: 60 });
export const STRIPS = { L: rw(-760, 150, 3660), R: rw(760, -150, 3800) }; // 05L/23R to the north-west, 05R/23L to the south-east
// a runway end to land on: the strip, the direction (+1 lands toward 053), its name
export const RUNWAYS = {
  '05L': { strip: 'L', dir: 1, name: '05L', hdg: 53, ils: 110.3 }, '05R': { strip: 'R', dir: 1, name: '05R', hdg: 53, ils: 111.7 },
  '23R': { strip: 'L', dir: -1, name: '23R', hdg: 233, ils: 109.3 }, '23L': { strip: 'R', dir: -1, name: '23L', hdg: 233, ils: 110.9 },
};
// the threshold point and the landing direction of a runway end (world x, z)
export function threshold(id) {
  const R = RUNWAYS[id], S = STRIPS[R.strip], d = [U[0] * R.dir, U[1] * R.dir], half = S.len / 2 - 120; // a displaced bit before the threshold
  return { x: S.cx - d[0] * half, z: S.cz - d[1] * half, dx: d[0], dz: d[1], hdg: R.hdg, S, R, ilsLen: S.len };
}

