// Bod na mapě je kruh: kdo dojde, ten se zastaví a netočí se okolo (4.8). Za úkrytem totéž. Bojovník nablízko se nenechá vylákat daleko z trasy.
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), S = await import('../src/sim.js'), { validatePlan, setTeam, ALLIES } = await import('../src/plan.js'), P = await import('../src/planner.js'), { nearestFree } = await import('../src/nav.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), N = Math.min(20, +process.env.N || 8);
const all = (s, d) => P.selectAll(s, d, true), each = (s, d, f) => { for (const id of ALLIES) { P.action(s, d, 'deselect'); P.toggle(s, d, id); f(); } };
// far = jak daleko smí být střed skupiny od bodu, big = formace: deset lidí se mezi překážkami srovnává déle, zastavit se ale musí vždycky
const CASES = {
  'bez boje na místo': [(s, d, p) => { P.action(s, d, 'quiet'); all(s, d); P.tap(s, d, { point: p }); }, 3.5],
  'bez boje, každý sám': [(s, d, p) => each(s, d, () => { d.quiet = true; P.tap(s, d, { point: p }); }), 3.5],
  'chůze a drž': [(s, d, p) => { all(s, d); P.tap(s, d, { point: p }); P.action(s, d, 'hold'); }, 3.5],
  'každý chůze a drž': [(s, d, p) => each(s, d, () => { P.tap(s, d, { point: p }); P.action(s, d, 'hold'); }), 3.5],
  'jen drž': [(s, d) => { all(s, d); P.action(s, d, 'hold'); }, 3.5],
  'klín bez boje na místo': [(s, d, p) => { all(s, d); P.action(s, d, 'wedge'); P.action(s, d, 'quiet'); all(s, d); P.tap(s, d, { point: p }); }, 5, true],
  'klín a drž': [(s, d, p) => { all(s, d); P.action(s, d, 'wedge'); P.tap(s, d, { point: p }); P.action(s, d, 'hold'); }, 5, true],
};
for (const [name, [give, far, big]] of Object.entries(CASES)) for (const size of [3, 5, 10]) for (let seed = 1; seed <= N; seed++) {
  setTeam(size); const w = makeWorld(seed * 77, { size }), s = S.makeSim(w); s.corps = [];
  s.units.filter(u => u.team === 'enemy').forEach((e, i) => Object.assign(e, { lurk: false, hidden: false, go: 1e9, hp: 1e9, x: -19 + (i % 5) * 0.1, z: -19, stun: 1e9 }));
  const us = s.units.filter(u => u.team === 'ally'), a = seed * 2.4, mid = l => ({ x: l.reduce((q, u) => q + u.x, 0) / l.length, z: l.reduce((q, u) => q + u.z, 0) / l.length }), p = name === 'jen drž' ? mid(us) : nearestFree(s.grid, Math.sin(a) * 9, 6 + Math.cos(a) * 7), d = P.newDraft(); give(s, d, { x: p.x, z: p.z });
  S.applyPlan(s, validatePlan(P.buildPlan(d), w)); for (let t = 0; t < (big && size === 10 ? 52 : 26); t += 0.05) S.step(s);
  const was = us.map(u => ({ x: u.x, z: u.z })), len = us.map(() => 0); for (let t = 0; t < 10; t += 0.05) { S.step(s); us.forEach((u, i) => { len[i] += D(u, was[i]); was[i] = { x: u.x, z: u.z }; }); }
  const m = Math.max(...len); if (m > 2) bad('točí se okolo bodu', name, size, seed, m.toFixed(1), us[len.indexOf(m)].status);
  if (m <= 2 && D(mid(us), p) > far) bad('skupina stojí jinde než u bodu', name, size, seed, D(mid(us), p).toFixed(1));
}
// za úkrytem: tři u jednoho balvanu
for (const size of [3, 5]) for (let seed = 1; seed <= 20; seed++) {
  setTeam(size); const w = makeWorld(seed, { size }), s = S.makeSim(w), rock = w.features.find(f => f.type === 'boulder' && f.side === 'south'); if (!rock) continue; const ids = s.lineup.slice(0, 3), len = {};
  S.applyPlan(s, validatePlan({ units: Object.fromEntries(ids.map(id => [id, { steps: [{ type: 'take_cover', feature: rock.id }] }])) }, w)); let last = null;
  for (let t = 0; t < 30; t += 0.05) { let k = 0; for (const u of s.units) if (u.team === 'enemy') { if (k++) u.hp = 0; Object.assign(u, { weapon: 'jumi', cooldown: 1e9, x: -12, z: -16, path: [], go: 1e9, lurk: false }); } S.step(s); if (t > 18) { for (const id of ids) len[id] = (len[id] ?? 0) + (last ? D(s.byId[id], last[id]) : 0); last = Object.fromEntries(ids.map(id => [id, { x: s.byId[id].x, z: s.byId[id].z }])); } }
  for (const id of ids) if (len[id] > 3) bad('obíhá úkryt', size, seed, id, len[id].toFixed(1));
}
// nepřítel couvá před bojovníkem, který má nejdřív někam dojít a teprve potom útočit
let most = 0; for (let seed = 1; seed <= 40; seed++) {
  setTeam(3); const w = makeWorld(seed * 31, { size: 3 }), s = S.makeSim(w); s.corps = []; const [a, ...rest] = ALLIES.map(i => s.byId[i]), foes = s.units.filter(u => u.team === 'enemy');
  for (const u of s.units) { u.lurk = false; u.hidden = false; } a.weapon = 'katana'; rest.forEach((u, i) => { u.x = 18 - i; u.z = 19; }); foes.forEach((u, i) => { Object.assign(u, { cooldown: 1e9, go: 1e9, stun: 1e9, hp: 1e9 }); if (i) { u.x = -19 + i; u.z = -19; } });
  const A = nearestFree(s.grid, -8, 16), B = nearestFree(s.grid, 8, 16), f = foes[0]; Object.assign(a, { x: A.x, z: A.z }); Object.assign(f, nearestFree(s.grid, -3, 13));
  S.applyPlan(s, validatePlan({ units: { [a.id]: { steps: [{ type: 'move_to', point: B, n: 1 }, { type: 'engage', target: 'nearest', n: 2 }] } }, solo: [a.id] }, w)); let t = 0;
  for (; t < 40 && a.queue[a.step]?.type === 'move_to'; t += 0.05) { if (D(a, f) < 3.2) { const q = { x: f.x + (f.x - a.x) * 0.05, z: f.z - 0.14 }; if (Math.abs(q.x) < 19 && q.z > -19) Object.assign(f, q); } S.step(s); most = Math.max(most, Math.abs(a.z - (A.z + (a.x - A.x) / (B.x - A.x) * (B.z - A.z)))); }
  if (t >= 40) bad('kvůli pronásledování nedošel', seed);
}
if (most > 9) bad('vylákaný daleko z trasy', most.toFixed(1));
console.log(`z trasy se nechal vylákat nejvýš ${most.toFixed(1)} m`, 'Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
