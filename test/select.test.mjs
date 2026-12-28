// Označování ťukáním a čtyři tlačítka (Zpět, Smazat změny, Přeskočit pokyn, Zahodit dosavadní) i v prvním rozkazu
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); };
const same = (a, b) => [...a].sort().join() === [...b].sort().join();
for (const size of [3, 5, 10]) for (let seed = 1; seed <= 20; seed++) {
  const w = makeWorld(seed, { size }), sim = makeSim(w), [a, b, c] = ALLIES;
  applyPlan(sim, validatePlan({ units: {}, formation: { shape: 'column', order: [a, b] } }, w));
  let d = P.newDraft();
  const unit = id => P.tap(sim, d, { unit: id }), oval = () => P.tap(sim, d, { formation: true, squad: P.ovals(sim, d)[0].squad, point: { x: 0, z: 5 } }), is = (l, k) => { if (!same(d.sel, l)) bad(k, size, seed, d.sel.join()); };
  unit(a); unit(b); is([a, b], 'dva členové');
  unit(c); is([a, b, c], 'členové a volný'); unit(b); is([a, c], 'odznačit');
  d = P.newDraft(); oval(); is([a, b], 'ovál'); unit(c); is([a, b, c], 'ovál a volný');
  d = P.newDraft(); for (const id of ALLIES) unit(id); is(ALLIES, 'všichni jeden po druhém');
  d = P.newDraft(); unit(c); oval(); if (!d.units[c]) bad('do oválu s označeným = jít tam', size, seed);
  // první rozkaz
  const s1 = makeSim(w); d = P.newDraft();
  const html = P.cardHtml(s1, d, true), order = [...html.matchAll(/data-act="([a-z:_]+)"/g)].map(m => m[1]);
  if (order.slice(0, 5).join() !== 'undo,reset,skip,fresh,attack') bad('pořadí tlačítek', order.slice(0, 6).join());
  if (html.indexOf('data-act="undo"') !== html.lastIndexOf('data-act="undo"')) bad('dvakrát');
  P.tap(s1, d, { unit: a }); if (!P.cardHtml(s1, d, true).includes('Zrušit označení')) bad('text zrušit');
  P.action(s1, d, 'skip'); if (!/není co/.test(d.msg)) bad('prázdné přeskočit', d.msg);
  P.action(s1, d, 'fresh'); if (!/není co/.test(d.msg)) bad('prázdné zahodit', d.msg);
  P.tap(s1, d, { point: { x: 0, z: 9 } }); P.tap(s1, d, { point: { x: 5, z: 9 } }); P.action(s1, d, 'attack');
  if (d.units[a].length !== 3) bad('tři kroky', JSON.stringify(d.units[a]));
  P.action(s1, d, 'skip'); if (d.units[a].length !== 2 || d.units[a][0].point.x < 4) bad('přeskočit', JSON.stringify(d.units[a]));
  P.action(s1, d, 'undo'); if (d.units[a].length !== 3) bad('zpět');
  P.action(s1, d, 'fresh'); if (d.units[a].some(s => s.type !== 'hold_position')) bad('zahodit', JSON.stringify(d.units[a]));
  P.tap(s1, d, { point: { x: 2, z: 9 } }); applyPlan(s1, validatePlan(P.buildPlan(d), w)); for (let i = 0; i < 160; i++) { s1.over = null; step(s1); }
  if (Math.hypot(s1.byId[a].x - 2, s1.byId[a].z - 9) > 3 && !/Bojuje|Brání/.test(s1.byId[a].status)) bad('po zahození jde', size, seed, s1.byId[a].status);
  P.action(s1, d, 'reset'); if (Object.keys(d.units).length) bad('smazat');
}
console.log('Selhání:', fail);
