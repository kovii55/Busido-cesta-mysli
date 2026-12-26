// Nepřítel v cestě se nesmí obejít bez boje: node test/intercept.test.mjs
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { nearestFree } from '../src/nav.js';
import { parseOrder } from '../src/parser.js';
import { validatePlan } from '../src/plan.js';
const give = (s, t) => applyPlan(s, validatePlan(parseOrder(t, s), s.world));
const run = (s, sec) => { for (let i = 0; i < sec * 20; i++) { s.over = null; step(s); } };
let maps = 0; const fail = { prosli: 0, formace: 0 };
for (let seed = 1; seed <= 300; seed++) {
  const s = makeSim(makeWorld(seed), { fixed: true });
  const gate = s.world.features.filter(f => f.type === 'torii').sort((a, b) => a.x - b.x)[0];
  const foe = s.byId.e_kat;
  s.units = s.units.filter(u => u.team === 'ally' || u === foe);
  Object.assign(foe, { x: 40, z: 40, hp: 100 }); // zatím mimo
  s.units = s.units.filter(u => u !== foe);
  give(s, 'Seřaďte se za sebou, Takeda první'); run(s, 6);
  give(s, 'Jděte v této formaci zaútočit na levou bránu');
  const t = s.byId.takeda;
  const kept = ['velitel', 'hattori'].every(k => s.byId[k].queue[0].type === 'formation_follow');
  if (!kept) fail.formace++;
  run(s, 1.5);
  // nepřítel jde naproti: postav ho před vůdce na jeho trasu
  const p = t.path[0] ?? gate, d = Math.hypot(p.x - t.x, p.z - t.z) || 1;
  Object.assign(foe, nearestFree(s.grid, t.x + (p.x - t.x) / d * 6, t.z + (p.z - t.z) / d * 6));
  s.units.push(foe); maps++;
  run(s, 12);
  if (foe.hp === 100) fail.prosli++;
}
console.log(`Z ${maps} map selhání:`, fail);
