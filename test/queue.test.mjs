// Formace, rozpuštění, oddělení a následování jsou jen další krok v seznamu; nic předchozího nemažou
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import { SHAPES } from '../src/formations.js';
import * as P from '../src/planner.js';

const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); };
const commit = (sim, d) => applyPlan(sim, validatePlan(P.buildPlan(d), sim.world));
const go = (sim, sec) => { for (let t = 0; t < sec; t += 0.05) { sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10; u.z = -19; u.cooldown = 1e9; u.lurk = false; } }); step(sim); } };
const types = (sim, id) => sim.byId[id].queue.slice(sim.byId[id].step).map(s => s.type).join();
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const say = (sim, d, t) => { const l = parseOrder(t, sim, d.cmd), p = validatePlan(l, sim.world); if (l.solo.length) p.solo = l.solo; P.mergePlan(sim, d, p, { append: id => l.append || !!d.units[id] }); };
const N = +process.env.N || 40;
for (let seed = 1; seed <= N; seed++) {
  // 1) rozdělaná práce, potom formace
  let sim = makeSim(makeWorld(seed)), d = P.newDraft();
  P.toggle(sim, d, 'velitel'); P.tap(sim, d, { point: { x: -13, z: 14 } });
  P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 13, z: 14 } }); commit(sim, d); go(sim, 1);
  d = P.newDraft(); P.selectAll(sim, d); P.action(sim, d, 'wedge'); P.tap(sim, d, { point: { x: 0, z: 9 } }); commit(sim, d);
  if (types(sim, 'velitel') !== 'move_to,form_up,move_to' || types(sim, 'takeda') !== 'move_to,form_up' || types(sim, 'hattori') !== 'form_up') bad('formace-krok', types(sim, 'velitel'), types(sim, 'takeda'), types(sim, 'hattori'));
  let west = 0, east = 0;
  for (let k = 0; k < 70; k++) { go(sim, 1); west = Math.min(west, sim.byId.velitel.x); east = Math.max(east, sim.byId.takeda.x); }
  if (west > -10 || east < 10) bad('nedošli', seed, west, east);
  if (sim.formation?.shape !== 'wedge' || sim.formation.order.length !== 3 || far(sim.byId.velitel, { x: 0, z: 9 }) > 2.5) bad('nevznikla', seed, sim.formation, types(sim, 'velitel'), types(sim, 'hattori'));
  // 2) formace na cestě: změna tvaru, rozpuštění
  d = P.newDraft(); P.selectAll(sim, d); P.tap(sim, d, { point: { x: 10, z: 14 } }); P.tap(sim, d, { point: { x: -10, z: 14 } }); commit(sim, d); go(sim, 1);
  d = P.newDraft(); P.selectAll(sim, d); P.action(sim, d, 'column'); commit(sim, d);
  if (sim.formation?.shape !== 'wedge') bad('zmena-hned', sim.formation);
  if (P.formationOf(sim, P.newDraft())?.shape !== 'column') bad('budouci-tvar');
  go(sim, 60); if (sim.formation?.shape !== 'column' || sim.byId.velitel.x > -8) bad('zmena-potom', seed, sim.formation?.shape, sim.byId.velitel.x, types(sim, 'velitel'));
  d = P.newDraft(); P.selectAll(sim, d); P.tap(sim, d, { point: { x: 8, z: 14 } }); commit(sim, d); go(sim, 1);
  d = P.newDraft(); P.toggle(sim, d, 'hattori'); P.action(sim, d, 'detach'); P.tap(sim, d, { point: { x: -14, z: 15 } }); commit(sim, d); go(sim, 2);
  if (sim.formation?.order.length !== 3) bad('oddeleni-hned', seed, types(sim, 'hattori'));
  go(sim, 45); if (sim.formation?.order.join() !== 'velitel,takeda' || far(sim.byId.hattori, { x: -14, z: 15 }) > 3) bad('oddeleni', seed, sim.formation?.order, types(sim, 'hattori'), sim.byId.hattori.x);
  // 3) psaný rozkaz
  sim = makeSim(makeWorld(seed)); d = P.newDraft(); P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 13, z: 15 } }); commit(sim, d); go(sim, 1);
  d = P.newDraft(); say(sim, d, 'Seřaďte se za sebou, Velitel první, Hattori druhý a Takeda třetí'); commit(sim, d);
  if (types(sim, 'takeda').split(',')[0] !== 'move_to' || sim.formation) bad('text-formace', types(sim, 'takeda'), sim.formation);
  go(sim, 40); if (sim.formation?.order.join() !== 'velitel,hattori,takeda') bad('text-vznik', seed, sim.formation, ALLIES.map(id => types(sim, id)));
  // 4) jeden za druhým s nastavenou vzdáleností, až po vlastním úkolu
  sim = makeSim(makeWorld(seed)); d = P.newDraft();
  P.toggle(sim, d, 'hattori'); P.tap(sim, d, { point: { x: -10, z: 15 } }); P.action(sim, d, 'follow'); P.action(sim, d, 'behind:takeda'); P.action(sim, d, 'followmore'); P.action(sim, d, 'followok');
  P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 12, z: 14 } }); P.tap(sim, d, { point: { x: 0, z: 14 } });
  P.action(sim, d, 'follow'); P.action(sim, d, 'behind:hattori'); P.action(sim, d, 'followok'); if (!/dokola/.test(d.msg)) bad('kruh', d.msg); P.action(sim, d, 'followno');
  commit(sim, d); if (types(sim, 'hattori') !== 'move_to,follow_group') bad('nasledovani', types(sim, 'hattori'));
  go(sim, 60); const gap = far(sim.byId.hattori, sim.byId.takeda); if (gap < 3 || gap > 6.5) bad('odstup', seed, gap.toFixed(1), sim.byId.hattori.status);
}
for (let seed = 1; seed <= Math.min(25, N); seed++) { // oddíl B za oddílem A
  const sim = makeSim(makeWorld(seed, { size: 10 })); let d = P.newDraft();
  for (const id of ['kiso', 'mori', 'asano', 'ikeda']) P.toggle(sim, d, id);
  P.action(sim, d, 'move:1'); P.action(sim, d, 'column'); P.action(sim, d, 'follow'); P.action(sim, d, 'behind:0'); P.action(sim, d, 'followmore'); P.action(sim, d, 'followmore'); P.cardHtml(sim, d, true); P.action(sim, d, 'followok');
  P.action(sim, d, 'squad:0'); P.selectAll(sim, d); P.action(sim, d, 'column'); P.tap(sim, d, { point: { x: 12, z: 15 } }); P.tap(sim, d, { point: { x: -12, z: 14 } });
  if (P.ovals(sim, d).length !== 2) bad('dva-ovaly', P.ovals(sim, d)); commit(sim, d);
  let close = 0; for (let k = 0; k < 60; k++) { go(sim, 1); const last = sim.byId[formationIn(sim, 0).order.at(-1)], g = far(sim.byId.kiso, last); if (k > 25 && g > 3 && g < 9.5) close++; }
  if (close < 28 || formationIn(sim, 1)?.order.length !== 4) bad('oddil-za-oddilem', seed, close, formationIn(sim, 1), types(sim, 'kiso'));
}
{ // totéž slovem
  const sim = makeSim(makeWorld(5, { size: 10 })); let d = P.newDraft(); say(sim, d, 'Rozdělte se na dva oddíly.'); commit(sim, d); go(sim, 1);
  d = P.newDraft(); say(sim, d, 'Oddíl B ať jde za oddílem A 7 metrů'); commit(sim, d);
  const b = ALLIES.filter(id => sim.byId[id].squad === 1); if (!b.length || !b.every(id => sim.byId[id].queue.at(-1)?.type === 'follow_group' && sim.byId[id].queue.at(-1).gap === 7) || ALLIES.some(id => sim.byId[id].squad === 0 && types(sim, id).includes('follow_group'))) bad('slovem', ALLIES.map(id => types(sim, id)));
}
// 5) náhodné klikání: nikdo se nesmí zaseknout v čekání na společný krok
const rnd = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 2 ** 32);
const RUNS = +process.argv[2] || 250, ONLY = process.argv[3]?.split(',').map(Number);
let stuck = 0, runs = 0, keysLeft = 0;
for (let seed = 1; seed <= RUNS; seed++) {
  if (ONLY && !ONLY.includes(seed)) continue;
  const r = rnd(seed * 7919), size = [3, 5, 10][seed % 3], sim = makeSim(makeWorld(seed, { size })), log = [];
  for (let pause = 0; pause < 6; pause++) {
    const d = P.newDraft(pause % 3 === 2 ? 'velitel' : null, pause % 3 === 2 ? sim.byId.velitel.squad : 0), acts = ['wedge', 'column', 'line', 'disband', 'detach', 'wait:enemy_near', 'rocks', 'wait:any_fires', 'skip', 'fresh', 'undo', 'quiet', 'wider', 'deselect', 'all', 'follow', 'text', ...(size > 3 ? ['move:1', 'squad:1', 'squad:0', 'move:0'] : [])];
    for (let k = 0; k < 9; k++) {
      const x = r(), a = acts[Math.floor(r() * acts.length)];
      if (x < 0.35) { P.tap(sim, d, { point: { x: r() * 30 - 15, z: 6 + r() * 11 } }); log.push('bod'); }
      else if (x < 0.55) { const id = ALLIES[Math.floor(r() * ALLIES.length)]; P.toggle(sim, d, id); log.push(id); }
      else if (a === 'all') { P.selectAll(sim, d); log.push('vsichni'); }
      else if (a === 'text') { const t = ['Seřaďte se do klínu', 'Všichni za balvany', 'Rozpusťte formaci', 'Hattori jdi k bráně', 'Takeda se oddělí od formace'][Math.floor(r() * 5)]; say(sim, d, t); log.push(t); }
      else if (a === 'follow') { const w = r() < 0.5 ? ALLIES[Math.floor(r() * ALLIES.length)] : Math.floor(r() * 2); P.action(sim, d, 'follow'); if (d.follow) { P.action(sim, d, 'behind:' + w); P.action(sim, d, 'followok'); if (d.follow) P.action(sim, d, 'followno'); } log.push('za ' + w); }
      else if (a !== 'detach' || !d.cmd) { P.action(sim, d, a); log.push(a); }
    }
    P.describeAll(sim, d); P.cardHtml(sim, d, false); P.routes(sim, d, false); P.ovals(sim, d);
    if (d.quiet) P.action(sim, d, 'quiet');
    commit(sim, d); log.push('|'); go(sim, 4);
  }
  go(sim, 100); runs++;
  const hang = ALLIES.filter(id => sim.byId[id].queue[sim.byId[id].step]?.type === 'form_up');
  const waits = ALLIES.some(id => sim.byId[id].queue.slice(sim.byId[id].step).some(s => ['wait_until', 'follow_group'].includes(s.type)));
  if (hang.length && !waits && !sim.over) { stuck++; if (stuck < 4) console.log('zaseklo', seed, size, hang, ALLIES.map(id => id + ':' + types(sim, id)).join(' | '), '\n', log.join(' ')); }
  for (let k = 0; k < 3; k++) { const f = formationIn(sim, k); if (f && new Set(f.order).size !== f.order.length) bad('dvakrat', f); }
}
console.log(`Náhodné hry: ${runs}, zaseknuté ${stuck}`);
if (stuck) fail.zasek = stuck;
console.log('Selhání:', fail);
