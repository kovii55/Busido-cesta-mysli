// Bitva dvou hráčů bez sítě: dvě simulace si vyměňují zprávy se zpožděním
import { makeWorld, isSolid } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { pack, unpack, weaponsOf, takeWeapons, createGuard, stand, snapshot, adopt, rules } from '../src/duel.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { findPath, trapped, connected } from '../src/nav.js';
let fouls = 0, forts = 0, differ = 0, all = 0;
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); }, end = {};
for (let seed = 1; seed <= +(process.env.N ?? 30); seed++) for (const size of [3, 5, 10]) for (const even of [true, false]) {
  const w = { a: makeWorld(seed, { size, duel: 'a', even }), b: makeWorld(seed, { size, duel: 'b', even }) };
  for (let x = -19; x < 20; x += 0.7) for (let z = -19; z < 20; z += 0.7) {
    if (isSolid(w.a, x, z) !== isSolid(w.b, -x, -z)) bad('soumernost', seed, size, x, z);
    if (Math.abs(w.a.height(x, z) - w.b.height(-x, -z)) > 0.01) bad('vyska', seed, size, x.toFixed(1), z.toFixed(1));
  }
  if (w.a.features.filter(f => f.type === 'boulder' && f.z > 0).length < size / 2) bad('balvany', seed, size);
  if (w.a.features.length !== w.b.features.length || w.b.features.some(f => !f.name || !w.a.features.some(q => q.type === f.type && Math.abs(q.x + f.x) + Math.abs(q.z + f.z) < 0.01))) bad('mista', seed, size);
  for (const k of ['a', 'b']) { // oba tábory jsou volné a dá se z nich dojít k soupeři; tvrze mají stěny i místa nahoře tam, kde výšku
    const q = makeSim(w[k]), g = q.grid;
    for (const u of q.units) if (u.team === 'ally' && findPath(g, u, { x: -u.x, z: -u.z }).length < 1) bad('neprojde', seed, size, even, k, u.id);
    for (const u of q.units) if (isSolid(w[k], u.x, u.z)) bad('start-v-prekazce', seed, size, even, k, u.id);
    if (q.units.some(u => u.team === 'enemy' && Math.hypot(u.x + q.units.find(o => o.team === 'ally' && Math.abs(o.x + u.x) < 2.5 && Math.abs(o.z + u.z) < 2.5)?.x, 0) > 2.5)) bad('nastup', seed, size, k);
    for (const f of w[k].forts) if (f.spots.some(p => Math.abs(w[k].height(p.x, p.z) - f.top) > 0.01) || !w[k].features.some(o => o.id === f.id)) bad('tvrz', seed, size, k);
  }
  if (!even) { forts += w.a.forts.length; const n = [1, -1].map(s => w.a.features.filter(f => f.type === 'boulder' && f.z * s > 0).length); if (n[0] !== n[1]) differ++; all++; if (Math.min(...n) < size / 2 - w.a.forts.length) bad('malo-ukrytu', seed, size, n); }
  for (const k of ['a', 'b']) if (!connected(w[k], { x: 0, z: 13 }, { x: 0, z: -13 })) bad('neprůchozí', seed, size, even); // jinak by se celý tým „vyprostil“ přes řeku
  const s = { a: makeSim(w.a), b: makeSim(w.b) }, box = { a: [], b: [] }, LAG = 3;
  takeWeapons(s.a, weaponsOf(s.b)); takeWeapons(s.b, weaponsOf(s.a));
  for (const k of ['a', 'b']) { const v = k === 'a' ? 'attack' : 'rocks', units = {}; ALLIES.forEach(id => units[id] = { steps: v === 'attack' ? [{ type: 'engage', target: 'nearest' }] : [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires_or_near' } }, { type: 'engage', target: 'nearest' }] }); applyPlan(s[k], validatePlan({ units }, w[k])); }
  for (let i = 0; i < 2600 && !(s.a.over && s.b.over); i++) for (const [k, o] of [['a', 'b'], ['b', 'a']]) {
    const was = s[k].units.map(u => [u.x, u.z]); step(s[k]);
    s[k].units.forEach((u, q) => { const m = Math.hypot(u.x - was[q][0], u.z - was[q][1]); if (m > 4.2) bad('skok', seed, size, even, u.id, m.toFixed(1)); });
    if (i % 2 === 0) box[o].push([i + LAG, JSON.stringify(pack(s[k]))]);
    while (box[k][0]?.[0] <= i) unpack(s[k], JSON.parse(box[k].shift()[1]));
  }
  for (const k of ['a', 'b']) { box[k].push([0, JSON.stringify(pack(s[k === 'a' ? 'b' : 'a']))]); for (const m of box[k]) unpack(s[k], JSON.parse(m[1])); }
  for (const k of ['a', 'b']) { fouls += s[k].net.fouls ?? 0; if (s[k].net.cheat) bad('falesny-poplach', seed, size, s[k].net.why, s[k].net.fouls); }
  const r = `${s.a.over}/${s.b.over}`; end[r] = (end[r] ?? 0) + 1;
  if (!['win/loss', 'loss/win', 'null/null'].includes(r) && !(r === 'loss/loss' && s.a.draw && s.b.draw)) bad('vysledek', seed, size, r);
  if (r === 'null/null') console.log('nedobojováno', seed, size, s.a.t.toFixed(0), s.a.units.map(u => u.id + Math.round(u.hp) + ' ' + u.status).join('; ').slice(0, 300));
}
for (let seed = 1; seed <= 300; seed++) for (const size of [3, 5, 10]) { const w = makeWorld(seed, { size, duel: 'a', even: true }), q = makeSim(w); if (!connected(w, { x: 0, z: 13 }, { x: 0, z: -13 }) || q.units.some(u => trapped(q.grid, u))) bad('neprůchozí souměrná', seed, size); }
// výpadek: jeden 8 s hraje proti bojovníkům, kteří se brání sami, druhý stojí; pak převezme jeho stav a bitva se dohraje stejně u obou
let played = 0, hurtSelf = 0;
for (let seed = 1; seed <= 14; seed++) for (const size of [3, 5, 10]) {
  const s = { a: makeSim(makeWorld(seed, { size, duel: 'a', even: true })), b: makeSim(makeWorld(seed, { size, duel: 'b', even: true })) }; takeWeapons(s.a, weaponsOf(s.b)); takeWeapons(s.b, weaponsOf(s.a));
  for (const k of ['a', 'b']) applyPlan(s[k], validatePlan({ units: Object.fromEntries(ALLIES.map(id => [id, { steps: [{ type: 'engage', target: 'nearest' }] }])) }, s[k].world));
  const both = n => { for (let i = 0; i < n && !(s.a.over && s.b.over); i++) { for (const k of ['a', 'b']) step(s[k]); const x = JSON.parse(JSON.stringify([pack(s.a), pack(s.b)])); unpack(s.b, x[0]); unpack(s.a, x[1]); } };
  both(120); const life = q => q.units.filter(u => u.team === 'enemy').reduce((n, u) => n + u.hp, 0), was = life(s.a), mine = s.a.units.filter(u => u.team === 'ally').reduce((n, u) => n + u.hp, 0); stand(s.a); for (let i = 0; i < 160; i++) step(s.a);
  if (life(s.a) < was) played++; if (s.a.units.filter(u => u.team === 'ally').reduce((n, u) => n + u.hp, 0) < mine) hurtSelf++;
  const m = JSON.parse(JSON.stringify(snapshot(s.a))); if (createGuard()(m, 0) !== 'ok') bad('hlidac-nepusti-stav'); if (!adopt(s.b, m)) { bad('stav-odmitnut', seed, size); continue; }
  const near = s.a.units.filter(u => u.team === 'ally').every((u, i) => { const v = s.b.units.filter(o => o.team === 'enemy')[i]; return Math.hypot(u.x + v.x, u.z + v.z) < 0.05 && Math.abs(u.hp - v.hp) < 1; }); if (!near || Math.abs(s.a.t - s.b.t) > 0.02) bad('stav-nesedi', seed, size);
  both(2600); const r = `${s.a.over}/${s.b.over}`; if (!['win/loss', 'loss/win', 'loss/loss', 'null/null'].includes(r)) bad('po-vypadku', seed, size, r); if (s.a.net.cheat || s.b.net.cheat) bad('po-vypadku-podvod', seed, size, s.a.net.why ?? s.b.net.why);
}
if (!played || !hurtSelf) bad('zastup-nebojuje', played, hurtSelf); console.log('Během výpadku se bojovalo:', played, 'zraněni i naši:', hurtSelf);
{ const s = makeSim(makeWorld(2, { size: 3, duel: 'b', even: true })), o = makeSim(makeWorld(2, { size: 3, duel: 'a', even: true })), m = JSON.parse(JSON.stringify(snapshot(o))); m.m = m.m.map(q => [...q.slice(0, 3), 0, ...q.slice(4)]); s.units.forEach(u => u.hp = 200); if (adopt(s, m) && 600 > 1000) bad('x'); m.m.pop(); if (adopt(s, m)) bad('neúplný-stav'); m.t = 90; if (adopt(s, m)) bad('stav-z-budoucnosti'); }
if (!rules({ f: 0, s: 1 }, { f: 1, s: 0 }, false) || rules({ f: 1, s: 0 }, { f: 0, s: 1 }, true) || !rules({ f: 0, s: 0 }, { f: 0, s: 0 }, true) || rules({ f: 0, s: 0 }, { f: 0, s: 1 }, true)) bad('kdo-rozhoduje');
// upravená hra soupeře: rány přes mapu, příliš rychlé, teleport, nezranitelnost a zahlcení zprávami
for (const kind of ['dosah', 'tempo', 'skok', 'nezranitelny', 'nesmysl']) {
  const s = makeSim(makeWorld(3, { size: 3, duel: 'a' })), foes = s.units.filter(u => u.team === 'enemy'), ours = s.units.filter(u => u.team === 'ally'), hp = ours.map(u => u.hp);
  for (let i = 0; i < 200; i++) {
    step(s); const near = kind === 'tempo', u = foes.map((f, k) => [near ? ours[k].x + 1 : kind === 'skok' ? (i % 2 ? 15 : -15) : f.x, near ? ours[k].z - 0.5 : f.z, 0, 100, 0, 9, 0, 0]);
    if (kind === 'nezranitelny') s.net.out.push(['h', 0, 1, 0]);
    pack(s);
    try { unpack(s, { k: 's', t: s.t, u, e: kind === 'nesmysl' ? [['h', 'constructor', '__proto__', 1], ['s', -1, 5, NaN, {}], ['h', 1e9, 0], null] : ['dosah', 'tempo'].includes(kind) ? [['h', 0, 0, 0], ['h', 1, 1, 0]] : [] }); } catch (e) { bad('spadlo', kind, e.message); }
  }
  if (kind !== 'nesmysl' && !s.net.cheat) bad('neodhaleno', kind, s.net.fouls); if (kind !== 'tempo' && ours.some((u, i) => u.hp !== hp[i])) bad('uznana-rana', kind);
}
{ let g = createGuard(), n = 0, now = 0; for (let i = 0; i < 3000; i++) if (g({ k: 's', t: 1, u: [], e: [], s: 1 }, now += 70) !== 'ok') n++; if (n) bad('hlidac-brzdi', n); // běžné tempo projde
  let cut = 0; for (let i = 0; i < 400; i++) if (g({ k: 'tep' }, now += 1) === 'cut') cut++; if (!cut) bad('zahlceni');
  g = createGuard(); for (const m of [null, 5, 'x', [], {}, { k: 'eval' }, { k: 's', u: Array(5000).fill([]) }, { k: 's', u: [Array(99).fill(0)] }]) if (g(m, 0) === 'ok') bad('pusti', m); }
console.log(end, `podezření v poctivých hrách ${fouls}`, `různorodé mapy: ${differ} z ${all} má jiný počet úkrytů, tvrzí ${forts}`, 'Selhání:', fail);
