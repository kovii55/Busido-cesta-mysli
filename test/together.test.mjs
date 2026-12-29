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
      gathered ||= ids.every(id => d2(sim.byId[id], place) < place.radius + 2.8);
    }
    const [v, h, k] = ids.map(i => sim.byId[i]);
    if (!gathered) bad(name + '-nesesli');
    if (d2(v, { x: 8, z: 13 }) > 3 || d2(h, v) > 6 || d2(k, v) > 6) bad(name + '-rozesli');
    if (sim.formation?.order.join() !== ids.join()) bad(name + '-formace');
  }
  // první ťuknutí na člověka = jen on, do kolečka = všichni; další ťuknutí přidávají
  const sim = makeSim(world);
  applyPlan(sim, validatePlan({ units: {}, formation: { shape: 'column', order: ids } }, world));
  const d = P.newDraft();
  P.tap(sim, d, { unit: 'hattori' }); if (d.sel.join() !== 'hattori') bad('jeden');
  P.tap(sim, d, { unit: 'velitel' }); P.tap(sim, d, { unit: 'takeda' }); if (d.sel.length !== 3) bad('postupne');
  if (P.formationCircle(sim, d)) { P.action(sim, d, 'deselect'); P.tap(sim, d, { formation: true, point: { x: 0, z: 0 } }); if (d.sel.join() !== ids.join() || Object.keys(d.units).length) bad('kolecko'); }
}
for (let seed = 1; seed <= 100; seed++) {
  const world = makeWorld(seed), plan = d => validatePlan(P.buildPlan(d), world);
  const form = () => { const sim = makeSim(world); applyPlan(sim, validatePlan({ units: {}, formation: { shape: 'column', order: ['velitel', 'hattori'] } }, world)); go(sim, 8); return sim; };
  // vedoucí sám: ostatní stojí, on dojde a vrátí se
  let sim = form(), d = P.newDraft();
  const goal = { x: sim.byId.velitel.x > 0 ? -9 : 9, z: 14 }, stay = { x: sim.byId.hattori.x, z: sim.byId.hattori.z };
  P.tap(sim, d, { unit: 'velitel' }); P.tap(sim, d, { point: goal }); applyPlan(sim, plan(d));
  let there = false, moved = 0;
  for (let t = 0; t < 60; t += 0.25) { go(sim, 0.25); there ||= d2(sim.byId.velitel, goal) < 2.5; if (sim.away) moved = Math.max(moved, d2(sim.byId.hattori, stay)); }
  if (!there) bad('vedouci-nedosel');
  if (moved > 1.5) bad('formace-sla-za-nim');
  if (sim.away || d2(sim.byId.velitel, sim.byId.hattori) > 5) bad('nevratil');
  // formace + třetí: bez tvaru jde za ní, s tvarem se přidá
  sim = form(); d = P.newDraft();
  P.tap(sim, d, { formation: true, point: goal }); P.tap(sim, d, { unit: 'takeda' });
  if (d.sel.join() !== 'velitel,hattori,takeda') bad('pridat');
  P.action(sim, d, 'gapmore'); P.action(sim, d, 'gapmore'); P.tap(sim, d, { point: goal }); applyPlan(sim, plan(d)); go(sim, 45);
  const rear = d2(sim.byId.takeda, sim.byId.hattori);
  if (sim.formation?.order.join() !== 'velitel,hattori' || rear < 2.5 || rear > 9) bad('za-formaci');
  d = P.newDraft(); P.selectAll(sim, d); P.action(sim, d, 'deselect'); if (d.sel.length) bad('zrusit');
  P.tap(sim, d, { unit: 'takeda' }); P.tap(sim, d, { formation: true, point: stay }); if (d.sel.join() !== 'takeda' || !d.units.takeda) bad('poslat-k-formaci');
  sim = form(); d = P.newDraft();
  P.tap(sim, d, { formation: true, point: goal }); P.tap(sim, d, { unit: 'takeda' }); P.action(sim, d, 'wedge'); applyPlan(sim, plan(d));
  if (sim.formation?.order.join() !== 'velitel,hattori,takeda') bad('pripojit');
}
console.log('Selhání (100 map):', fail);
