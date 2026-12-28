// Drží formace pospolu? Skutečná bitva s nepřáteli, různé tvary, úkoly a velikosti.
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, offSlot, formationIn } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
const N = +process.argv[2] || 40, why = {}, total = {};
let worst = 0;
for (const size of [3, 5, 10]) for (const shape of ['column', 'wedge', 'line', ...(size > 3 ? ['circle', 'scales'] : [])]) for (const task of ['move', 'engage', 'far']) {
  let far = 0, all = 0, sum = 0, maxGap = 0;
  for (let i = 1; i <= N; i++) {
    const w = makeWorld(i * 17 + size, { size }), sim = makeSim(w), gate = w.features.find(f => f.type === 'torii');
    const steps = task === 'engage' ? [{ type: 'engage', target: 'nearest' }] : task === 'move' ? [{ type: 'move_to', point: { x: (i % 5 - 2) * 5, z: 4 } }] : [{ type: 'move_to', feature: gate.id }];
    applyPlan(sim, validatePlan({ formation: { shape, order: [...ALLIES], spacing: 1.7 }, units: { velitel: { steps } } }, w));
    for (let t = 0; t < 40 && !sim.over; t += 0.05) {
      step(sim); if (t < 6) continue;
      for (const id of ALLIES) {
        const u = sim.byId[id]; if (u.hp <= 0 || u.queue[u.step]?.type !== 'formation_follow') continue;
        const e = offSlot(sim, id); if (e === null) continue;
        all++; sum += e; if (e > 2.5) { far++; const k = u.status.replace(/:.*|\d+.*/, ''); why[k] = (why[k] ?? 0) + 1; }
      }
    }
  }
  total[`${size} ${shape} ${task}`] = [(far / all * 100).toFixed(1) + ' %', (sum / all).toFixed(2) + ' m']; worst = Math.max(worst, far / all);
}
console.log(total); console.log('Kdy jsou mimo místo:', why); console.log('Nejhorší podíl času mimo formaci (nad 2,5 m):', (worst * 100).toFixed(1), '%');
