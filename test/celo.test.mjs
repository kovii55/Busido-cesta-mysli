// Kdo je „v čele“: 1. nejblíž přednímu okraji v okně formace, 2. nejvíc ve středu, 3. ze střelců a bojovníků nablízko jen ti nablízko, 4. náhodně
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn, WEAPONS } from '../src/sim.js';
import { SHAPES, crown, paper, numbers, layout } from '../src/formations.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { understand } from '../src/understand.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, ids = 'abcdefghij'.split(''), gun = id => 'begi'.includes(id);
const rules = (f, lead) => { const at = paper(f, f.order), p = Object.fromEntries(f.order.map((id, i) => [id, at[i]])), top = Math.min(...at.map(q => q.back)), s = at.map(q => q.side), mid = (Math.min(...s) + Math.max(...s)) / 2; let l = f.order.filter(id => p[id].back < top + 0.05); const near = Math.min(...l.map(id => Math.abs(p[id].side - mid))); l = l.filter(id => Math.abs(p[id].side - mid) < near + 0.05); const m = l.filter(id => !gun(id)); return (m.length ? m : l).includes(lead); };
for (const shape of Object.keys(SHAPES).filter(k => k !== 'custom')) for (let n = 2; n <= 10; n++) for (let r = 0; r < n; r++) { const order = [...ids.slice(r, n), ...ids.slice(0, r)], was = { shape, order, spacing: 1.7 }, a = Object.fromEntries(paper(was).map((p, i) => [order[i], p])), f = crown(was, gun, r);
  if (!rules(f, f.order[0])) bad('špatné čelo', shape, order.join(''), f.order[0]); if (numbers(f).join() !== order.join()) bad('změnila se čísla', shape, order.join('')); if (Math.min(...layout(f).map(p => p.back)) < -0.06) bad('někdo stojí před čelem', shape, order.join(''));
  const b = paper(f, f.order); f.order.forEach((id, i) => { if (Math.abs(b[i].back - a[id].back) + Math.abs(b[i].side - a[id].side) > 0.01) bad('změnilo se místo', shape, n, id); }); }
{ const pick = new Set(); for (let k = 0; k < 40; k++) pick.add(crown({ shape: 'crane', order: ['a', 'c', 'd', 'f', 'h'], spacing: 1.7 }, gun, k).order[0]); if (pick.size !== 2) bad('mezi rovnocennými nerozhoduje náhoda', [...pick]); }
{ const own = { shape: 'custom', order: ['a', 'b', 'c'], spacing: 1.7, slots: { a: { back: 2, side: 0 }, b: { back: 0, side: 1 }, c: { back: 0, side: -1 } } }; if (crown(own, gun).order[0] !== 'c') bad('vlastní tvar: střelec v čele'); if (crown({ ...own, head: 'b' }, gun).order[0] !== 'b') bad('ručně určené čelo'); }
// v bitvě: formace z tlačítek i z textu má čelo podle pravidel a jde za ním
for (let seed = 1; seed <= 12; seed++) for (const size of [3, 5]) {
  const w = makeWorld(seed, { size }), s = makeSim(w), d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, 'crane'); P.action(s, d, 'deselect'); P.selectAll(s, d, true); P.action(s, d, 'attack'); applyPlan(s, validatePlan(P.buildPlan(d), w));
  const f = formationIn(s, s.byId.velitel.squad), L = s.byId[f.order[0]], front = layout(f).map((p, i) => [p.back, f.order[i]]).filter(p => p[0] < 0.05).map(p => p[1]); if (WEAPONS[L.weapon].ranged && front.some(id => !WEAPONS[s.byId[id].weapon].ranged)) bad('střelec v čele křídel', seed, size); if (L.queue[L.step]?.type !== 'engage') bad('čelo neútočí', seed, size, L.queue[L.step]);
  for (const id of f.order.slice(1)) if (s.byId[id].queue.at(-1)?.type !== 'formation_follow') bad('nejde s formací', seed, id); for (let i = 0; i < 200 && !s.over; i++) step(s);
}
{ const w = makeWorld(3), s = makeSim(w), d = P.newDraft(), r = await understand({ sim: s, d, text: 'Utvořte jeřábí křídla, Takeda v čele, a zaútočte.', s: { provider: 'offline' } }); P.mergePlan(s, d, r.plan); applyPlan(s, validatePlan(P.buildPlan(d), w)); const f = formationIn(s, 0); if (f?.order[0] !== 'takeda' || s.byId.takeda.queue[0].type !== 'engage') bad('jmenované čelo z textu', f?.order, s.byId.takeda.queue); }
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
