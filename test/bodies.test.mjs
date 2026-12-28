// Bojovníci sebou neprocházejí, za jedním krytem se tlačí a cestou se nezaseknou: N=20 node test/bodies.test.mjs
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const by = {}, st = { kroku: 0, pruniku: 0, nejbliz: 9, vyprosteno: 0, krytych: 0, mist: 0 };
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (let seed = 1; seed <= +(process.env.N ?? 20); seed++) for (const size of [3, 5, 10]) for (const kind of ['formace', 'volne', 'ukryty', 'krizem']) {
  const sim = makeSim(makeWorld(seed, { size })), d = P.newDraft(), w = sim.world;
  const rock = w.features.filter(f => f.type === 'boulder' && f.side === 'south').sort((a, b) => D(a, { x: 0, z: 13 }) - D(b, { x: 0, z: 13 }))[0];
  if (!rock) continue;
  P.selectAll(sim, d, true);
  if (kind === 'formace') P.action(sim, d, size > 3 ? 'block' : 'wedge');
  if (kind === 'ukryty') P.action(sim, d, 'rocks'); else if (kind !== 'krizem') P.tap(sim, d, { feature: rock });
  let plan = P.buildPlan(d);
  if (kind === 'krizem') plan = { units: Object.fromEntries(ALLIES.map(id => [id, { steps: [{ type: 'move_to', point: { x: -sim.byId[id].x, z: 29 - sim.byId[id].z } }] }])) };
  if (kind === 'ukryty') { const n = {}; for (const id of ALLIES) { const f = plan.units[id].steps.find(s => s.type === 'take_cover').feature; n[f] = (n[f] ?? 0) + 1; } if (Math.max(...Object.values(n)) > 2) bad('vic nez dva', seed, size, JSON.stringify(n)); }
  applyPlan(sim, validatePlan(plan, w));
  const us = sim.units.filter(u => u.team === 'ally');
  for (let i = 0; i < 400; i++) {
    for (const u of sim.units) if (u.team === 'enemy') { u.x = -18 + sim.units.indexOf(u) % 3; u.z = -19; u.cooldown = 1e9; }
    sim.over = null; step(sim); st.kroku++;
    for (let a = 0; a < us.length; a++) for (let b = a + 1; b < us.length; b++) { const q = D(us[a], us[b]); st.nejbliz = Math.min(st.nejbliz, q); if (q < 0.5) { st.pruniku++; bad('prunik ' + kind, seed, size, us[a].id, us[b].id, q.toFixed(2), sim.t.toFixed(1)); } }
  }
  const freed = sim.log.filter(e => /vyprostil/.test(e.text) && us.some(u => e.text.startsWith(u.name + ' '))).length; st.vyprosteno += freed; if (freed) by[kind + size] = (by[kind + size] ?? 0) + freed;
  if (kind === 'formace' || kind === 'volne') for (const u of us) { st.mist++; const q = D(u, rock); if (q < rock.radius + 5) st.krytych++; else bad('daleko od balvanu ' + kind, seed, size, u.id, q.toFixed(1), u.status); }
  if (kind === 'krizem') for (const u of us) { const g = plan.units[u.id].steps[0].point; if (D(u, g) > 2.2) bad('nedosel', seed, size, u.id, D(u, g).toFixed(1), u.status); }
}
console.log(st, by, 'Selhání:', fail);
