// Za balvanem: schovaný je vždycky na straně odvrácené od nejbližšího známého střelce, přesouvá se pomalu a v podřepu (5.0)
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), S = await import('../src/sim.js'), { validatePlan, setTeam } = await import('../src/plan.js'), P = await import('../src/planner.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), rocks = w => w.features.filter(f => f.type === 'boulder' && f.side === 'south');
const give = (s, f) => { const d = P.newDraft(); f(d); S.applyPlan(s, validatePlan(P.buildPlan(d), s.world)); };
// jeden střelec obchází balvan dokola chůzí
let seen = 0, all = 0, low = 0, moves = 0, N = +process.env.N || 20;
for (let seed = 1; seed <= N * 2; seed++) {
  setTeam(3); const w = makeWorld(seed * 7, { size: 3 }), s = S.makeSim(w), f = rocks(w)[0]; if (!f) continue; s.corps = [];
  const gun = s.units.find(u => u.team === 'enemy'), u = s.byId.takeda; gun.weapon = 'jumi'; for (const o of s.units) if (o !== gun && o !== u) o.hp = 0;
  give(s, d => { P.toggle(s, d, 'takeda'); P.tap(s, d, { feature: f }); }); let a = Math.PI, was = null;
  for (let t = 0; t < 40; t += 0.05) {
    if (t > 12) a += 1.2 * 0.05 / 12; Object.assign(gun, { x: f.x + Math.sin(a) * 12, z: f.z + Math.cos(a) * 12, path: [], cooldown: 9, stun: 1e9, hp: 100, lurk: false, hidden: false }); u.hp = 100; s.known = { [gun.id]: { x: gun.x, z: gun.z } }; s.over = null; S.step(s);
    if (t < 14 || !u.snug) continue; all++; if (!S.blockedBy(s, gun, u)) seen++;
    if (was && Math.round(t * 20) % 20 === 0) { const v = D(u, was); if (v > 0.15) { moves++; if (u.crouch) low++; } if (v > 2) bad('přebíhá moc rychle', seed, v.toFixed(2)); } if (Math.round(t * 20) % 20 === 0) was = { x: u.x, z: u.z };
  }
}
if (seen > all * 0.06) bad('střelec na schovaného vidí', `${(100 * seen / all).toFixed(1)} %`); if (low < moves * 0.95) bad('nepřesouvá se v podřepu', low, moves);
console.log(`střelec obchází balvan: vidí na schovaného ${(100 * seen / all).toFixed(1)} % času, v podřepu ${low}/${moves} přesunů`);
// skutečné bitvy, „Schovat za úkryty u nás“
for (const size of [3, 5, 10]) { let n = 0, ok = 0; for (let seed = 1; seed <= N; seed++) {
  setTeam(size); const w = makeWorld(seed * 13, { size }), s = S.makeSim(w); if (!rocks(w).length) continue; give(s, d => { P.selectAll(s, d, true); P.action(s, d, 'rocks'); });
  while (s.t < 30 && !s.over) { S.step(s); if (s.t < 6 || s.tick % 5) continue; for (const u of s.units) { if (u.team !== 'ally' || u.hp <= 0 || !u.hide || s.units.some(e => e.team === 'enemy' && e.hp > 0 && D(e, u) < 6)) continue;
    const f = w.features.find(q => q.id === u.hide.id), g = s.units.filter(g => g.team === 'enemy' && g.hp > 0 && S.isGun(g) && s.known[g.id] && D(g, u) < S.WEAPONS[g.weapon].range).sort((a, b) => D(a, f) - D(b, f))[0]; if (!g) continue; n++; if (S.blockedBy(s, g, u)) ok++; } } }
  console.log(`${size} na ${size}: před nejbližším střelcem kryto ${(100 * ok / n).toFixed(1)} %`); if (ok < n * 0.94) bad('v bitvě nekrytý', size, (100 * ok / n).toFixed(1)); }
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
