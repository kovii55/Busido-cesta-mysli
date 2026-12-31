// Rozehraná bitva: po uložení a načtení musí běžet naprosto stejně dál
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { makeWorld } = await import('../src/terrain.js'), { makeSim, applyPlan, step } = await import('../src/sim.js'), { validatePlan, setTeam, ALLIES } = await import('../src/plan.js'), P = await import('../src/planner.js'), M = await import('../src/memory.js'), R = await import('../src/resume.js'), mini = await import('../src/mini.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const same = (a, b, path = '', seen = new Map()) => {
  if (Object.is(a, b) || typeof a === 'function') return true; if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { console.log('rozdíl', path, a, b); return false; }
  if (seen.has(a)) return seen.get(a) === b || (console.log('jiný odkaz', path), false); seen.set(a, b);
  if (a instanceof RegExp) return String(a) === String(b); if (a instanceof Set || a instanceof Map) return same([...a], [...b], path + '*', seen);
  const ka = Object.keys(a).filter(k => !['grid', 'chase', 'sight'].includes(k)), kb = Object.keys(b).filter(k => !['grid', 'chase', 'sight'].includes(k)); if (ka.length !== kb.length) { console.log('klíče', path, ka.filter(k => !kb.includes(k)), kb.filter(k => !ka.includes(k))); return false; }
  return ka.every(k => same(a[k], b[k], `${path}.${k}`, seen));
};
let big = 0, slow = 0, n = 0;
for (const size of [3, 5, 10]) for (let seed = 1; seed <= (size === 10 ? 12 : 25); seed++) {
  const sim = makeSim(makeWorld(seed, { size })); M.scout(sim);
  const d = P.newDraft(); P.selectAll(sim, d, true); if (seed % 3) P.action(sim, d, ['scales', 'wedge', 'line'][seed % 3]); if (seed % 2) P.action(sim, d, 'attack'); else P.tap(sim, d, { point: { x: 2, z: -6 } });
  applyPlan(sim, validatePlan(P.buildPlan(d), sim.world));
  for (let i = 0; i < 40 + seed * 12 && !sim.over; i++) step(sim); M.remember(sim);
  const e = P.newDraft(); P.toggle(sim, e, sim.lineup[1]); P.action(sim, e, 'rocks');
  const root = { sim, drafts: { text: 'á "ž"', plan: e }, quiz: [M.localQuestion(sim, [], M.brief(sim, []))], x: undefined, waiting: null }, t0 = performance.now(), len = R.save({ id: 'a' + seed, v: 'x', kind: 'bitva', size, seed }, root); slow = Math.max(slow, performance.now() - t0); big = Math.max(big, len); n++;
  setTeam(size === 3 ? 10 : 3); const h = R.held(), back = R.load(h); if (ALLIES.length !== size) bad('tym', size); if (!back) { bad('nenacteno', size, seed); continue; }
  if (!same(root, back)) bad('jiny-stav', size, seed);
  if (back.sim.byId[sim.lineup[0]] !== back.sim.units.find(u => u.id === sim.lineup[0])) bad('odkaz');
  if (P.cardHtml(sim, e, false) !== P.cardHtml(back.sim, back.drafts.plan, false)) bad('karta', size, seed);
  for (let i = 0; i < 500; i++) { if (!sim.over) step(sim); if (!back.sim.over) step(back.sim); }
  const pos = s => JSON.stringify(s.units.map(u => [u.id, u.x, u.z, u.hp, u.status])); if (pos(sim) !== pos(back.sim)) bad('jinak-pokracuje', size, seed);
  if (JSON.stringify(sim.log) !== JSON.stringify(back.sim.log)) bad('jiny-denik', size, seed);
}
console.log(`Bitev ${n}, největší záznam ${(big / 1024).toFixed(0)} kB, nejpomalejší uložení ${slow.toFixed(1)} ms`);
// hlavička
{ const h = R.head(); R.save({ ...h, over: true }, null); if (R.held() || !R.head()) bad('dohrana-drzi'); R.clear('jina'); if (!R.head()) bad('smazala-cizi'); R.clear(h.id); if (R.head() || Object.keys(mem).length) bad('nesmazano', Object.keys(mem));
  mem['busido.rozehrano'] = '{"id":"x","kind":"bitva","size":99,"seed":1}'; if (R.held()) bad('nesmysl'); mem['busido.rozehrano'] = 'xx'; if (R.held()) bad('nesmysl2'); delete mem['busido.rozehrano'];
  R.save({ id: 'q', v: 'x', kind: 'bitva', size: 3, seed: 5 }, { sim: makeSim(makeWorld(5)) }); mem['busido.rozehrano.stav'] = mem['busido.rozehrano.stav'].slice(0, 500); if (R.load(R.held()) !== null) bad('rozbity-stav'); R.clear(); }
// minihry
for (const kind of Object.keys(mini.GAMES)) for (let i = 0; i < 15; i++) { const S = { kind, tasks: mini.makeRound(kind, mini.load()), i: 2, scores: [1, 0.5], had: ['x'] }; R.save({ id: 'm', v: 'x', kind: 'mini', game: kind }, { S }); const b = R.load(R.held()); if (!b || !same(S, b.S)) bad('minihra', kind); }
console.log('Selhání:', fail);
