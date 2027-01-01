// Rozkaz „do formace“ uprostřed boje 10 na 10: nikdo (hlavně střelci) nezůstane bojovat stranou. „Útok“ sám neskončí, hráč ho proto nejdřív přeskočí (4.9).
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan, formationIn, WEAPONS } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }; let sum = 0, n = 0;
for (let seed = 1; seed <= +(process.env.N ?? 30); seed++) for (const next of ['attack', 'point']) {
  const w = makeWorld(seed, { size: 10 }), sim = makeSim(w), live = () => sim.units.filter(u => u.team === 'ally' && u.hp > 0);
  const order = f => { const d = P.newDraft(); P.selectAll(sim, d, true); f(d); applyPlan(sim, validatePlan(P.buildPlan(d), w)); };
  order(d => P.action(sim, d, 'attack'));
  while (sim.t < 14 && !sim.over) step(sim);
  if (sim.over || live().length < 4) continue;
  order(d => { P.action(sim, d, 'skip'); P.action(sim, d, seed % 2 ? 'wedge' : 'block'); if (next === 'attack') P.action(sim, d, 'attack'); else P.tap(sim, d, { point: { x: 0, z: 8 } }); });
  const t0 = sim.t, form = () => sim.squads.map((_, k) => formationIn(sim, k)).find(f => f);
  let done = null;
  while (sim.t < t0 + 9 && !sim.over && live().length > 2) { step(sim); if (done === null && live().every(u => form()?.order.includes(u.id))) done = sim.t - t0; }
  if (done !== null) { sum += done; n++; } else if (live().length > 2 && !sim.over) bad('mimo formaci', seed, next, live().filter(u => !form()?.order.includes(u.id)).map(u => `${u.id} ${u.weapon} ${u.status}`).join('; '));
}
console.log(`Do formace všichni průměrně za ${(sum / n).toFixed(1)} s (${n} bitev)`, 'Selhání:', fail);
