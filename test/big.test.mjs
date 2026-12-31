// Velké bitvy: 5 a 10 bojovníků, tvary formací, oddíly, střelba za chůze, rychlost výpočtu
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn, WEAPONS, membersOf } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { SHAPES, SQUADS, layout } from '../src/formations.js';
import * as P from '../src/planner.js';

const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4 && x.length) console.log(k, ...x); };
const calm = sim => sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10 * 0.9; u.z = -19; u.cooldown = 1e9; u.lurk = false; } });
const go = (sim, sec, each) => { for (let t = 0; t < sec; t += 0.05) { calm(sim); step(sim); each?.(); } };
const plan = (sim, raw) => applyPlan(sim, validatePlan(raw, sim.world));
// odpověď AI jde ve hře vždy přes plánovač
const ai = (sim, raw) => { const d = P.newDraft(); P.mergePlan(sim, d, validatePlan(raw, sim.world), {}); applyPlan(sim, validatePlan(P.buildPlan(d), sim.world)); };
const formOf = (sim, id) => formationIn(sim, sim.byId[id].squad);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

for (const size of [5, 10]) for (let seed = 1; seed <= 30; seed++) {
  const world = makeWorld(seed, { size });
  if (makeSim(world).units.length !== size * 2) bad('pocet');
  for (const shape of Object.keys(SHAPES)) {
    if (shape === 'custom') continue;
    const sim = makeSim(world);
    plan(sim, { units: { velitel: { steps: [{ type: 'move_to', point: { x: seed % 2 ? 7 : -7, z: 9 } }] } }, formation: { shape, order: [...ALLIES], spacing: 1.7 } });
    go(sim, shape === 'crane' && size === 10 ? 80 : 35); // deset lidí v křídlech je 15 m napříč, mezi balvany to trvá
    const lead = sim.byId.velitel, f = sim.formation;
    if (!f || f.order.length !== size) { bad('rozpad-' + shape, seed, size); continue; }
    if (world.forts.some(q => d2(q, lead) < 7)) continue; // u tvrze se řady přizpůsobí zdem
    const goal = lead.fits?.p ?? { x: seed % 2 ? 7 : -7, z: 9 }; if (d2(goal, { x: seed % 2 ? 7 : -7, z: 9 }) > 9 || d2(lead, goal) > 3) bad('nedosel', shape, seed, size, lead.status, lead.x, lead.z);
    // většina stojí tam, kde má (balvany a stromy smějí někoho odstrčit)
    const h = shape === 'column' || shape === 'double' ? null : lead.course, slots = layout(f);
    const off = f.order.filter((id, i) => {
      const u = sim.byId[id], p = slots[i];
      if (!i) return false;
      if (h === null) return d2(u, lead) > 1.7 * i + 2;
      return d2(u, { x: lead.x - Math.sin(h) * 1.7 * p.back + Math.cos(h) * 1.7 * p.side, z: lead.z - Math.cos(h) * 1.7 * p.back - Math.sin(h) * 1.7 * p.side }) > 2.2;
    });
    if (off.length > size * 0.4) bad('tvar-' + shape, seed, size, off.length);
  }
}
// oddíly: každý svou formaci a svůj cíl
for (let seed = 1; seed <= 40; seed++) {
  const sim = makeSim(makeWorld(seed, { size: 10 }));
  ai(sim, { squads: { A: ['velitel', 'hattori', 'takeda', 'sanada'], B: ['kiso', 'uesugi', 'mori'], C: ['asano', 'nagao', 'ikeda'] },
    formations: { A: { shape: 'crane', order: ['velitel', 'hattori', 'takeda', 'sanada'] }, B: { shape: 'column', order: ['uesugi', 'kiso', 'mori'] } },
    units: { velitel: { steps: [{ type: 'move_to', point: { x: -9, z: 9 } }] }, uesugi: { steps: [{ type: 'move_to', point: { x: 9, z: 9 } }] }, 'asano, nagao,ikeda': { steps: [{ type: 'take_cover' }, { type: 'hold_position' }] } } });
  if (membersOf(sim, sim.byId.uesugi.squad).length !== 3 || formOf(sim, 'uesugi')?.order.join() !== 'uesugi,kiso,mori' || formOf(sim, 'velitel')?.shape !== 'crane') bad('oddily', seed);
  go(sim, 30);
  if (d2(sim.byId.velitel, { x: -9, z: 9 }) > 3 || d2(sim.byId.uesugi, { x: 9, z: 9 }) > 3) bad('oddily-cil', seed);
  if (d2(sim.byId.mori, sim.byId.uesugi) > 6 || d2(sim.byId.sanada, sim.byId.velitel) > 7) bad('oddily-drzi', seed);
  if (['asano', 'nagao', 'ikeda'].some(id => !sim.byId[id].hide)) bad('oddil-kryt', seed);
  // rozkaz jednomu oddílu nechá druhý být; přesun mezi oddíly
  ai(sim, { units: { uesugi: { steps: [{ type: 'move_to', point: { x: 3, z: 12 } }] } } });
  if (formOf(sim, 'uesugi')?.order.length !== 3 || formOf(sim, 'velitel')?.order.length !== 4) bad('nezavisle', seed);
  go(sim, 20); ai(sim, { squads: { [SQUADS[sim.byId.velitel.squad]]: ['mori'] }, units: {} }); go(sim, 25); // k formaci se přidá, z původní odejde
  if (formOf(sim, 'uesugi')?.order.join() !== 'uesugi,kiso' || !formOf(sim, 'velitel')?.order.includes('mori') || !['velitel', 'mori'].includes(formOf(sim, 'velitel').order[0])) bad('presun', seed, formOf(sim, 'uesugi'), formOf(sim, 'velitel'));
}
// střelec pálí za chůze
let shots = 0, walks = 0;
for (let seed = 1; seed <= 100; seed++) {
  const sim = makeSim(makeWorld(seed)); sim.byId.velitel.weapon = 'jumi';
  const v = sim.byId.velitel, e = sim.byId.e_kat;
  plan(sim, { units: { velitel: { steps: [{ type: 'move_to', point: { x: 12, z: 13 } }, { type: 'move_to', point: { x: -12, z: 13 } }] } } });
  let moved = false, shot = false;
  for (let t = 0; t < 12; t += 0.05) { calm(sim); e.x = 0; e.z = 1; e.hp = 100; e.lurk = false; const x = v.x; step(sim); if (Math.abs(v.x - x) > 0.01) moved = true; if (sim.events.some(q => q.type === 'shot' && q.src === 'velitel')) shot = true; }
  walks++; if (shot && moved) shots++;
}
if (shots < 90) bad('strelba-za-chuze', shots);
// celé bitvy 10 na 10 a čas výpočtu
let ms = 0, secs = 0, left = 0; const res = { win: 0, loss: 0, nic: 0 };
for (let seed = 1; seed <= 20; seed++) {
  const sim = makeSim(makeWorld(seed, { size: 10 }));
  plan(sim, { units: { velitel: { steps: [{ type: 'engage', target: 'nearest' }] } }, formation: { shape: 'scales', order: [...ALLIES] } });
  const t0 = performance.now(); let t = 0;
  for (; t < 150 && !sim.over; t += 0.05) step(sim);
  ms += performance.now() - t0; secs += t; res[sim.over ?? 'nic']++; left += sim.units.filter(u => u.team === 'ally' && u.hp > 0).length;
}
console.log(`Za chůze střílel ${shots}/${walks} · bitvy 10v10 ${JSON.stringify(res)} · ${(ms / secs).toFixed(1)} ms výpočtu na sekundu boje, průměrně ${(secs / 20).toFixed(0)} s, přežije ${(left / 20).toFixed(1)}`);
console.log('Selhání:', fail);
