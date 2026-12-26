// Místa podle jmen, pevné překážky a skrývání: node test/features.test.mjs
import { makeWorld, isSolid } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { parseOrder } from '../src/parser.js';
import { validatePlan } from '../src/plan.js';
const ids = ['velitel', 'hattori', 'takeda'];
const fail = { most: 0, brana: 0, prosel: 0, neprekrocil: 0, zahlednuti: 0 };
let maps = 0, inside = 0;
const run = (sim, text, seconds) => {
  const plan = validatePlan(parseOrder(text, sim), sim.world);
  applyPlan(sim, plan);
  const solo = !sim.units.some(u => u.team === "enemy");
  for (let i = 0; i < seconds * 20 && (solo || !sim.over); i++) {
    if (solo) sim.over = null;
    step(sim);
    for (const u of sim.units) if (u.hp > 0 && isSolid(sim.world, u.x, u.z, 0.22)) inside++;
  }
  return plan;
};
for (let seed = 1; seed <= 300; seed++) {
  const sim0 = makeSim(makeWorld(seed), { fixed: true }), w = sim0.world;
  if (sim0.glimpsed.length > 2) fail.zahlednuti++;
  for (const [type, word] of [['bridge', 'most'], ['torii', 'bránu']]) {
    const list = w.features.filter(f => f.type === type).sort((a, b) => a.x - b.x);
    if (list.length < 2) continue;
    for (const [adj, f] of [[type === 'bridge' ? 'levý' : 'levou', list[0]], [type === 'bridge' ? 'pravý' : 'pravou', list.at(-1)]]) {
      const sim = makeSim(makeWorld(seed), { fixed: true });
      const p = parseOrder(`Takeda jdi na ${adj} ${word}`, sim);
      if (p.units.takeda?.steps[0]?.feature !== f.id || p.units.takeda.steps.some(s => s.type === 'flank')) fail[type === 'bridge' ? 'most' : 'brana']++;
    }
  }
  const bridge = w.features.find(f => f.type === 'bridge');
  if (bridge) {
    maps++;
    const sim = makeSim(makeWorld(seed), { fixed: true });
    sim.units = sim.units.filter(u => u.team === 'ally'); // bez nepřátel, jen pohyb
    run(sim, `Všichni přejděte přes ${bridge.name}`, 30);
    if (ids.some(k => sim.byId[k].z > w.riverZ(sim.byId[k].x) - 1.5)) fail.neprekrocil++;
  }
  run(makeSim(makeWorld(seed), { fixed: true }), 'Všichni se schovejte za balvany a až střelec vystřelí, společně zaútočte', 30);
  run(makeSim(makeWorld(seed), { fixed: true }), 'Takeda ať se schová do keře, my dva obejdeme je zprava', 25);
}
fail.prosel = inside;
console.log(`Map s mostem: ${maps}. Selhání:`, fail);
