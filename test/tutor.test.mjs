// Tutoriál: přehledná mapa, vedený rozkaz vede k výhře i s malými odchylkami, otázce rozumí hra bez AI ve všech hotových jazycích
globalThis.document = { createElement: () => ({}) };
const { makeWorld } = await import('../src/terrain.js'), { makeSim, applyPlan, step } = await import('../src/sim.js'), { validatePlan, ALLIES } = await import('../src/plan.js'), P = await import('../src/planner.js'), T = await import('../src/tutor.js'), M = await import('../src/memory.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); }, fresh = () => { const w = makeWorld(T.SEED, { size: 3 }), s = makeSim(w, { fixed: true }); T.arrange(s); return { w, s }; };
{ const { w, s } = fresh(); if (w.river || w.features.some(f => /tvrz|hora/.test(f.name))) bad('nepřehledná mapa', w.features.map(f => f.name)); if (s.units.filter(u => u.team === 'enemy').length !== 3 || s.intel.length !== 2) bad('jiné zadání', s.intel); }
let won = 0, n = 0; for (const x of [-5, 0, 5]) for (const z of [9, 6, 3, 0]) for (const wait of [1, 0]) {
  const { w, s } = fresh(), d = P.newDraft(), all = () => { P.action(s, d, 'deselect'); P.selectAll(s, d, true); };
  all(); P.action(s, d, 'wedge'); all(); P.tap(s, d, { point: { x, z } }); if (wait) { all(); P.action(s, d, 'wait:enemy_near'); } all(); P.action(s, d, 'attack'); applyPlan(s, validatePlan(P.buildPlan(d), w));
  for (let t = 0; t < 120 && !s.over; t += 0.05) step(s); n++; if (s.over === 'win') won++; else console.log('prohra', x, z, wait, s.over, ALLIES.map(id => Math.round(s.byId[id].hp)).join());
}
if (won < n * 0.9) bad('vedený rozkaz prohrává', won, n);
{ const { s } = fresh(), q = T.question(s), g = a => M.localGrade(s, q, a).score; for (const a of ['Napočítal tři, lučištník je vlevo.', 'Three, on the left', 'Traja, vľavo', 'Drei, links', '3, vlevo']) if (g(a) !== 100) bad('správná odpověď neuznaná', a, g(a)); for (const a of ['pět, vpravo', 'nevím', 'five, right']) if (g(a) > 0) bad('špatná odpověď uznaná', a, g(a)); }
console.log(`výher ${won} z ${n}`, 'Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
