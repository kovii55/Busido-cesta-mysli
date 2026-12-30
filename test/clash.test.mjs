// Srážka: formace dojde k nepříteli v tvaru, první udeří čelo, teprve potom ostatní, a po boji se zase srovnají
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, offSlot } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, N = +process.env.N || 60;
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), sum = {};
for (const shape of ['wedge', 'column', 'line']) for (const mode of ['útok', 'cestou', 'stojí']) {
  let first = 0, all = 0, helped = 0, back = 0, wide = 0, n = 0;
  for (let seed = 1; seed <= N; seed++) {
    // jeden nepřítel nablízko, který jde na formaci zepředu nebo ze strany; ostatní jsou daleko
    const w = makeWorld(seed), s = makeSim(w); s.corps = []; const d = P.newDraft(), foe = s.units.find(u => u.team === 'enemy'); if (w.forts.length) continue;
    ALLIES.forEach((id, i) => s.byId[id].weapon = ['katana', 'naginata', 'wakizasi'][i]); foe.weapon = 'katana'; foe.hp = foe.hp0 = 190; foe.lurk = false;
    P.selectAll(s, d); P.action(s, d, shape); P.tap(s, d, { point: { x: 0, z: 9 } }); applyPlan(s, validatePlan(P.buildPlan(d), w));
    const hold = u => { u.x = -19 + s.units.indexOf(u); u.z = -19; u.cooldown = 1e9; u.lurk = false; };
    for (let t = 0; t < 9; t += 0.05) { s.units.filter(u => u.team === 'enemy').forEach(hold); step(s); }
    const L = s.byId.velitel, side = seed % 3 - 1; foe.x = L.x + side * 7; foe.z = L.z - 8; foe.cooldown = 0; foe.path = []; foe.goal = null; foe.go = 0; foe.via = null;
    if (mode !== 'stojí') { const e = P.newDraft(); P.selectAll(s, e); if (mode === 'útok') P.action(s, e, 'attack'); else P.tap(s, e, { point: { x: L.x, z: L.z - 6 } }); applyPlan(s, validatePlan(P.buildPlan(e), w)); }
    let who = null, others = false, ev = s.events.length, apart = 0;
    for (let t = 0; t < 30 && foe.hp > 0; t += 0.05) {
      s.units.filter(u => u.team === 'enemy' && u !== foe).forEach(hold); ALLIES.forEach(id => s.byId[id].hp = Math.max(60, s.byId[id].hp)); step(s);
      if (!who) apart = Math.max(apart, ...ALLIES.slice(1).map(id => D(s.byId[id], L)));
      for (; ev < s.events.length; ev++) { const e = s.events[ev]; if (e.type !== 'hit' || !ALLIES.includes(e.src)) continue; who ??= e.src; if (e.src !== 'velitel') others = true; }
    }
    if (!who) continue;
    all++; first += who === 'velitel' || shape === 'line'; /* v řadě stojí všichni stejně vpředu, takže smějí udeřit zároveň */ helped += others; if (apart > 5) wide++;
    for (let t = 0; t < 9; t += 0.05) { s.units.filter(u => u.team === 'enemy').forEach(hold); step(s); }
    if (!s.clash) for (const id of ['hattori', 'takeda']) { n++; if (offSlot(s, id) < 1.2) back++; else if (process.env.V) console.log('mimo', seed, shape, mode, id, offSlot(s, id), s.byId[id].status, L.status); }
  }
  sum[`${shape} ${mode}`] = `první čelo ${first}/${all}, ostatní pomohli ${helped}/${all}, zpět na místě ${back}/${n}, rozběhlí před úderem ${wide}`;
  if (all < N * 0.35) bad('malo-srazek', shape, mode, all);
  if (first < all * 0.9 - 0.5) bad('prvni-celo', shape, mode, first, all); if (helped < all * 0.7) bad('nepomohli', shape, mode, helped, all);
  if (back < n * 0.88) bad('nesrovnali', shape, mode, back, n); if (wide > all * 0.06) bad('rozbehli', shape, mode, wide, all);
}
console.log(sum, 'Selhání:', fail);
