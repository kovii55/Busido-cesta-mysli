// Tvrze: jsou dosažitelné, vyjde se na ně jen po schodech, střelci nahoře jsou krytí
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, fortOf } from '../src/sim.js';
import { makeGrid, findPath, walkable } from '../src/nav.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, stat = {};
const go = (sim, sec) => { for (let t = 0; t < sec; t += 0.05) { sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10; u.z = -19; u.cooldown = 1e9; u.lurk = false; } }); step(sim); } };
const N = +process.env.N || 60;
for (const size of [3, 5, 10]) for (let seed = 1; seed <= N; seed++) {
  const w = makeWorld(seed, { size }); const s = stat[size] ??= { map: 0, tower: 0, broken: 0, north: 0 }; s.map++;
  for (const f of w.forts) {
    s[f.kind]++; if (f.z < 0) s.north++;
    const g = makeGrid(w), from = { x: 0, z: 13 }, path = findPath(g, from, f.spots[0]), end = path.at(-1);
    if (!end || Math.hypot(end.x - f.spots[0].x, end.z - f.spots[0].z) > 0.2) { bad('nedosazitelna', size, seed, f.kind); continue; }
    let a = from, jump = 0; for (const p of path) { const n = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 0.1); let h0 = w.height(a.x, a.z); for (let i = 1; i <= n; i++) { const x = a.x + (p.x - a.x) * i / n, z = a.z + (p.z - a.z) * i / n, h = w.height(x, z); if (Math.abs(x - f.x) < 7 && Math.abs(z - f.z) < 6 && !w.crossings.some(c => Math.abs(x - c.x) < 3)) jump = Math.max(jump, Math.abs(h - h0)); h0 = h; } a = p; }
    if (jump > 0.3) bad('skok-pres-zed', size, seed, jump.toFixed(2));
    for (const q of f.spots) if (!walkable(g, q.x, q.z)) bad('misto-nahore', size, seed);
    if (seed > 25) continue;
    // celá formace vyjde nahoru a zase dolů
    const sim = makeSim(w), d = P.newDraft(), feat = w.features.find(q => q.id === f.id); P.selectAll(sim, d); P.action(sim, d, 'wedge'); P.tap(sim, d, { feature: feat }); applyPlan(sim, validatePlan(P.buildPlan(d), w)); go(sim, 60);
    const up = ALLIES.filter(id => fortOf(sim, sim.byId[id])?.id === f.id).length; if (up < Math.min(size, 9)) bad('nevysli', size, seed, f.kind, up, ALLIES.map(id => sim.byId[id].x.toFixed(1) + ',' + sim.byId[id].z.toFixed(1)).join(' '));
    const e = P.newDraft(); P.selectAll(sim, e); P.tap(sim, e, { point: { x: 0, z: 15 } }); applyPlan(sim, validatePlan(P.buildPlan(e), w)); go(sim, 60);
    if (ALLIES.some(id => fortOf(sim, sim.byId[id])) || Math.hypot(sim.byId.velitel.x, sim.byId.velitel.z - 15) > 3) bad('nesesli', size, seed, f.kind, ALLIES.map(id => { const u = sim.byId[id]; return id + ' ' + u.x.toFixed(1) + ',' + u.z.toFixed(1) + ' ' + u.status + ' ' + (fortOf(sim, u) ? 'NAHORE' : ''); }).join(' | '), JSON.stringify([f.x0, f.x1, f.z0, f.z1, f.stairs]));
    if (sim.formation?.order.length !== size) bad('formace', sim.formation);
    const t = parseOrder('Hattori ať obsadí tvrz.', makeSim(w)); if (t.units.hattori?.steps[0]?.type !== 'move_to' || !/^fort/.test(t.units.hattori.steps[0].feature)) bad('text', t.units);
  }
}
console.log(JSON.stringify(stat), 'Selhání:', fail);
