import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as P from '../src/planner.js';

const ids = ['velitel', 'hattori', 'takeda'];
const fail = {};
const bad = k => fail[k] = (fail[k] ?? 0) + 1;
const run = (sim, d) => { const plan = validatePlan(P.buildPlan(d), sim.world); applyPlan(sim, plan); return plan; };
// nepřátele drží v rohu a bez útoku, aby se dal měřit jen pohyb
const calm = sim => sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -18 + i % 3; u.z = -19; u.cooldown = 1e9; } });
const go = (sim, sec) => { for (let t = 0; t < sec; t += 0.05) { calm(sim); step(sim, 0.05); } };

for (let seed = 1; seed <= 100; seed++) {
  const world = makeWorld(seed);
  // klín Takeda–Velitel–Hattori, dvě zastávky
  let sim = makeSim(world);
  let d = P.newDraft();
  for (const id of ['takeda', 'velitel', 'hattori']) P.toggle(sim, d, id);
  P.action(sim, d, 'wedge');
  P.tap(sim, d, { point: { x: -6, z: 10 } });
  P.tap(sim, d, { point: { x: 6, z: 8 } });
  if (Object.keys(d.units).join() !== 'takeda') bad('veli-jen-prvni');
  run(sim, d);
  if (sim.formation?.order.join() !== 'takeda,velitel,hattori' || sim.formation.shape !== 'wedge') bad('poradi');
  go(sim, 60);
  const [t, v, h] = ['takeda', 'velitel', 'hattori'].map(i => sim.byId[i]);
  if (Math.hypot(t.x - 6, t.z - 8) > 3) bad('veli-nedosel');
  if (Math.hypot(v.x - t.x, v.z - t.z) > 5 || Math.hypot(h.x - t.x, h.z - t.z) > 5) bad('nedrzi-se');

  // rozestupy a oddělení v další pauze
  d = P.newDraft();
  P.selectAll(sim, d); P.action(sim, d, 'wider'); run(sim, d);
  if (sim.formation?.spacing !== 2.2 || sim.formation.order.join() !== 'takeda,velitel,hattori') bad('rozestup');
  d = P.newDraft();
  P.toggle(sim, d, 'hattori'); P.action(sim, d, 'detach'); P.tap(sim, d, { point: { x: -10, z: 14 } }); run(sim, d);
  if (sim.formation?.order.join() !== 'takeda,velitel') bad('oddeleni');
  go(sim, 90);
  if (Math.hypot(sim.byId.hattori.x + 10, sim.byId.hattori.z - 14) > 3) bad('oddeleny-nedosel');

  // rozpuštění, každý sám: kryt, keř, most
  d = P.newDraft();
  P.selectAll(sim, d); P.action(sim, d, 'disband'); run(sim, d);
  if (sim.formation) bad('rozpusteni');
  d = P.newDraft();
  const of = t => world.features.find(f => f.type === t);
  const want = { velitel: of('boulder'), hattori: of('bush'), takeda: of('bridge') ?? of('ford') };
  for (const id of ids) if (want[id]) { d.sel = []; P.toggle(sim, d, id); P.tap(sim, d, { feature: want[id] }); }
  const plan = run(sim, d);
  for (const id of ids) if (want[id] && !plan.units[id]?.steps.length) bad('misto-' + id);

  // útok na vybraného nepřítele
  sim = makeSim(world); d = P.newDraft();
  const foe = sim.units.find(u => u.team === 'enemy');
  P.selectAll(sim, d); P.tap(sim, d, { enemy: foe.id });
  const p2 = run(sim, d);
  if (ids.some(id => p2.units[id]?.steps[0]?.target !== foe.id)) bad('cil');
  P.routes(sim, d, false); P.describe(sim, d); P.cardHtml(sim, d, false);
}
console.log('Selhání (100 map):', fail);
