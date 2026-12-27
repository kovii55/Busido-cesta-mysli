// Rozkazy celé formaci: nikdo se neodtrhne
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as P from '../src/planner.js';

const ids = ['velitel', 'hattori', 'takeda'], fail = {};
const bad = k => fail[k] = (fail[k] ?? 0) + 1;
const calm = sim => sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -18 + i % 3; u.z = -19; u.cooldown = 1e9; } });
const go = (sim, sec) => { for (let t = 0; t < sec; t += 0.05) { calm(sim); step(sim, 0.05); } };
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (let seed = 1; seed <= 100; seed++) {
  const world = makeWorld(seed), rock = world.features.find(f => f.type === 'boulder' && f.side === 'south');
  const bush = world.features.find(f => f.type === 'bush' && f.side === 'south');
  for (const [name, place] of [['balvan', rock], ['ker', bush]]) {
    if (!place) continue;
    const sim = makeSim(world);
    applyPlan(sim, validatePlan({ units: {}, formation: { shape: 'column', order: ids } }, world));
    let d = P.newDraft();
    P.selectAll(sim, d); P.tap(sim, d, { feature: place }); P.tap(sim, d, { point: { x: 8, z: 13 } });
    if (Object.keys(d.units).join() !== 'velitel') bad(name + '-jen-velitel');
    applyPlan(sim, validatePlan(P.buildPlan(d), world));
    let gathered = false;
    for (let t = 0; t < 60; t += 0.25) {
      go(sim, 0.25);
      gathered ||= ids.every(id => d2(sim.byId[id], place) < place.radius + 2.2);
    }
    const [v, h, k] = ids.map(i => sim.byId[i]);
    if (!gathered) bad(name + '-nesesli');
    if (d2(v, { x: 8, z: 13 }) > 3 || d2(h, v) > 6 || d2(k, v) > 6) bad(name + '-rozesli');
    if (sim.formation?.order.join() !== ids.join()) bad(name + '-formace');
  }
  // ťuknutí na člověka = jen on, do kolečka = všichni
  const sim = makeSim(world);
  applyPlan(sim, validatePlan({ units: {}, formation: { shape: 'column', order: ids } }, world));
  const d = P.newDraft();
  P.tap(sim, d, { unit: 'hattori' }); if (d.sel.join() !== 'hattori') bad('jeden');
  if (P.formationCircle(sim, d)) { P.tap(sim, d, { formation: true, point: { x: 0, z: 0 } }); if (d.sel.join() !== ids.join() || Object.keys(d.units).length) bad('kolecko'); }
}
console.log('Selhání (100 map):', fail);
