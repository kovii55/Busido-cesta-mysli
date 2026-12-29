// Bitva dvou hráčů bez sítě: dvě simulace si vyměňují zprávy se zpožděním
import { makeWorld, isSolid } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { pack, unpack, weaponsOf, takeWeapons } from '../src/duel.js';
import { validatePlan, ALLIES } from '../src/plan.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); }, end = {};
for (let seed = 1; seed <= +(process.env.N ?? 30); seed++) for (const size of [3, 5, 10]) {
  const w = { a: makeWorld(seed, { size, duel: 'a' }), b: makeWorld(seed, { size, duel: 'b' }) };
  for (let x = -19; x < 20; x += 0.7) for (let z = -19; z < 20; z += 0.7) {
    if (isSolid(w.a, x, z) !== isSolid(w.b, -x, -z)) bad('soumernost', seed, size, x, z);
    if (Math.abs(w.a.height(x, z) - w.b.height(-x, -z)) > 0.01) bad('vyska', seed, size, x.toFixed(1), z.toFixed(1));
  }
  if (w.a.features.filter(f => f.type === 'boulder' && f.z > 0).length < size / 2) bad('balvany', seed, size);
  const s = { a: makeSim(w.a), b: makeSim(w.b) }, box = { a: [], b: [] }, LAG = 3;
  takeWeapons(s.a, weaponsOf(s.b)); takeWeapons(s.b, weaponsOf(s.a));
  for (const k of ['a', 'b']) { const v = k === 'a' ? 'attack' : 'rocks', units = {}; ALLIES.forEach(id => units[id] = { steps: v === 'attack' ? [{ type: 'engage', target: 'nearest' }] : [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires_or_near' } }, { type: 'engage', target: 'nearest' }] }); applyPlan(s[k], validatePlan({ units }, w[k])); }
  for (let i = 0; i < 2600 && !(s.a.over && s.b.over); i++) for (const [k, o] of [['a', 'b'], ['b', 'a']]) {
    step(s[k]);
    if (i % 2 === 0) box[o].push([i + LAG, JSON.stringify(pack(s[k]))]);
    while (box[k][0]?.[0] <= i) unpack(s[k], JSON.parse(box[k].shift()[1]));
  }
  const r = `${s.a.over}/${s.b.over}`; end[r] = (end[r] ?? 0) + 1;
  if (!['win/loss', 'loss/win', 'null/null'].includes(r)) bad('vysledek', seed, size, r);
  if (r === 'null/null') console.log('nedobojováno', seed, size, s.a.t.toFixed(0), s.a.units.map(u => u.id + Math.round(u.hp) + ' ' + u.status).join('; ').slice(0, 300));
}
console.log(end, 'Selhání:', fail);
