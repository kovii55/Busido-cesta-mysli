// Simulace bitvy a exekutor stepQueue. Nezávislé na 3D (testovatelné v Node).
import { makeGrid, findPath, risky, walkable, nearestFree, clearLine, trapped, wayOut, flood, roomy, toCell, toWorld, BLOCK } from './nav.js';
import { rng, HALF, N, spawns } from './terrain.js';
import { ALLIES, NAMES, setTeam } from './plan.js';
import { layout, paper, freeze, foremost, numbers, without, SQUADS } from './formations.js';
import { onTop } from './forts.js';

export const WEAPONS = {
  katana: { name: 'Katana', range: 1.7, dmg: 25, cd: 1.0, info: 'Rychlá a vyvážená zbraň nablízko.' },
  jari: { name: 'Jari', range: 2.8, dmg: 23, cd: 1.2, info: 'Dlouhé kopí. Dosáhne dřív než ostatní zbraně nablízko – dobré do čela i do léčky.' },
  naginata: { name: 'Naginata', range: 2.5, dmg: 26, cd: 1.35, info: 'Ostří na dlouhé tyči: skoro dosah kopí a o něco silnější sek.' },
  odaci: { name: 'Ó-dači', range: 2.2, dmg: 38, cd: 1.95, info: 'Obří meč. Silný, ale pomalý.' },
  kanabo: { name: 'Kanabó', range: 1.8, dmg: 42, cd: 2.15, info: 'Okovaný kyj. Nejsilnější úder nablízko, nejpomalejší.' },
  jumi: { name: 'Jumi', range: 20, dmg: 25, cd: 2.5, ranged: true, arc: true, speed: 21, info: 'Luk. Šíp letí obloukem přes terén, balvan ho zastaví jen těsně u cíle.' },
  teppo: { name: 'Teppó', range: 32, dmg: 52, cd: 8, ranged: true, speed: 70, info: 'Mušketa. Nejdál a nejsilněji, ale dlouho se nabíjí a balvan i kopec ji zastaví.' },
  nagae: { name: 'Nagae-jari', range: 3.7, dmg: 24, cd: 1.55, info: 'Nejdelší píka. Udeří dřív než kdokoli nablízko, ale je pomalá a nosič jde o něco pomaleji.' },
  wakizasi: { name: 'Wakizaši', range: 1.4, dmg: 16, cd: 0.62, info: 'Krátký meč. Slabší, ale velmi rychlý a nosič běží nejrychleji. Dobrý na obchvaty.' },
  kusarigama: { name: 'Kusarigama', range: 3.4, dmg: 23, cd: 1.35, ranged: true, thrown: true, speed: 13, info: 'Srp na řetězu, bojuje jako střelec: hází závaží na krátkou vzdálenost a drží si odstup. Zásah nepřítele na chvíli zamotá, takže se nemůže hýbat ani útočit.' },
  suriken: { name: 'Šuriken', range: 10, dmg: 15, cd: 1.15, ranged: true, thrown: true, speed: 19, info: 'Vrhací hvězdice. Krátký dostřel a malé zranění, zato rychlé vrhy i za chůze.' },
  tate: { name: 'Tate', range: 1.4, dmg: 16, cd: 1.25, info: 'Štít. Zepředu ubere 40 % z rány nablízko i ze střely; sám útočí slabě a nosič jde pomaleji.' },
};
export const SHOT = 0.92; // do porostu se střílí z téhle části dostřelu
const SPEED = 3.6, RADIUS = 0.6, SNEAK = 2.6; // SNEAK = kam až se dojde v podřepu
const LOW = 0.5; // u.low je 0 (stojí) až 1 (přikrčený); od LOW je skrčený natolik, že se hůř trefuje
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function setWeapon(sim, unitId, weapon) {
  const u = sim.byId[unitId];
  if (sim.size > 3) { u.weapon = weapon; return; } // ve větších týmech se zbraně smějí opakovat
  const holder = sim.units.find(o => o.team === u.team && o !== u && o.weapon === weapon);
  if (holder) holder.weapon = u.weapon; // unikátnost v týmu: prohození
  u.weapon = weapon;
}

export const isGun = u => !!WEAPONS[u.weapon].ranged && !WEAPONS[u.weapon].thrown; // luk nebo mušketa
// Trojice má každou zbraň nejvýš jednou, větší tým nejvýš třikrát; nepřátelé mají vždy aspoň jednoho střelce.
function deal(r, needGun, n = 3) {
  const keys = Object.keys(WEAPONS), gun = k => isGun({ weapon: k });
  let pick = [];
  if (n <= 3) pick = keys.map(k => [r(), k]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
  else {
    const guns = Math.max(1, Math.round(n * (0.2 + r() * 0.15))), melee = keys.filter(k => !gun(k));
    for (let i = 0; i < guns; i++) pick.push(r() < 0.6 ? 'jumi' : 'teppo');
    while (pick.length < n) { const k = melee[Math.floor(r() * melee.length)]; if (pick.filter(x => x === k).length < (n > 5 ? 3 : 2)) pick.push(k); }
  }
  if (needGun && !pick.some(gun)) pick[0] = r() < 0.5 ? 'jumi' : 'teppo';
  const rank = k => gun(k) ? 2 : WEAPONS[k].ranged ? 1 : 0;
  return pick.sort((a, b) => rank(b) - rank(a));
}

const ENEMIES = [['e_gun', 'Džiró'], ['e_yari', 'Saburó'], ['e_kat', 'Rjú'], ['e_4', 'Gen'], ['e_5', 'Tecuo'], ['e_6', 'Kaito'], ['e_7', 'Goró'], ['e_8', 'Isamu'], ['e_9', 'Šin'], ['e_10', 'Haruki']]; // příjmení dostanou podle klanu
// Klany obyčejných bitev. Nemají nic společného s příběhem, tam nepřátele přejmenuje story.js na Kurogane.
const CLANS = ['Akagi', 'Kuroda', 'Šimazaki', 'Morikawa', 'Kanzaki', 'Išigami', 'Hajabusa', 'Tacumi'];
export function setClan(sim, clan) { for (const u of sim.units) if (u.team === 'enemy') u.name = `${clan} ${u.name.split(' ').at(-1)}`; }
export const DOCTRINES = {
  kryti_a_palba: { aggro: 6, hint: ['Vypadá to, že se drží zpátky a čekají.', 'Kopou se tam, jako by nechtěli nikam jít.'] },
  obchvat: { aggro: 8, hint: ['Jeden z nich se pořád toulá po křídle.', 'Někdo z nich se plížil stranou od ostatních.'] },
  prepad: { aggro: 5, hint: ['Domlouvali se šeptem a pak se jeden ztratil.', 'Jejich stopy končí v porostu.'] },
  drzeni_vysiny: { aggro: 7, hint: ['Hlídají si své místo a dál nejdou.', 'Mluvili o tom, že kdo má výhled, ten vyhrál.'] },
  vlny: { aggro: 9, hint: ['Křičeli, že půjdou jeden za druhým.', 'Rozdělili se na skupiny a dohadují se, kdo vyrazí první.'] },
  kleste: { aggro: 7, hint: ['Dívali se na obě krajní cesty, na střed ani jednou.', 'Ukazovali si oběma rukama, jako by svírali kleště.'] },
  vypad: { aggro: 10, hint: ['Jsou netrpěliví, chtějí vyrazit hned.', 'Už mají zbraně v rukou a přešlapují.'] },
};

export function makeSim(world, { fixed = false } = {}) {
  const size = world.size ?? 3;
  setTeam(size);
  const r = rng(world.seed + 7);
  const grid = makeGrid(world);
  const mk = (id, name, team, weapon, x, z) => {
    const p = nearestFree(grid, x, z);
    return { id, name, team, weapon, armor: 'do-maru', hp: 100, x: p.x, z: p.z, face: team === 'ally' ? Math.PI : 0,
      queue: [], step: 0, stepT: 0, reactions: [], path: [], goal: null, cooldown: 0, aim: 0, reveal: 0, inBush: false, spotted: false, atk: -9, hitT: -9, route: null, stuckT: 0, crouch: false, hidden: false, status: 'Čeká na rozkaz', waiting: false };
  };
  const wr = rng(world.seed + 11);
  const ours = fixed ? ['katana', 'jumi', 'jari'] : deal(wr, false, size).map(k => [wr(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const theirs = fixed ? ['teppo', 'naginata', 'katana'] : deal(wr, true, size);
  if (world.duel) { const hand = s => { const q = rng(world.seed + 11 + s); return deal(q, false, size).map(k => [q(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }; ours.splice(0, size, ...hand(world.duel === 'a' ? 100 : 200)); theirs.splice(0, size, ...hand(world.duel === 'a' ? 200 : 100)); }
  const units = ALLIES.map((id, i) => ({ ...mk(id, NAMES[id], 'ally', ours[i], spawns(size)[i].x, spawns(size)[i].z), squad: 0 }));
  const doctrines = fixed ? ['kryti_a_palba', 'obchvat', 'prepad', 'drzeni_vysiny'] : Object.keys(DOCTRINES);
  const doctrine = doctrines[Math.floor(r() * doctrines.length)];
  const north = world.features.filter(f => f.side === 'north');
  const cover = north.filter(f => f.type === 'boulder');
  const gunAt = cover[Math.floor(r() * cover.length)] ?? { x: 0, z: -10, radius: 1 };
  const nest = fixed ? null : world.forts?.find(f => f.z < -3); // je-li na jejich straně tvrz, obsadí ji střelec
  units.push(mk('e_gun', 'Džiró', 'enemy', theirs[0], nest ? nest.spots[0].x : gunAt.x + gunAt.radius + 0.9, nest ? nest.spots[0].z : gunAt.z - 0.3));
  const bush = north.find(f => f.type === 'bush');
  const second = doctrine === 'prepad' && bush ? bush : { x: -7, z: -11 };
  units.push(mk('e_yari', 'Saburó', 'enemy', theirs[1], second.x, second.z));
  units.push(mk('e_kat', 'Rjú', 'enemy', theirs[2], doctrine === 'obchvat' ? 12 : 6, -12));
  for (let i = 3; i < size; i++) { // další nepřátelé: střelci u krytů, ostatní ve skupinkách po celé šířce
    const rock = cover[(i * 2) % cover.length], gun = isGun({ weapon: theirs[i] });
    const x = gun && rock ? rock.x + (i % 2 ? 1.6 : -1.6) : [-13, -9, -3, 2, 9, 13, -6][i % 7] + (r() - 0.5) * 3, z = gun && rock ? rock.z - 1.6 : -9 - r() * 6;
    const p = nearestFree(grid, x, z), taken = units.some(o => dist(o, p) < 1.2);
    units.push(mk(ENEMIES[i][0], ENEMIES[i][1], 'enemy', theirs[i], taken ? p.x + 1.4 : p.x, taken ? p.z - 1.4 : p.z));
  }
  setClan({ units }, CLANS[world.seed % CLANS.length]);
  const byId = Object.fromEntries(units.map(u => [u.id, u])), lineup = units.filter(u => u.team === 'ally').sort((a, b) => a.x - b.x || a.z - b.z).map(u => u.id); // jak stáli na začátku zleva doprava
  const sim = { dt: 0.05, size, lineup, tick: 0, squads: SQUADS.map(() => ({ ...EMPTY })), cur: 0, world, grid, units, byId, doctrine, t: 0, shots: [], projectiles: [], log: [], fx: [], shotAt: {}, lastEnemyShot: -1, lastAllyHit: -1, orderAt: 0, over: null, formation: null, formUp: 0, orders: [], march: null, muster: null, away: null, clash: null, known: {}, seen: {}, events: [], seg: 0, alert: {}, marks: [], signals: {}, seq: 0, suspects: {} };
  if (world.duel) { // proti hráči: stejná výchozí místa z druhé strany, stejné životy, nikdo neví nic navíc
    sim.net = { out: [], last: {} };
    units.filter(u => u.team === 'enemy').forEach((u, i) => { const p = byId[ALLIES[i]], s = spawns(size)[i], q = world.even ? { x: -p.x, z: -p.z } : nearestFree(grid, -s.x, -s.z); u.x = q.x; u.z = q.z; });
    for (const u of units) u.hp0 = u.hp = 100;
    updateStealth(sim, true); sim.glimpsed = [];
    return sim;
  }
  if (fixed) sim.corps = []; // zkušební bitvy bez formací nepřítele
  if (!fixed) hideSpy(sim, rng(world.seed + 13));
  setDoctrine(sim, doctrine);
  if (!fixed) for (const u of units) if (u.team === 'enemy') u.hp = 100;
  for (const u of units) u.hp0 = u.hp;
  if (!fixed && wr() < (size === 3 ? 0.18 : 0.35)) { // někdo z nepřátel přišel už zraněný
    const u = units.filter(e => e.team === 'enemy' && !e.lurk).at(-1);
    u.hp = u.hp0 = 75; sim.limping = u.id;
  }
  updateStealth(sim, true);
  // V informačním kole je zahlédnut nejvýš jeden nebo dva nepřátelé, někdy žádný.
  const roll = r(), count = size > 3 ? 1 + Math.floor(roll * 3) : roll < 0.2 ? 0 : roll < 0.65 ? 1 : 2;
  sim.glimpsed = units.filter(e => e.team === 'enemy' && units.some(a => a.team === 'ally' && canSee(sim, a, e)))
    .map(e => [r(), e.id]).sort((a, b) => a[0] - b[0]).slice(0, count).map(x => x[1]);
  for (const id of sim.glimpsed) sim.seen[id] = { x: byId[id].x, z: byId[id].z, t: 0, armed: false };
  return sim;
}

// Jeden nepřítel nablízko často číhá v keři, háji nebo vysoké trávě. Stopa po něm je jen v hlášeních.
function hideSpy(sim, r) {
  if (sim.doctrine !== 'prepad' && r() > 0.6) return;
  const spots = spySpots(sim);
  if (spots.length) placeSpy(sim, spots[Math.floor(r() * spots.length)].id);
}
// Nepřítel měl čas se rozestavit: začíná schovaný za kryty na své straně, nejvýš dva za jedním
export function digIn(sim) {
  const rocks = sim.world.features.filter(f => f.type === 'boulder' && f.side === 'north'), used = {};
  for (const u of alive(sim, 'enemy')) {
    if (u.lurk || fortOf(sim, u)) continue;
    const f = rocks.filter(q => (used[q.id] ?? 0) < 2).sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (!f) break;
    const n = used[f.id] = (used[f.id] ?? 0) + 1, p = nearestFree(sim.grid, f.x + (n > 1 ? 0.9 : -0.4), f.z - f.radius - 0.9);
    if (alive(sim).some(o => o !== u && dist(o, p) < 0.9)) continue;
    Object.assign(u, { x: p.x, z: p.z }); if (sim.seen[u.id]) Object.assign(sim.seen[u.id], p);
  }
  updateStealth(sim, true);
}
// aspoň 8 m od našeho tábora, ať je čas si vzpomenout
export const spySpots = sim => sim.world.features.filter(f => f.type === 'bush' && f.z < 6 && !sim.units.some(o => !o.lurk && dist(o, f) < (o.team === 'ally' ? 8 : 2)));
export function placeSpy(sim, bushId) {
  const old = sim.units.find(u => u.lurk), u = old ?? sim.units.filter(e => e.team === 'enemy' && !WEAPONS[e.weapon].ranged && !sim.glimpsed?.includes(e.id)).at(sim.size > 3 ? -1 : 0);
  const f = sim.world.features.find(q => q.id === bushId);
  if (!u || !f) return false;
  const p = nearestFree(sim.grid, f.x, f.z);
  if (dist(p, f) >= f.radius) return false;
  Object.assign(u, { x: p.x, z: p.z, lurk: true, crouch: true, inBush: true, hidden: true, spotted: false });
  return true;
}

// Kdy a kudy který nepřítel vyrazí
export function setDoctrine(sim, name) {
  if (!DOCTRINES[name]) return;
  sim.doctrine = name;
  const melee = sim.units.filter(u => u.team === 'enemy' && !isGun(u) && !u.lurk);
  sim.units.forEach(u => { u.go = 25; u.via = null; });
  melee.forEach((u, i) => {
    const side = x => ({ x: x * 16, z: 0 });
    if (name === 'obchvat' && (sim.size === 3 ? u.id === 'e_kat' : i % 3 === 2)) { u.go = 8; if (sim.size > 3) u.via = side(i % 2 ? 1 : -1); }
    if (name === 'vlny') u.go = 4 + Math.floor(i / Math.max(1, Math.ceil(melee.length / 3))) * 9;
    if (name === 'kleste') { u.go = 7; u.via = side(i % 2 ? 1 : -1); }
    if (name === 'vypad') u.go = 2;
    if (name === 'drzeni_vysiny' && sim.size > 3) u.go = 32;
  });
}

// Jména nepřátel v boji nikdo nezná: jen číslo podle toho, jak jsme je poprvé spatřili
export function markNo(sim, id) {
  if (!sim.marks.includes(id)) sim.marks.push(id);
  return sim.marks.indexOf(id) + 1;
}
export const who = (sim, id) => { const u = sim.byId[id]; return u.team === 'ally' ? NAMES[id] : sim.seen[id] ? `nepřítel ${markNo(sim, id)}` : 'neznámý nepřítel'; };
export const anon = (sim, text) => sim.units.reduce((t, u) => u.team === 'enemy' ? t.replaceAll(u.name, who(sim, u.id)) : t, String(text));
export function nearestPlace(sim, p, max = 6) {
  const at = f => Math.hypot(f.x - p.x, (f.type === 'bridge' || f.type === 'ford' ? sim.world.riverZ(f.x) : f.z) - p.z);
  const f = sim.world.features.filter(q => q.type !== 'hill').sort((a, b) => at(a) - at(b))[0];
  return f && at(f) <= max ? f : null;
}
const note = (sim, type, src, tgt, more = {}) => sim.events.push({ type, t: sim.t, seg: sim.seg, src: src.id, tgt: tgt.id, srcName: who(sim, src.id), tgtName: who(sim, tgt.id), weapon: src.weapon, ...more });

const alive = (sim, team) => sim.units.filter(u => u.hp > 0 && (!team || u.team === team));
const foesOf = (sim, u) => alive(sim, u.team === 'ally' ? 'enemy' : 'ally');
const bushAt = (sim, u) => sim.world.features.find(f => f.type === 'bush' && dist(f, u) < f.radius);

const NOTICE = 14, CLOSE = 2.5, SPOT = 20; // SPOT: na kolik metrů je vidět, že někdo zalézá do keře
const noticedBy = (sim, u) => foesOf(sim, u).some(f => dist(f, u) <= NOTICE && !blockedBy(sim, f, u) && !terrainBlocked(sim, f, u));

const watched = (sim, u) => foesOf(sim, u).some(f => dist(f, u) <= SPOT && !blockedBy(sim, f, u) && !terrainBlocked(sim, f, u));

// Kdo vleze do keře nepozorován, zůstane skrytý, dokud nepřítel nepřijde blízko nebo on sám nevystřelí.
// Koho při tom kdokoli z nepřátel vidí (nejvýš na 20 metrů), toho v tom keři vidí pořád.
function updateStealth(sim, initial = false) {
  for (const u of sim.units) {
    const den = bushAt(sim, u), inside = !!den; if (u.team === 'enemy' && den) u.den = den.id;
    if (u.team === 'enemy' && !initial) { if (u.wasHid && !u.hidden && u.den) flushed(sim, u.den); u.wasHid = u.hidden; }
    if (inside && !u.inBush) u.spotted = !initial && (sim.t - (u.eyed ?? -9) < 1 || watched(sim, u));
    if (!inside) { u.spotted = false; if (!initial && u.hp > 0 && sim.world.features.some(f => f.type === 'bush' && dist(f, u) < f.radius + 1.5) && watched(sim, u)) u.eyed = sim.t; } // viděli ho těsně před vstupem
    u.inBush = inside;
    if (u.lurk && inside && u.hp > 0) {
      // číhá: bez varování ho nikdo neuvidí; kdo je ve střehu, všimne si ho zavčas
      const guard = !initial && alive(sim, 'ally').find(a => (sim.alert[u.id]?.includes(a.id) || inSuspect(sim, u)) && dist(a, u) < 8 && !blockedBy(sim, a, u) && !terrainBlocked(sim, a, u));
      if (guard) {
        u.lurk = false; u.spotted = true; u.crouch = false; u.stun = sim.t + 3; // překvapený je teď on
        sim.log.push({ t: sim.t, text: `${guard.name} byl ve střehu a skrytého nepřítele si všiml včas` });
      } else { u.hidden = true; continue; }
    }
    if (inside && !initial && u.team === 'enemy' && !u.spotted && inSuspect(sim, u) && alive(sim, 'ally').some(a => dist(a, u) < 8 && !blockedBy(sim, a, u))) u.spotted = true;
    u.hidden = inside && !u.spotted && u.reveal <= 0 && !foesOf(sim, u).some(f => dist(f, u) < CLOSE);
  }
}

export function terrainBlocked(sim, a, b) {
  const h = sim.world.height, ya = h(a.x, a.z) + 1.6, yb = h(b.x, b.z) + 1.2 - 0.45 * (b.low ?? 0);
  for (let k = 0.1; k < 0.95; k += 0.06) {
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
    if (h(x, z) > ya + (yb - ya) * k) return { x, z };
  }
  return null;
}

// Na které tvrzi stojí; schody se nepočítají
export const fortOf = (sim, p) => sim.world.forts?.find(f => onTop(f, p.x, p.z)) ?? null;
// Zblízka se dá zasáhnout jen na stejné úrovni: přes hradbu tvrze ne, po schodech ano
const level = (sim, a, b) => !sim.world.forts?.length || fortOf(sim, a) === fortOf(sim, b) || Math.abs(sim.world.height(a.x, a.z) - sim.world.height(b.x, b.z)) < 0.75;

// Protne úsečka a-b balvan? (arc = šíp: zastaví ho jen balvan těsně u cíle)
export function blockedBy(sim, a, b, arc = false) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
  let best = null, bk = 2;
  for (const f of sim.world.features) {
    if (f.type !== 'boulder') continue;
    const k = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.z - a.z) * dz) / l2));
    const px = a.x + dx * k, pz = a.z + dz * k;
    if (Math.hypot(px - f.x, pz - f.z) < f.radius && k < bk && (!arc || Math.hypot(b.x - px, b.z - pz) < 3)) { best = f; bk = k; }
  }
  return best ? { feature: best, x: a.x + dx * bk, z: a.z + dz * bk } : null;
}

export function canSee(sim, viewer, target) {
  if (target.hidden && (target.lurk || dist(viewer, target) > CLOSE)) return false;
  return !blockedBy(sim, viewer, target) && !terrainBlocked(sim, viewer, target);
}

// Každý oddíl má vlastní formaci a její stav. Zbytek kódu pracuje s jedním „právě otevřeným“ oddílem.
const EMPTY = { formation: null, formUp: 0, march: null, muster: null, away: null, clash: null };
function enter(sim, k) {
  if (sim.cur === k) return;
  const now = sim.squads[sim.cur], next = sim.squads[k];
  for (const key in EMPTY) { now[key] = sim[key]; sim[key] = next[key]; }
  sim.cur = k;
}
export const membersOf = (sim, k) => ALLIES.filter(id => sim.byId[id].squad === k);
export const formationIn = (sim, k) => k === sim.cur ? sim.formation : sim.squads[k].formation;
export const awayIn = (sim, k) => k === sim.cur ? sim.away : sim.squads[k].away;

// Je zrovna pryč na vlastní pěst (plní svůj rozkaz mimo formaci)?
export const busyAlone = (sim, id) => { const u = sim.byId[id]; return u.queue[u.step]?.exc !== undefined; };

// Kdo právě (nebo po splnění dřívějších kroků) jde ve formaci a za kým
export const followStep = u => u.queue.slice(u.step).find(s => s.type === 'formation_follow');
const signature = steps => JSON.stringify(steps.filter(s => !['formation_follow', 'detach_from_formation'].includes(s.type)).map(s => [s.type, s.feature, s.side, !!s.cross, s.point]));
export const GAP_MIN = 0.7; // těsněji už by se těla prolínala
export const spacingFrom = (value, old = 1.7) => Math.max(GAP_MIN, Math.min(4, value === 'wider' ? old + 0.8 : value === 'tighter' ? old - 0.5 : Number(value) || old));

// Vidí nepřítele někdo z týmu? (před rozkazem jen ti zahlédnutí)
export const seenByTeam = (sim, e, briefing) => briefing ? sim.glimpsed.includes(e.id)
  : !e.hidden && sim.units.some(a => a.team === 'ally' && a.hp > 0 && canSee(sim, a, e));

const resetUnit = (u, queue, reactions = []) => {
  if (queue.some(s => !['wait_until', 'hold_position'].includes(s.type))) { u.hide = null; u.bush = null; }
  const going = same(u.queue[u.step], queue[0]) ? u.stepT : 0; // tentýž rozdělaný krok nezačíná znovu (běžící „Čekat 5 s“)
  u.queue = queue; u.reactions = reactions;
  u.step = 0; u.stepT = going; u.path = []; u.goal = null; u.waiting = false; u.crouch = false; u.route = null; u.spot = null; u.lockId = null; u.foe = null;
};
const TRAVEL = ['move_to', 'retreat_to', 'flank'];
// Vlastní úkol člena formace je jen odbočka: po splnění se vrací. Z formace vede jen oddělení nebo rozpuštění.
const detaches = steps => steps?.some(s => s.type === 'detach_from_formation');
function excursion(steps, leader) {
  const own = steps.filter(s => s.type !== 'formation_follow').map(s => ({ ...s }));
  // kryt a keř znamenají „zůstaň tam“, dokud formace nedostane nový rozkaz
  if (['take_cover', 'hide_in_bush'].includes(own.at(-1)?.type)) own.push({ type: 'hold_position' });
  return [...own, { type: 'formation_follow', leader }];
}

// Konec pochodu bez boje: dočasná formace zmizí a všichni se vrátí do té, která platila před ním
export function endMarch(sim) {
  const m = sim.march;
  if (!m) return;
  sim.march = null; sim.muster = null; sim.away = null;
  const marched = id => m.ids.includes(id);
  // došli bez vlastní formace: z řady se sejdou do kruhu kolem místa, kam je hráč poslal
  const gather = m.arrived !== null && m.goal && m.round, taken = [];
  const place = u => { if (!gather || dist(u, m.goal) <= 0.3) return []; const q = ring(m.ids.length).filter(r => !taken.includes(r)).map(r => ({ r, p: nearestFree(sim.grid, m.goal.x + r.x, m.goal.z + r.z) })).sort((a, b) => dist(u, a.p) - dist(u, b.p))[0]; if (!q) return []; taken.push(q.r); return [{ type: 'move_to', point: { x: q.p.x, z: q.p.z }, core: { ...m.goal }, peace: true }]; };
  const order = (m.restore?.order ?? []).filter(id => sim.byId[id].hp > 0);
  const formed = order.length > 1;
  sim.formation = formed ? { ...m.restore, order } : null;
  if (formed) {
    const [head, ...rest] = order;
    // šel-li velitel formace taky, seřadí se v cíli; jinak se ostatní vrátí za ním
    if (marched(head)) resetUnit(sim.byId[head], [...(m.goal ? [{ type: 'move_to', point: m.goal, peace: true }] : []), { type: 'hold_position' }]);
    for (const id of rest) resetUnit(sim.byId[id], [{ type: 'formation_follow', leader: head }]);
    if (marched(head)) { startTrail(sim, sim.byId[head], []); sim.formUp = 0; }
  }
  for (const id of m.ids) if (sim.byId[id].hp > 0 && !order.includes(id)) resetUnit(sim.byId[id], [...place(sim.byId[id]), { type: 'hold_position' }]);
}
// Místa v kruhu kolem ťuknutého bodu (bez prostředku)
export const ring = n => Array.from({ length: Math.max(0, n) }, (_, i) => { const a = (i < 6 ? [180, 0, 120, 60, 240, 300][i] : 15 + (i - 6) * 210) * Math.PI / 180, r = i < 6 ? 1.1 : 2.1; return { x: Math.cos(a) * r, z: Math.sin(a) * r }; });

// Víc bojovníků se stejným cílem bez boje utvoří na tu cestu vlastní formaci
function startMarch(sim, plan, next, group) {
  const fresh = plan.formation?.order?.filter(id => sim.byId[id]?.hp > 0 && sim.byId[id].squad === sim.cur); // formace zadaná v téže pauze se utvoří v cíli
  const restore = plan.formation === 'none' ? null : fresh?.length > 1 && plan.formation.shape ? { ...plan.formation, order: fresh, spacing: spacingFrom(plan.formation.spacing, sim.formation?.spacing) } : sim.formation;
  const lead0 = sim.byId[group[0]], step = next[group[0]].find(s => TRAVEL.includes(s.type));
  const spot = q => { const f = destination(sim, lead0, [q]) ?? lead0; return f.type === 'bridge' || f.type === 'ford' ? { x: f.x, z: sim.world.riverZ(f.x) } : f; };
  const goal = spot(step);
  const way = id => { const u = sim.byId[id], p = [u, ...findPath(sim.grid, u, goal)]; return p.reduce((sum, q, i) => i ? sum + dist(p[i - 1], q) : 0, 0); };
  const asked = (plan.march?.order ?? []).filter(id => group.includes(id));
  // bez přání hráče jde první ten, kdo je cíli nejblíž – nikdo se nemusí prodírat dozadu
  const order = [...asked, ...group.filter(id => !asked.includes(id)).sort((a, b) => way(a) - way(b))];
  const steps = next[asked.length ? order[0] : group[0]].filter(s => s.type !== 'formation_follow');
  for (const id of membersOf(sim, sim.cur).filter(id => sim.byId[id].hp > 0)) {
    if (order.includes(id)) continue;
    if (next[id]) resetUnit(sim.byId[id], next[id].filter(s => s.type !== 'formation_follow'), plan.units[id]?.reactions);
    else if (followStep(sim.byId[id])) resetUnit(sim.byId[id], [{ type: 'hold_position' }]);
  }
  order.forEach((id, i) => resetUnit(sim.byId[id], i ? [{ type: 'formation_follow', leader: order[0], peace: true }] : steps.map(s => ({ ...s }))));
  sim.formation = { shape: plan.march?.shape ?? 'column', order, spacing: spacingFrom(plan.march?.spacing, restore?.spacing), temp: true };
  const end = steps.findLast(s => TRAVEL.includes(s.type)) ?? step, last = spot(end); // jde-li přes víc míst, platí to poslední
  sim.march = { ids: [...order], restore, arrived: null, goal: { x: last.x, z: last.z }, round: !!end.point && !steps.slice(steps.indexOf(end) + 1).some(s => !['wait_until', 'hold_position'].includes(s.type)) };
  sim.formUp = sim.t + 7 + order.length / 3; sim.muster = null; // i na cestu bez boje se nejdřív seřadí
  startTrail(sim, sim.byId[order[0]], steps);
}

// Kroky, které se týkají víc lidí najednou, mají společný klíč:
// form_up (sejdou se a utvoří formaci), break_up (rozpuštění nebo oddělení), signal (vedoucí dává znamení odcházejícím)
const same = (a, b) => { const bare = ({ pick, attacking, ...q }) => JSON.stringify(q); return !!a && !!b && bare(a) === bare(b); };
function applyRaw(sim, id, steps, reactions = []) {
  const u = sim.byId[id], now = u.queue[u.step], list = steps.map(s => ({ ...s }));
  if (list.some(s => s.own) && sim.formation?.order[0] === id && !list.some(s => s.rejoin)) sim.away = id;
  // rozdělaný krok pokračuje, kde byl; jen se za něj přidá zbytek
  if (same(now, list[0])) { list[0] = now; u.queue = list; u.step = 0; if (reactions.length) u.reactions = reactions; } else resetUnit(u, list, reactions);
}
const idle = u => { const q = u.queue[u.step]; return !q || (q.type === 'hold_position' && !u.queue[u.step + 1]); };

function formTogether(sim, u, s) {
  const has = o => o.queue.slice(o.step).some(q => q.key === s.key);
  const members = s.f.order.map(id => sim.byId[id]).filter(o => o.hp > 0 && has(o)); if (!members.includes(u)) { nextStep(u); return false; }
  const ready = o => {
    const c = o.queue[o.step];
    if (c?.key === s.key) return true;
    if (c?.type !== 'formation_follow' || o.queue[o.step + 1]?.key !== s.key) return false;
    const lead = sim.byId[c.leader];
    return lead.hp <= 0 || lead.queue[lead.step]?.key === s.key || !!sim.signals[s.key] || idle(lead);
  };
  if (!members.every(ready)) {
    // kdo jen stojí a nikdy nepřijde (nebo čeká navzájem na nás), na toho se nečeká; na toho, kdo plní „Útok“, „Drž“ nebo „Jít za…“, ano: skončí mu, až ho hráč přeskočí
    const now = o => o.queue[o.step], forever = q => ['hold_position', 'ambush_in_bush'].includes(q?.type) && !q.until && !q.guard;
    const stuck = (o, key, seen) => { const c = now(o); if (forever(c)) return true; return c?.type === 'form_up' && c.key !== key && c.f.order.map(id => sim.byId[id]).some(m => m.hp > 0 && m !== o && now(m)?.key !== c.key && m.queue.slice(m.step).some(q => q.key === c.key) && (seen.includes(m) || stuck(m, c.key, [...seen, o]))); };
    const lost = members.filter(o => !ready(o) && stuck(o, s.key, [u]));
    if (u.stepT > 2) for (const o of lost) o.queue = o.queue.filter((q, i) => i <= o.step || q.key !== s.key);
    return false;
  }
  sim.signals[s.key] = true;
  let order = members.map(o => o.id); if (order.length > 1 && order[0] !== s.f.order[0]) { const first = nextFront(sim, s.f, s.f.slots ?? freeze(s.f), order); order = [first, ...order.filter(id => id !== first)]; } // čelo mezitím padlo
  const [leader, ...rest] = order, home = s.squad ?? sim.cur;
  const after = o => o.queue.slice(o.queue.findIndex((q, i) => i >= o.step && q.key === s.key) + 1);
  const tails = Object.fromEntries(order.map(id => [id, after(sim.byId[id])]));
  for (const o of members) if (o.squad !== home) { release(sim, o, false); o.squad = home; } // nová formace má vlastní oddíl, z původní jen odejdou
  enter(sim, home);
  const old = sim.formation;
  if (rest.length) for (const id of membersOf(sim, sim.cur)) { // kdo šel ve staré formaci a do nové nepatří, zůstane stát
    const o = sim.byId[id], left = o.queue.slice(o.step);
    if (o.hp > 0 && !order.includes(id) && left.some(q => q.type === 'formation_follow')) { const own = left.filter(q => q.type !== 'formation_follow'); resetUnit(o, own.length ? own : [{ type: 'hold_position' }]); }
  }
  resetUnit(sim.byId[leader], tails[leader].length ? tails[leader] : [{ type: 'hold_position' }]);
  for (const id of rest) {
    const t = tails[id], cut = t.findIndex(q => q.key !== undefined), own = cut < 0 ? t : t.slice(0, cut);
    if (['take_cover', 'hide_in_bush'].includes(own.at(-1)?.type)) own.push({ type: 'hold_position' });
    resetUnit(sim.byId[id], [...own, { type: 'formation_follow', leader }, ...(cut < 0 ? [] : t.slice(cut))]);
  }
  sim.away = null; sim.march = null; sim.muster = null;
  sim.formation = rest.length ? { shape: s.f.shape, order, spacing: s.f.spacing, slots: s.f.slots, head: s.f.head, ...(s.f.rank ? { rank: s.f.rank, chief: s.f.chief } : {}) } : null;
  if (!sim.formation) return true;
  if (old?.order.join() !== order.join()) startTrail(sim, sim.byId[leader], tails[leader]);
  sim.formUp = sim.t + 7 + order.length / 3;
  return true;
}

// Bod za skupinou nebo bojovníkem, za kterým někdo jde
// Kde je ten vpředu schovaný (balvan nebo porost); dokud tam sám nedojde, jde se dál za ním
function denOf(sim, u) {
  const s = u.queue[u.step]; if (s && !['take_cover', 'hide_in_bush', 'ambush_in_bush', 'hold_position', 'wait_until'].includes(s.type) && !(s.type === 'follow_group' && u.duck)) return null;
  const rock = u.hide && dist(u, u.hide) < 1.6 && sim.world.features.find(f => f.id === u.hide.id); if (rock) return rock.type === 'boulder' ? rock : null;
  const bush = u.bush && sim.world.features.find(f => f.id === u.bush); return bush && dist(u, bush) < bush.radius + 0.6 ? bush : null;
}
function followed(sim, who) {
  if (who.unit) { // vede-li formaci, jde se za celou
    const u = sim.byId[who.unit], f = u.hp > 0 && formationIn(sim, u.squad);
    return u.hp <= 0 ? null : { lead: u, depth: f && f.order[0] === u.id ? Math.max(0, ...layout(f).map(p => p.back)) * f.spacing : 0 };
  }
  const f = formationIn(sim, who.squad), ids = (f?.order ?? membersOf(sim, who.squad)).filter(id => sim.byId[id].hp > 0);
  // oddíl teprve vznikne: jde se za tím, kdo do něj jako první přejde
  if (!ids.length) { const next = alive(sim, 'ally').map(o => [o, o.queue.slice(o.step).find(q => q.squad === who.squad)]).filter(x => x[1]), o = (next.find(([o, q]) => q.f?.order[0] === o.id) ?? next[0])?.[0]; return o ? { lead: o, depth: 0 } : null; }
  return { lead: sim.byId[ids[0]], depth: f ? Math.max(0, ...layout(f, ids).map(p => p.back)) * f.spacing : 0 };
}

// Hráč nahlásil, že v porostu někdo je: všichni jsou ve střehu a střelec tam může vystřelit naslepo.
// Hlášení je v bitvě jen pár, takže se nedá obejít paměť tím, že se nahlásí všechno.
export const suspectLimit = sim => ({ 3: 1, 5: 2, 10: 3 }[sim.size] ?? 1); // kolik porostů jde za celou bitvu nahlásit
export const suspectsLeft = sim => suspectLimit(sim) - Object.keys(sim.suspects).length;
export function suspect(sim, id) {
  const f = sim.world.features.find(q => q.id === id);
  if (f?.type !== 'bush' || sim.suspects[id] || suspectsLeft(sim) <= 0) return false;
  sim.suspects[id] = { t: sim.t, x: f.x, z: f.z };
  return true;
}
const inSuspect = (sim, e) => Object.entries(sim.suspects).find(([id, s]) => !s.empty && dist(e, s) < sim.world.features.find(f => f.id === id).radius + 0.3);

// Skrytý nepřítel se v porostu ukázal: kdo tam měl ještě vystřelit, má tenhle úkol splněný
function flushed(sim, id) { for (const o of alive(sim, 'ally')) for (const q of o.queue.slice(o.step)) if (q.type === 'fire_at' && q.feature === id) q.off = true; }
// Rána naslepo do porostu: co se pohne, je prozrazené
function rustle(sim, src, p) {
  const f = sim.world.features.find(q => q.id === p.at), foe = alive(sim, 'enemy').filter(e => dist(e, f) < f.radius + 0.4).sort((a, b) => dist(a, f) - dist(b, f))[0];
  // bez hlášení „Tady je nepřítel“ střílí jen tak naslepo: skrytého trefí v jednom případě ze tří a vedle se nic neprozradí
  const luck = rng(sim.world.seed + Math.floor(sim.t * 20)), told = !!sim.suspects[p.at] || !foe?.hidden;
  if (foe && !told && luck() >= 1 / 3) { sim.log.push({ t: sim.t, text: `${src.name} vystřelil do místa „${f.name}“ – nic se nepohnulo` }); return; }
  if (!foe) { sim.log.push({ t: sim.t, text: `${src.name} vystřelil do místa „${f.name}“ – nic se nepohnulo` }); if (sim.suspects[p.at]) sim.suspects[p.at].empty = true; return; }
  const was = foe.lurk; foe.lurk = false; foe.spotted = true; foe.reveal = 4; foe.crouch = false; foe.go = sim.t; sim.seen[foe.id] = { x: foe.x, z: foe.z, t: sim.t, armed: true };
  if (was) foe.stun = sim.t + 1.5;
  sim.log.push({ t: sim.t, text: `${src.name} vystřelil do místa „${f.name}“ a někdo tam byl!` });
  if (!told || luck() < 0.7) hurt(sim, src, foe, WEAPONS[src.weapon].dmg);
}

// Bojovník opustí formaci. Ta trvá dál; odejde-li vedoucí, převezme jeho úkoly další v pořadí.
function release(sim, u, inherit = true) {
  enter(sim, u.squad);
  if (sim.march) endMarch(sim);
  const f = sim.formation; if (!f?.order.includes(u.id)) return;
  const left = f.order.filter(id => id !== u.id && sim.byId[id].hp > 0), now = without(f, f.order.filter(id => !left.includes(id)), rng(sim.world.seed + sim.tick), id => isRanged(sim.byId[id])), rest = now?.order ?? left, heir = sim.byId[rest[0]];
  if (f.order[0] === u.id && heir) {
    const had = u.queue.slice(u.step);
    for (const q of had) if (q.type === 'signal') sim.signals[q.key] = true;
    const tasks = inherit ? had.filter(q => q.type !== 'formation_follow' && q.key === undefined && !q.own && !q.rejoin).map(q => ({ ...q })) : [];
    for (const id of rest) for (const q of sim.byId[id].queue) if (q.leader === u.id) q.leader = heir.id;
    const own = heir.queue.slice(heir.step).filter(q => q.type !== 'formation_follow');
    resetUnit(heir, own.length + tasks.length ? [...own, ...tasks] : [{ type: 'hold_position' }]);
    startTrail(sim, heir, heir.queue);
    if (sim.away === u.id) sim.away = null;
  }
  sim.muster = null;
  sim.formation = now;
}

// Co bojovníkovi zbude, když hráč zruší dřívější rozkazy: cut = čísla rozkazů (n u kroků), „kdo:číslo“ jen pro jednoho, „kdo“ = jeho kroky bez čísla
export function cutList(sim, u, list, cut) {
  if (!cut.length || !list.length) return list;
  let last = false; const gone = new Set(list.filter(s => { if (s.type === 'formation_follow' || s.reaction) return last = false; return last = s.n ? cut.includes(s.n) || cut.includes(`${u.id}:${s.n}`) : cut.includes(u.id) || (last && s.type === 'hold_position'); }));
  if (!gone.size) return list;
  const mine = f => f?.order.includes(u.id) ? f : null, out = [], now = mine(formationIn(sim, u.squad)); let f = now;
  const back = awayIn(sim, u.squad) === u.id && !list.some(s => s.type === 'away'); // už je pryč od formace: musí se k ní vrátit
  for (const s of list) {
    if (gone.has(s) && !(s.rejoin && back)) continue;
    if (s.type === 'form_up') f = mine(s.f); else if (s.type === 'break_up' && s.of !== undefined) f = mine(s.after);
    if (s.type === 'formation_follow' && !s.tail) { if (!f || f.order[0] === u.id || out.at(-1)?.type === 'formation_follow') continue; out.push(s.leader === f.order[0] ? s : { ...s, leader: f.order[0] }); } else out.push(s);
  }
  if (now && now.order[0] !== u.id && out[0]?.type !== 'formation_follow' && !out[0]?.rejoin && gone.has(list[0])) out.unshift({ type: 'formation_follow', leader: now.order[0] }); // vlastní úkol zmizel, jde zase s formací
  return out;
}
function cancel(sim, cut) {
  const ours = alive(sim, 'ally'), lists = ours.map(u => { const left = u.queue.slice(u.step); return [u, left, cutList(sim, u, left, cut)]; });
  for (const [u, left, list] of lists) {
    if (list === left) continue;
    enter(sim, u.squad);
    if (sim.march?.ids.includes(u.id)) { sim.march.goal = null; endMarch(sim); continue; }
    if (sim.away === u.id && !list.some(s => s.own || s.rejoin)) sim.away = null;
    if (list[0] && list[0] === left[0]) u.queue = [...u.queue.slice(0, u.step), ...list]; else { if (sim.formation?.order[0] === u.id) sim.muster = null; resetUnit(u, list.length ? list : [{ type: 'hold_position' }], u.reactions); }
  }
  enter(sim, 0);
}
export function applyPlan(sim, plan) {
  if (Array.isArray(plan.cut) && plan.cut.length) cancel(sim, plan.cut);
  for (const id of plan.suspects ?? []) suspect(sim, id);
  // přesun mezi oddíly: nejdřív řádné oddělení ze staré formace
  for (const [id, k] of Object.entries(plan.squads ?? {})) {
    const u = sim.byId[id];
    if (u.squad === k || u.hp <= 0) continue;
    release(sim, u);
    if (followStep(u)) { const own = u.queue.slice(u.step).filter(q => q.type !== 'formation_follow' && q.key === undefined && q.exc === undefined); resetUnit(u, own.length ? own : [{ type: 'hold_position' }]); }
    u.squad = k;
  }
  const used = SQUADS.map((_, k) => k).filter(k => membersOf(sim, k).some(id => sim.byId[id].hp > 0));
  const raw = Object.entries(plan.raw ?? {}).filter(([id]) => sim.byId[id].hp > 0);
  for (const k of used) {
    const mine = id => sim.byId[id]?.squad === k, f = plan.formation, ids = l => l?.filter(mine);
    const part = plan.per ? plan.per[k] ?? {} : {
      formation: f && f !== 'none' && f.order ? (mine(f.order[0]) ? f : null) : f && f !== 'none' && !formationIn(sim, k) && used.length > 1 ? null : f,
      march: plan.march && (!plan.march.order?.length || plan.march.order.some(mine)) ? plan.march : undefined, tail: plan.tail };
    const units = Object.fromEntries(Object.entries(plan.units).filter(([id]) => mine(id)));
    const formation = part.formation?.order ? { ...part.formation, order: ids(part.formation.order) } : part.formation;
    const tail = part.tail && { ...part.tail, ids: ids(part.tail.ids) };
    if (!Object.keys(units).length && !formation && !tail?.ids.length) continue; // oddílu se rozkaz netýká
    enter(sim, k);
    applyOne(sim, { ...plan, units, formation, march: part.march, tail });
  }
  for (const [id, steps] of raw) { enter(sim, sim.byId[id].squad); applyRaw(sim, id, steps, plan.reactions?.[id]); }
  if (raw.length) sim.orderAt = sim.t;
  enter(sim, 0);
}

function applyOne(sim, plan) {
  sim.orderAt = sim.t;
  const alive = membersOf(sim, sim.cur).filter(id => sim.byId[id].hp > 0);
  sim.muster = null;
  if (sim.march) { // nová formace nebo nový úkol vedoucímu pochodu ho ukončí; ostatní z něj jen vystoupí
    if (plan.formation || plan.march || (sim.formation && plan.units[sim.formation.order[0]])) endMarch(sim);
    else sim.march.ids = sim.march.ids.filter(id => !plan.units[id]);
  }
  let old = sim.formation;
  const next = {};
  for (const id of alive) if (plan.units[id]) next[id] = plan.units[id].steps.map(s => ({ ...s }));
  if (old && detaches(next[old.order[0]])) { // oddělí-li se velitel formace, vede další v pořadí
    const now = without(old, [old.order[0]], rng(sim.world.seed + sim.tick), id => isRanged(sim.byId[id])), rest = now?.order ?? old.order.slice(1);
    old = sim.formation = now;
    for (const id of rest) if (!next[id]) resetUnit(sim.byId[id], [old && id !== rest[0] ? { type: 'formation_follow', leader: rest[0] } : { type: 'hold_position' }]);
  }
  const quiet = id => next[id]?.some(s => s.peace);
  const solo = id => plan.solo?.includes(id);
  // vlastní rozkaz jen pro vedoucího: formace zůstane stát, on splní úkol a vrátí se k ní
  const boss = sim.formation?.order[0];
  const alone = boss && !plan.formation && solo(boss) && next[boss] && !detaches(next[boss])
    && !sim.formation.order.slice(1).every(id => next[id] && signature(next[id]) === signature(next[boss]));
  if (alone) {
    const u = sim.byId[boss];
    const before = u.queue.slice(u.step).filter(s => s.type !== 'formation_follow' && !s.rejoin && !s.own);
    const own = next[boss].map(s => ({ ...s, own: true }));
    if (['take_cover', 'hide_in_bush'].includes(own.at(-1)?.type)) own.push({ type: 'hold_position', own: true });
    next[boss] = [{ type: 'away', own: true }, ...own, { type: 'move_to', rejoin: true }, ...before];
    sim.formUp = 0;
  } else if (plan.formation || next[boss]) sim.away = null;
  // vyrazí-li bez boje velitel formace, jde s ním celá
  const head = old?.order[0];
  if (head && quiet(head) && !alone) for (const id of old.order) if (!next[id] && followStep(sim.byId[id])) next[id] = next[head].map(s => ({ ...s }));
  const movers = alive.filter(id => quiet(id) && next[id].some(s => s.peace && TRAVEL.includes(s.type)));
  const way = id => signature(next[id].filter(s => TRAVEL.includes(s.type)));
  const group = movers.filter(id => way(id) === way(movers[0]));
  if (group.length > 1) return startMarch(sim, plan, next, group);

  let formation = plan.formation ?? null;
  if (formation && formation !== 'none') {
    const sameTeam = old && formation.order && old.order[0] === formation.order[0] && old.order.length === formation.order.length && formation.order.every(id => old.order.includes(id));
    // pořadí odhadnuté jen z kroků nepřepíše pořadí, které hráč určil dřív
    if (formation.derived && sameTeam) formation = { ...old };
    else {
      const order = (formation.order ?? old?.order ?? []).filter(id => alive.includes(id));
      formation = order.length > 1 ? { ...(formation.rank ? { rank: formation.rank, chief: formation.chief } : {}), shape: formation.shape ?? old?.shape ?? 'column', order, head: formation.head, spacing: spacingFrom(formation.spacing, old?.spacing), slots: formation.slots ?? (formation.shape && formation.shape !== 'custom' ? undefined : old?.slots) } : null;
    }
  }

  if (formation === 'none') {
    for (const id of alive) if (!next[id] && followStep(sim.byId[id])) next[id] = [{ type: 'hold_position' }];
    for (const id in next) next[id] = next[id].filter(s => s.type !== 'formation_follow');
    sim.formation = null;
  } else if (formation) {
    const [leader, ...rest] = formation.order;
    let lead = (next[leader] ?? []).filter(s => !['formation_follow', 'detach_from_formation'].includes(s.type));
    // jen úprava stejné formace (rozestupy, tvar) nechá vůdci dosavadní úkol
    if (!next[leader] && old?.order[0] === leader) lead = sim.byId[leader].queue.slice(sim.byId[leader].step).filter(s => s.type !== 'formation_follow').map(s => ({ ...s }));
    for (const id of rest) {
      const mine = next[id] ?? [];
      if (plan.solo?.includes(id) && mine.length) { next[id] = excursion(mine, leader); continue; }
      // přípravné kroky (kryt, čekání) zůstanou, pohyb a útok nahradí následování
      const before = mine.findIndex(s => ['formation_follow', 'engage', 'move_to'].includes(s.type));
      next[id] = [...mine.slice(0, before < 0 ? mine.length : before).filter(s => ['take_cover', 'wait_until'].includes(s.type)), { type: 'formation_follow', leader }];
    }
    next[leader] = lead.length ? lead : [{ type: 'hold_position' }];
    for (const id of alive) {
      const f = followStep(sim.byId[id]);
      if (!formation.order.includes(id) && !next[id] && f) next[id] = f.tail && f.leader === leader ? [{ ...f }] : [{ type: 'hold_position' }];
    }
    const same = old && old.order.join() === formation.order.join();
    sim.formation = formation;
    if (!same) startTrail(sim, sim.byId[leader], next[leader]);
  } else {
    // Formace platí dál, dokud ji hráč nezruší nebo bojovníkovi nedá jiný úkol
    for (const id of alive) {
      const f = followStep(sim.byId[id]);
      if (!f || sim.byId[f.leader].hp <= 0) continue;
      const mine = next[id], theirs = next[f.leader];
      if (f.tail) { if (!mine) next[id] = [{ ...f }]; continue; }
      if (alone && f.leader === boss) { if (mine) next[id] = excursion(mine, boss); continue; }
      const together = !mine || (theirs && signature(mine) === signature(theirs));
      // kdo je zrovna na odbočce, vrací se hned jen tehdy, když velitel dostane nový rozkaz
      const away = sim.byId[id].queue[sim.byId[id].step]?.type !== 'formation_follow';
      if (together) { if (mine || theirs || !away) next[id] = [{ type: 'formation_follow', leader: f.leader }]; }
      else if (mine && !detaches(mine)) next[id] = excursion(mine, f.leader);
    }
  }

  const lead = sim.formation?.order[0] ?? (old && plan.formation !== 'none' ? old.order[0] : null);
  if (plan.tail && lead) for (const id of plan.tail.ids) // jde za formací, ale není její součástí
    if (alive.includes(id) && !sim.formation?.order.includes(id)) next[id] = [{ type: 'formation_follow', leader: lead, tail: Math.max(2, Math.min(10, plan.tail.gap || 3)) }];
  for (const id in next) resetUnit(sim.byId[id], next[id], plan.units[id]?.reactions ?? []);
  if (sim.formation) { // kdo dostal jiný úkol, z formace vypadl
    const [leader] = sim.formation.order;
    const order = sim.formation.order.filter(id => sim.byId[id].hp > 0 && (id === leader || followStep(sim.byId[id])?.leader === leader));
    sim.formation = order.length > 1 ? { ...sim.formation, order } : null;
    sim.formUp = sim.t + 7 + sim.formation?.order.length / 3 || 0; // vůdce nejdřív jde ostatním naproti, aby se rychle seřadili
  }
}

// Kam vede první úkol (bod), pro natočení formace
function destination(sim, lead, steps) {
  const s = steps.find(q => q.feature || q.point || q.type === 'engage' || q.type === 'flank');
  if (s?.type === 'engage') return pickTarget(sim, lead, s.target);
  if (s?.type === 'flank') return { x: lead.x + (s.side === 'right' ? 6 : -6), z: lead.z - 3 };
  return s?.point ?? (s?.feature && sim.world.features.find(f => f.id === s.feature)) ?? null;
}
function startTrail(sim, lead, steps) {
  const p = destination(sim, lead, steps);
  lead.heading = p && dist(p, lead) > 0.5 ? Math.atan2(p.x - lead.x, p.z - lead.z) : lead.face;
  lead.face = lead.heading;
  lead.trail = []; lead.course = lead.heading; lead.lateT = 0;
}

// Bod na stopě vůdce ve vzdálenosti „back“ za ním (zástup tak drží pořadí i v zatáčkách)
function trailPoint(lead, back) {
  let prev = lead, left = back;
  const trail = lead.trail ?? [];
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i], d = dist(prev, p);
    if (d >= left && d > 0) return { x: prev.x + (p.x - prev.x) * left / d, z: prev.z + (p.z - prev.z) * left / d };
    left -= d; prev = p;
  }
  const h = lead.heading ?? lead.face;
  return { x: prev.x - Math.sin(h) * left, z: prev.z - Math.cos(h) * left };
}

// Pořadí mezi následovníky: 0 = druhý ve formaci, 1 = třetí
function rankOf(sim, u, leaderId) {
  const order = sim.formation?.order ?? ALLIES;
  const mates = order.filter(id => id !== leaderId && sim.byId[id].hp > 0 && followStep(sim.byId[id])?.leader === leaderId);
  return Math.max(0, mates.indexOf(u.id));
}

// Velká formace se u mostu a brodu stáhne do zástupu a za ním se zase rozvine
const squeezed = (sim, lead, f) => {
  if (f.shape === 'column' || !f.order) return false;
  if (sim.world.forts?.length) { // po schodech tvrze jeden za druhým
    const h = o => fortOf(sim, o)?.id, up = h(lead), steep = o => !fortOf(sim, o) && sim.world.height(o.x, o.z) - sim.world.ground(o.x, o.z) > 0.1;
    if (steep(lead) || (!up && lead.path?.length && f.order.some(id => { const o = sim.byId[id]; return o.hp > 0 && o !== lead && o.queue[o.step]?.type === 'formation_follow' && (h(o) || steep(o)); }))) return true;
  }
  if (!sim.world.river) return false;
  const off = o => o.z - sim.world.riverZ(o.x);
  if (lead.path?.length && Math.abs(off(lead)) < (f.order.length > 3 ? 4.5 : 3) && lead.path.some(p => off(p) * off(lead) < 0)) return true; // jen když se opravdu jde na druhý břeh
  return f.order.some(id => { const o = sim.byId[id]; return o.hp > 0 && o !== lead && o.queue[o.step]?.type === 'formation_follow' && off(o) * off(lead) < 0; }); // zbytek je ještě za řekou
};
function slotOf(sim, u, leaderId) {
  const f = sim.formation;
  if (!f) return { back: rankOf(sim, u, leaderId) + 1, side: 0 };
  const order = [leaderId, ...f.order.filter(id => id !== leaderId && sim.byId[id].hp > 0 && followStep(sim.byId[id])?.leader === leaderId)];
  return layout(f, order)[Math.max(1, order.indexOf(u.id))] ?? { back: 1, side: 0 };
}
const slotDist = (sim, o, u) => { const p = slotOf(sim, o, u.id); return Math.hypot(p.back, p.side) * (sim.formation?.spacing ?? 1.7); };

function slotPoint(sim, u, leaderId) {
  // při seřazování se místa počítají od domluveného bodu, ne od jdoucího vůdce
  const real = sim.byId[leaderId], lead = sim.muster ?? real, f = sim.formation ?? { shape: 'column', spacing: 1.7 };
  const gap = f.spacing, up = !sim.muster && fortOf(sim, real);
  if (up) { const l = up.spots.filter(q => dist(q, real) > 0.75); return l[rankOf(sim, u, leaderId) % l.length]; } // nahoře se rozestaví podél hradby
  let p;
  const stands = !sim.muster && !real.path?.length && f.shape !== 'column', turn = real.course ?? real.face;
  const rigid = !sim.muster && sim.t - (real.rigid ?? -9) < 0.15; // brání místo nebo couvá: tvar se otáčí a posouvá jako celek
  const trail = sim.muster ? lead : stands || rigid ? { x: real.x - Math.sin(turn) * gap, z: real.z - Math.cos(turn) * gap } : trailPoint(real, gap * (f.slots && f.shape === 'column' ? Math.max(1, slotOf(sim, u, leaderId).back) : rankOf(sim, u, leaderId) + 1));
  if (!sim.muster && f.shape === 'column' && !rigid && !(f.chief === u.id)) p = trail; // čelo se vrací před toho, kdo ho zastupuje
  else {
    const q = slotOf(sim, u, leaderId), h = !sim.muster ? real.course ?? real.face : lead.face;
    const from = !sim.muster && !rigid && f.shape === 'double' && q.back > 0 ? trailPoint(real, gap * q.back) : { x: lead.x - Math.sin(h) * gap * q.back, z: lead.z - Math.cos(h) * gap * q.back };
    p = { x: from.x + Math.cos(h) * gap * q.side, z: from.z - Math.sin(h) * gap * q.side };
    // místo ve vodě, za řekou nebo za překážkou: zařadí se blíž do stopy vedoucího, aby nikdo neobíhal balvan z druhé strany
    const bank = o => sim.world.river ? Math.sign(o.z - sim.world.riverZ(o.x)) : 0, ok = o => walkable(sim.grid, o.x, o.z) && !fortOf(sim, o) && (!sim.world.river || bank(o) === bank(lead) || (real.path?.length && Math.abs(lead.z - sim.world.riverZ(lead.x)) < sim.world.river.w));
    const old = u.tuck, keep = old?.lead === leaderId && !sim.muster && sim.t - old.seen < 0.2; // překážky stačí zkoumat pětkrát za sekundu
    const sq = keep ? old.sq : !sim.muster && squeezed(sim, real, f), aim = 1 + (q.back < 0 ? -0.6 * q.back : q.back) + Math.abs(q.side) * 0.45, rank = rankOf(sim, u, leaderId) + 1;
    // kvůli balvanu v cestě se zařadí jen o kousek za čelo, ne až na konec zástupu; tam jde jen přes most, brod nebo po schodech
    const lane = sq || stands || rigid || sim.muster || aim >= rank ? trail : trailPoint(real, gap * aim);
    const full = p, at = k => ({ x: full.x + (lane.x - full.x) * k, z: full.z + (lane.z - full.z) * k });
    const want = keep ? old.want : sq ? 1 : [0, 0.3, 0.6, 0.85].find(k => { const c = at(k); return ok(c) && (stands || sim.muster || clearLine(sim.grid, c, lane)); }) ?? 1;
    // zařazení i návrat na křídlo jsou plynulé, místo nikdy neposkočí
    const was = old?.lead === leaderId && sim.t - old.t < 1 ? old : { k: want, t: sim.t }, step = 1.4 * (sim.t - was.t);
    u.tuck = { lead: leaderId, t: sim.t, want, sq, seen: keep ? old.seen : sim.t, k: was.k + Math.max(-step, Math.min(step * 1.5, want - was.k)) };
    p = at(u.tuck.k);
  }
  return nearestFree(sim.grid, p.x, p.z);
}

// místo za celou formací
function rearPoint(sim, s) {
  const lead = sim.muster ?? sim.byId[s.leader], f = sim.formation;
  const depth = f ? Math.max(...layout(f).map(p => p.back)) * f.spacing : 0;
  const back = depth + s.tail;
  const p = sim.muster ? { x: lead.x - Math.sin(lead.face) * back, z: lead.z - Math.cos(lead.face) * back } : trailPoint(lead, back);
  return nearestFree(sim.grid, p.x, p.z);
}

const followersOf = (sim, u) => alive(sim, u.team).filter(o => o.queue[o.step]?.type === 'formation_follow' && !o.queue[o.step].tail && o.queue[o.step].leader === u.id);

// Místo srazu: uprostřed mezi všemi, čelem k cíli, aby nikdo nešel zbytečně daleko
function muster(sim, lead, mates) {
  const f = sim.formation, all = [lead, ...mates], gap = f.spacing;
  const cx = all.reduce((s, o) => s + o.x, 0) / all.length, cz = all.reduce((s, o) => s + o.z, 0) / all.length;
  let p = destination(sim, lead, lead.queue.slice(lead.step));
  if (p && !lead.queue[lead.step]?.side) { const way = findPath(sim.grid, nearestFree(sim.grid, cx, cz), nearestFree(sim.grid, p.x, p.z)); p = way.find(q => Math.hypot(q.x - cx, q.z - cz) > 3.5) ?? p; }
  const h = p && Math.hypot(p.x - cx, p.z - cz) > 1 ? Math.atan2(p.x - cx, p.z - cz) : lead.face;
  const spots = layout(f, [lead.id, ...mates.map(o => o.id)]), mean = k => gap * spots.reduce((a, p) => a + p[k], 0) / spots.length;
  const ahead = mean('back'), left = -mean('side');
  sim.muster = { ...nearestFree(sim.grid, cx + Math.sin(h) * ahead + Math.cos(h) * left, cz + Math.cos(h) * ahead - Math.sin(h) * left), face: h };
}

// true = vůdce ještě řadí formaci
function formingUp(sim, u) {
  if (!sim.formUp || sim.formation?.order[0] !== u.id || sim.away === u.id) return false;
  const stop = () => {
    if (sim.muster) { u.heading = u.face = u.course = sim.muster.face; u.trail = []; u.goal = null; u.path = []; sim.muster = null; }
    sim.formUp = 0;
    return false;
  };
  const mates = followersOf(sim, u), late = () => Math.max(0, ...mates.filter(o => !(o.stun > sim.t)).map(o => dist(o, slotPoint(sim, o, u.id)))), apart = () => late() > 0.9;
  if (!mates.length || foesOf(sim, u).some(f => dist(f, u) < (u.queue[u.step]?.type === 'engage' ? 7 : 5) && canSee(sim, u, f))) return stop();
  if (sim.muster) { // vyrazí se, až jsou všichni na místech; jen na toho, kdo se zasekl, se nečeká věčně
    const now = late(), m = sim.muster; if (now < (m.best ?? 99) - 0.25) { m.best = now; m.bestT = sim.t; }
    if ((dist(u, m) < 0.7 || (dist(u, m) < 3 && sim.t - m.bestT > 1.5)) && (now <= 0.9 || sim.t - m.bestT > (now < 1.6 ? 0.8 : 4))) return stop();
    if (sim.t - m.t > 26) return stop();
  }
  if (!sim.muster) {
    if (!apart()) return stop();
    muster(sim, u, mates); sim.muster.t = sim.muster.bestT = sim.t;
  }
  if (!apart() && dist(u, sim.muster) < 0.7) return stop();
  return true;
}

function findFeature(sim, u, step, type) {
  if (step.feature) return sim.world.features.find(f => f.id === step.feature);
  const mine = u.team === 'ally' ? 'south' : 'north';
  let list = sim.world.features.filter(f => f.type === type && (!step.side || !['south', 'north'].includes(step.side) || f.side === step.side));
  const own = list.filter(f => f.side === mine);
  if (own.length && !step.side) list = own;
  // kryt ve střední linii, ne kdesi za zády
  const line = type === 'boulder' ? list.filter(f => Math.abs(f.z) > 5 && Math.abs(f.z) < 11) : [];
  if (line.length) list = line;
  // sami si za jeden kryt nebo do jednoho keře vlezou nejvýš dva, další si najdou jiný
  if (step.pick && sim.world.features.some(f => f.id === step.pick)) return sim.world.features.find(f => f.id === step.pick);
  const crowd = f => alive(sim, u.team).filter(o => o !== u && o.queue[o.step]?.pick === f.id).length;
  const best = list.sort((a, b) => dist(a, u) + (crowd(a) > 1 ? 40 : 0) - dist(b, u) - (crowd(b) > 1 ? 40 : 0))[0];
  step.pick = best?.id;
  return best;
}

function pickTarget(sim, u, spec) {
  let foes = foesOf(sim, u);
  if (foes.some(f => !f.lurk)) foes = foes.filter(f => !f.lurk); // o skrytém bojovník neví
  if (!foes.length) return null;
  if (spec && sim.byId[spec]?.hp > 0) return sim.byId[spec];
  if (spec === 'shooter') { const s = foes.filter(isGun).sort((a, b) => dist(a, u) - dist(b, u))[0]; if (s) return s; }
  if (spec === 'weakest') return foes.slice().sort((a, b) => a.hp - b.hp)[0];
  return foes.slice().sort((a, b) => dist(a, u) - dist(b, u))[0];
}

function goTo(sim, u, p, exact = false) {
  if (!u.goal || dist(u.goal, p) > 0.8) {
    u.goal = { x: p.x, z: p.z };
    u.path = findPath(sim.grid, u, p);
    if (exact && walkable(sim.grid, p.x, p.z) && u.path.length) u.path[u.path.length - 1] = { x: p.x, z: p.z };
  }
}

// --- Střelec sám za sebe na cestě ---
// Jde, kam má, a cestou se jen drží z dosahu zbraní nablízko: obejde je obloukem a nezastaví se kvůli nim.
const solo = (sim, u) => u.team === 'ally' && !!WEAPONS[u.weapon].ranged && u.queue[u.step]?.type !== 'formation_follow' && !(sim.formation?.order[0] === u.id && sim.away !== u.id && followersOf(sim, u).length);
const blades = (sim, u, far) => foesOf(sim, u).filter(f => !WEAPONS[f.weapon].ranged && !f.hidden && !f.lurk && dist(f, u) < far);
// Je mu někdo skoro u těla? Pak se nezdržuje mířením a jde dál.
const pressed = (sim, u) => !(WEAPONS[u.weapon].range < 4 && u.queue[u.step]?.type === 'engage') && blades(sim, u, 6).some(f => !(f.stun > sim.t) && dist(f, u) < WEAPONS[f.weapon].range + (f.cooldown < 0.6 ? 1.4 : 0.5));
// Oklika má mez: kvůli jednomu nepříteli v cestě si ji prodlouží nejvýš o DETOUR metrů (kvůli víc najednou nejvýš trojnásobek), jinak jde rovnou.
const DETOUR = 5, lengthOf = (from, path) => { let d = 0, a = from; for (const q of path) { d += dist(a, q); a = q; } return d; };
// Vidí z tohohle místa jejich střelec na dané políčko? Počítá se jednou a slouží všem, kdo zrovna hledají cestu.
function litBy(sim, f) {
  const at = { x: Math.round(f.x * 2) / 2, z: Math.round(f.z * 2) / 2 }, r = WEAPONS[f.weapon].range, key = `${at.x},${at.z},${r}`, box = sim.sight ??= new Map();
  let seen = box.get(key); if (!seen) { if (box.size > 40) box.clear(); box.set(key, seen = new Map()); }
  return (x, z) => { const k = x * 100 + z; let v = seen.get(k); if (v === undefined) { const q = { x, z }; seen.set(k, v = dist(at, q) <= r && !blockedBy(sim, at, q) && !terrainBlocked(sim, at, q)); } return v; };
}
function walkTo(sim, u, p, exact = false) {
  const lone = solo(sim, u), near = lone ? blades(sim, u, 11) : [], going = lone && u.queue[u.step]?.type !== 'engage';
  const guns = going ? foesOf(sim, u).filter(f => { const w = WEAPONS[f.weapon]; return w.range > 5 && !w.arc && !f.hidden && !f.lurk && dist(f, u) < w.range + 5; }) : [];
  if ((!near.length && !guns.length) || (u.goal && dist(u.goal, p) <= 0.8 && !u.path.length)) return goTo(sim, u, p, exact);
  if (u.goal && dist(u.goal, p) <= 0.8 && sim.t < (u.wary ?? 0)) return;
  u.wary = sim.t + (near.length ? 0.35 : 1.2); u.goal = { x: p.x, z: p.z };
  const round = k => near.map(f => ({ x: f.x + (f.vel?.x ?? 0) * 0.5, z: f.z + (f.vel?.z ?? 0) * 0.5, r: (WEAPONS[f.weapon].range + 1.9) * k }));
  const plain = findPath(sim.grid, u, p), legs = [u, ...plain], wall = round(1).filter(f => legs.some((q, i) => i && risky([f], legs[i - 1], q))).length, most = lengthOf(u, plain) + DETOUR * Math.max(1, Math.min(3, wall));
  // na ráně jejich střelcům: raději za balvany a kopci
  const lit = guns.map(f => litBy(sim, f)), shade = guns.length ? (x, z) => lit.reduce((n, see) => n + (see(x, z) ? 0.7 : 0), 0) : null;
  const ways = [...(shade ? [() => findPath(sim.grid, u, p, round(1), shade)] : []), ...(near.length ? [1, 0.65].map(k => () => findPath(sim.grid, u, p, round(k))) : [])];
  u.path = plain; for (const way of ways) { const l = way(); if (l.length && lengthOf(u, l) <= most) { u.path = l; break; } }
  if (exact && walkable(sim.grid, p.x, p.z) && u.path.length) u.path[u.path.length - 1] = { x: p.x, z: p.z };
}

// Kdo jen tak stojí na místě, kam se řadí jiná formace, ustoupí stranou
function makeWay(sim, o, u, p) {
  const f = u.team === 'ally' && o.team === 'ally' && formationIn(sim, u.squad);
  if (!f || !f.order.includes(u.id) || f.order.includes(o.id)) return false;
  if (o.aside) return true;
  if (o.queue[o.step]?.guard) return false; // brání místo, nikomu ho neuvolní
  if (!o.waiting || o.hide || o.bush || o.crouch || o.stun > sim.t) return false;
  const others = alive(sim, 'ally').filter(q => q !== o), h = Math.atan2(o.x - p.x, o.z - p.z), back = (sim.squads[u.squad]?.muster ?? sim.muster)?.face ?? u.face;
  // nejraději dozadu za formaci, jinak kamkoli, kde nikdo není a nikdo tam nejde
  for (const R of [1.6, 2.4]) for (const a of [back + Math.PI, back + 2.5, back - 2.5, back + 1.6, back - 1.6, h]) {
    const q = { x: o.x + Math.sin(a) * R, z: o.z + Math.cos(a) * R };
    if (walkable(sim.grid, q.x, q.z) && clearLine(sim.grid, o, q) && others.every(m => dist(m, q) > 1.1 && !(m.goal && dist(m.goal, q) < 1.1))) { o.aside = { ...q, t: sim.t + 2 }; return true; }
  }
  return false;
}

function move(sim, u, dt, mult = 1) {
  if (!u.path.length) return true;
  u.movedT = sim.t;
  const p = u.path[0], d = dist(u, p), w = sim.world, h = w.height;
  if (u.marching) mult *= u.pace ?? 1; // čelo nepřátelské formace čeká na své lidi
  // čelo, které svůj cíl o kousek přešlo, na něj couvne; jinak by se kvůli tomu otočila celá formace
  const nudge = u.team === 'ally' && u.path.length === 1 && d < 1.5 && u.course !== undefined && sim.formation?.order[0] === u.id && sim.away !== u.id && !sim.muster && turned(Math.atan2(p.x - u.x, p.z - u.z), u.course) > 1.6;
  if (nudge) u.rigid = sim.t;
  if (u.team === 'ally' && sim.formation?.order[0] === u.id && sim.away !== u.id && !sim.muster) {
    const foe = sim.clash && sim.byId[sim.clash.foe];
    if (!(foe && dist(foe, u) < 3.5)) {
      mult *= u.pace ?? 1; // čeká na svou formaci
      // do nového směru se formace nejdřív natočí na místě, teprve potom vyrazí
      if (d > 1 && sim.formation.shape !== 'column' && u.course !== undefined && u.rigid !== sim.t) { const off = turned(Math.atan2(p.x - u.x, p.z - u.z), u.course); if (off > 0.5) mult *= Math.max(0.1, 1 - (off - 0.5) * 1.3); }
    }
  }
  if (u.crouch) { // přikrčený se jen pomalu posouvá; na delší cestu vstane
    if (u.snug && u.snug === u.hide?.id) mult = CREEP; else if (dist(u, u.path.at(-1)) > SNEAK) u.crouch = false; else mult *= 0.45;
  }
  // skoro se nehne (někdo mu stojí v cestě) – na chvíli se začne protlačovat bokem kolem něj
  const m = u.mark;
  if (!m || sim.t - m.seen > 0.2) u.mark = { x: u.x, z: u.z, t: sim.t, seen: sim.t };
  else if (sim.t - m.t > 0.7) {
    if (dist(u, m) < 0.4) {
      const end = u.path.at(-1), wall = u.slip > sim.t - 0.2 && u.team === 'ally' && u.queue[u.step]?.type !== 'formation_follow' && dist(u, end) > 1.5 ? alive(sim, 'ally').filter(o => o !== u && !o.path.length && dist(o, u) < 3 && o.queue[o.step]?.leader !== u.id) : [];
      u.slip = sim.t + 1; if (wall.length) u.path = findPath(sim.grid, u, end, wall.map(o => ({ x: o.x, z: o.z, r: 1.4 }))); // cestu zavřela stojící skupina: obejde ji celou
    }
    u.mark = { x: u.x, z: u.z, t: sim.t, seen: sim.t }; }
  else m.seen = sim.t;
  const wet = w.crossings.some(c => c.type === 'ford' && Math.abs(u.x - c.x) < c.half && Math.abs(u.z - w.riverZ(u.x)) < w.river.w);
  let v = SPEED * mult * (wet ? 0.65 : 1) * (u.inBush ? 0.55 : 1) * ({ tate: 0.85, nagae: 0.9, wakizasi: 1.12 }[u.weapon] ?? 1) * (sim.t - (u.aimT ?? -9) < 0.12 && u.team === 'ally' && u.queue[u.step]?.type !== 'formation_follow' ? 0.5 : 1); // kdo jde ve formaci, míří za chůze, ale neopozdí se
  // do kopce pomaleji
  if (d > 0.01) v /= 1 + Math.max(0, (h(u.x + (p.x - u.x) / d * 0.5, u.z + (p.z - u.z) / d * 0.5) - h(u.x, u.z)) / 0.5) * 0.6;
  v *= dt;
  if (d <= Math.max(v, 0.15) && walkable(sim.grid, p.x, p.z)) { u.x = p.x; u.z = p.z; u.path.shift(); return !u.path.length; }
  // na cílovém místě už stojí spolubojovník – stačí být vedle
  if (u.path.length === 1 && d < 1.2 && !(u.hide && dist(p, u.hide) < 0.05) && !(u.duck && u.nestAt)) {
    const there = alive(sim, u.team).find(o => o !== u && !o.path.length && dist(o, p) < elbow(sim, o, u) * 0.94);
    if (there && !makeWay(sim, there, u, p)) { u.path = []; return true; }
  }
  // na průchozím bodě se tlačí někdo další: stačí jít kolem, jinak by se o něj oba točili dokola
  if (u.path.length > 1 && d < 1.2 && alive(sim).some(o => o !== u && dist(o, p) < 1.2) && clearLine(sim.grid, u, u.path[1])) { u.path.shift(); return false; }
  const a0 = Math.atan2(p.x - u.x, p.z - u.z);
  u.face = nudge ? u.course : a0;
  const others = alive(sim).filter(o => o !== u);
  const offs = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];
  const clear = off => { // nevrážet do někoho, kdo stojí v cestě
    const x = u.x + Math.sin(a0 + off) * 0.6, z = u.z + Math.cos(a0 + off) * 0.6;
    return walkable(sim.grid, x, z) && others.every(o => Math.hypot(o.x - x, o.z - z) > Math.min(0.85, elbow(sim, o, u) * 0.9) || Math.hypot(o.x - x, o.z - z) >= dist(o, u));
  };
  const best = d > 1 ? offs.find(clear) : undefined;
  for (const off of best === undefined ? offs : [best, ...offs]) {
    const nx = u.x + Math.sin(a0 + off) * v, nz = u.z + Math.cos(a0 + off) * v;
    if (!walkable(sim.grid, nx, nz)) continue;
    u.x = nx; u.z = nz;
    break;
  }
  u.stuckT = dist(u, p) > d - v * 0.3 ? u.stuckT + dt : 0;
  if (u.stuckT > 0.7) { u.stuckT = 0; u.goal = null; u.path = []; }
  return false;
}

// Nejmenší odstup dvou těl: v těsné formaci se spolubojovníci pustí blíž k sobě
const elbow = (sim, a, b) => {
  if (a.team !== 'ally' || b.team !== 'ally' || a.squad !== b.squad) return RADIUS * 1.6;
  const f = formationIn(sim, a.squad);
  return f && f.order.includes(a.id) && f.order.includes(b.id) ? Math.min(RADIUS * 1.6, f.spacing * 0.85) : RADIUS * 1.6;
};
// Těla jsou pevná: kdo se překrývá, odstrčí se. Jdoucí odtlačí stojícího víc než on jeho; kdo se protlačuje, sune se bokem.
function separate(sim) {
  const list = alive(sim), walks = u => u.path.length > 0 && u.movedT === sim.t, puppet = u => sim.net && !sim.net.stand && u.team === 'enemy';
  for (let pass = 0; pass < 6; pass++) {
    let hit = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j]; let dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
      const near = elbow(sim, a, b);
      if (d >= near - 0.01) continue;
      hit = true;
      if (d < 0.01) { dx = Math.sin(i * 2.4 + j); dz = Math.cos(i * 2.4 + j); d = 1; } // přesně na sobě
      const turn = pass < 3 && a.team === b.team && (a.slip > sim.t || b.slip > sim.t) ? 0.9 : 0, c = Math.cos(turn), s = Math.sin(turn), gap = near - Math.min(d, Math.hypot(a.x - b.x, a.z - b.z));
      const ux = (dx * c + dz * s) / d, uz = (dz * c - dx * s) / d;
      let part = walks(a) === walks(b) ? 0.5 : walks(a) ? 0.3 : 0.7; // kolik z odstrčení připadne na a
      if (puppet(a)) part = 0; else if (puppet(b)) part = 1;
      const shove = (u, k) => { if (k && walkable(sim.grid, u.x + ux * k, u.z + uz * k)) { u.x += ux * k; u.z += uz * k; return true; } return !k; };
      const okA = shove(a, gap * part), okB = shove(b, -gap * (1 - part));
      if (!okA && !puppet(b)) shove(b, -gap * part); // kdo má za zády kámen, neuhne, ustoupí ten druhý
      if (!okB && !puppet(a)) shove(a, gap * (1 - part));
    }
    if (!hit) break;
  }
}

// Následky odpovědi na paměťovou otázku
export function applyEffect(sim, effect, enemies) {
  const us = effect.who.map(id => sim.byId[id]).filter(u => u?.hp > 0), foe = enemies.filter(id => sim.byId[id]?.hp > 0);
  if (effect.type === 'alert') for (const id of foe) sim.alert[id] = us.map(u => u.id);
  for (const u of us) {
    if (effect.type === 'ready') u.brace = foe;
    if (effect.type === 'edge') u.edge = foe;
    if (effect.type === 'misled') u.misled = true;
  }
}

// Skrytý nepřítel vyrazí: kdo nebyl ve střehu, je chvíli zaskočen
function spring(sim, u, tgt) {
  const from = nearestPlace(sim, u, 5)?.name;
  u.lurk = false; u.spotted = true; u.reveal = 3; u.crouch = false; u.cooldown = 0;
  sim.seen[u.id] = { x: u.x, z: u.z, t: sim.t, armed: true };
  for (const a of alive(sim, 'ally')) if (dist(a, u) < 7 && !sim.alert[u.id]?.includes(a.id) && !inSuspect(sim, u)) { a.stun = sim.t + (a.misled ? 2.6 : 1.6); a.misled = false; a.path = []; a.goal = null; }
  sim.log.push({ t: sim.t, text: `Přepad! ${u.name} vyskočil z úkrytu na: ${tgt.name}` });
  if (from) note(sim, 'ambush', u, tgt, { place: from });
}

// Kdo jde (téměř) přímo na střelce, toho luk, šuriken i kusarigama trefí: míří se tam, kde bude, a střela letí po stejné čáře dál, i když se cestou zastaví.
const DIRECT = ['jumi', 'kusarigama', 'suriken'];
function headOn(u, tgt) {
  if (!DIRECT.includes(u.weapon) || !tgt.id || !tgt.vel) return false;
  const v = Math.hypot(tgt.vel.x, tgt.vel.z), d = dist(u, tgt);
  return v > 0.6 && d > 0.1 && (tgt.vel.x * (u.x - tgt.x) + tgt.vel.z * (u.z - tgt.z)) / (v * d) > 0.86; // nejvýš asi 30° stranou
}
const mate = (sim, u) => sim.units.filter(o => o.team === u.team).indexOf(u); // pořadí v týmu, stejné na obou zařízeních
export function remoteHit(sim, src, tgt, sneak) { src.sneak = sneak; hurt(sim, src, tgt, WEAPONS[src.weapon].dmg); src.sneak = false; }
export function remoteShot(sim, src, tgt, blind) { fire(sim, src, tgt, blind ? 'porost' : null); if (sim.projectiles.length) sim.projectiles.at(-1).echo = true; }

function hurt(sim, src, tgt, dmg) {
  if (sim.net && !sim.net.stand && tgt.team === 'enemy') { sim.net.last[tgt.id] = src.id; sim.net.out.push(['h', mate(sim, src), mate(sim, tgt), src.hidden ? 1 : 0]); return; } // ránu vyhodnotí soupeřovo zařízení
  if (sim.easy && tgt.team === 'ally') dmg = Math.max(1, Math.round(dmg * sim.easy)); // tutoriál odpouští chyby
  if (tgt.brace?.includes(src.id) && WEAPONS[src.weapon].ranged) { dmg = Math.round(dmg * 0.35); tgt.brace = null; sim.log.push({ t: sim.t, text: `${tgt.name} střelu čekal a uhnul` }); }
  if (src.edge?.includes(tgt.id)) { dmg = Math.round(dmg * 1.35); src.edge = null; }
  if (tgt.misled) { dmg = Math.round(dmg * 1.25); tgt.misled = false; }
  if (tgt.weapon === 'tate') {
    const a = Math.atan2(src.x - tgt.x, src.z - tgt.z);
    if (Math.abs(Math.atan2(Math.sin(a - tgt.face), Math.cos(a - tgt.face))) < 1.1) dmg = Math.round(dmg * 0.6);
  }
  // taktika se vyplácí: rána do zad a přepad z porostu
  const melee = !WEAPONS[src.weapon].ranged, side = Math.atan2(src.x - tgt.x, src.z - tgt.z) - tgt.face;
  if (melee && ((src.team === 'ally' && src.hidden) || src.sneak)) { dmg = Math.round(dmg * 1.6); tgt.stun = Math.max(tgt.stun ?? 0, sim.t + 1); sim.log.push({ t: sim.t, text: `${src.name} udeřil z úkrytu` }); }
  else if (melee && Math.cos(side) < -0.5) dmg = Math.round(dmg * 1.35);
  if (!melee && fortOf(sim, src) && !fortOf(sim, tgt)) dmg = Math.round(dmg * 1.2); // střelba shora
  tgt.hp = Math.max(0, tgt.hp - dmg);
  tgt.hitT = sim.t; if (!melee) { tgt.pelt = sim.t - (tgt.peltT ?? -99) < 8 ? tgt.pelt + 1 : 1; tgt.peltT = sim.t; } if (melee) tgt.cutT = sim.t; // šíp z dálky formaci k boji zblízka neotevírá
  if (src.weapon === 'kusarigama') tgt.stun = Math.max(tgt.stun ?? 0, sim.t + 0.6); // řetěz
  if (tgt.team === 'ally') sim.lastAllyHit = sim.t;
  note(sim, 'hit', src, tgt, { dmg, dead: tgt.hp <= 0 });
  sim.log.push({ t: sim.t, text: `${src.name} zasáhl: ${tgt.name} (−${dmg})${tgt.hp ? '' : ', padl'}` });
}

function fire(sim, u, tgt, at = null) {
  const w = WEAPONS[u.weapon];
  u.cooldown = w.cd; u.aim = 0; u.reveal = 3; u.atk = sim.t;
  if (u.inBush) u.spotted = true; // výstřel z keře ho prozradí, dokud z něj nevyleze
  u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z);
  let block = blockedBy(sim, u, tgt, w.arc);
  if (!block && !w.arc) { const hit = terrainBlocked(sim, u, tgt); if (hit) block = { ...hit, feature: null }; }
  // hradba tvrze zachytí část střel, které na ni letí zvenčí
  const fort = !block && tgt.id && fortOf(sim, tgt);
  if (fort && fortOf(sim, u) !== fort && rng(sim.world.seed + Math.floor(sim.t * 20) * 7 + sim.units.indexOf(u))() < fort.guard) block = { feature: { id: fort.id }, x: tgt.x + (u.x - tgt.x) / dist(u, tgt) * 0.6, z: tgt.z + (u.z - tgt.z) / dist(u, tgt) * 0.6 };
  const straight = !block && !at && headOn(u, tgt);
  const over = !block && !straight && tgt.id && !at && rng(sim.world.seed + sim.tick * 13 + sim.units.indexOf(u) * 101)() < overhead(tgt, dist(u, tgt)), far = over && 2.6 / dist(u, tgt);
  const end = block ?? (over ? { x: tgt.x + (tgt.x - u.x) * far, z: tgt.z + (tgt.z - u.z) * far } : tgt);
  sim.projectiles.push({ from: { x: u.x, z: u.z }, to: { x: end.x, z: end.z }, k: 0, dur: dist(u, end) / w.speed, arc: !!w.arc, src: u.id, tgt: tgt.id, over, at, ...(straight ? { straight: true, line: Math.atan2(tgt.x - u.x, tgt.z - u.z), t: 0 } : {}), block: block ? block.feature?.id ?? 'ground' : null });
  sim.shotAt[u.id] = sim.t;
  if (sim.net && !sim.net.stand && u.team === 'ally') sim.net.out.push(tgt.id && !at ? ['s', mate(sim, u), mate(sim, tgt)] : ['s', mate(sim, u), -1, -tgt.x, -tgt.z]);
  if (u.team === 'enemy') sim.lastEnemyShot = sim.t;
  if (u.weapon === 'teppo') sim.fx.push({ type: 'smoke', x: u.x, z: u.z, t: sim.t });
  if (u.team === 'enemy') sim.seen[u.id] = { x: u.x, z: u.z, t: sim.t, armed: true }; // výstřel ho prozradí
  if (at) { u.fired = at; return; }
  note(sim, 'shot', u, tgt, { place: nearestPlace(sim, u, 5)?.name, blocked: !!block });
  sim.log.push({ t: sim.t, text: `${u.name} ${w.thrown ? 'hodil' : 'vystřelil'} (${w.name}) na: ${tgt.name}` });
}

// Přikrčení: kdo míří nebo zrovna udeřil, musí se na chvíli zvednout. Skrčený je nižší, takže střela častěji přeletí nad ním.
function posture(sim, dt) {
  for (const u of sim.units) {
    const up = !u.crouch || u.hp <= 0 || u.aim > 0 || sim.t - (u.aimT ?? -9) < 0.35 || sim.t - u.atk < 0.7 || u.stun > sim.t;
    u.low = Math.max(0, Math.min(1, (u.low ?? 0) + (up ? -dt / 0.3 : dt / 0.45)));
  }
}
export const overhead = (u, d) => (u.low ?? 0) > LOW ? Math.min(0.55, 0.25 + d * 0.012) : 0; // šance, že střela skrčeného přeletí

// Útok na to, co je v dosahu, bez pohybu
// Střelec skrytý v keři sám od sebe nestřílí, aby se neprozradil; vystřelí jen na rozkaz (útok, výstřel do porostu)
function lies(sim, u) {
  if (!u.hidden || u.team !== 'ally') return false; const s = u.queue[u.step], lead = s?.type === 'formation_follow' && sim.byId[sim.formation?.order[0]];
  return (lead ? lead.queue[lead.step] : s)?.type !== 'engage';
}
function strikeInReach(sim, u, preferred) {
  const w = WEAPONS[u.weapon];
  if (u.cooldown > 0) return false;
  const inReach = foesOf(sim, u).filter(f => dist(u, f) <= w.range && canSee(sim, u, f) && (w.ranged || level(sim, u, f)));
  if (!inReach.length || (w.ranged && lies(sim, u))) return false;
  const f = inReach.includes(preferred) ? preferred : inReach.sort((a, b) => dist(a, u) - dist(b, u))[0];
  if (w.ranged) return drawShot(sim, u, f);
  else { u.cooldown = w.cd; u.reveal = 2.5; u.atk = sim.t;
    if (u.inBush && noticedBy(sim, u)) u.spotted = true; u.face = Math.atan2(f.x - u.x, f.z - u.z); hurt(sim, u, f, w.dmg); sim.fx.push({ type: 'slash', x: f.x, z: f.z, t: sim.t }); }
  return true;
}

// Natažení tětivy / přiložení k líci chvíli trvá
function drawShot(sim, u, tgt) {
  u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z);
  u.aim += sim.dt; u.aimT = sim.t;
  if (u.aim >= (WEAPONS[u.weapon].thrown ? 0.3 : 0.6)) fire(sim, u, tgt);
  return true;
}

// Střelec pálí i za chůze: jakmile má nabito a volnou ránu, zpomalí, zamíří a vystřelí
function snipe(sim, u) {
  const w = WEAPONS[u.weapon], s = u.queue[u.step];
  if (!w.ranged || u.aimT === sim.t || u.stun > sim.t || s?.peace || (s?.type === 'hide_in_bush' && u.inBush)) return;
  if (lies(sim, u)) { u.aim = 0; return; }
  const clear = f => dist(u, f) <= w.range * 0.95 && canSee(sim, u, f) && !blockedBy(sim, u, f, w.arc);
  if (u.path.length && !(u.slip > sim.t) && solo(sim, u) && pressed(sim, u)) { u.aim = 0; return; }
  const t = u.cooldown > 0 ? null : foesOf(sim, u).filter(clear).sort((a, b) => dist(a, u) - dist(b, u))[0];
  if (t) drawShot(sim, u, t); else u.aim = 0;
}

function attack(sim, u, tgt, dt, mult = 1) {
  if (!tgt) return;
  const w = WEAPONS[u.weapon], d = dist(u, tgt);
  if (w.ranged) {
    if (d > w.range * 0.85 || (d > 2 && (blockedBy(sim, u, tgt, w.arc) || (!w.arc && terrainBlocked(sim, u, tgt))))) {
      if (!u.path.length) u.goal = null; // došel, ale pořád nevidí – hledej znovu
      goTo(sim, u, tgt); move(sim, u, dt, mult);
    } else {
      // střelec si drží odstup, ale zahnaný do kouta střílí zblízka
      const back = d < 4 && !(u.team === 'ally' && sim.formation?.order.includes(u.id) && sim.away !== u.id) && // ve formaci se neuhýbá
         nearestFree(sim.grid, u.x + (u.x - tgt.x) / d * 3, u.z + (u.z - tgt.z) / d * 3);
      if (back && dist(back, u) > 1 && dist(back, tgt) > d + 1 && u.cooldown > 0) { goTo(sim, u, back); move(sim, u, dt); }
      else { u.path = []; u.goal = null; if (u.cooldown <= 0) drawShot(sim, u, tgt); }
    }
  } else if (d > w.range * 0.85 || !level(sim, u, tgt)) { if (!u.path.length) u.goal = null; goTo(sim, u, tgt); move(sim, u, dt, mult); if (d <= w.range) strikeInReach(sim, u, tgt); } // kdo dosáhne, udeří, i když blíž nemůže
  else { u.path = []; u.goal = null; strikeInReach(sim, u, tgt); }
}

// --- Útok střelců ---
const isRanged = u => !!WEAPONS[u.weapon].ranged;
// Koho vede: čelo formace všechny, kdo jdou s ním, ostatní jen sami sebe
const led = (sim, u) => sim.formation?.order[0] === u.id && sim.away !== u.id ? [u, ...followersOf(sim, u)] : [u];
// Vzdálenost, ze které právě dostřelí. Formace samých střelců stojí tak, aby dostřelil i ten vzadu a na kraji.
function shotRange(sim, u, men) {
  if (men.length < 2) return WEAPONS[u.weapon].range * 0.88;
  const f = sim.formation, spots = layout(f);
  return Math.max(1.6, Math.min(...men.map(m => { const p = spots[f.order.indexOf(m.id)] ?? { back: 0, side: 0 }, R = WEAPONS[m.weapon].range * 0.92, s = p.side * f.spacing; return Math.sqrt(Math.max(0, R * R - s * s)) - p.back * f.spacing; })));
}
const canHit = (sim, u, f) => dist(u, f) <= WEAPONS[u.weapon].range * 0.94 && canSee(sim, u, f) && !blockedBy(sim, u, f, WEAPONS[u.weapon].arc);
// Kam couvnout: kousek cesty, na které získá nejvíc odstupu a nezažene se do rohu
function backOff(sim, u, foes, want) {
  if (u.flee && sim.t < u.flee.t && dist(u, u.flee) > 0.5) return u.flee;
  const near = p => Math.min(...foes.map(f => dist(f, p))), now = near(u);
  let pick = null, best = 0.5;
  for (const len of [4, 2]) {
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, p = { x: u.x + Math.sin(a) * len, z: u.z + Math.cos(a) * len };
      if (!walkable(sim.grid, p.x, p.z) || !clearLine(sim.grid, u, p) || near({ x: (u.x + p.x) / 2, z: (u.z + p.z) / 2 }) < now * 0.8) continue;
      const v = Math.min(near(p), want) - now - Math.max(0, Math.abs(p.x) - HALF + 3) * 0.35 - Math.max(0, Math.abs(p.z) - HALF + 3) * 0.35;
      if (v > best) { best = v; pick = p; }
    }
    if (pick) break;
  }
  return u.flee = pick && { ...pick, t: sim.t + 0.9 };
}
// Osamocený střelec utíká tak, aby si nechal volno kolem sebe (ne do rohu mapy) a na nejbližšího pořád dostřelil
function escape(sim, u, foes, want) {
  if (u.flee && sim.t < u.flee.t && dist(u, u.flee) > 0.5) return u.flee;
  const w = WEAPONS[u.weapon], near = p => foes.reduce((a, f) => Math.min(a, dist(f, p)), 99), now = near(u), old = u.flee && Math.atan2(u.flee.x - u.x, u.flee.z - u.z);
  const wall = p => { const a = Math.max(0, 5 - HALF + Math.abs(p.x)), b = Math.max(0, 5 - HALF + Math.abs(p.z)); return (a + b) * 0.4 + a * b * 0.35; }, list = [];
  const chase = sim.chase?.tick === sim.tick && sim.chase.n === foes.length ? sim.chase.map : (sim.chase = { tick: sim.tick, n: foes.length, map: flood(sim.grid, foes) }).map, at = p => toCell(p.z) * N + toCell(p.x); // kudy k němu musí: balvany a hradby se obcházejí
  for (const len of [2.5, 5, 8]) for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, p = { x: u.x + Math.sin(a) * len, z: u.z + Math.cos(a) * len };
    if (Math.abs(p.x) > HALF - 0.8 || Math.abs(p.z) > HALF - 0.8 || !walkable(sim.grid, p.x, p.z)) continue;
    // náskok: o kolik dřív než kdokoli z nich tam bude, a jestli cestou nikomu nevběhne do rány
    const lead = foes.reduce((m, f) => Math.min(m, Math.max(chase[at(p)], dist(f, p)) - len, dist(f, { x: u.x + Math.sin(a) * len * 0.4, z: u.z + Math.cos(a) * len * 0.4 }) - len * 0.4 + 0.6), 99);
    list.push({ p, a, len, v: Math.min(lead, 8) + Math.min(near(p), want) * 0.3 - wall(p) + (old !== undefined && old !== null ? Math.cos(a - old) * 0.5 : 0) + len * 0.05 });
  }
  list.sort((a, b) => b.v - a.v); let pick = null, best = -99, tried = 0;
  for (const q of list) { // výhled a volnou cestu stačí ověřit u těch nejlepších
    if (q.v + 1.5 < best || tried > 14) break; if (!clearLine(sim.grid, u, q.p)) continue; tried++;
    const f = foes.reduce((m, o) => dist(o, q.p) < dist(m, q.p) ? o : m), sees = dist(f, q.p) <= w.range * 0.9 && !blockedBy(sim, q.p, f) && !terrainBlocked(sim, q.p, f), v = q.v + (sees ? 1.5 : 0);
    if (v > best) { best = v; pick = q; }
  }
  return u.flee = pick && { ...pick.p, t: sim.t + 0.5 };
}
// Odkud na cíl uvidí: co nejdál od něj a zároveň co nejblíž k sobě
function firingSpot(sim, u, tgt, best, foes, men) {
  const old = u.nest;
  if (old && old.id === tgt.id && sim.t - old.t < 1.5 && dist(u, old) > 0.6) return old;
  const w = sim.world, bank = p => w.river ? Math.sign(p.z - w.riverZ(p.x)) : 0, list = [];
  for (const k of [1, 0.92, 0.84, 0.7, 0.56, 0.42, 0.3]) for (let i = 0; i < 24; i++) {
    const r = best * k, a = i / 24 * Math.PI * 2, p = { x: tgt.x + Math.sin(a) * r, z: tgt.z + Math.cos(a) * r, r };
    if (Math.abs(p.x) > HALF - 1 || Math.abs(p.z) > HALF - 1 || !walkable(sim.grid, p.x, p.z) || foes.some(f => dist(f, p) < r * 0.9)) continue;
    list.push([dist(u, p) + (best - r) * 0.8 + (bank(p) !== bank(u) ? 10 : 0) + Math.max(0, 4 - HALF + Math.abs(p.x)) + Math.max(0, 4 - HALF + Math.abs(p.z)), p]);
  }
  const sees = q => !blockedBy(sim, q, tgt) && !terrainBlocked(sim, q, tgt); let p = null, most = 0, tried = 0;
  const f = men.length > 1 ? sim.formation : null, spots = f && layout(f);
  for (const [, q] of list.sort((a, b) => a[0] - b[0])) {
    if (!sees(q)) continue;
    if (!f) { p = q; break; }
    // celá formace: nejlépe tam, odkud na něj uvidí všichni ze svých míst
    const h = Math.atan2(tgt.x - q.x, tgt.z - q.z), n = men.filter(m => { const k = spots[f.order.indexOf(m.id)], g = f.spacing, at = { x: q.x - Math.sin(h) * g * k.back + Math.cos(h) * g * k.side, z: q.z - Math.cos(h) * g * k.back - Math.sin(h) * g * k.side }; return walkable(sim.grid, at.x, at.z) && sees(at); }).length;
    if (n > most) { most = n; p = q; }
    if (n === men.length || ++tried > 30) break;
  }
  return u.nest = p ? { ...p, id: tgt.id, t: sim.t } : null;
}
// --- Kam si stoupnout ---
// Osamocený střelec při Útoku ohodnotí celé okolí i s terénem a vybere si místo: na nejbližšího odtud dostřelí (balvan ani kopec nestojí v cestě), ti nablízko to k němu mají daleko
// (počítá se chůze kolem balvanů, hradeb a přes brod), nepřátelští střelci na něj pokud možno nevidí a kolem je volno, kudy ustoupit.
function perch(sim, u, foes, tgt, only) {
  const w = WEAPONS[u.weapon], g = sim.grid, reach = w.range * 0.88, h = sim.world.height, room = roomy(g), old = u.perch, mates = alive(sim, u.team).filter(o => o !== u);
  const steel = foes.filter(f => !isRanged(f)), guns = foes.filter(f => WEAPONS[f.weapon].range > 5);
  const mine = flood(g, [u]), safe = Math.min(reach, 15) + 7; // než doběhne, je o kus blíž: proto ta rezerva navíc
  // kdo už bojuje s někým jiným, k němu dorazí později
  const theirs = steel.length ? flood(g, steel.map(f => ({ x: f.x, z: f.z, late: dist(f, u) > 4 && mates.some(o => dist(o, f) < 3.2) ? 6 : dist(f, u) > 5 && Math.hypot(f.vel?.x ?? 0, f.vel?.z ?? 0) < 0.4 ? 3 : 0 }))) : null;
  const load = w.cd > 4 && u.cooldown > 1.5 && guns.length > 0, list = []; // mušketa se dlouho nabíjí: mezitím je důležitější kryt
  for (let c = 0; c < N * N; c++) {
    const m = mine[c]; if (m > 24 || g[c] === BLOCK || (m > 3 && (c + (c / N | 0)) % 2)) continue; // dál stačí každé druhé místo
    const p = { x: toWorld(c % N), z: toWorld((c / N) | 0) }, gap = theirs ? theirs[c] : 40, lead = gap - m; if (!walkable(g, p.x, p.z) || mates.some(o => !o.path.length && dist(o, p) < 1.1)) continue; // kde už stojí někdo z našich, tam se nevejde
    let near = 99, f = null; for (const o of foes) { const d = dist(o, p); if (d < near) { near = d; f = o; } } if (only) f = tgt;
    const far = dist(f, p) - reach, x = Math.max(0, 5 - HALF + Math.abs(p.x)), z = Math.max(0, 5 - HALF + Math.abs(p.z));
    const v = -m * 0.2 + ((Math.min(gap, safe) / safe - 1) ** 2) * -14 + Math.min(0, lead - 1.5) * 0.8 - (far > 0 ? 3 + far * 0.5 : 0) - x * z * 0.35 - (x + z) * 0.15 + room[c] * 2.5 + (h(p.x, p.z) - h(u.x, u.z)) * 0.25 + (old && dist(old, p) < 1.3 ? 1 : 0) - (mates.length ? Math.min(12, Math.max(0, Math.min(...mates.map(o => dist(o, p))) - 4)) * 0.25 : 0);
    list.push({ p, v, f });
  }
  const look = q => { // výhled se ověří jen u nadějných míst
    const hit = f => dist(f, q.p) <= w.range * 0.92 && !blockedBy(sim, q.p, f) && !terrainBlocked(sim, q.p, f), shown = guns.reduce((n, o) => n + (dist(o, q.p) <= WEAPONS[o.weapon].range && !blockedBy(sim, o, q.p, WEAPONS[o.weapon].arc) && !terrainBlocked(sim, o, q.p) ? (o.weapon === 'teppo' ? 1.6 : 1) : 0), 0);
    q.hit = hit(q.f) || (!only && foes.some(hit)); return (hit(q.f) ? load ? 2 : 5 : !only && foes.some(hit) ? load ? 1 : 2 : 0) - Math.min(3, shown) * (load ? 1.5 : 0.8);
  };
  list.sort((a, b) => b.v - a.v); const here = list.find(q => dist(q.p, u) < 0.8); let pick = null, best = -1e9, n = 0;
  for (const q of list) { if (q.v + 5 < best || n > 160) break; n++; const k = look(q), v = q.v + k; if (v > best) { best = v; pick = q; } }
  if (!pick) return null; const stay = here ? here.v + look(here) + 2.5 : -1e9;
  return { ...(stay >= best ? { x: u.x, z: u.z, stay: true } : pick.p), sees: stay >= best || pick.hit, t: sim.t };
}
// Útok osamoceného střelce: před tím, kdo jde na tělo, ustupuje (a cestou pálí, viz snipe); jinak si najde nejlepší místo a střílí odtud
function skirmish(sim, u, tgt, foes, dt, only) {
  const near = foes.reduce((a, f) => dist(f, u) < dist(a, u) ? f : a), mates = alive(sim, u.team).filter(o => o !== u), least = Math.min(WEAPONS[u.weapon].range * 0.85, 15);
  const steel = foes.filter(f => !WEAPONS[f.weapon].ranged || WEAPONS[f.weapon].range < 4), gap = steel.reduce((m, f) => Math.min(m, dist(f, u) + (dist(f, u) > 4 && mates.some(o => dist(o, f) < 3) ? 4 : 0)), 99);
  const main = only ? tgt : near, aim = canHit(sim, u, main) ? main : foes.filter(f => canHit(sim, u, f)).sort((a, b) => dist(a, u) - dist(b, u))[0];
  if ((gap < least || (u.flee && gap < least * 1.2)) && !(aim && u.cooldown <= 0 && gap < 4 && WEAPONS[u.weapon].dmg > 30)) {
    const p = escape(sim, u, steel, Math.min(WEAPONS[u.weapon].range * 0.88, 16)); u.perch = null;
    if (p) { u.status = `Drží si odstup: ${near.name}`; u.goal = p; u.path = [{ x: p.x, z: p.z }]; move(sim, u, dt); return; }
  }
  u.flee = null;
  if (!u.perch || sim.t >= (u.scan ?? 0)) { // nejvýš dva naráz, ať se hra na telefonu nezadrhne
    if (sim.thought?.tick !== sim.tick) sim.thought = { tick: sim.tick, n: 0 };
    if (sim.thought.n < 2) { sim.thought.n++; u.perch = perch(sim, u, foes, tgt, only); u.scan = sim.t + 0.45; } else if (!u.perch) return;
  }
  const q = u.perch;
  if (!aim && (!q || q.stay || !q.sees || dist(u, q) < 0.15)) { const p = firingSpot(sim, u, main, WEAPONS[u.weapon].range * 0.88, foes, [u]); if (!u.path.length) u.goal = null; walkTo(sim, u, p ?? main, !!p); move(sim, u, dt); return; } // odtud na nikoho nedostřelí: blíž
  if (q && !q.stay && dist(u, q) > (aim ? 0.45 : 0.1) && !(aim && u.cooldown <= 0 && (!only || aim === tgt))) { if (!u.path.length) u.goal = null; walkTo(sim, u, q, !aim); move(sim, u, dt); return; }
  if (!aim && !q) { if (!u.path.length) u.goal = null; walkTo(sim, u, tgt); move(sim, u, dt); return; }
  u.path = []; u.goal = null;
  if (aim && u.cooldown <= 0) drawShot(sim, u, aim); else u.face = Math.atan2((aim ?? near).x - u.x, (aim ?? near).z - u.z);
}
// Střelec (nebo formace samých střelců): stojí na dostřel od nejbližšího nepřítele, ne o moc blíž, a když se k němu někdo přiblíží, couvá
function standOff(sim, u, tgt, dt, only = false) {
  const men = led(sim, u), best = shotRange(sim, u, men), foes = foesOf(sim, u).filter(f => !f.hidden && !f.lurk);
  if (!foes.length) { // zbyli jen schovaní: střelec je musí jít najít, a koho v porostu zahlédne, na toho už si pamatuje
    if (dist(u, tgt) < CLOSE + 0.3) { tgt.spotted = true; tgt.lurk = false; }
    if (!u.path.length) u.goal = null; u.status = 'Hledá nepřítele'; goTo(sim, u, tgt); move(sim, u, dt); return;
  }
  if (men.length < 2 && WEAPONS[u.weapon].range > 5) return skirmish(sim, u, tgt, foes, dt, only);
  const near = foes.map(f => [f, Math.min(...men.map(m => dist(m, f)))]).sort((a, b) => a[1] - b[1])[0], gap = near[1], turn = () => Math.atan2(near[0].x - u.x, near[0].z - u.z);
  const whole = men.length > 1, least = Math.min(best * 0.8, whole ? 99 : 12, u.nest && (dist(u, u.nest) < 1.5 || u.brave > sim.t) ? u.nest.r * 0.85 : 99); // kde z dálky nevidí, smí být blíž
  if (gap < least || (u.flee && gap < Math.min(best * 0.96, least * 1.2))) {
    const p = whole ? backOff(sim, u, foes, best) : escape(sim, u, foes, Math.min(best, 16));
    if (p) {
      if (whole) u.rigid = sim.t;
      u.status = `Drží si odstup: ${near[0].name}`; u.goal = p; u.path = [{ x: p.x, z: p.z }]; move(sim, u, dt);
      if (whole) u.face = turn(); // formace couvá čelem k nepříteli
      return;
    }
  }
  {
    u.flee = null; // má odstup, nebo už není kam couvat
    const can = m => only ? canHit(sim, m, tgt) : foes.some(f => canHit(sim, m, f)), free = !whole ? can(u) : men.every(can) || (men.some(can) && u.nest && dist(u, u.nest) < 0.7);
    if (!free) {
      const p = firingSpot(sim, u, tgt, best, foes, men);
      if (!u.path.length) u.goal = null; if (p) u.brave = sim.t + 4;
      goTo(sim, u, p ?? tgt, !!p); move(sim, u, dt); return;
    }
  }
  u.path = []; u.goal = null; if (whole) u.rigid = sim.t;
  const aim = canHit(sim, u, tgt) ? tgt : foes.filter(f => canHit(sim, u, f)).sort((a, b) => dist(a, u) - dist(b, u))[0];
  if (aim && u.cooldown <= 0) drawShot(sim, u, aim); else u.face = whole ? turn() : Math.atan2((aim ?? near[0]).x - u.x, (aim ?? near[0]).z - u.z);
}
// Střelec v čele smíšené formace: vede ji až na tělo, aby dosáhli i ti s meči a kopími; sám střílí cestou
function closeIn(sim, u, tgt, dt) {
  const f = foesOf(sim, u).filter(e => !e.hidden && dist(e, u) < 7 && canSee(sim, u, e)).sort((a, b) => dist(a, u) - dist(b, u))[0] ?? tgt;
  if (dist(u, f) > 1.9 || !level(sim, u, f)) { if (!u.path.length) u.goal = null; goTo(sim, u, f); move(sim, u, dt); } else { u.path = []; u.goal = null; u.face = Math.atan2(f.x - u.x, f.z - u.z); }
}

const shotBy = (sim, u, team) => Object.entries(sim.shotAt).some(([id, t]) => id !== u.id && sim.byId[id].team === team && t > Math.max(sim.orderAt, u.heard ?? -1));
// Skoro na dosah: ještě krok dva a bude se dát udeřit. Ve formaci stačí, když se přiblíží ke komukoli z ní.
function closeBy(sim, u) {
  const f = sim.formation, men = f?.order[0] === u.id && sim.away !== u.id ? f.order.map(id => sim.byId[id]).filter(o => o.hp > 0) : [u];
  return foesOf(sim, u).some(e => men.some(m => dist(m, e) <= (WEAPONS[m.weapon].ranged ? 6 : WEAPONS[m.weapon].range + 2.8) && canSee(sim, m, e)));
}

const crewOf = (sim, key) => alive(sim, 'ally').filter(o => o.queue.slice(o.step).some(q => q.crew === key));
function eventMet(sim, u, step) {
  const e = step.until;
  // každý je ve svém úkrytu, ale čekají společně: co zjistí jeden, platí pro všechny
  if (step.crew && ['enemy_near', 'enemy_fires_or_near'].includes(e.event)) {
    if (sim.signals['c' + step.crew] || crewOf(sim, step.crew).some(o => closeBy(sim, o))) return sim.signals['c' + step.crew] = true;
    if (e.event === 'enemy_near') return false;
  }
  // „Čekat 5 s“ celé formace, kde je každý ve svém úkrytu: vyráží se, až to dočká i ten, kdo došel poslední (na zaseklého nejvýš 12 s)
  if (step.crew && e.event === 'after_seconds') { const v = e.value ?? 3; return u.stepT >= v && (u.stepT >= v + 12 || crewOf(sim, step.crew).every(o => { const q = o.queue[o.step]; return q?.crew === step.crew && o.stepT >= v; })); }
  switch (e?.event) {
    case 'arrived': return !!u.goal && !u.path.length;
    case 'after_seconds': return u.stepT >= (e.value ?? 3);
    case 'all_allies_in_position': return alive(sim, u.team).every(a => a.waiting || !a.path.length);
    // výstřel platí od vydání rozkazu, ale každý jen jednou: druhé čekání čeká na další; svůj vlastní nikdo nepočítá
    case 'enemy_fires': return sim.lastEnemyShot > Math.max(sim.orderAt, u.heard ?? -1);
    case 'ally_fires': return shotBy(sim, u, 'ally');
    case 'any_fires': return shotBy(sim, u, 'ally') || shotBy(sim, u, 'enemy');
    case 'enemy_near': return closeBy(sim, u);
    case 'enemy_fires_or_near': return sim.lastEnemyShot > Math.max(sim.orderAt, u.heard ?? -1) || closeBy(sim, u);
    case 'enemy_enters_range': return foesOf(sim, u).some(f => !f.lurk && dist(u, f) <= (e.value ?? 6));
    case 'ally_hit': return sim.lastAllyHit > sim.orderAt;
    case 'target_reloading': { const t = pickTarget(sim, u, step.target ?? e.target ?? 'shooter'); return !!t && t.cooldown > 1; }
    case 'target_eliminated': { const t = step.target ?? e.target; return t === 'shooter' ? !foesOf(sim, u).some(f => WEAPONS[f.weapon].ranged) : sim.byId[u.lockId ?? t]?.hp <= 0; }
    default: return false;
  }
}

// „Útok“, „Drž“ i „Jít za…“ trvají pořád. Stojí-li hned za nimi „Čekat…“, skončí ve chvíli, kdy se jeho podmínka splní; nic dalšího „Čekat…“ neruší.
const cutBy = (u, s) => { const w = u.queue[u.step + 1]; return w?.type === 'wait_until' && (['engage', 'follow_group'].includes(s.type) || s.guard) ? w : null; };
function cutShort(sim, u, s) {
  const w = cutBy(u, s);
  if (!w) return false;
  if (!s.begun) { s.begun = true; u.heard = sim.t; } // výstřely z doby před útokem se nepočítají
  if (s.guard && ['enemy_near', 'enemy_fires_or_near'].includes(w.until.event) && !settled(sim, u, s)) return false; // „bránit, než přijdou blízko“ se počítá, až když na místě opravdu stojí
  if (!eventMet(sim, u, w)) return false;
  u.crouch = false; u.step++; nextStep(u); u.heard = sim.t; u.flee = null;
  return true;
}
// Bránící (u formace všichni) už stojí na svých místech; dlouho se na to nečeká
function settled(sim, u, s) {
  if (s.ready) return true;
  const men = led(sim, u), f = sim.formation;
  const ok = u.stepT > 1 && s.at && (men.length > 1 ? men.slice(1).every(o => o.stun > sim.t || dist(o, slotPoint(sim, o, f.order[0])) < 1.1) : u.hide || dist(u, s.at) < circle(1) + 0.3);
  return s.ready = ok || u.stepT > 6;
}
// Kolik ještě zbývá z „Čekat…“, ať je odpočet vidět i při útoku a bránění
export function countdown(sim, u) {
  const q = u.queue[u.step], lead = q?.type === 'formation_follow' && !q.tail ? sim.byId[q.leader] : u, s = lead?.queue[lead.step], w = s && (s.type === 'wait_until' ? s : cutBy(lead, s));
  if (!w || lead.hp <= 0) return '';
  if (w.until.event !== 'after_seconds') return s === w ? '' : ({ any_fires: 'do výstřelu', enemy_fires: 'do výstřelu nepřítele', ally_fires: 'do výstřelu spolubojovníka', enemy_near: 'než přijdou blízko', enemy_fires_or_near: 'do výstřelu nebo než přijdou blízko' }[w.until.event] ?? '');
  return s === w && lead === u ? '' : `ještě ${Math.max(0, (w.until.value ?? 3) - lead.stepT).toFixed(1).replace('.', ',')} s`;
}

function nextStep(u) { u.step++; u.again = 0; u.stepT = 0; u.path = []; u.goal = null; u.waiting = false; u.lockId = null; u.spot = null; u.route = null; u.foe = null; }

// Kde jsou nepřátelští střelci, o kterých tým ví
const threats = sim => Object.entries(sim.known).filter(([id]) => sim.byId[id].hp > 0).map(([, p]) => p);

// Směr od balvanu, na kterém je bezpečno: pryč od střelců (dva se zprůměrují), jinak na naší straně
function coverAngle(sim, u, f) {
  const away = threats(sim).map(g => { const d = dist(g, f) || 1; return { x: (f.x - g.x) / d, z: (f.z - g.z) / d, d }; });
  if (!away.length) return u.team === 'ally' ? 0 : Math.PI;
  let x = away.reduce((s, a) => s + a.x, 0), z = away.reduce((s, a) => s + a.z, 0);
  if (Math.hypot(x, z) < 0.35) ({ x, z } = away.sort((a, b) => a.d - b.d)[0]); // střelci proti sobě: chraň se před bližším
  return Math.atan2(x, z);
}

// --- Kryt: bojovník je vždycky za balvanem, na straně odvrácené od střelců, o kterých tým ví ---
// Před kým se má krýt: známí střelci, kteří sem dostřelí (jinak všichni známí). Dokud o žádném neví, čeká se rána ze severu.
function gunsFor(sim, f) {
  const all = Object.entries(sim.known).map(([id, p]) => ({ x: p.x, z: p.z, u: sim.byId[id] })).filter(g => g.u.hp > 0).map(g => ({ x: g.x, z: g.z, arc: !!WEAPONS[g.u.weapon].arc, d: dist(g, f), range: WEAPONS[g.u.weapon].range }));
  const near = all.filter(g => g.d < g.range + 3), list = near.length ? near : all, first = list.slice().sort((a, b) => a.d - b.d)[0];
  for (const g of list) g.w = g.d < first.d + 1 ? 3 : 1 / (1 + g.d / 8); return list; // hlavně před tím nejbližším
}
// Kolik z nich je balvanem odříznutých (nejbližší váží nejvíc). S rezervou: kryté má být i místo o kousek vedle.
function shade(sim, f, p, guns) {
  let sum = 0;
  for (const g of guns) {
    if (!blockedBy(sim, g, p, g.arc)) continue;
    const l = dist(g, p) || 1, sx = (p.z - g.z) / l * 0.25, sz = -(p.x - g.x) / l * 0.25, safe = blockedBy(sim, g, { x: p.x + sx, z: p.z + sz }, g.arc) && blockedBy(sim, g, { x: p.x - sx, z: p.z - sz }, g.arc);
    sum += (safe ? 1 : 0.6) * g.w;
  }
  return sum;
}
const weight = guns => guns.reduce((n, g) => n + g.w, 0);
function coverSpot(sim, u, f, full = false) { // full = počítá i s tím, kde ostatní opravdu stojí
  const a = coverAngle(sim, u, f), known = gunsFor(sim, f), guns = known.length ? known : [{ x: f.x - Math.sin(a) * 12, z: f.z - Math.cos(a) * 12, d: 12, w: 3 }], most = weight(guns);
  const mates = alive(sim, u.team).filter(o => o !== u && o.hide).flatMap(o => full && dist(o, f) < f.radius + 4 ? [o.hide, { id: o.hide.id, x: o.x, z: o.z }] : [o.hide]);
  const here = alive(sim, u.team).filter(o => o !== u && o.hide?.id === f.id).length, gap = here > 1 ? 0.9 : 1.05; // za společným balvanem se mačkají v řadách za sebou
  // směry: nejdřív stín za balvanem pro každého střelce i pro všechny dohromady, potom kolem nich
  const ways = [a, ...guns.map(g => Math.atan2(f.x - g.x, f.z - g.z))], offs = [0, 0.25, -0.25, 0.45, -0.45, 0.65, -0.65];
  let pick = null, best = -1;
  for (const [i, rad] of [0.75, 0.95, 1.2, 1.5, ...(here ? [1.9, 2.3, 2.7, 3.1, 3.5, 3.9].slice(0, here > 1 ? 6 : 3) : [])].entries()) {
    for (const way of ways) for (const off of offs) {
      const rr = f.radius + rad, p = { x: f.x + Math.sin(way + off) * rr, z: f.z + Math.cos(way + off) * rr };
      if (!walkable(sim.grid, p.x, p.z) || mates.some(m => dist(m, p) <= gap) || u.shut?.some(q => dist(q, p) < 0.5)) continue;
      const v = shade(sim, f, p, guns) - i * 0.02 - Math.abs(off) * 0.05 - (u.hide?.id === f.id ? dist(u, p) * 0.01 : 0);
      if (v > best) { pick = p; best = v; }
    }
    if (best > most - 0.3) break;
  }
  pick ??= nearestFree(sim.grid, f.x + Math.sin(a) * (f.radius + 0.9), f.z + Math.cos(a) * (f.radius + 0.9));
  u.hide = { id: f.id, a, x: pick.x, z: pick.z, v: best }; u.goal = null;
}

const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function updateCover(sim, u, f) {
  const guns = gunsFor(sim, f);
  // někdo je až u samého úkrytu: neobíhat kolem dokola, zůstat a bránit se
  if (u.hide?.id === f.id && guns.some(g => g.d < f.radius + 2)) return;
  if (u.hide?.id !== f.id) { u.shut = null; coverSpot(sim, u, f); u.coverT = sim.t; }
  else if (sim.t - (u.coverT ?? 0) > 0.4) { // střelec se pohnul nebo se ukázal další: kde na něj vidí, tam nezůstane
    u.coverT = sim.t; const was = u.hide, now = guns.length ? shade(sim, f, was, guns) : 0;
    if (guns.length ? now < weight(guns) - 0.3 : turned(coverAngle(sim, u, f), was.a) > 0.4) { coverSpot(sim, u, f); if (guns.length && shade(sim, f, u.hide, guns) < now + 0.35) u.hide = was; } // jinde to o moc lepší není
  }
  shutOut(sim, u, f);
}
// Na své místo se přes ostatní nedostane: najde si jiné kryté. Když žádné není, zůstane, kde stojí (jinak by balvan obíhal pořád dokola), a za chvíli to zkusí znovu.
function shutOut(sim, u, f) {
  const d = dist(u, u.hide), key = `${f.id} ${u.hide.x} ${u.hide.z}`, was = u.squash;
  if (was?.key !== key) { u.squash = { key, id: f.id, d, t: sim.t, n: was?.id === f.id ? was.n : 0 }; return; }
  if (d <= 0.2) { was.n = 0; if (u.shut && sim.t - was.t > 4) u.shut = null; return; }
  if (d < was.d - 0.3 || dist(u, f) > f.radius + 4.5) { was.d = Math.min(was.d, d); was.t = sim.t; return; }
  if (sim.t - was.t < 2) return;
  const a = coverAngle(sim, u, f), guns = gunsFor(sim, f); (u.shut ??= []).push({ x: u.hide.x, z: u.hide.z }); if (u.shut.length > 6) u.shut.shift();
  if (++was.n > 3 || (guns.length && guns.every(g => blockedBy(sim, g, u, g.arc)))) { u.hide = { id: f.id, a, x: u.x, z: u.z }; u.path = []; } else coverSpot(sim, u, f, true);
  u.goal = null;
}

// Kdo už je v krytu, pomalu obchází balvan, když se střelec přesune nebo se ukáže z jiné strany
const CREEP = 0.35; // jak rychle proti běžné chůzi
function keepCover(sim, u, dt) {
  const f = u.hide && sim.world.features.find(q => q.id === u.hide.id);
  if (!f) return;
  updateCover(sim, u, f);
  if (dist(u, u.hide) > 0.2) {
    if (!u.path.length) u.goal = null; // cesta skončila jinde – naplánovat znovu
    // kdo už za balvanem byl, přesouvá se kolem něj pomalu a v podřepu: střelce sleduje, ale neutíká před ním
    const sneaks = u.snug === f.id && dist(u, f) < f.radius + 4.5; if (!sneaks) u.snug = null;
    u.crouch = sneaks; goTo(sim, u, u.hide, true); move(sim, u, dt);
  } else { u.path = []; u.crouch = true; u.snug = f.id; }
}

// Široká formace u kraje mapy: čelo zastaví o kousek vedle, aby se tam vešla i křídla
function inside(sim, u, s) {
  const f = sim.formation; if (f?.order[0] !== u.id || sim.away === u.id || s.own || !followersOf(sim, u).length) return s.point;
  if (u.fits?.s === s) return u.fits.p;
  const h = dist(u, s.point) > 3 ? Math.atan2(s.point.x - u.x, s.point.z - u.z) : u.course ?? u.face, at = layout(f).map(p => ({ x: s.point.x + (Math.cos(h) * p.side - Math.sin(h) * p.back) * f.spacing, z: s.point.z - (Math.sin(h) * p.side + Math.cos(h) * p.back) * f.spacing }));
  const fit = k => { const l = at.map(p => p[k]), lo = Math.min(...l), hi = Math.max(...l), R = HALF - 1; return hi - lo > 2 * R ? 0 : Math.max(0, -R - lo) - Math.max(0, hi - R); }, x = fit('x'), z = fit('z');
  const w = sim.world, bank = q => w.river ? Math.sign(q.z - w.riverZ(q.x)) : 0, q = { x: s.point.x + x, z: s.point.z + z }, p = Math.hypot(x, z) < 0.5 || bank(q) !== bank(s.point) || !clearLine(sim.grid, s.point, q) ? s.point : q; u.fits = { s, p }; return p;
}
// Aby se bojovníci netlačili na jeden bod, má každý vlastní místo vedle
function placePoint(sim, u, f) {
  if (!f) return null;
  const z = f.type === 'bridge' || f.type === 'ford' ? sim.world.riverZ(f.x) : f.z;
  const i = ALLIES.indexOf(u.id), fort = f.type === 'fort' && sim.world.forts.find(q => q.id === f.id);
  if (fort) return fort.spots[(sim.formation?.order[0] === u.id ? 0 : Math.max(0, i)) % fort.spots.length];
  if (sim.size > 3) return nearestFree(sim.grid, f.x + ((i % 3) - 1) * 1.1, z + (Math.floor(i / 3) - 1) * 1.1);
  return nearestFree(sim.grid, f.x + ([0, -1, 1][i] ?? 0), z);
}

// ve větším týmu si každý v porostu najde vlastní místo
function bushSpot(sim, u, f) {
  if (sim.size <= 3) return { x: f.x, z: f.z };
  const i = ALLIES.indexOf(u.id), d = f.radius * 0.7 * Math.sqrt((i % 5) / 5);
  return { x: f.x + Math.cos(i * 2.4) * d, z: f.z + Math.sin(i * 2.4) * d };
}

// Volné místo v porostu vedle těch, kdo už tam jsou nebo tam míří
function nestSpot(sim, u, f) {
  const others = alive(sim, u.team).filter(o => o !== u).map(o => o.duck && o.bush === f.id && o.nestAt ? o.nestAt : o), free = q => walkable(sim.grid, q.x, q.z) && others.every(o => dist(o, q) > 0.92);
  if (u.nestAt?.id === f.id && free(u.nestAt)) return u.nestAt;
  for (const r of [Math.max(1, f.radius * 0.72), f.radius, f.radius + 0.9]) {
    const list = Array.from({ length: r > 1.6 ? 9 : 6 }, (_, i) => ({ id: f.id, x: f.x + Math.sin(i * 6.283 / (r > 1.6 ? 9 : 6)) * r, z: f.z + Math.cos(i * 6.283 / (r > 1.6 ? 9 : 6)) * r })).filter(free);
    if (list.length) return u.nestAt = list.sort((a, b) => dist(a, u) - dist(b, u))[0];
  }
  return u.nestAt = { id: f.id, ...nearestFree(sim.grid, f.x, f.z) };
}

// Zaleze do porostu a jen se tam přikrčí
function nestle(sim, u, f, dt) {
  const q = nestSpot(sim, u, f); u.hide = null; u.duck = true; u.bush = f.id;
  const within = dist(u, f) < f.radius; u.nestT = within ? u.nestT ?? sim.t : null; // komu ostatní stojí v cestě, ten se po chvíli přikrčí tam, kde v porostu je
  u.waiting = dist(u, q) < ((u.waiting || u.slip > sim.t) && within ? 0.7 : 0.3) || (within && sim.t - u.nestT > 2.5); u.crouch = u.waiting;
  if (u.waiting) { u.path = []; u.goal = null; } else { if (!u.path.length) u.goal = null; goTo(sim, u, q, true); move(sim, u, dt); }
}

function buildRoute(sim, u, s) {
  const w = sim.world, pts = [];
  const sx = s.side === 'right' ? 1 : -1; // levé křídlo = západ
  const c = s.feature && w.features.find(f => f.id === s.feature);
  if (c && (c.type === 'bridge' || c.type === 'ford')) {
    const zc = w.riverZ(c.x), from = u.z >= zc ? 1 : -1, off = [0, -0.6, 0.6][ALLIES.indexOf(u.id) % 3] ?? 0;
    pts.push({ x: c.x + off, z: zc + from * 3.6 }, { x: c.x + off, z: zc - from * 3.6 });
  } else if (c) pts.push(placePoint(sim, u, c));
  if (s.type === 'flank') {
    const x = sx * (16 - ALLIES.indexOf(u.id) % 4 * 1.4), zs = w.riverZ(x);
    if (!c) pts.push({ x, z: zs + 6 });
    pts.push({ x, z: zs - 7 });
  }
  return pts.map(p => nearestFree(sim.grid, p.x, p.z));
}

// --- Srážka formace s nepřítelem ---
// 1. nepřítel je blízko: formace drží tvar a čelo jde proti němu, 2. čelo udeří (open), 3. ostatní se přidají a smějí kousek ze svých míst,
// 4. nikdo už není poblíž: srážka končí, všichni se vrátí na místa a příště začíná zase čelo.
const NEAR = 6.5;
function updateClash(sim, dt) {
  const f = sim.formation, lead = f && sim.byId[f.order[0]], now = lead?.queue[lead.step];
  if (!lead || lead.hp <= 0 || now?.peace || sim.away === lead.id) { sim.clash = null; return; }
  const men = f.order.map(id => sim.byId[id]).filter(u => u.hp > 0 && (u === lead || u.queue[u.step]?.type === 'formation_follow'));
  const gap = e => Math.min(...men.map(m => dist(m, e))), foes = foesOf(sim, lead).filter(e => !e.hidden && gap(e) < NEAR && men.some(m => canSee(sim, m, e)));
  if (!foes.length) { if (sim.clash && (sim.clash.calm += dt) > 1.2) { if (sim.clash.post) lead.post = sim.clash.post; sim.clash = null; } return; }
  const c = sim.clash ??= { t: sim.t, open: false, foe: null, calm: 0, post: null };
  c.calm = 0;
  if (!foes.some(e => e.id === c.foe)) c.foe = foes.sort((a, b) => gap(a) - gap(b) || dist(a, lead) - dist(b, lead))[0].id;
  // jeden souboj skončil a další nepřítel teprve přichází: začíná se znovu od čela
  if (c.open && Math.min(...foes.map(gap)) > 2.8 && men.every(m => sim.t - Math.max(m.cutT ?? -9, isRanged(m) ? -9 : m.atk) > 1.5)) { sim.clash = { t: sim.t, open: false, foe: null, calm: 0, post: c.post }; return; }
  if (c.open) return;
  if (men.some(m => m.cutT >= c.t)) c.cut ??= sim.t;
  const ranged = WEAPONS[lead.weapon].ranged;
  const close = Math.min(...foes.map(e => dist(e, lead))) < WEAPONS[lead.weapon].range + 1; // čelo už je u nepřítele, úder přijde každou chvíli
  // první úder patří čelu; bez něj se začne jen tehdy, když se k nepříteli nedostane a formaci už někdo zraňuje
  c.open = (lead.atk >= c.t && !(ranged && men.some(m => !isRanged(m)) && !foes.some(e => dist(e, lead) < 2.8))) || lead.stun - sim.t > 0.8 || (c.cut !== undefined && sim.t - c.cut > (close ? 3 : 1.5)) || (ranged && foes.some(e => dist(e, lead) < 2.8 || (men.every(isRanged) && gap(e) < 3.5)));
}
// Nepřítel je na dohled, ale ještě se nebojuje: formace se na chvíli srovná a otočí čelem k němu, aby se s ním první střetlo čelo
const ALERT = 11;
function regroup(sim, u, s, dt) {
  const f = sim.formation, off = () => { u.rally = null; return false; };
  if (u.team !== 'ally' || !f || f.order[0] !== u.id || sim.away === u.id || !s || s.peace || !['engage', 'move_to', 'flank', 'follow_group'].includes(s.type) || sim.clash?.open || sim.muster || fortOf(sim, u) || squeezed(sim, u, f)) return off();
  const men = led(sim, u); if (men.length < 2 || men.every(isRanged)) return off();
  const gap = e => Math.min(...men.map(m => dist(m, e))), g = u.rally;
  if (!g && sim.t < (u.rallied ?? -9)) return false;
  const foe = foesOf(sim, u).filter(e => !e.hidden && !e.lurk && gap(e) < ALERT + (g ? 2.5 : 0) && men.some(m => canSee(sim, m, e))).sort((a, b) => gap(a) - gap(b))[0];
  const late = Math.max(0, ...men.slice(1).filter(o => !(o.stun > sim.t)).map(o => dist(o, slotPoint(sim, o, u.id))));
  const end = () => { if (g) { u.rallied = sim.t + (!foe ? 0.5 : late > 1.2 ? 1.5 : 3); u.path = []; u.goal = null; } return off(); };
  if (!foe) return end();
  const near = gap(foe), away = turned(Math.atan2(foe.x - u.x, foe.z - u.z), u.course ?? u.face);
  const ready = late < 0.8 && away < 0.5;
  if (!g) {
    // na stojícího nepřítele daleko od cesty se nečeká; srovnává se, když se blíží nebo když se jde na něj
    const v = foe.vel ?? { x: 0, z: 0 }, d = dist(foe, u) || 1, comes = (v.x * (u.x - foe.x) + v.z * (u.z - foe.z)) / d > 1;
    if (ready || near < 2.2 || !(comes || s.type === 'engage' || near < 6)) return false;
    const c = { x: men.reduce((a, m) => a + m.x, 0) / men.length, z: men.reduce((a, m) => a + m.z, 0) / men.length };
    u.rally = { t: sim.t, at: nearestFree(sim.grid, c.x, c.z) };
  } else if ((ready && sim.t - g.t > 0.3) || sim.t - g.t > (near > 4 && late > 1.2 ? 7 : 3.5) || dist(foe, u) < WEAPONS[u.weapon].range + 0.9 || men.some(m => (m.cutT ?? -9) > g.t && dist(m, foe) < 4)) return end();
  u.waiting = false; u.crouch = false; u.foe = null; u.status = `Srovnává formaci proti: ${foe.name}`;
  holdFormation(sim, u, u.rally, men, dt); strikeInReach(sim, u);
  return true;
}
// Stojící formace: čelo vyjde pár kroků nepříteli naproti a po boji se vrátí na své místo
function sally(sim, u, s, dt) {
  if (sim.formation?.order[0] !== u.id || sim.away === u.id || WEAPONS[u.weapon].ranged || u.hide || u.bush || (s && (s.type !== 'hold_position' || s.point || s.feature || s.until))) return false;
  const c = sim.clash, e = c && sim.byId[c.foe];
  if (e?.hp > 0) {
    const men = sim.formation.order.map(id => sim.byId[id]).filter(m => m.hp > 0), post = c.post ??= u.post ?? { x: u.x, z: u.z }, reach = s ? 2.5 : 4.5;
    u.post = null;
    if (dist(e, post) < reach + WEAPONS[u.weapon].range && men.some(m => dist(m, e) < 5)) { u.waiting = false; u.crouch = false; u.status = `Vede útok na: ${e.name}`; u.foe = e.id; attack(sim, u, e, dt); return true; }
    return false;
  }
  if (!c && u.post) {
    u.foe = null;
    if (dist(u, u.post) < 0.6) { u.post = null; u.path = []; u.goal = null; return false; }
    u.status = 'Vrací se na místo'; u.waiting = false; if (!u.path.length) u.goal = null; goTo(sim, u, u.post, true); move(sim, u, dt, 0.8);
    if (!u.path.length) u.post = null;
    return true;
  }
  return false;
}

// --- Místo na mapě je kruh ---
// Ťuknutí určí jeho střed. Čím víc lidí se do něj má vejít, tím je větší.
export const circle = n => 1.1 + 0.55 * Math.sqrt(Math.max(1, n));
// Došel? Stačí být v kruhu a blíž už se chvíli nedostat (stojí tam ostatní). Kdo je těsně za krajem a dlouho se nehne blíž, taky už se netlačí.
function landed(sim, u, s, p) {
  const men = followersOf(sim, u), d = dist(u, p), R = circle(1 + (men.length ? 0 : alive(sim, u.team).filter(o => o !== u && dist(o, p) < 3).length)); // čelo formace dojde až na místo, jeho lidé stojí za ním
  if (d > R + 1.5 || lengthOf(u, u.path) > R + 3) { s.near = null; return false; } // musí tam ještě okolo překážky
  if (!s.near || d < s.near.d - 0.12 || (men.length && (u.pace ?? 1) < 0.5)) s.near = { d, t: sim.t }; // čeká na opožděné, nezasekl se
  return sim.t - s.near.t > (d <= R ? 0.6 : 3);
}

// Ti vpředu stojí a na své místo za nimi se už nedostane (někdo tam je): zůstane vedle, dokud se zase nevyrazí
function beside(sim, u, lead, p) {
  const r = lead.rest, way = lead.course ?? lead.face; if (!r || dist(lead, r) > 0.7 || turned(way, r.a) > 0.5) lead.rest = { x: lead.x, z: lead.z, a: way, t: sim.t };
  const d = dist(u, p); if (sim.muster || sim.t - lead.rest.t < 1) { u.near = u.tire = null; return false; }
  // místo má za překážkou nebo obsazené a jen by kolem něj běhal: má na cestu k němu dost času, pak počká, kde je
  const tire = u.tire?.at === lead.rest.t && sim.t - u.tire.seen < 0.5 ? u.tire : u.tire = { at: lead.rest.t, t: sim.t, for: 4 + lengthOf(u, findPath(sim.grid, u, p)) / 1.5, d };
  tire.seen = sim.t; tire.d = Math.min(tire.d, d); if (sim.t - tire.t > tire.for && (d < tire.d + 1 || sim.t - tire.t > tire.for + 4)) return true;
  if (d > 3.5) { u.near = null; return false; }
  if (!u.near || dist(u.near, p) > 1.2 || d < u.near.d - 0.12 || d > u.near.d + 1.5) u.near = { x: p.x, z: p.z, d, t: sim.t };
  return sim.t - u.near.t > (d < 2 ? 1.2 : 3);
}

// --- Drž: bránění místa ---
// kde naposledy kdo viděl nejbližšího nepřítele
const lastSeen = (sim, p) => alive(sim, 'enemy').filter(e => !e.lurk && sim.seen[e.id]).map(e => sim.seen[e.id]).sort((a, b) => dist(a, p) - dist(b, p))[0] ?? null;
// Které místo se brání: kam ho poslal předchozí krok, jinak kde stál, když na rozkaz došlo (u formace její střed)
function heldPlace(sim, u, s, men) {
  const w = sim.world, prev = u.queue[u.step - 1], at = q => { const f = q.feature && w.features.find(x => x.id === q.feature); return q.core ?? q.point ?? (f && f.type !== 'fort' ? { x: f.x, z: f.type === 'bridge' || f.type === 'ford' ? w.riverZ(f.x) : f.z } : null); };
  let p = s.point || s.feature ? at(s) : null;
  if (!p && ['move_to', 'retreat_to'].includes(prev?.type) && !prev.cross && !prev.rejoin) { p = at(prev); if (p && dist(p, u) > 6) p = null; }
  if (!p && prev?.type === 'follow_group') { const g = followed(sim, prev.who), h = g?.lead.queue[g.lead.step]; if (h?.guard && h.at) p = h.at; } // šel za oddílem, který tu teď brání
  // „Drž“ dostalo víc lidí najednou a nikdo z nich předtím nikam nešel: brání společný kruh uprostřed mezi nimi
  if (!p && men.length < 2 && s.n) {
    const mates = alive(sim, 'ally').map(o => { const i = o.queue.findIndex((q, k) => k >= o.step && q.guard && q.n === s.n); return { o, q: o.queue[i], ok: i >= 0 && !formationIn(sim, o.squad)?.order.includes(o.id) && o.queue.slice(Math.max(0, o.step - 1), i).every(q => q.type === 'wait_until') }; }).filter(x => x.ok || x.o === u);
    const there = mates.find(x => x.q?.at && x.o !== u); if (there) return { ...there.q.at };
    if (mates.length > 1) p = { x: mates.reduce((a, m) => a + m.o.x, 0) / mates.length, z: mates.reduce((a, m) => a + m.o.z, 0) / mates.length };
  }
  if (!p) p = men.length > 1 ? { x: men.reduce((a, m) => a + m.x, 0) / men.length, z: men.reduce((a, m) => a + m.z, 0) / men.length } : u;
  return nearestFree(sim.grid, p.x, p.z);
}
function holdPlace(sim, u, s, dt) {
  const men = led(sim, u), label = s.label ?? (men.length > 1 ? 'Formace brání místo' : 'Brání místo');
  s.at ??= heldPlace(sim, u, s, men);
  u.waiting = true; u.status = label; u.foe = null;
  const face = () => { const e = lastSeen(sim, u); if (e && u.aimT !== sim.t && sim.t - u.atk > 0.4 && dist(e, u) > 0.3) u.face = Math.atan2(e.x - u.x, e.z - u.z); };
  if (u.hide) { keepCover(sim, u, dt); if (!u.path.length) face(); strikeInReach(sim, u); return; } // brání se z krytu
  if (men.length > 1) { holdFormation(sim, u, s, men, dt); strikeInReach(sim, u); return; }
  u.crouch = u.inBush;
  // bránící se v kruhu volně pohybuje: jde naproti tomu, na koho z něj dosáhne, a kdo z něj vypadl, vrátí se
  const R = circle(alive(sim, 'ally').filter(o => { const q = o.queue[o.step]; return q?.guard && q.at && dist(q.at, s.at) < 1; }).length), d = dist(u, s.at), reach = WEAPONS[u.weapon].range;
  const foe = !isRanged(u) && d < R + 1 && foesOf(sim, u).filter(f => dist(f, s.at) < R + reach * 0.85 && canSee(sim, u, f)).sort((a, b) => dist(a, u) - dist(b, u))[0];
  let to = null;
  if (foe && dist(foe, u) > reach * 0.85) {
    const k = dist(foe, u), q = { x: foe.x + (u.x - foe.x) / k * reach * 0.8, z: foe.z + (u.z - foe.z) / k * reach * 0.8 }, out = dist(q, s.at);
    to = out > R ? { x: s.at.x + (q.x - s.at.x) / out * R, z: s.at.z + (q.z - s.at.z) / out * R } : q;
  } else if (d > R && !(s.calm && dist(u, s.calm) < 1.5)) s.home = true;
  if (s.home) {
    if (!s.best || d < s.best.d - 0.3) s.best = { d, t: sim.t };
    const stuck = sim.t - s.best.t > 4 && d < Math.min(s.best.d + 0.5, R + 4); // dovnitř se přes ostatní nedostane: brání těsně vedle kruhu, místo aby ho obíhal
    if (stuck) s.calm = { x: u.x, z: u.z };
    if (stuck || d < R * 0.6 || landed(sim, u, s, s.at)) { s.home = false; s.near = s.best = null; } else to ??= s.at;
  }
  if (to) { if (!u.path.length) u.goal = null; walkTo(sim, u, to, true); move(sim, u, dt); } else { u.path = []; u.goal = null; }
  face(); strikeInReach(sim, u, foe || undefined);
}
// Formace brání jako celek: bráněné místo má uvnitř svého oválu, drží se do AREA metrů od něj a čelem se natáčí k nejbližšímu nepříteli
const AREA = 3;
function holdFormation(sim, u, s, men, dt) {
  const f = sim.formation, gap = f.spacing, spots = layout(f), mean = k => spots.reduce((a, p) => a + p[k], 0) / spots.length * gap, most = k => Math.max(...spots.map(p => p[k])) * gap;
  const foe = lastSeen(sim, s.at), off = foe ? dist(foe, s.at) : 0;
  if (foe && off > 1.5) { const h = Math.atan2(foe.x - s.at.x, foe.z - s.at.z); if (s.face === undefined || turned(h, s.face) > (off < 8 ? 0.2 : 0.4)) s.face = h; }
  s.face ??= u.course ?? u.face;
  u.rigid = sim.t;
  const c = u.course ?? u.face, F = { x: Math.sin(c), z: Math.cos(c) }, S = { x: Math.cos(c), z: -Math.sin(c) }, back = mean('back');
  // brání-li totéž místo víc formací, rozestoupí se kolem něj, ale každá ho pořád má v oválu
  const same = sim.squads.map((_, k) => k).filter(k => { const g = formationIn(sim, k), q = g && sim.byId[g.order[0]].queue[sim.byId[g.order[0]].step]; return k === sim.cur || (q?.guard && q.at && dist(q.at, s.at) < 1.5); }), i = same.length > 1 ? same.indexOf(sim.cur) : -1;
  const wide = (most('side') - Math.min(...spots.map(p => p.side)) * gap) / 2 + 0.7, shift = i < 0 ? 0 : [wide, -wide, 0, 0][i % 4], along = i < 2 ? 0 : (i % 2 ? -1 : 1) * (most('back') / 2 + 0.7);
  const put = ext => ({ x: s.at.x + F.x * (back + along + ext) - S.x * (mean('side') - shift), z: s.at.z + F.z * (back + along + ext) - S.z * (mean('side') - shift) });
  // proti nepříteli na dosah smí čelo vykročit, dokud bráněné místo neopustí ovál
  let to = put(0); const e = !isRanged(u) && foesOf(sim, u).filter(q => !q.hidden && canSee(sim, u, q)).sort((a, b) => dist(a, to) - dist(b, to))[0], reach = WEAPONS[u.weapon].range;
  if (e && dist(e, to) < reach + 3) to = put(Math.max(0, Math.min(AREA, most('back') - back + 1, dist(e, to) - reach * 0.8)));
  // za vodou nebo za skálou čelo stát nemůže: postaví se přímo na bráněné místo, ostatní za něj
  if (!s.spot || dist(s.spot.to, to) > 0.5) { let q = nearestFree(sim.grid, to.x, to.z); if (dist(q, to) > 1.5 || lengthOf(s.at, findPath(sim.grid, s.at, q)) > dist(s.at, q) * 1.5 + 2) q = nearestFree(sim.grid, s.at.x, s.at.z); s.spot = { to, x: q.x, z: q.z }; }
  const p = { x: s.spot.x, z: s.spot.z }, d = dist(u, p);
  // blíž se už nedostane (tlačí se tam ostatní): zůstane stát, dokud se bráněné místo neposune
  if (!s.near || dist(s.near, p) > 0.8 || d < s.near.d - 0.12 || d > s.near.d + 1.5) s.near = { x: p.x, z: p.z, d, t: sim.t };
  const full = sim.t - s.near.t > 2.5 && d < 4;
  u.crouch = false; if (d > (e && dist(e, u) < reach + 3 ? 0.25 : 0.6)) s.home = true; else if (d <= 0.25) s.home = false; // kvůli každému kroku se celá formace nehýbe
  if (s.home && !full) { if (d < 3 && clearLine(sim.grid, u, p)) { u.goal = p; u.path = [p]; } else { if (!u.path.length) u.goal = null; goTo(sim, u, p, true); } move(sim, u, dt, d < 1 ? 0.8 : 1); } else { u.path = []; u.goal = null; }
  if (sim.t - u.atk > 0.4 || d > 0.6) u.face = s.face;
}

// Kdo stojí, kryje se nebo číhá a nepřítel ho bodá (nebo mu vběhne do léčky), ten se mu postaví a pak se vrátí na své místo
function defend(sim, u, s, dt) {
  if (u.team !== 'ally' || s?.peace || WEAPONS[u.weapon].ranged || (s && !['hold_position', 'take_cover', 'hide_in_bush', 'ambush_in_bush', 'wait_until'].includes(s.type))) { u.guard = null; return false; }
  const reach = WEAPONS[u.weapon].range, near = foesOf(sim, u).filter(f => dist(u, f) < 5 && canSee(sim, u, f)).sort((a, b) => dist(a, u) - dist(b, u))[0];
  if (!u.guard) {
    if (!near || u.path.length || !(sim.t - (u.cutT ?? -9) < 1.5 || (s?.type === 'ambush_in_bush' && dist(u, near) < reach + 1.5))) return false;
    u.guard = { x: u.x, z: u.z };
  }
  if (near && dist(u, u.guard) < 4) { u.waiting = false; u.crouch = false; u.status = `Brání se: ${near.name}`; u.foe = near.id; attack(sim, u, near, dt); return true; }
  if (dist(u, u.guard) > 0.6 && !(u.guard.back > 5)) { u.guard.back = (u.guard.back ?? 0) + dt; u.waiting = false; u.status = 'Vrací se na místo'; if (!u.path.length) u.goal = null; goTo(sim, u, u.guard, true); move(sim, u, dt); return true; }
  u.guard = null; u.foe = null; u.path = []; u.goal = null;
  return false;
}

// Reakce na událost: jednou vloží krok před současný, potom se pokračuje v plánu
function react(sim, u) {
  const now = u.queue[u.step];
  if (!u.reactions?.length || now?.peace || now?.reaction) return;
  const r = u.reactions.find(q => !q.done && q.when && eventMet(sim, u, { until: q.when, target: q.do?.target }));
  if (!r) return;
  r.done = true;
  const step = { ...r.do, reaction: true };
  if (!step.until && ['shield_wall', 'hold_position', 'take_cover', 'hide_in_bush', 'ambush_in_bush'].includes(step.type)) step.until = { event: 'after_seconds', value: 4 };
  u.queue.splice(u.step, 0, step);
  Object.assign(u, { stepT: 0, path: [], goal: null, lockId: null, route: null, foe: null, waiting: false });
}

// Nepřítel v cestě: nejdřív boj, potom pokračuje v rozkazu (krok se neztrácí)
function intercept(sim, u, s, dt) {
  if (u.team === 'ally' && isRanged(u) && (s.type === 'engage' || solo(sim, u))) { u.foe = null; return false; } // střelec se při útoku drží dál (standOff) a sám na cestě se nezastavuje (walkTo)
  if (s.peace || !['move_to', 'flank', 'engage', 'follow_group'].includes(s.type)) return false;
  const ahead = u.queue.slice(u.step + 1), join = ahead.findIndex(q => q.type === 'form_up');
  const attacking = s.type !== 'engage' && (join < 0 ? ahead : ahead.slice(0, join)).some(q => q.type === 'engage' || q.type === 'aim_and_fire');
  // střelec v čele smíšené formace vede ostatní na tělo stejně jako šermíř
  const heads = isRanged(u) && u.team === 'ally' && led(sim, u).some(m => !isRanged(m)), ranged = WEAPONS[u.weapon].ranged && !heads;
  // střelec na pochodu nestojí: jde dál a střílí za chůze (snipe), zastaví ho jen nepřítel přímo u těla
  if (ranged && u.team === 'ally' && !foesOf(sim, u).some(f => dist(u, f) < 2.5 && canSee(sim, u, f))) { if (u.foe) { u.foe = null; u.goal = null; u.path = []; } return false; }
  const radius = attacking ? (ranged ? 12 : 6) : (ranged ? 6 : 3.8);
  // čelo klínu jde i po nepříteli, který míří na někoho z jeho formace
  const mates = sim.formation?.order[0] === u.id && sim.away !== u.id ? followersOf(sim, u) : [];
  const near = foesOf(sim, u).filter(f => (dist(u, f) <= radius + (f.id === u.foe ? 1.5 : 0) || mates.some(m => dist(m, f) <= 4.2)) && canSee(sim, u, f))
    .sort((a, b) => dist(a, u) - dist(b, u));
  // cestou se jen odrazí, kdo překáží: kdo utíká, toho nikdo nehoní přes půl mapy a příkaz platí dál
  const walking = u.team === 'ally' && !attacking && s.type !== 'engage', tail = s.type === 'follow_group' ? followed(sim, s.who) : null;
  // I kdo jde do útoku, si kvůli někomu poblíž prodlouží trasu nejvýš o DETOUR metrů; kdo mu stojí v cestě nebo je na dosah, s tím bojuje vždycky
  const march = u.team === 'ally' && attacking, close = f => dist(u, f) <= Math.max(2, WEAPONS[u.weapon].range + 0.3);
  if (march && u.foe && u.foeAt?.by === s) { const a = u.foeAt, f = sim.byId[u.foe]; if (f && !close(f)) a.run += dist(u, a.last); a.last = { x: u.x, z: u.z }; }
  const longer = f => { const a = u.foeAt, to = (u.foe ? a?.to : u.goal) ?? s.point; if (u.foe === f.id && a) return to ? a.run + dist(u, to) - dist(a, to) : a.run; return dist(u, f) + (to ? dist(f, to) - dist(u, to) : 0); };
  const strays = f => march && !close(f) && ((u.skip?.id === f.id && sim.t < u.skip.t) || longer(f) > DETOUR || (u.foe !== f.id && lengthOf(u, findPath(sim.grid, u, f)) > dist(u, f) + DETOUR));
  const tooFar = f => strays(f) || walking && ((u.skip?.id === f.id && sim.t < u.skip.t && dist(u, f) > 2) || (tail && dist(u, tail.lead) > tail.depth + s.gap + 4.5) || (u.foe === f.id && u.foeAt && dist(u, u.foeAt) > 4.5));
  const pick = near.find(f => f.id === u.foe) ?? near.find(f => !tooFar(f)), foe = pick && !tooFar(pick) ? pick : null;
  if (pick && !foe) u.skip = { id: pick.id, t: sim.t + 5 };
  if (foe && foe.id !== u.foe) u.foeAt = { x: u.x, z: u.z, by: s, run: 0, last: { x: u.x, z: u.z }, to: (u.foe ? u.foeAt?.to : u.goal) ?? s.point ?? null };
  // střelec na cestě střílí odtud, kam vidí, ale nehledá si lepší místo
  if (foe && walking && ranged && (dist(u, foe) > WEAPONS[u.weapon].range * 0.85 || (dist(u, foe) > 2 && (blockedBy(sim, u, foe, WEAPONS[u.weapon].arc) || (!WEAPONS[u.weapon].arc && terrainBlocked(sim, u, foe)))))) { u.foe = null; return false; }
  if (!foe) {
    if (u.foe) { u.foe = null; u.goal = null; u.path = []; }
    return false;
  }
  u.foe = foe.id; u.waiting = false; u.crouch = false;
  u.status = `Bojuje cestou: ${foe.name}`;
  if (heads) closeIn(sim, u, foe, dt); else attack(sim, u, foe, dt);
  return true;
}

// Boj zavedl bojovníka (nebo kohokoli z jeho formace) až na místo, kam měl dojít: rozkaz „jdi tam“ je tím splněný.
// Neplatí, když se tam má krýt, číhat, čekat nebo držet pozici – pak se tam po boji vrátí.
const staysAt = u => ['hold_position', 'take_cover', 'hide_in_bush', 'ambush_in_bush', 'wait_until', 'shield_wall'].includes(u.queue[u.step + 1]?.type);
function passed(sim, u, s) {
  if (s.type !== 'move_to' || s.peace || s.rejoin || (s.until && s.until.event !== 'arrived')) return false;
  const f = s.feature && sim.world.features.find(q => q.id === s.feature), men = sim.formation?.order[0] === u.id && sim.away !== u.id ? [u, ...followersOf(sim, u)] : [u];
  if (s.cross && f) { const side = o => Math.sign(o.z - sim.world.riverZ(o.x)); s.from ??= side(u); return side(u) !== s.from && Math.abs(u.z - sim.world.riverZ(u.x)) > 2.5; }
  const p = s.point ?? placePoint(sim, u, f);
  return !!p && men.some(o => dist(o, p) < 2.2);
}

// Tyhle pokyny samy nikdy neskončí: „Útok“ na nejbližšího, „Drž“ a „Jít za…“. Na další v řadě dojde, až hráč tenhle přeskočí nebo zruší, nebo až se splní „Čekat…“ hned za ním.
// (auto = za formací jde jen proto, že byl označený s ní: dojde tam a pokračuje)
export const endless = s => !s.reaction && ((s.type === 'engage' && (!s.target || s.target === 'nearest') && !s.until) || (s.type === 'hold_position' && !!s.guard && !s.until) || (s.type === 'follow_group' && !s.auto));
// Krok se nikdy nepřeskočí, dokud není splněna jeho podmínka.
const LASTING = ['hold_position', 'ambush_in_bush', 'engage', 'follow_group'];
export const WAITS = { any_fires: 'Čeká na výstřel', enemy_fires: 'Čeká na výstřel nepřítele', ally_fires: 'Čeká na výstřel spolubojovníka', enemy_near: 'Čeká, až bude nepřítel blízko', enemy_fires_or_near: 'Čeká na výstřel nebo nepřítele blízko' };
function runStep(sim, u, dt) {
  u.now = sim.t; if (u.queue[u.step]) u.stepT += dt; // čas kroku běží, i když se zrovna brání nebo je zaskočený
  if (u.stun > sim.t) { u.status = 'Zaskočen!'; u.waiting = false; return; }
  if (u.aside) {
    if (sim.t < u.aside.t && dist(u, u.aside) > 0.2) { u.status = 'Uhýbá formaci'; u.waiting = false; u.goal = null; u.path = [{ x: u.aside.x, z: u.aside.z }]; move(sim, u, dt); strikeInReach(sim, u); return; }
    u.aside = null; u.path = []; u.goal = null;
  }
  react(sim, u);
  const s = u.queue[u.step];
  if (s?.type === 'wait_until' && u.stepT > dt && eventMet(sim, u, s)) { u.crouch = false; u.heard = sim.t; if (s.crew) sim.signals['c' + s.crew] ||= s.until.event !== 'after_seconds'; nextStep(u); return; }
  if (!s?.guard && (sally(sim, u, s, dt) || defend(sim, u, s, dt))) return;
  if (!s) { // prázdná / dokončená fronta: drž pozici, nenabíhej na nepřítele
    u.status = u.queue.length ? 'Drží pozici' : 'Čeká na rozkaz'; u.waiting = true; keepCover(sim, u, dt); strikeInReach(sim, u); return;
  }
  if (cutShort(sim, u, s)) return;
  if (s.back && LASTING.includes(s.type)) { // zůstává na místě, dokud formace nevyrazí dál; pak se k ní vrátí
    const lead = sim.byId[s.back];
    if (lead.hp <= 0 || (!idle(lead) && lead.queue[lead.step].key !== s.exc && lead.queue[lead.step].type !== 'form_up' && (sim.signals[s.exc] ?? true))) { u.crouch = false; nextStep(u); return; }
  }
  const label = s.label;
  const done = () => {
    if (s.rejoin && sim.away === u.id) { sim.away = null; u.trail = []; u.heading = u.face; }
    nextStep(u);
  };
  if (regroup(sim, u, s, dt)) return;
  if (intercept(sim, u, s, dt)) { if (passed(sim, u, s)) s.been = true; return; }
  if (s.been && !staysAt(u)) { sim.log.push({ t: sim.t, text: `${u.name} už na místě v boji byl, rozkaz je splněný` }); done(); return; }
  if (!s.lined) { s.lined = true; if (!sim.formUp && [...TRAVEL, 'engage'].includes(s.type) && !s.own && !s.rejoin && sim.formation?.order[0] === u.id && sim.away !== u.id && followersOf(sim, u).some(o => dist(o, slotPoint(sim, o, u.id)) > 1.3)) sim.formUp = sim.t + 7 + sim.formation.order.length / 3; }
  const free = s.type === 'hold_position' && !s.point && !s.feature && !u.hide;
  // i na cestu ke krytu nebo do keře se formace nejdřív srovná, jen když je to hned vedle, tak ne
  const shelter = sim.formUp && ['take_cover', 'hide_in_bush'].includes(s.type) && findFeature(sim, u, s, s.type === 'take_cover' ? 'boulder' : 'bush');
  if ((['move_to', 'retreat_to', 'flank', 'engage'].includes(s.type) || free || (shelter && dist(u, shelter) > 5)) && formingUp(sim, u)) {
    u.status = 'Jde naproti – řadí formaci'; u.waiting = false; u.stepT = 0;
    goTo(sim, u, sim.muster, true); move(sim, u, dt); strikeInReach(sim, u); return;
  }
  if (['move_to', 'retreat_to', 'flank', 'engage', 'hide_in_bush'].includes(s.type)) { u.hide = null; if (s.type !== 'hide_in_bush') u.bush = null; }
  if (s.type === 'hold_position' && s.guard) { holdPlace(sim, u, s, dt); return; }
  switch (s.type) {
    case 'move_to': case 'retreat_to': case 'hold_position': case 'take_cover': case 'hide_in_bush': case 'flank': case 'shield_wall': {
      let p = null;
      if (s.type === 'take_cover') { const f = findFeature(sim, u, s, 'boulder'); if (f?.type === 'fort') p = placePoint(sim, u, f); else if (f) { updateCover(sim, u, f); p = u.hide; if (u.snug === f.id && !followersOf(sim, u).length) { keepCover(sim, u, dt); u.crouch = true; strikeInReach(sim, u); if (!u.path.length) done(); return; } } }
      else if (s.type === 'hide_in_bush') { const f = findFeature(sim, u, s, 'bush'); if (f) p = bushSpot(sim, u, f); }
      else if (s.type === 'flank' || (s.cross && s.feature)) {
        u.route ??= { i: 0, pts: buildRoute(sim, u, s) };
        const through = u.route.i < u.route.pts.length - 1; // průchozí bod stačí minout těsně
        if (u.goal && ((through && dist(u, u.goal) < 1.1) || (!u.path.length && dist(u, u.goal) < 1.6))) {
          if (u.route.i >= u.route.pts.length - 1) { done(); return; }
          u.route.i++; u.goal = null;
        }
        p = u.route.pts[u.route.i];
      } else if (s.feature) p = placePoint(sim, u, sim.world.features.find(f => f.id === s.feature));
      else if (s.point) p = s.type === 'hold_position' ? s.point : inside(sim, u, s);
      else if (s.rejoin) p = u.anchor;
      u.status = s.peace ? 'Přesun bez boje' : label ?? { move_to: 'Přesun', retreat_to: 'Ústup', hold_position: 'Drží pozici', take_cover: 'Do krytu', hide_in_bush: 'Do keře', flank: 'Obchvat ' + (s.side === 'right' ? 'zprava' : 'zleva'), shield_wall: 'Štítová hradba' }[s.type];
      if (p) { walkTo(sim, u, p, true); move(sim, u, dt); }
      let arrived = !u.path.length;
      if (arrived && s.type === 'move_to' && p && dist(u, p) > 1.8 && (u.again ?? 0) < 5) { u.again = (u.again ?? 0) + 1; u.goal = null; arrived = false; } // jen se zasekl, zkusí to znovu
      if (!arrived && p && (['move_to', 'retreat_to', 'hold_position'].includes(s.type) || (s.type === 'hide_in_bush' && u.inBush)) && !s.cross && !(s.feature && fortOf(sim, p)) && landed(sim, u, s, p)) { arrived = true; u.path = []; } // v kruhu kolem bodu je na místě, i když na střed nedosáhne
      if (s.type === 'take_cover' && arrived) u.crouch = true;
      if (!s.peace && (arrived || !WEAPONS[u.weapon].ranged)) strikeInReach(sim, u);
      if (s.type === 'hold_position' && !p) keepCover(sim, u, dt);
      if (s.type === 'shield_wall' && arrived) { const g = pickTarget(sim, u, 'shooter'); if (g) u.face = Math.atan2(g.x - u.x, g.z - u.z); }
      if (s.type === 'flank' || (s.cross && s.feature)) return;
      if (s.type === 'take_cover' || s.type === 'hide_in_bush') {
        if (s.type === 'hide_in_bush') u.bush = findFeature(sim, u, s, 'bush')?.id;
        const mates = followersOf(sim, u);
        if (arrived && mates.length) {
          const hidden = o => s.type === 'take_cover' ? o.hide && o.waiting : o.inBush;
          if (sim.t - (s.here ??= sim.t) < 10 && !mates.every(hidden)) { u.waiting = true; return; }
          if (u.queue[u.step + 1]) sim.formUp = sim.t + 6;
        }
      }
      if (s.until && s.until.event !== 'arrived') { if (eventMet(sim, u, s)) done(); }
      else if (arrived && !['hold_position', 'shield_wall'].includes(s.type)) done();
      else u.waiting = arrived;
      return;
    }
    case 'ambush_in_bush': {
      u.status = label ?? 'Léčka v keři';
      u.waiting = true; u.path = []; u.crouch = true;
      strikeInReach(sim, u);
      if (u.team === 'ally') { // střelci o léčce vědí: ležet a nechat se ostřelovat nemá smysl
        const shot = [u, ...followersOf(sim, u)].find(o => o.pelt >= 2 && sim.t - o.peltT < 3);
        if (shot && foesOf(sim, u).some(f => !f.hidden && canSee(sim, shot, f))) { shot.pelt = 0; u.crouch = false; u.bush = null; sim.log.push({ t: sim.t, text: `Léčka je prozrazená, ${u.name} vyráží` }); u.queue.splice(u.step, 1, { type: 'engage', target: 'nearest' }); u.stepT = 0; return; }
      }
      if (s.until && eventMet(sim, u, s)) { u.crouch = false; done(); }
      return;
    }
    case 'wait_until': {
      u.status = label ?? (s.until.event === 'after_seconds' ? `Čeká ještě ${Math.max(0, (s.until.value ?? 3) - u.stepT).toFixed(1).replace('.', ',')} s` : WAITS[s.until.event]) ?? { all_allies_in_position: 'Čeká na ostatní' }[s.until.event] ?? 'Čeká';
      u.waiting = true;
      keepCover(sim, u, dt);
      strikeInReach(sim, u);
      if (eventMet(sim, u, s)) { u.crouch = false; u.heard = sim.t; done(); }
      return;
    }
    case 'detach_from_formation': done(); return;
    case 'fire_at': { // výstřel do porostu
      s.feature ??= sim.world.features.filter(q => q.type === 'bush').sort((a, b) => dist(a, u) - dist(b, u))[0]?.id; // „do nejbližšího keře“
      const f = sim.world.features.find(q => q.id === s.feature), w = WEAPONS[u.weapon];
      if (!f || !w.ranged || u.fired === s.feature || s.off) { u.fired = null; done(); return; }
      const spot = { id: null, name: f.name, x: f.x, z: f.z }, d = dist(u, f);
      u.status = label ?? `Střílí do: ${f.name}`; u.crouch = false; u.waiting = false;
      if (d > w.range * SHOT || (d > 5 && (blockedBy(sim, u, spot, w.arc) || (!w.arc && terrainBlocked(sim, u, spot))))) { if (!u.path.length) u.goal = null; walkTo(sim, u, spot); move(sim, u, dt); return; }
      u.path = []; u.goal = null; u.face = Math.atan2(f.x - u.x, f.z - u.z); u.aimT = sim.t;
      if (u.cooldown <= 0) { u.aim += dt; if (u.aim >= 0.7) fire(sim, u, spot, f.id); }
      return;
    }
    case 'signal': { // znamení, že formace došla sem; „wait“ = počká, až se odeslaní vrátí
      sim.signals[s.key] = true;
      const out = (s.wait ?? []).map(id => sim.byId[id]).filter(o => o.hp > 0 && o.queue.slice(o.step).some(q => q.exc === s.key) && !LASTING.includes(o.queue[o.step]?.type));
      if (out.length && u.queue[u.step + 1] && u.stepT < 30) { u.status = `Čeká na: ${out.map(o => o.name).join(', ')}`; u.waiting = true; u.path = []; u.goal = null; keepCover(sim, u, dt); strikeInReach(sim, u); return; }
      done(); return;
    }
    case 'leave': done(); return;
    case 'away': if (stepOut(sim, u)) return; sim.away = u.id; sim.formUp = 0; sim.muster = null; u.anchor = { x: u.x, z: u.z }; done(); return; // vedoucí odchází sám, formace čeká
    case 'break_up': {
      sim.signals[s.key] = true;
      if (s.all) { sim.formation = null; sim.muster = null; sim.formUp = 0; }
      else if (sim.formation) sim.formation = without(sim.formation, [u.id], rng(sim.world.seed + sim.tick));
      if (s.squad !== undefined) u.squad = s.squad;
      done(); return;
    }
    case 'form_up': {
      u.status = 'Čeká na seřazení'; u.waiting = true; u.path = []; u.goal = null;
      keepCover(sim, u, dt); strikeInReach(sim, u);
      formTogether(sim, u, s); return;
    }
    case 'follow_group': {
      const g = followed(sim, s.who);
      if (!g || g.lead === u) { done(); return; }
      const nx = u.queue[u.step + 1], more = nx && !cutBy(u, s) && !endless(s); // jde za nimi, dokud ho hráč nepřeskočí nebo se nesplní „Čekat…“; jen za vlastní formací stačí dojít
      u.crouch = false; g.lead.followed = sim.t;
      u.status = label ?? `Jde za: ${s.who.unit ? g.lead.name : 'oddíl ' + SQUADS[s.who.squad]} (${s.gap} m)`;
      // když ti vpředu bojují poblíž, přidá se
      const fray = s.who.unit ? null : sim.squads[s.who.squad]?.clash, foe = sim.byId[g.lead.foe ?? g.lead.lockId ?? (fray?.open ? fray.foe : null)];
      if (!s.peace && !isRanged(u) && foe?.hp > 0 && dist(foe, g.lead) < 5 && dist(foe, u) < 8 && canSee(sim, u, foe)) { u.waiting = false; attack(sim, u, foe, dt); return; }
      const need = g.depth + s.gap, h = g.lead.course ?? g.lead.face, side = s.side ?? 0;
      // stopa je ještě krátká (oddíl teprve vyráží): počká, až ho předejdou, nebo dojde rovnou k nim; dozadu necouvá
      let walked = 0; { let a = g.lead; for (let i = (g.lead.trail?.length ?? 0) - 1; i >= 0 && walked < need; i--) { walked += dist(a, g.lead.trail[i]); a = g.lead.trail[i]; } }
      const off = dist(u, g.lead), back = walked >= need ? trailPoint(g.lead, need) : off > need ? { x: g.lead.x + (u.x - g.lead.x) * need / off, z: g.lead.z + (u.z - g.lead.z) * need / off } : u;
      const p = back === u ? u : nearestFree(sim.grid, back.x + Math.cos(h) * side, back.z - Math.sin(h) * side), d = dist(u, p);
      u.waiting = d < 0.8;
      // oddíl vpředu stojí a po něm někdo střílí: schová se za nejbližší balvan, dokud zase nevyrazí
      const nest = denOf(sim, g.lead); // ti vpředu se schovali: schová se tam taky
      if (nest?.type === 'boulder') { u.bush = null; u.duck = true; updateCover(sim, u, nest); u.status = `V krytu, jde za: ${g.lead.name}`; u.waiting = !!u.hide && dist(u, u.hide) < 0.5; keepCover(sim, u, dt); strikeInReach(sim, u); if (u.waiting && more && idle(g.lead) && u.stepT > 1) done(); return; }
      if (nest) {
        u.status = `V keři, jde za: ${g.lead.name}`; nestle(sim, u, nest, dt);
        strikeInReach(sim, u); if (u.waiting && more && idle(g.lead) && u.stepT > 1) done(); return;
      }
      if (u.duck) { u.duck = false; u.hide = null; u.bush = null; u.nestAt = null; u.nestT = null; }
      const halt = !g.lead.path.length && (u.hide || (d < 2 && sim.t - (u.peltT ?? -9) < 3)), stone = halt && (u.hide ? sim.world.features.find(f => f.id === u.hide.id) : sim.world.features.filter(f => f.type === 'boulder' && dist(f, u) < 6).sort((a, b) => dist(a, u) - dist(b, u))[0]);
      if (stone) { updateCover(sim, u, stone); u.status = `V krytu, jde za: ${g.lead.name}`; keepCover(sim, u, dt); strikeInReach(sim, u); return; }
      u.hide = null;
      if (d > 0.6 && !beside(sim, u, g.lead, p)) { walkTo(sim, u, p); move(sim, u, dt, d > 2.5 ? 1.2 : 0.95); }
      else { u.path = []; u.goal = null; u.face = g.lead.face; if (more && idle(g.lead) && u.stepT > 1) { done(); return; } }
      strikeInReach(sim, u);
      return;
    }
    case 'formation_follow': {
      const lead = sim.byId[s.leader];
      u.crouch = false;
      if (!lead) { done(); return; }
      if (lead.hp <= 0) { mend(sim); if (sim.byId[s.leader].hp > 0 || u.queue[u.step] !== s) return; }
      if (lead.hp <= 0) { // zbyl sám, nebo formace mezitím zanikla
        const order = (sim.formation?.order ?? []).filter(id => sim.byId[id].hp > 0);
        const heir = order[0] ?? u.id;
        if (heir === u.id) {
          const task = lead.queue.slice(lead.step).filter(q => q.type !== 'formation_follow').map(q => ({ ...q }));
          u.queue = task.length ? task : [{ type: s.attacking ? 'engage' : 'hold_position', target: 'nearest' }];
          u.step = 0; u.goal = null; u.path = []; u.lockId = null;
          u.heading = u.face; u.trail = [];
          sim.formation = order.length > 1 ? { ...sim.formation, order } : null;
        } else s.leader = heir;
        return;
      }
      const alone = lead.queue.slice(lead.step);
      if (sim.away === s.leader && (!alone.some(q => q.own || q.rejoin) || alone.some(q => q.type === 'away'))) sim.away = null; // vlastní úkol mezitím zmizel, nebo na něj teprve dojde
      if (sim.away === s.leader && !s.tail) { // vedoucí plní vlastní rozkaz, formace čeká
        u.status = `Čeká na: ${lead.name}`; u.waiting = true; u.path = []; u.goal = null;
        keepCover(sim, u, dt); strikeInReach(sim, u); return;
      }
      // další společný krok (nová formace, rozpuštění, oddělení) nastane, až k němu dojde vedoucí
      const nx = u.queue[u.step + 1];
      if (nx && nx.key === undefined && (idle(lead) || lead.queue[lead.step].key !== undefined)) { nextStep(u); return; }
      if (nx?.key !== undefined && (sim.signals[nx.key] || (lead.queue[lead.step]?.type === 'form_up' && !lead.queue.slice(lead.step).some(q => q.key === nx.key)) || (idle(lead) && !(nx.f?.order.includes(lead.id) && lead.queue.slice(lead.step).some(q => q.key === nx.key))))) { nextStep(u); return; }
      const n = rankOf(sim, u, s.leader);
      u.status = s.tail ? `Jde za formací (${s.tail} m)` : label ?? `${sim.formation ? numbers(sim.formation).indexOf(u.id) + 1 : n + 2}. ve formaci za: ${lead.name}${s.peace ? ' (bez boje)' : ''}`;
      const leadStep = lead.queue[lead.step], w = WEAPONS[u.weapon], arm = w.ranged ? 0 : w.range;
      if (leadStep?.type === 'engage') s.attacking = true;
      const calm = s.peace || leadStep?.peace, c = s.tail ? { open: true } : sim.clash, spot = s.tail || sim.muster ? u : slotPoint(sim, u, s.leader);
      const inReach = !calm && arm ? foesOf(sim, u).filter(f => dist(u, f) <= arm && canSee(sim, u, f) && level(sim, u, f)) : [];
      // dokud čelo neudeří, nikdo z místa nevybíhá; bránit se smí jen ten, koho někdo právě zranil (nebo je od čela daleko)
      const guards = leadStep?.type === 'hold_position' && leadStep.guard && !s.tail; // formace brání místo: kdo dosáhne, bojuje hned, ale z řady nevybíhá
      const front = !s.tail && inFront(sim, u, s.leader);
      const strike = !calm && (w.ranged || guards || (front && c) || !!c?.open || sim.t - (u.cutT ?? -9) < 1.2 || (inReach.length > 0 && inReach.every(e => dist(e, lead) > 5)));
      if (c && !c.open && !calm && arm && !front) u.status = `Drží formaci – první udeří: ${lead.name}`;
      const stabbed = sim.t - (u.cutT ?? -9) < 1.5;
      if ((c?.open || stabbed) && !calm && arm) {
        // po úderu čela pomáhá: nejdřív proti tomu, s kým bojuje čelo, ale jen kousek od svého místa
        const leash = guards ? 0.9 : 3, main = lead.foe ?? lead.lockId ?? c?.foe;
        const tgt = foesOf(sim, u).filter(f => canSee(sim, u, f) && (dist(u, f) <= arm || (c?.open ? dist(spot, f) <= arm + leash && dist(lead, f) <= arm + leash + 1.5 : dist(u, f) <= arm + 1.3)))
          .map(f => ({ f, d: dist(u, f) - (f.id === main ? 1.5 : 0) })).sort((a, b) => a.d - b.d)[0]?.f;
        if (tgt) {
          u.waiting = false; u.status = `${c?.open ? 'Pomáhá čelu' : 'Brání se'}: ${tgt.name}`;
          if (dist(u, tgt) <= arm * 0.9 && level(sim, u, tgt)) { u.path = []; u.goal = null; u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z); strikeInReach(sim, u, tgt); return; }
          if (dist(u, spot) < leash + 0.4) { attack(sim, u, tgt, dt); return; }
        }
      }
      // vedoucí se kryje nebo leží v keři: formace udělá totéž u stejného místa
      const still = !leadStep || ['take_cover', 'hide_in_bush', 'ambush_in_bush', 'hold_position', 'wait_until'].includes(leadStep.type) || (leadStep.type === 'follow_group' && lead.duck);
      // (dokud tam vedoucí sám nedojde, jdou všichni dál ve formaci za ním)
      const rock = still && lead.hide && dist(lead, lead.hide) < 1.6 && sim.world.features.find(f => f.id === lead.hide.id); // celá formace za tentýž balvan
      if (rock) {
        updateCover(sim, u, rock); keepCover(sim, u, dt);
        u.waiting = dist(u, u.hide) < 0.5; u.status = `V krytu s: ${lead.name}`;
        if (strike) strikeInReach(sim, u);
        return;
      }
      u.hide = null;
      const thicket = still && lead.bush && sim.world.features.find(f => f.id === lead.bush), bush = thicket && dist(lead, thicket) < thicket.radius + 0.6 ? thicket : null;
      if (bush && lead.duck) { u.status = `V keři s: ${lead.name}`; nestle(sim, u, bush, dt); if (strike) strikeInReach(sim, u); return; }
      if (u.duck) { u.duck = false; u.bush = null; u.nestAt = null; u.nestT = null; }
      if (bush) {
        const off = rankOf(sim, u, s.leader) ? 0.7 : -0.7, own = bushSpot(sim, u, bush), q = sim.size > 3 ? nearestFree(sim.grid, own.x, own.z) : nearestFree(sim.grid, bush.x + off, bush.z);
        u.status = `V keři s: ${lead.name}`; u.waiting = dist(u, q) < 0.5; u.crouch = u.waiting;
        if (!u.waiting) { goTo(sim, u, q, true); move(sim, u, dt); } else u.path = [];
        if (strike) strikeInReach(sim, u);
        return;
      }
      const p = s.tail ? rearPoint(sim, s) : slotPoint(sim, u, s.leader);
      const d = dist(u, p);
      if (sim.formation?.chief === u.id) u.homeT = d < 1.9 ? (u.homeT ?? 0) + dt : 0;
      if (sim.formation?.chief === u.id && !s.tail && !sim.muster && (d < 0.9 || u.homeT > 1.5 || (u.tuck?.want > 0 && dist(u, lead) < sim.formation.spacing * 1.7))) { if (stepIn(sim, u, lead)) return; } // vpředu je třeba balvan: převezme vedení už vedle něj
      const near = !s.tail && beside(sim, u, lead, p); u.waiting = d < 0.6 || near;
      if (d > (front ? 0.1 : 0.3) && !near) { // čelo jde v jedné rovině
        if (d < 3 && clearLine(sim.grid, u, p)) { u.goal = p; u.path = [p]; }
        else goTo(sim, u, p);
        move(sim, u, dt, d > 3 ? 1.5 : d > (front ? 0.35 : 0.9) ? 1.32 : front ? 1.1 : 1.02);
      } else {
        u.path = []; u.goal = null;
        const own = s.tail ? null : slotOf(sim, u, s.leader).face; // v kruhu hledí každý ven
        u.face = own !== undefined && own !== null ? (sim.muster?.face ?? lead.course ?? lead.face) + own : sim.muster?.face ?? lead.face;
      }
      if (strike) strikeInReach(sim, u, c?.open ? undefined : inReach[0]);
      return;
    }
    case 'aim_and_fire': case 'engage': case 'protect_ally': case 'feint_and_retreat': {
      if (s.until?.event && s.until.event !== 'target_eliminated' && u.stepT > dt && eventMet(sim, u, s)) { done(); return; }
      u.crouch = false;
      if (s.type === 'protect_ally') {
        const a = sim.byId[s.ally ?? 'velitel'];
        u.status = label ?? `Chrání: ${a.name}`;
        const threat = foesOf(sim, u).find(f => dist(f, a) < 4);
        if (threat) attack(sim, u, threat, dt); else { if (dist(u, a) > 2) { goTo(sim, u, a); move(sim, u, dt); } strikeInReach(sim, u); }
        return;
      }
      if (s.type === 'feint_and_retreat') {
        u.status = label ?? 'Klamný výpad';
        if (u.stepT < 1.5) attack(sim, u, pickTarget(sim, u, s.target), dt); else { u.goal = null; u.queue.splice(u.step + 1, 0, { type: 'retreat_to', point: { x: u.x, z: Math.min(HALF - 3, u.z + 7) } }); done(); }
        return;
      }
      // cíl se uzamkne, aby bojovník neskákal mezi nepřáteli
      if (!u.lockId || sim.byId[u.lockId].hp <= 0) {
        // útok jako poslední úkol platí, dokud někdo z nepřátel stojí
        if (u.lockId && u.queue[u.step + 1] && u.queue[u.step + 1].type !== 'wait_until' && !endless(s) && !((!s.target || s.target === 'nearest') && u.queue[u.step + 1].type === 'formation_follow')) { done(); return; } // jen útok na určitého nepřítele končí jeho pádem
        u.lockId = pickTarget(sim, u, s.target)?.id ?? null;
        if (!u.lockId) { done(); return; }
      }
      const any = !s.target || s.target === 'nearest';
      if (any && isRanged(u) && sim.tick % 10 === 0) u.lockId = pickTarget(sim, u, 'nearest')?.id ?? u.lockId;
      // čelo formace jde proti tomu, kdo jeho lidi ohrožuje první
      const c = any && led(sim, u).some(m => !isRanged(m)) && sim.formation?.order[0] === u.id && sim.away !== u.id && sim.clash && !sim.clash.open && sim.byId[sim.clash.foe]; if (c && c.hp > 0) u.lockId = c.id;
      const tgt = sim.byId[u.lockId];
      u.status = label ?? `Útočí na: ${tgt.name}`;
      if (!isRanged(u)) attack(sim, u, tgt, dt);
      else if (led(sim, u).some(m => !isRanged(m))) closeIn(sim, u, tgt, dt);
      else standOff(sim, u, tgt, dt, !any);
      return;
    }
  }
}

// Velení nepřátel: dvakrát za sekundu vybere společný cíl a rozhodne, jestli se útočí, nebo čeká u střelců
function commandEnemies(sim) {
  const us = alive(sim, 'enemy').filter(e => !e.lurk), foes = alive(sim, 'ally').filter(f => !f.hidden);
  if (!us.length) return;
  const guns = us.filter(isGun), hub = guns[0] ?? us[0], brain = sim.mind ??= { focus: null, hub: null, alarm: 0 };
  brain.hub = { x: hub.x, z: hub.z };
  if (!sim.alarm && (us.some(e => sim.t - e.hitT < 0.3) || foes.some(f => us.some(e => dist(e, f) < 10)))) { // poplach: celá jednotka se sejde
    sim.alarm = true; brain.alarm = sim.t;
    for (const o of us) o.go = Math.min(o.go, sim.t + 0.4);
  }
  // nejvýhodnější cíl: blízko k nám, daleko od svých, zraněný nebo střelec
  let best = null;
  for (const f of foes) {
    const near = us.map(e => dist(e, f)).sort((a, b) => a - b).slice(0, 3), help = foes.filter(o => o !== f && dist(o, f) < 3.5).length;
    const v = near.reduce((a, d) => a + d, 0) / near.length + help * 1.1 + f.hp * 0.035 - (isGun(f) ? 1.5 : 0) - (f.id === brain.focus ? 1.2 : 0);
    if (!best || v < best.v) best = { id: f.id, v };
  }
  brain.focus = best?.id ?? null;
}

// --- Formace nepřátel ---
// Kdo má podle záměru vyrazit společně, jde ve tvaru za čelem. Po prvním úderu se formace rozpojí do boje a když je klid, srovná se znovu.
const FRONT = { tate: 0, nagae: 1, jari: 1, naginata: 2, odaci: 3, katana: 4, kanabo: 4, wakizasi: 5, kusarigama: 6, suriken: 8, jumi: 9, teppo: 9 };
function formCorps(sim) {
  sim.corps = [];
  const r = rng(sim.world.seed + 17), team = sim.units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.lurk), pick = l => l[Math.floor(r() * l.length)];
  const groups = {}; for (const u of team) if (!isGun(u)) (groups[`${u.go}|${u.via?.x ?? 0}`] ??= []).push(u);
  let list = Object.values(groups).flatMap(g => g.length > 5 ? [g.slice().sort((a, b) => a.x - b.x).slice(0, Math.ceil(g.length / 2)), g.slice().sort((a, b) => a.x - b.x).slice(Math.ceil(g.length / 2))] : [g]);
  if (sim.size === 3 && list.length > 1 && r() < 0.65) { const g = list.flat(), go = Math.min(...g.map(u => u.go)); for (const u of g) { u.go = go; u.via = null; } list = [g]; } // ve třech se dělit nevyplácí
  if (['vypad', 'vlny'].includes(sim.doctrine) || (sim.size === 3 && r() < 0.35)) for (const u of team) { // při útoku jdou střelci s ostatními, vzadu
    const g = list.filter(q => q.length < 5).sort((a, b) => Math.min(...a.map(o => dist(o, u))) - Math.min(...b.map(o => dist(o, u))))[0];
    if (isGun(u) && g && !fortOf(sim, u) && r() < 0.6) g.push(u);
  }
  for (const g of list) {
    if (g.length < 2 || r() < 0.12) continue;
    const order = g.sort((a, b) => FRONT[a.weapon] - FRONT[b.weapon]).map(u => u.id), n = order.length;
    const shape = pick({ vypad: ['wedge', 'scales', 'arrow'], vlny: ['wedge', 'line'], kleste: ['column', 'double'], obchvat: ['column', 'wedge'], kryti_a_palba: ['line', 'block'], drzeni_vysiny: ['line', 'crane'], prepad: ['wedge', 'line'] }[sim.doctrine].filter(s => n > 2 || !['crane', 'block', 'arrow'].includes(s)));
    for (const id of order) sim.byId[id].corps = sim.corps.length;
    sim.corps.push({ order, shape, spacing: 1.45, lead: null, open: false, clash: null, calm: 0 });
  }
}
const corpsMen = (sim, q) => q.order.map(id => sim.byId[id]).filter(u => u.hp > 0);
function stepCorps(sim, dt) {
  for (const q of sim.corps) {
    const men = corpsMen(sim, q), lead = men[0];
    for (const m of men) m.marching = false;
    if (men.length < 2 || isGun(lead)) { q.lead = null; continue; }
    if (q.lead !== lead.id) { q.lead = lead.id; lead.trail = []; lead.course = lead.face; lead.pace = 1; }
    const foes = foesOf(sim, lead).filter(f => !f.hidden), gap = Math.min(99, ...foes.map(f => Math.min(...men.map(m => dist(m, f)))));
    if (q.open) { // boj: každý bojuje sám za sebe, po chvíli klidu se znovu srovnají
      q.calm = gap > 9 ? q.calm + dt : 0;
      if (q.calm > 2) Object.assign(q, { open: false, clash: null, calm: 0, lead: null });
      continue;
    }
    if (gap < NEAR) q.clash ??= sim.t;
    const cut = men.some(m => m.cutT >= (q.clash ?? 1e9)), hurt = men.some(m => m.hp < m.hp0);
    if (hurt || gap < DOCTRINES[sim.doctrine].aggro) for (const m of men) m.go = Math.min(m.go, sim.t); // zasáhli je nebo je někdo blízko: vyráží všichni
    if (q.clash !== null && (lead.atk >= q.clash || (cut && sim.t - q.clash > 1) || sim.t - q.clash > 5)) { q.open = true; q.calm = 0; for (const m of men) { m.go = Math.min(m.go, sim.t); m.path = []; m.goal = null; } continue; }
    const reach = q.shape === 'column' ? 1 : Math.max(1, ...layout(q, men.map(m => m.id)).map(p => Math.hypot(p.back, p.side))) * q.spacing;
    leaveTrail(lead, dt, Math.min(2.4, 2.8 / reach));
    lead.marching = true;
    const late = Math.max(0, ...men.slice(1).filter(m => !(m.stun > sim.t)).map(m => dist(m, corpsSlot(sim, m, q, men))));
    q.lateT = late > 1.6 ? (q.lateT ?? 0) + dt : 0;
    const want = q.lateT > 7 ? 0.9 : late < 0.7 ? 1 : Math.max(0.15, 1 - (late - 0.7) / 2.2);
    lead.pace = (lead.pace ?? 1) + (want - (lead.pace ?? 1)) * Math.min(1, dt * 5);
  }
}
function corpsSlot(sim, u, q, men) {
  const lead = men[0], i = men.indexOf(u), w = sim.world, trail = trailPoint(lead, q.spacing * i), off = o => o.z - w.riverZ(o.x);
  if (q.shape === 'column' || (w.river && (Math.abs(off(lead)) < 4 || men.some(m => off(m) * off(lead) < 0)))) return nearestFree(sim.grid, trail.x, trail.z); // přes řeku jeden za druhým
  const s = layout(q, men.map(m => m.id))[i], h = lead.course ?? lead.face, p = { x: lead.x - Math.sin(h) * q.spacing * s.back + Math.cos(h) * q.spacing * s.side, z: lead.z - Math.cos(h) * q.spacing * s.back - Math.sin(h) * q.spacing * s.side };
  return walkable(sim.grid, p.x, p.z) && clearLine(sim.grid, p, lead) ? p : nearestFree(sim.grid, (p.x + trail.x) / 2, (p.z + trail.z) / 2);
}
// Řadový člen formace: drží místo za čelem. Vrací false, když si má poradit sám.
function inCorps(sim, u, dt) {
  const q = sim.corps?.[u.corps]; if (!q || q.open || !q.lead || q.lead === u.id) return false;
  const men = corpsMen(sim, q), lead = men[0], w = WEAPONS[u.weapon], p = corpsSlot(sim, u, q, men), d = dist(u, p);
  let slow = 1;
  if (w.ranged) {
    const t = sim.t > 4 && u.cooldown <= 0 ? foesOf(sim, u).filter(f => !f.hidden && dist(u, f) <= w.range * 0.95 && canSee(sim, u, f) && !blockedBy(sim, u, f, w.arc)).sort((a, b) => dist(a, u) - dist(b, u))[0] : null;
    if (t) { u.aim += dt; slow = 0.6; u.status = 'Míří'; if (u.aim > (w.thrown ? 0.4 : 0.8)) fire(sim, u, t); } else u.aim = 0;
  } else if (sim.t - (u.cutT ?? -9) < 1.5 || (q.clash !== null && sim.t - q.clash > 1.5)) strikeInReach(sim, u);
  if (!(u.aim > 0)) u.status = 'Drží formaci';
  if (d > 0.3) {
    if (d < 3 && clearLine(sim.grid, u, p)) { u.goal = p; u.path = [p]; } else goTo(sim, u, p);
    const f = u.face; move(sim, u, dt, slow * (d > 3 ? 1.45 : d > 0.9 ? 1.3 : 1.02)); if (u.aim > 0) u.face = f;
  } else { u.path = []; u.goal = null; if (!(u.aim > 0)) u.face = lead.course ?? lead.face; }
  return true;
}
// Nepřítel za krytem se při čekání a nabíjení přikrčí
const nearRock = (sim, u) => sim.world.features.some(f => f.type === 'boulder' && dist(f, u) < f.radius + 1.7);

function enemyAI(sim, u, dt) {
  if (!u.lurk) u.crouch = false;
  const w = WEAPONS[u.weapon], foes = foesOf(sim, u);
  if (u.stun > sim.t) { u.path = []; return; }
  if (u.lurk) {
    const prey = foes.filter(f => dist(f, u) < Math.max(2.4, w.range + 0.6)).sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (prey) { spring(sim, u, prey); attack(sim, u, prey, dt); return; }
    // zbyl sám nebo ho nikdo dlouho nepotkal: opustí úkryt
    const missed = sim.alarm && sim.t - sim.mind.alarm > 4 && !foes.some(f => dist(f, u) < 9); // boj je jinde: připlíží se zezadu
    if (sim.t > 45 || missed || alive(sim, 'enemy').length === 1) { u.go = sim.t; u.lurk = false; u.crouch = false; }
    else { u.path = []; u.status = 'Číhá'; return; }
  }
  if (inCorps(sim, u, dt)) return;
  const open = foes.filter(f => !f.hidden).sort((a, b) => dist(a, u) - dist(b, u)), near = open[0], mates = alive(sim, 'enemy').filter(o => o !== u && !o.lurk);
  const goal = p => { goTo(sim, u, p); };
  if (w.ranged && w.range > 5) {
    // střelec: ustupuje před tím, kdo jde na tělo, míří na odkryté a zraněné, bez výhledu si hledá místo
    const danger = near && !WEAPONS[near.weapon].ranged && dist(near, u) < (w.thrown ? 4 : 6) ? near : null;
    u.kite = danger ? u.kite ?? 0 : Math.max(0, (u.kite ?? 0) - dt * 0.3); // věčně couvat nevydrží
    if (danger && u.cooldown > 0.5 && u.kite < 3.5 && !fortOf(sim, u)) {
      const d = dist(danger, u) || 1, help = mates.filter(o => !WEAPONS[o.weapon].ranged).sort((a, b) => dist(a, u) - dist(b, u))[0];
      let dx = (u.x - danger.x) / d, dz = (u.z - danger.z) / d;
      if (help && dist(help, u) > 2) { const k = dist(help, u); dx += (help.x - u.x) / k * 0.9; dz += (help.z - u.z) / k * 0.9; }
      const l = Math.hypot(dx, dz) || 1, p = nearestFree(sim.grid, u.x + dx / l * 4, u.z + dz / l * 4);
      if (dist(p, danger) > d + 0.8) { u.kite += dt; u.status = 'Ustupuje'; u.aim = 0; goal(p); move(sim, u, dt, 0.95); return; }
    }
    const shots = open.filter(f => dist(u, f) <= w.range && !terrainBlocked(sim, u, f) && !(w.arc ? blockedBy(sim, u, f, true) : false));
    const free = shots.filter(f => !blockedBy(sim, u, f, w.arc)), focus = sim.mind?.focus;
    const t = (free.length ? free : shots).sort((a, b) => dist(a, u) + a.hp * 0.05 - (a.id === focus ? 4 : 0) - dist(b, u) - b.hp * 0.05 + (b.id === focus ? 4 : 0))[0];
    u.status = u.cooldown > 0 ? 'Nabíjí' : 'Míří';
    if (t && u.cooldown <= 0) {
      u.path = []; u.goal = null;
      u.face = Math.atan2(t.x - u.x, t.z - u.z);
      u.aim += dt;
      const running = foes.some(f => f.path.length); // první ránu si šetří na usazený cíl nebo na toho, kdo je blízko
      if (u.aim > (w.thrown ? 0.4 : 0.9) && sim.t > 4 && (free.length || sim.t > 11) && (!running || sim.lastEnemyShot >= 0 || dist(t, u) < 15 || sim.t > 9)) fire(sim, u, t);
    } else u.aim = 0;
    if ((!t || !free.length) && sim.t > 10 && near && u.cooldown <= 0.8) attack(sim, u, near, dt, 0.8); // nevidí-li nikoho odkrytého, hledá si místo
    else if (u.cooldown > 0 || t) u.path = [];
    if (!u.path.length && u.cooldown > 0.9 && !(near && dist(near, u) < 5) && nearRock(sim, u)) u.crouch = true;
    return;
  }
  const focus = sim.byId[sim.mind?.focus], aggro = DOCTRINES[sim.doctrine].aggro;
  if (w.ranged) { // srp na řetězu: hodí a před bližším nepřítelem kousek couvne
    const d = near ? dist(near, u) : 99, back = d < 2.1 && u.cooldown > 0.5 && (u.kite ?? 0) < 1.6 && nearestFree(sim.grid, u.x + (u.x - near.x) / d * 2.5, u.z + (u.z - near.z) / d * 2.5);
    u.kite = back ? u.kite ?? 0 : Math.max(0, (u.kite ?? 0) - dt * 0.4);
    if (back && dist(back, near) > d + 0.8) { u.kite += dt; u.status = 'Couvá'; goal(back); move(sim, u, dt, 0.9); return; }
  }
  if (strikeInReach(sim, u, focus)) return;
  const at = near && dist(near, u), tgt = focus?.hp > 0 && !focus.hidden && dist(focus, u) < Math.max(11, at + 3) && at > w.range ? focus : near;
  if (!tgt) { // nikoho nevidí: po chvíli prohledává porosty na naší straně
    const spots = sim.world.features.filter(f => f.type === 'bush' && f.z > -2).concat(sim.world.features.filter(f => f.type === 'boulder' && f.z > 4));
    if (sim.t < 22 || !spots.length) { u.path = []; return; }
    const f = spots[(sim.units.indexOf(u) + Math.floor(sim.t / 11)) % spots.length];
    u.status = 'Prohledává okolí'; if (dist(f, u) > f.radius + 0.9) { goal(nearestFree(sim.grid, f.x, f.z)); move(sim, u, dt, 0.7); } else u.path = [];
    return;
  }
  if (at <= w.range && level(sim, u, near)) { u.path = []; u.face = Math.atan2(near.x - u.x, near.z - u.z); return; } // čeká na další úder, nikam neuhýbá
  const pack = mates.filter(o => dist(o, u) < 6).length + 1, crowd = open.filter(f => dist(f, u) < 6).length;
  // sám proti přesile ustoupí k ostatním a vrátí se s nimi
  if (crowd >= pack + 2 && at > 2.4 && mates.length && u.fled !== true && sim.t - (u.fledT ?? sim.t) < 5) {
    u.fledT ??= sim.t;
    const hub = mates.sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (dist(hub, u) > 5) { u.status = 'Ustupuje k ostatním'; goal(hub); move(sim, u, dt, 1); return; }
  }
  if (sim.t > u.go && u.via && at > 7) { // nejdřív po křídle, potom do zad
    if (dist(u, u.via) < 2.5 || sim.t > u.go + 14) u.via = null;
    else { goal(u.via); move(sim, u, dt, 1); return; }
  }
  if (sim.t > u.go || at < aggro || u.hp < u.hp0) {
    // dorazit společně: kdo je napřed, počká, až bude aspoň jeden další nablízku
    const d = dist(tgt, u), ahead = mates.filter(o => !WEAPONS[o.weapon].ranged && !o.via && o.go < sim.t && dist(o, tgt) > d + 3 && dist(o, tgt) < 16);
    const alone = d > 5 && d < 11 && ahead.length && !mates.some(o => dist(o, tgt) <= d + 2) && (u.waitT ?? 0) < 5;
    if (alone) { u.waitT = (u.waitT ?? 0) + dt; u.path = []; u.goal = null; u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z); u.status = 'Čeká na ostatní'; return; }
    // obklíčit: každý jde na cíl z trochu jiné strany
    const same = mates.filter(o => o.prey === tgt.id && !WEAPONS[o.weapon].ranged), n = same.filter(o => o.id < u.id).length;
    u.prey = tgt.id;
    if (d > w.range + 0.8 && d < 7 && same.length) {
      const a = Math.atan2(u.x - tgt.x, u.z - tgt.z) + (n ? (n % 2 ? 1 : -1) * 0.7 : 0), p = { x: tgt.x + Math.sin(a) * w.range * 0.75, z: tgt.z + Math.cos(a) * w.range * 0.75 };
      if (walkable(sim.grid, p.x, p.z)) { goal(p); move(sim, u, dt, 1); return; }
    }
    attack(sim, u, tgt, dt, 1); return;
  }
  // do té doby drží pohromadě u svého střelce
  u.prey = null;
  const hub = sim.mind?.hub, i = sim.units.indexOf(u);
  if (hub && sim.t > 3 && dist(hub, u) > 6 && sim.doctrine !== 'obchvat') { const p = nearestFree(sim.grid, hub.x + ((i % 5) - 2) * 1.7, hub.z + 2 - (i % 2) * 1.4); if (dist(p, u) > 1) { u.status = 'Svírá šik'; goal(p); move(sim, u, dt, 0.7); return; } }
  u.path = [];
  if (!u.marching && nearRock(sim, u)) u.crouch = true;
}

// Postava soupeře (v bitvě dvou hráčů) dochází na místo, které poslalo jeho zařízení. Rychleji než 9 m/s se nepohne, takže nikdy neskočí.
function follow(u, dt) {
  const dx = u.to.x - u.x, dz = u.to.z - u.z, d = Math.hypot(dx, dz); if (d < 0.001) return;
  const k = Math.min(1 - Math.pow(0.65, dt / 0.05), 9 * dt / d); u.x += dx * k; u.z += dz * k;
}
// v pauze bitva stojí, ale soupeřovi lidé ještě dojdou tam, kde opravdu jsou
export function drift(sim, dt) { for (const u of sim.units) if (u.team === 'enemy' && u.to && u.hp > 0) follow(u, dt); }

export function step(sim, dt = 0.05) {
  if (sim.over) return;
  sim.t += dt; sim.tick++;
  sim.dt = dt;
  for (const u of alive(sim)) {
    u.cooldown = Math.max(0, u.cooldown - dt); u.reveal = Math.max(0, u.reveal - dt);
    if (u.was) { const k = Math.min(1, dt / 0.15), v = u.vel ??= { x: 0, z: 0 }; v.x += ((u.x - u.was.x) / dt - v.x) * k; v.z += ((u.z - u.was.z) / dt - v.z) * k; } // kam a jak rychle jde
    u.was = { x: u.x, z: u.z };
  }
  updateStealth(sim);
  if (sim.size <= 3 || sim.tick % 4 === 1) for (const e of alive(sim, 'enemy')) { // u velkých bitev stačí rozhlížet se 5× za sekundu
    const seen = seenByTeam(sim, e);
    if (seen) sim.seen[e.id] = { x: e.x, z: e.z, t: sim.t, armed: true };
    if (isGun(e) && (e.reveal > 0 || seen)) sim.known[e.id] = { x: e.x, z: e.z }; // poloha střelce se pamatuje, i když se pak schová
  }
  if (!sim.net) { if (!sim.corps) formCorps(sim); if (sim.tick % 10 === 1) commandEnemies(sim); stepCorps(sim, dt); }
  for (const u of alive(sim)) {
    if (u.hp <= 0) continue;
    if (u.team === 'ally') { enter(sim, u.squad); runStep(sim, u, dt); snipe(sim, u); }
    else if (!sim.net || sim.net.stand) enemyAI(sim, u, dt); // stand = soupeři vypadlo spojení, jeho lidé se brání sami
    else if (u.to) follow(u, dt); // loutka soupeře
  }
  for (const u of alive(sim, 'ally')) if (u.followed > sim.t - 1 && !(u.squad === undefined) && formationLeader(sim, u) !== u) leaveTrail(u, dt);
  posture(sim, dt);
  separate(sim);
  unstick(sim);
  for (let k = 0; k < sim.squads.length; k++) { enter(sim, k); if (sim.formation || sim.march) stepSquad(sim, dt); }
  enter(sim, 0);
  for (const p of sim.projectiles) {
    if (p.straight) { // přímá střela sleduje cíl, dokud neuhne z její dráhy
      const q = sim.byId[p.tgt], w = WEAPONS[sim.byId[p.src].weapon], dx = q.x - p.from.x, dz = q.z - p.from.z, along = dx * Math.sin(p.line) + dz * Math.cos(p.line), aside = Math.abs(dx * Math.cos(p.line) - dz * Math.sin(p.line));
      if (q.hp > 0 && along > 0 && aside < 1.5) p.to = { x: q.x, z: q.z };
      p.t += dt; p.k = p.t * w.speed / Math.max(0.1, dist(p.from, p.to));
    } else p.k += dt / Math.max(p.dur, 0.05);
    if (p.k < 1) continue;
    const src = sim.byId[p.src], tgt = sim.byId[p.tgt];
    if (p.echo) { if (p.arc) sim.fx.push({ type: 'stuck', x: p.to.x, z: p.to.z, fx: p.from.x, fz: p.from.z, t: sim.t }); continue; } // zásah pošle soupeř
    if (p.at) { if (p.block) sim.log.push({ t: sim.t, text: `Střela od: ${src.name} narazila cestou do překážky` }); else rustle(sim, src, p); continue; }
    if (p.arc && (p.block || tgt.hp <= 0 || Math.hypot(tgt.x - p.to.x, tgt.z - p.to.z) >= 1.2)) sim.fx.push({ type: 'stuck', x: p.to.x, z: p.to.z, fx: p.from.x, fz: p.from.z, t: sim.t });
    if (p.block) sim.log.push({ t: sim.t, text: `Střela od: ${src.name} ${p.block === 'ground' ? 'skončila v kopci' : /^fort/.test(p.block) ? 'se zabodla do hradby' : 'narazila do balvanu'}` });
    else if (p.over) sim.log.push({ t: sim.t, text: `Střela od: ${src.name} přeletěla nad skrčeným: ${tgt.name}` });
    else if (tgt.hp > 0 && Math.hypot(tgt.x - p.to.x, tgt.z - p.to.z) < 1.2) hurt(sim, src, tgt, WEAPONS[src.weapon].dmg);
  }
  sim.projectiles = sim.projectiles.filter(p => p.k < 1);
  if (!alive(sim, 'enemy').length) sim.over = 'win';
  else if (!alive(sim, 'ally').length) sim.over = 'loss';
}

// Záchrana: kdo se zasekl a nikam nemůže, objeví se na nejbližším místě, odkud se dá jít dál (nejvýš o 4 m vedle)
function unstick(sim) {
  for (const u of alive(sim)) {
    if (u.stun > sim.t || (sim.net && !sim.net.stand && u.team === 'enemy')) { u.pin = null; continue; }
    const wants = u.path.length > 0 && u.movedT === sim.t, p = u.pin;
    if (sim.tick % 20 === 0 && trapped(sim.grid, u)) u.jail = (u.jail ?? 0) + 1; else if (sim.tick % 20 === 0) u.jail = 0;
    if (!wants || !p || dist(p, u) > 0.6 || sim.t - Math.max(u.atk ?? -9, u.cutT ?? -9) < 1.5) u.pin = wants ? { x: u.x, z: u.z, t: sim.t } : p && sim.t - p.seen < 0.5 ? p : null;
    if (u.pin && wants) u.pin.seen = sim.t;
    const stuck = u.pin && wants && sim.t - u.pin.t > ((u.pace ?? 1) < 0.5 ? 7 : 4.5);
    // mačkanice o místo za úkrytem nebo ve formaci není zaseknutí: tam se o místo dál strká
    const spot = u.hide ?? (u.queue[u.step]?.guard ? u.queue[u.step].at : u.queue[u.step]?.type === 'formation_follow' ? u.path.at(-1) : null), crush = spot && dist(u, spot) < (u.queue[u.step]?.type === 'formation_follow' ? 1.8 : 4) && alive(sim, u.team).some(o => o !== u && dist(o, u) < 1.1);
    if (!(u.jail >= 2) && (!stuck || crush)) continue;
    // z uvěznění jen o kousek vedle; při zaseklé chůzi aspoň metr směrem, kam šel
    const goal = u.path.at(-1), others = alive(sim).filter(o => o !== u), near = u.jail >= 2 ? u : { x: u.x + (goal.x - u.x) / (dist(u, goal) || 1) * 1.2, z: u.z + (goal.z - u.z) / (dist(u, goal) || 1) * 1.2 };
    const q = wayOut(sim.grid, near, others);
    if (q && dist(q, u) < 4) { u.x = q.x; u.z = q.z; u.trail = u.trail && []; sim.log.push({ t: sim.t, text: `${u.name} se vyprostil` }); sim.freed = (sim.freed ?? 0) + 1; }
    Object.assign(u, { pin: null, jail: 0, path: [], goal: null, stuckT: 0, tuck: null, again: 0 });
  }
}

const formationLeader = (sim, u) => { const f = formationIn(sim, u.squad); return f ? sim.byId[f.order[0]] : null; };
// stopa, po které jdou ostatní
function leaveTrail(lead, dt, rate = 1.3) {
  lead.trail ??= [];
  const last = lead.trail.at(-1);
  if (!last || dist(last, lead) >= 0.25) { lead.trail.push({ x: lead.x, z: lead.z }); if (lead.trail.length > 240) lead.trail.shift(); }
  // čelo velké formace se natáčí pozvolna, aby křídla neběhala dokola
  const turn = Math.atan2(Math.sin(lead.face - (lead.course ?? lead.face)), Math.cos(lead.face - (lead.course ?? lead.face)));
  if (lead.path?.length && lead.pace < 1) rate *= Math.max(0.12, lead.pace); // když čelo čeká nebo se jen protlačuje, tvar se s ním netočí
  lead.course = (lead.course ?? lead.face) + Math.max(-rate * dt, Math.min(rate * dt, turn));
}

// --- Kdo vede ---
// Formaci řídí ten, kdo stojí nejvíc vepředu. Když odejde sám plnit svůj rozkaz nebo padne, převezme velení ten, kdo je teď nejvíc vpředu.
// Tvar se přitom nemění: každý si drží své místo a po odešlém zůstane mezera.
const following = (u, id) => { const q = u.queue[u.step]; return q?.type === 'formation_follow' && !q.tail && q.leader === id; };
const nextFront = (sim, f, slots, men) => foremost({ ...f, slots }, men, rng(sim.world.seed + sim.tick), id => isRanged(sim.byId[id])); // podle míst v okně formace
// „to“ převezme od „from“ kroky formace, směr i stopu, po které ostatní jdou
function handOver(sim, from, to, task) {
  const at = to.queue.findIndex((q, i) => i >= to.step && q.type === 'formation_follow' && q.leader === from.id), mine = to.queue.slice(to.step, at < 0 ? undefined : at), turn = from.course ?? from.face;
  for (const o of alive(sim, 'ally')) for (const q of o.queue) if (q.leader === from.id) q.leader = to.id;
  const t = from.trail ?? [], seat = sim.formation && paper(sim.formation, [from.id, to.id]), ahead = !!seat && seat[1].back < seat[0].back - 0.05; // stojí v tvaru před ním?
  let n = t.length; if (!ahead) { const need = seat ? (seat[1].back - seat[0].back) * sim.formation.spacing : dist(from, to); for (let len = 0, a = from; n > 0 && len < need - 0.2; n--) { len += dist(a, t[n - 1]); a = t[n - 1]; } } // stopa před ním už neplatí
  const track = [...t.slice(0, n), ...(ahead ? [{ x: from.x, z: from.z }] : [])];
  if (sim.formation) { // krátkou stopu doplní místa, kde ostatní právě stojí, ať zástup nepřeběhne na druhou stranu
    const f = sim.formation, spots = layout(f), own = spots[f.order.indexOf(to.id)]?.back ?? 0; let len = 0, a = to;
    for (let i = track.length - 1; i >= 0; i--) { len += dist(a, track[i]); a = track[i]; }
    for (const [id, back] of f.order.map((id, i) => [id, (spots[i].back - own) * f.spacing]).sort((a, b) => a[1] - b[1])) { const o = sim.byId[id]; if (o !== to && o.hp > 0 && back > len + 0.3 && following(o, to.id)) track.unshift({ x: o.x, z: o.z }); }
  }
  const tail = track[0], then = track[1] ?? to, heading = tail && dist(tail, then) > 0.2 ? Math.atan2(then.x - tail.x, then.z - tail.z) : turn;
  Object.assign(to, { queue: [...mine, ...task], step: 0, ...(mine.length ? {} : { stepT: from.stepT, heard: from.heard, route: from.route, bush: from.bush, post: from.post, hide: from.hide ? to.hide : null }),
    goal: null, path: [], lockId: null, foe: null, heading, course: turn, ...(sim.clash ? {} : { face: turn }), trail: track, lateT: 0, pace: from.pace ?? 1, flee: null, nest: null, waiting: false });
  from.post = null; sim.muster = null;
}
const alone = q => q.own || q.rejoin || q.type === 'away' || q.type === 'formation_follow';
// Někdo z formace padl
function mend(sim) {
  const f = sim.formation; if (!f || f.order.every(id => sim.byId[id].hp > 0)) return;
  const slots = freeze(f), old = sim.byId[f.order[0]], men = f.order.filter(id => sim.byId[id].hp > 0), keep = { chief: men.includes(f.chief) ? f.chief : undefined, rank: numbers(f).filter(id => men.includes(id)) }; // po padlém se čísla posunou
  if (sim.march) sim.march.ids = sim.march.ids.filter(id => sim.byId[id].hp > 0);
  if (old.hp > 0) { sim.formation = men.length > 1 ? { ...f, ...keep, slots, order: men } : null; return; }
  const here = men.filter(id => following(sim.byId[id], old.id)), free = here.filter(id => !afterWalk(sim.byId[id], old.id).some(personal)), next = men.length ? nextFront(sim, f, slots, free.length ? free : here.length ? here : men) : null, u = sim.byId[next];
  sim.formation = men.length > 1 ? { ...f, ...keep, slots, order: [next, ...men.filter(id => id !== next)] } : null;
  if (sim.away === old.id) sim.away = null;
  if (!u) return;
  let task = old.queue.slice(old.step).filter(q => !alone(q) && !personal(q)).map(q => ({ ...q })); const gone = task.findIndex(q => q.type === 'form_up' && !q.f.order.includes(next)); if (gone >= 0) task = task.slice(0, gone);
  handOver(sim, old, u, task.length ? task : [{ type: u.queue[u.step]?.attacking ? 'engage' : 'hold_position', target: 'nearest' }]);
}
// Společné kroky (nová formace, rozpuštění) mají všichni, ale odchod z formace a vlastní úkoly patří jen jednomu člověku; toho by vedení zdrželo.
const personal = q => q.type === 'leave' || (q.type === 'break_up' && q.squad !== undefined);
const afterWalk = (o, id) => { const i = o.queue.findIndex((q, k) => k >= o.step && q.type === 'formation_follow' && q.leader === id); return i < 0 ? [] : o.queue.slice(i + 1); };
// Vedoucí odchází sám za svým rozkazem: formace pokračuje v tom svém bez něj. Vrací false, když ho nemá kdo zastoupit.
function stepOut(sim, u) {
  const f = sim.formation; if (f?.order[0] !== u.id) return false;
  const left = u.queue.slice(u.step + 1), cut = left.findIndex(q => q.rejoin), own = cut < 0 ? left : left.slice(0, cut), rest = cut < 0 ? [] : left.slice(cut + 1);
  const men = followersOf(sim, u).map(o => o.id).filter(id => f.order.includes(id) && !afterWalk(sim.byId[id], u.id).some(personal)); if (!men.length || rest.some(personal)) return false;
  const slots = freeze(f), next = nextFront(sim, f, slots, men), walk = { type: 'formation_follow', leader: next }, shared = afterWalk(sim.byId[next], u.id), key = ++sim.seq, alone = (l, exc) => l.map(({ own: _, ...q }) => ({ ...q, exc }));
  // co čeká formaci potom, převezme zástupce; společné kroky a další vlastní úkoly zůstanou i tomu, kdo odešel
  const mine = [...alone(own, key), walk], task = [];
  for (let i = 0; i < rest.length; i++) {
    const q = rest[i];
    if (q.type === 'away') { const end = rest.findIndex((x, k) => k > i && x.rejoin), again = ++sim.seq; mine.push({ type: 'leave', key: again, exc: again }, ...alone(rest.slice(i + 1, end < 0 ? undefined : end), again), { ...walk }); task.push({ type: 'signal', key: again }); i = end < 0 ? rest.length : end; continue; }
    if (['form_up', 'break_up'].includes(q.type) && !shared.some(x => x.key === q.key)) { mine.push(...rest.slice(i)); break; } // odchází do jiné formace, to už je jen jeho cesta
    task.push(q); const same = q.key !== undefined && shared.find(x => x.key === q.key && x.type === q.type); if (same) mine.push({ ...same });
  }
  sim.formation = { ...f, slots, chief: f.chief ?? u.id, rank: numbers(f), order: [next, ...f.order.filter(id => id !== next)] };
  sim.signals[key] = true; sim.away = null; sim.formUp = 0;
  handOver(sim, u, sim.byId[next], task.length ? task : [{ type: 'hold_position' }]);
  Object.assign(u, { queue: mine, step: 0, stepT: 0, path: [], goal: null, route: null, bush: null, hide: null, lockId: null, waiting: false });
  return true;
}
// Vrátil se na své místo v čele: zase vede
function stepIn(sim, u, from) {
  const { chief, ...f } = sim.formation, task = from.queue.slice(from.step), after = afterWalk(u, from.id);
  if (after.some(personal)) return false; // čeká ho ještě další vlastní úkol, vedení si zatím nebere
  sim.formation = { ...f, order: [u.id, ...numbers(f).filter(id => id !== u.id)] };
  handOver(sim, from, u, task);
  Object.assign(from, { queue: [{ type: 'formation_follow', leader: u.id }, ...after], step: 0, stepT: 0, path: [], goal: null, route: null, lockId: null, foe: null, waiting: false });
  return true;
}
// Kdo stojí ve tvaru stejně vepředu jako čelo (nebo před ním), je také čelo
const inFront = (sim, u, leaderId) => !!sim.formation && slotOf(sim, u, leaderId).back < 0.05;

function stepSquad(sim, dt) {
  mend(sim);
  if (sim.march) {
    if (!sim.formation?.temp) sim.march = null;
    else {
      const [first, ...rest] = sim.formation.order.map(id => sim.byId[id]);
      const now = first.queue[first.step];
      if (first.hp > 0 && (!now || now.type === 'hold_position')) {
        sim.march.arrived ??= sim.t;
        if (rest.every(o => o.hp <= 0 || o.waiting) || sim.t - sim.march.arrived > 5) endMarch(sim);
      }
    }
  }
  const lead = sim.formation && sim.byId[sim.formation.order[0]];
  if (lead) {
    const f = sim.formation, reach = f.shape === 'column' ? 1 : Math.max(1, ...layout(f).map(p => Math.hypot(p.back, p.side))) * f.spacing;
    if (sim.clash && !sim.clash.open && ((lead.atk >= sim.clash.t && !isRanged(lead)) || followersOf(sim, lead).some(o => o.atk >= sim.clash.t && !isRanged(o) && inFront(sim, o, lead.id)))) sim.clash.open = true; // udeřilo čelo
    if (sim.tick % 3 === 0) updateClash(sim, dt * 3); // rozhlížet se stačí několikrát za sekundu
    const foe = sim.clash && sim.byId[sim.clash.foe];
    if (foe && !lead.path.length && lead.rigid !== sim.t && !lead.hide && !lead.bush && !lead.crouch) lead.face = Math.atan2(foe.x - lead.x, foe.z - lead.z); // čelem k nepříteli
    const sides = layout(f).map(p => p.side), aside = Math.abs(Math.min(...sides) + Math.max(...sides)) * f.spacing > 2; // čelo na kraji (špička křídla): druhý konec to má dvakrát dál, musí si pospíšit
    leaveTrail(lead, dt, sim.clash?.open ? 0.5 : Math.min(2.4, (aside ? 4.4 : 2.8) / reach)); // křídla musí otočce stačit; v boji se formace netočí
    // tempo podle nejopožděnějšího; na zaseklého se nečeká věčně
    const late = Math.max(0, ...followersOf(sim, lead).filter(o => !(o.stun > sim.t)).map(o => dist(o, slotPoint(sim, o, lead.id))));
    // na opožděného čelo úplně zastaví; pomalu popojde jen tehdy, když se dlouho nikdo nepřibližuje (zasekl se)
    if (late > 1.9 && !(late < (lead.lag ?? 99) - 0.15)) lead.lateT = (lead.lateT ?? 0) + dt; else { lead.lateT = 0; lead.lag = late > 1.9 ? late : 99; }
    const want = lead.lateT > 5 ? 0.45 : late < 0.7 ? 1 : Math.max(0, 1 - (late - 0.7) / 1.3);
    lead.pace = (lead.pace ?? 1) + (want - (lead.pace ?? 1)) * Math.min(1, dt * 6);
    if (lead.lateT > 8) { lead.lateT = 0; lead.lag = late; }
  }
}

// Jak daleko je člen formace od svého místa (pro testy a pro ukazatel v kartě)
export function offSlot(sim, id) {
  const u = sim.byId[id]; enter(sim, u.squad);
  const f = sim.formation, out = !f || !f.order.includes(id) || f.order[0] === id || sim.byId[f.order[0]].hp <= 0 ? null : dist(u, slotPoint(sim, u, f.order[0]));
  enter(sim, 0); return out;
}
