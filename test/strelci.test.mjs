// Střelec sám za sebe: dojde, kam má, i kolem nepřátel, v krytu a na bráněném místě vydrží a při útoku neutíká do rohu.
// Formace: s nepřítelem se první střetne čelo, čekání v úkrytech končí všem najednou.
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, canSee, blockedBy, WEAPONS, formationIn } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { nearestFree } from '../src/nav.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, N = +process.env.N || 24, info = {};
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), avg = l => l.reduce((a, b) => a + b, 0) / (l.length || 1), pct = x => (x * 100).toFixed(0) + ' %';
const commit = (s, d) => applyPlan(s, validatePlan(P.buildPlan(d), s.world));
function setup(seed, weapon) { // střelec proti dvěma, kdo jdou po něm; ostatní jsou pryč
  const s = makeSim(makeWorld(seed)); s.corps = []; ALLIES.forEach((id, i) => s.byId[id].weapon = i ? 'katana' : weapon); s.byId.velitel.hp = 1e6;
  s.hunt = s.units.filter(u => u.team === 'enemy'); s.hunt.forEach((e, i) => { Object.assign(e, { lurk: false, hidden: false, weapon: i ? 'jari' : 'katana', hp: 1e6, hp0: 1e6, go: 0, via: null }); }); s.out = s.hunt.pop(); return s;
}
function tick(s) { Object.assign(s.out, { x: -19, z: -19.4, cooldown: 1e9, hidden: true, lurk: true }); ALLIES.slice(1).forEach((id, i) => Object.assign(s.byId[id], { x: 18.5 - i, z: 19.4, hp: 100 })); step(s); }

for (const weapon of ['jumi', 'teppo', 'suriken', 'kusarigama']) {
  const m = { corner: [], sees: [], shots: [] };
  for (let seed = 1; seed <= N; seed++) {
    { const s = setup(seed, weapon), u = s.byId.velitel; if (s.world.forts.length) continue; // útok: neschová se do rohu a na nejbližšího dostřelí
      const d = P.newDraft(); P.toggle(s, d, 'velitel'); P.action(s, d, 'attack'); commit(s, d); let n = 0, corner = 0, sees = 0;
      for (let t = 0; t < 35; t += 0.05) { tick(s); if (t < 8) continue; n++; if (20 - Math.abs(u.x) < 4 && 20 - Math.abs(u.z) < 4) corner++; const e = D(s.hunt[0], u) < D(s.hunt[1], u) ? s.hunt[0] : s.hunt[1]; if (D(u, e) <= WEAPONS[weapon].range && canSee(s, u, e) && !blockedBy(s, u, e, WEAPONS[weapon].arc)) sees++; }
      m.corner.push(corner / n); m.sees.push(sees / n); m.shots.push(s.events.filter(q => q.type === 'shot' && q.src === 'velitel').length); }
    for (const kind of ['cesta', 'kryt', 'drz']) {
      const s = setup(seed, weapon), u = s.byId.velitel, d = P.newDraft(); P.toggle(s, d, 'velitel'); let goal, near = 1.2;
      if (kind === 'kryt') { goal = s.world.features.filter(f => f.type === 'boulder' && f.side === 'south').sort((a, b) => D(b, u) - D(a, u))[0]; if (!goal) continue; near = goal.radius + 1.9; P.tap(s, d, { feature: goal }); }
      else { goal = nearestFree(s.grid, seed % 2 ? 12 : -12, 5); P.tap(s, d, { point: goal }); if (kind === 'drz') P.action(s, d, 'hold'); }
      P.action(s, d, 'wait:after_seconds:14'); if (kind === 'drz') P.tap(s, d, { point: nearestFree(s.grid, 0, 14) }); commit(s, d);
      s.hunt.forEach((e, i) => Object.assign(e, nearestFree(s.grid, (u.x + goal.x) / 2 + i * 1.5, (u.z + goal.z) / 2 - 2))); let at = 0, left = 0, low = 0;
      for (let t = 0; t < 40; t += 0.05) { tick(s); if (!at && D(u, goal) < near) at = t; else if (at && t < at + 12) { if (D(u, goal) > near + 1) left++; if (kind === 'kryt' && u.crouch) low++; } }
      if (!at || at > 14) bad('nedošel: ' + kind, weapon, seed, at, u.status); else if (left > 12) bad('opustil místo: ' + kind, weapon, seed, left, u.status); if (kind === 'kryt' && at && low < 60) bad('nekryje se', weapon, seed, low);
      if (kind === 'drz' && at && D(u, { x: 0, z: 14 }) > 4) bad('po čekání nepokračuje', weapon, seed, u.status);
    }
  }
  info[weapon] = `v rohu ${pct(avg(m.corner))}, na nejbližšího dostřelí ${pct(avg(m.sees))} času, výstřelů za 35 s ${avg(m.shots).toFixed(1)}`;
  if (avg(m.corner) > 0.05) bad('utíká do rohu', weapon, avg(m.corner)); if (avg(m.sees) < 0.8) bad('nedostřelí', weapon, avg(m.sees)); if (avg(m.shots) < 25 / WEAPONS[weapon].cd / 2.2) bad('málo střílí', weapon, avg(m.shots));
}
for (let seed = 1; seed <= N; seed++) { // každý z formace ve svém úkrytu, Čekat 4 s: vyrazí spolu, až dočká i poslední
  const s = makeSim(makeWorld(seed)), d = P.newDraft(), far = () => s.units.forEach((u, i) => { if (u.team === 'enemy') Object.assign(u, { x: -19 + i, z: -19.4, cooldown: 1e9, go: 1e9, path: [] }); });
  P.selectAll(s, d, true); P.action(s, d, 'line'); for (const a of ['rocks', 'wait:after_seconds:4']) { P.action(s, d, 'deselect'); P.selectAll(s, d, true); P.action(s, d, a); } commit(s, d);
  const start = {}, end = {}; for (let t = 0; t < 40; t += 0.05) { far(); step(s); for (const id of ALLIES) { const q = s.byId[id].queue[s.byId[id].step]; if (q?.crew) start[id] ??= t; else if (start[id] !== undefined) end[id] ??= t; } }
  const a = Object.values(start), b = Object.values(end); if (a.length < 3) continue; if (b.length < 3) bad('čekání neskončilo', seed); else if (Math.max(...b) - Math.min(...b) > 0.3 || Math.min(...b) < Math.max(...a) + 3.8) bad('nevyrazili spolu', seed, a, b);
}
{ // skutečné bitvy: první se střetne čelo
  let first = 0, all = 0; for (let seed = 1; seed <= N * 2; seed++) for (const shape of ['wedge', 'column']) {
    const s = makeSim(makeWorld(seed * 7, { size: seed % 2 ? 3 : 5 })), d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, shape); P.action(s, d, 'deselect'); P.selectAll(s, d, true); P.action(s, d, 'attack'); commit(s, d); let ev = 0, quiet = -99;
    for (let t = 0; t < 45 && !s.over; t += 0.05) { step(s); const f = formationIn(s, s.byId.velitel.squad); if (!f) break; const L = s.byId[f.order[0]];
      for (; ev < s.events.length; ev++) { const e = s.events[ev]; if (e.type !== 'hit' || WEAPONS[e.weapon]?.ranged) continue; const ours = f.order.find(id => id === e.src || id === e.tgt); if (!ours) continue; if (s.t - quiet > 3) { all++; if (ours === L.id || (WEAPONS[L.weapon].ranged && D(L, s.byId[ours === e.src ? e.tgt : e.src]) < 3)) first++; } quiet = s.t; } }
  }
  info.čelo = `první se střetlo čelo ${first}/${all}`; if (first < all * 0.88) bad('první není čelo', first, all);
}
console.log(info, 'Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
