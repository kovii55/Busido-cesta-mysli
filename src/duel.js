// Bitva dvou hráčů. Každý počítá svůj tým a posílá jeho polohy, výstřely a rány; cizí tým je u něj loutka.
// Mapa je souměrná a oba ji mají stejnou, soupeř je jen otočený o 180°. Zásah vždy vyhodnotí ten, komu bojovník patří.
import { WEAPONS, setWeapon, remoteHit, remoteShot } from './sim.js';
import { nearestFree } from './nav.js';
const two = v => Math.round(v * 100) / 100, num = (v, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0;
const team = (sim, t) => sim.units.filter(u => u.team === t);

// --- obrana proti upravené hře soupeře ---
// Hlídač zpráv: jen známé druhy, rozumná velikost a rozumné tempo. 'cut' = spojení ukončit.
const KINDS = ['hi', 'start', 'bye', 'ready', 's', 'tep', 'again', 'leave', 'full', 'msg', 'pen', 'offer', 'yes', 'no', 'off', 'sync', 'snap', 'end', 'crew', 'via', 'cup', 'cupr', 'cupg', 'cupx'];
const short = v => typeof v === 'string' ? v.length <= 240 : v === null || typeof v !== 'object' || (Object.keys(v).length <= 12 && Object.values(v).every(q => typeof q === 'string' && q.length < 40)); // text, číslo, nebo vzhled Velitele
export function createGuard() {
  let tokens = 200, last = null, bad = 0;
  return function check(m, now = Date.now()) {
    tokens = Math.min(200, tokens + (last === null ? 0 : (now - last) / 1000 * 70)); last = now; // běžně chodí asi 16 zpráv za sekundu, přes prostředníka i víc
    if (--tokens < 0) return 'cut';
    if (m && m.k === 'via') { const ok = typeof m.to === 'string' && m.to.length <= 24 && typeof m.fr === 'string' && m.fr.length <= 24 && Object.keys(m).length <= 4 && m.m?.k !== 'via' && fine(m.m); return ok ? 'ok' : ++bad > 5 ? 'cut' : 'drop'; }
    return fine(m) ? 'ok' : ++bad > 5 ? 'cut' : 'drop';
  };
}
function fine(m) {
    if (m?.k === 'cup') return Object.keys(m).length === 2 && !!m.c && typeof m.c === 'object' && JSON.stringify(m.c).length < 20000; // strom turnaje, dál ho prověří safeCup
    if (m && ['tep', 'crew', 'cupr', 'cupg', 'cupx'].includes(m.k)) return Object.keys(m).length <= 8 && JSON.stringify(m).length < 1200;
    return !!m && typeof m === 'object' && !Array.isArray(m) && KINDS.includes(m.k) && Object.keys(m).length <= 12 && Object.entries(m).every(([k, v]) => ['u', 'e', 'w', 'm'].includes(k) || short(v))
      && (m.m === undefined || (Array.isArray(m.m) && m.m.length <= 10 && m.m.every(q => Array.isArray(q) && q.length <= 8)))
      && (m.u === undefined || (Array.isArray(m.u) && m.u.length <= 10 && m.u.every(q => Array.isArray(q) && q.length <= 8)))
      && (m.e === undefined || (Array.isArray(m.e) && m.e.length <= 200 && m.e.every(q => Array.isArray(q) && q.length <= 5)))
      && (m.w === undefined || m.w === 0 || m.w === 1 || m.w === 2 || (Array.isArray(m.w) && m.w.length <= 10)) && (m.v === undefined || (typeof m.v === 'string' && m.v.length < 12));
}
// Nemožné údaje v boji (rány přes půl mapy, příliš rychlé, teleport, nesmrtelnost) se neuznají a sčítají; po víc takových souboj skončí.
const LIMIT = 12;
function foul(sim, n, why) { const N = sim.net; N.fouls = (N.fouls ?? 0) + n; N.why = why; if (N.fouls >= LIMIT) N.cheat = true; }

export const weaponsOf = sim => team(sim, 'ally').map(u => u.weapon);
export function takeWeapons(sim, list) {
  team(sim, 'enemy').forEach((u, i) => { if (Array.isArray(list) && Object.hasOwn(WEAPONS, list[i])) setWeapon(sim, u.id, list[i]); });
}
export function pack(sim) {
  const e = sim.net.out.splice(0), owed = sim.net.owed ??= {};
  for (const q of e) if (q[0] === 'h') (owed[q[2]] ??= { n: 0, t: sim.t }).n++; // rány, které soupeř ještě nepotvrdil úbytkem životů
  return { k: 's', t: two(sim.t), e, u: team(sim, 'ally').map(u => [two(-u.x), two(-u.z), two(u.face + Math.PI), Math.round(u.hp), u.crouch ? 1 : 0, two(Math.min(9, sim.t - u.atk)), two(u.aim), two(u.cooldown)]) };
}
// Zprávy se nepřehrávají hned, ale až dojde bitva u mě do stejné chvíle. Po výpadku spojení tak soupeř dál normálně jde, místo aby přeskočil.
export function receive(sim, m) {
  const box = sim.net.box ??= [], last = box.at(-1);
  if (num(m.t, 0, 1e5) > sim.t + 4) { foul(sim, 2, 'čas'); return; } // o tolik napřed soupeř být nemůže
  if (last && last.t === m.t && !(Array.isArray(last.e) && last.e.length)) box[box.length - 1] = m; else box.push(m); // stojící hra posílá pořád totéž
}
export function flow(sim, all = false) {
  const box = sim.net.box ?? [];
  while (box.length && (all || box[0].t <= sim.t + 0.03)) unpack(sim, box.shift());
}
// Jak rychle má běžet bitva u mě: kdo je napřed, zpomalí, kdo je pozadu, malinko přidá. 0 = bez soupeře to dál nejde.
export const tempo = lead => lead < 0.02 ? 1.12 : lead <= 0.5 ? 1 : Math.max(0, 1 - (lead - 0.5) / 0.4);
// --- výpadek spojení ---
// Kdo je online, hraje dál a soupeřovi bojovníci se u něj zatím brání sami. Po návratu platí jeho stav bitvy a druhý ho převezme.
export const DROP = 10000, QUIET = 2000; // ms: jak dlouho smí jeden výpadek trvat; po jak dlouhém tichu se za výpadek považuje
export function stand(sim) {
  const N = sim.net; if (N.stand) return; flow(sim, true); N.stand = true; N.out = []; sim.corps = [];
  for (const u of team(sim, 'enemy')) Object.assign(u, { hp0: u.hp, go: u.to && Math.hypot(u.to.x - u.x, u.to.z - u.z) > 0.12 ? 0 : 1e9, via: null, lurk: false, path: [], goal: null, aim: 0 }); // kdo byl na cestě, jde dál
}
// srovnaný začátek další výměny: nic starého už neplatí
function settle(sim) {
  const N = sim.net; N.stand = false; N.out = []; N.box = []; N.owed = {}; N.hits = {}; N.t = sim.t;
  for (const u of team(sim, 'enemy')) Object.assign(u, { to: { x: u.x, z: u.z }, path: [], goal: null, hp0: 100 });
}
// Čí stav platí: kdo výpadek nezavinil, pak kdo mezitím hrál, pak zakladatel. f = moje vina, s = hrál jsem dál
export const rules = (me, he, host) => me.f !== he.f ? me.f < he.f : me.s !== he.s ? me.s > he.s : host;
const line = (u, sgn) => [two(-u.x), two(-u.z), two(u.face + Math.PI), Math.round(u.hp), u.crouch ? 1 : 0, two(Math.min(9, sgn - u.atk)), two(u.aim), two(u.cooldown)];
export function snapshot(sim) {
  flow(sim, true); const m = { k: 'snap', t: two(sim.t), u: team(sim, 'ally').map(u => line(u, sim.t)), m: team(sim, 'enemy').map(u => line(u, sim.t)) };
  settle(sim); return m;
}
// Vrací false, když je stav nemožný (víc ran, než soupeř za dobu výpadku stihne dát)
export function adopt(sim, m) {
  const ours = team(sim, 'ally'), foes = team(sim, 'enemy'); if (!Array.isArray(m.u) || !Array.isArray(m.m) || m.u.length !== foes.length || m.m.length !== ours.length) return false;
  const lost = ours.reduce((a, u, i) => a + Math.max(0, u.hp - num(m.m[i][3], 0, 200)), 0), can = foes.reduce((a, f) => a + WEAPONS[f.weapon].dmg * 1.6 * (2 + 13 / WEAPONS[f.weapon].cd), 0);
  if (lost > can || Math.abs(num(m.t, 0, 1e5) - sim.t) > 14) return false;
  sim.t = num(m.t, 0, 1e5); sim.projectiles = [];
  const put = (u, q, own) => { const x = num(q[0], -20, 20), z = num(q[1], -20, 20), p = own ? nearestFree(sim.grid, x, z) : { x, z }; Object.assign(u, { x: p.x, z: p.z, face: num(q[2], -99, 99), hp: Math.min(u.hp, num(q[3], 0, 200)), crouch: !!q[4], atk: sim.t - num(q[5], 0, 9), aim: num(q[6], 0, 2), cooldown: num(q[7], 0, 30), path: [], goal: null }); if (own) Object.assign(u, { trail: [], tuck: null, pin: null, flee: null, nest: null, stun: 0 }); };
  ours.forEach((u, i) => put(u, m.m[i], true)); foes.forEach((u, i) => put(u, m.u[i], false));
  settle(sim); return true;
}
export function unpack(sim, m) {
  const foes = team(sim, 'enemy'), ours = team(sim, 'ally'), N = sim.net, owed = N.owed ??= {}, t = num(m.t, 0, 1e5), gap = Math.max(0, t - (N.t ?? t)); N.t = Math.max(N.t ?? 0, t);
  if (Array.isArray(m.u)) foes.forEach((f, i) => {
    const q = m.u[i]; if (!Array.isArray(q)) return;
    const to = { x: num(q[0], -20, 20), z: num(q[1], -20, 20) };
    if (f.to && Math.hypot(to.x - f.to.x, to.z - f.to.z) > 3.5 + gap * 8) foul(sim, 2, 'skok');
    f.to = to; f.face = num(q[2], -99, 99); f.crouch = !!q[4];
    f.atk = sim.t - num(q[5], 0, 9); f.aim = num(q[6], 0, 2); f.cooldown = num(q[7], 0, 30);
    const hp = Math.min(f.hp, num(q[3], 0, 200)); // životy jen ubývají
    if (hp < f.hp) {
      const by = sim.byId[sim.net.last[f.id]], dmg = f.hp - hp;
      f.hp = hp; f.hitT = sim.t; delete owed[i];
      if (by) { sim.log.push({ t: sim.t, text: `${by.name} zasáhl: ${f.name} (−${dmg})${hp ? '' : ', padl'}` }); sim.events.push({ type: 'hit', t: sim.t, seg: sim.seg, src: by.id, tgt: f.id, srcName: by.name, tgtName: 'nepřítel', weapon: by.weapon, dmg, dead: !hp }); }
    }
  });
  for (const i in owed) { if (foes[i]?.hp <= 0) delete owed[i]; else if (owed[i].n >= 6 && t - owed[i].t > 4) { foul(sim, 6, 'nezranitelný'); delete owed[i]; } }
  if (sim.over === 'loss' && foes.every(f => f.hp <= 0)) sim.draw = true; // padli oba naráz
  if (Array.isArray(m.e)) for (const e of m.e.slice(0, 60)) {
    if (!Array.isArray(e)) continue;
    const src = Number.isInteger(e[1]) ? foes[e[1]] : null, tgt = Number.isInteger(e[2]) ? ours[e[2]] : null;
    if (!src) continue;
    if (e[0] === 'h' && tgt && tgt.hp > 0) {
      const w = WEAPONS[src.weapon], at = src.to ?? src, far = Math.hypot(at.x - tgt.x, at.z - tgt.z), hits = N.hits ??= {}, credit = hits[src.id] ??= { n: 2.5, t };
      credit.n = Math.min(2.5, credit.n + (t - credit.t) / w.cd); credit.t = t; // víc ran, než zbraň stihne, se nepočítá (rezerva na zpoždění)
      if (far > w.range * 1.15 + 3.5) { foul(sim, 1, 'dosah'); continue; }
      if (credit.n < 1) { foul(sim, 1, 'tempo'); continue; }
      credit.n--; remoteHit(sim, src, tgt, !!e[3]);
    }
    if (e[0] === 's') remoteShot(sim, src, tgt ?? { x: num(e[3], -20, 20), z: num(e[4], -20, 20) }, !tgt);
  }
}
