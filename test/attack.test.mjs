// Útok a Drž: odstup střelců, formace jako celek, mezery po padlých, bránění místa a konec přes „Čekat…“
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn, offSlot, canSee, blockedBy, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { nearestFree, walkable } from '../src/nav.js';
import { oval, inOval, numbers, paper } from '../src/formations.js';
import { parseOrder } from '../src/parser.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, N = +process.env.N || 25, info = {};
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), avg = l => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const commit = (s, d) => applyPlan(s, validatePlan(P.buildPlan(d), s.world));
const pick = (s, d, ids) => { P.action(s, d, 'deselect'); ids.forEach(id => P.toggle(s, d, id)); };
const setup = (seed, size, weapons) => { const w = makeWorld(seed, { size }), s = makeSim(w); s.corps = []; ALLIES.forEach((id, i) => s.byId[id].weapon = weapons[i % weapons.length]); for (const u of s.units) { u.lurk = false; u.hidden = false; } return s; };
const foesOf = s => s.units.filter(u => u.team === 'enemy');
// nepřátelé, kteří nejsou ve hře, stojí v rohu; cizí ruku nikdo nezvedne
const park = (s, but = []) => foesOf(s).forEach((u, i) => { u.cooldown = 1e9; u.go = 1e9; if (!but.includes(u)) { u.x = -19 + i % 10; u.z = -19.4; u.hidden = false; } u.path = []; });
const say = (s, d, t) => { const l = parseOrder(t, s, d.cmd), p = validatePlan(l, s.world); if (l.solo.length) p.solo = l.solo; P.mergePlan(s, d, p, { append: id => l.append || !!d.units[id] }); };
const bushy = (s, p) => s.world.features.some(f => f.type === 'bush' && D(f, p) < f.radius + 0.3);
const types = (s, id) => s.byId[id].queue.slice(s.byId[id].step).map(q => q.type + (q.guard ? '*' : '')).join();

for (const weapon of ['jumi', 'teppo', 'suriken', 'kusarigama']) { // osamocený střelec proti stojícímu nepříteli
  const R = WEAPONS[weapon].range, far = [], shots = []; let hits = 0;
  for (let seed = 1; seed <= N; seed++) {
    const s = setup(seed, 3, [weapon, 'katana', 'katana']), e = foesOf(s)[0], u = s.byId.velitel; Object.assign(e, nearestFree(s.grid, 0, -6)); e.hp = e.hp0 = 1e6;
    if (s.world.forts.length || bushy(s, e)) continue;
    const at = { x: e.x, z: e.z }, d = P.newDraft(); P.toggle(s, d, 'velitel'); P.action(s, d, 'attack'); commit(s, d);
    let low = 99; const n0 = s.events.length;
    for (let t = 0; t < 40; t += 0.05) { park(s, [e]); foesOf(s).forEach(o => { if (o !== e) { o.x = 0.5; o.z = -19.4; } }); Object.assign(e, at); step(s); low = Math.min(low, D(u, e)); }
    far.push(D(u, e) / R); shots.push(s.events.slice(n0).filter(q => q.type === 'shot' && q.src === 'velitel').length);
    if (!canSee(s, u, e) || D(u, e) > R) bad('nevidí', weapon, seed, D(u, e).toFixed(1));
    if (low < R * 0.26) bad('moc blízko', weapon, seed, low.toFixed(1));
    if (!shots.at(-1)) bad('nestřílí', weapon, seed, u.status);
  }
  info[weapon] = `odstup ${(avg(far) * 100).toFixed(0)} % dostřelu, výstřelů za 40 s ${avg(shots).toFixed(1)}`;
  if (avg(far) < (weapon === 'teppo' ? 0.55 : 0.72)) bad('průměrný odstup', weapon, avg(far));
}
for (const weapon of ['jumi', 'suriken', 'kusarigama']) { // nepřítel jde po něm: střelec couvá
  let gained = 0, all = 0; const share = [];
  for (let seed = 1; seed <= N; seed++) {
    const s = setup(seed, 3, [weapon, 'katana', 'katana']), e = foesOf(s)[0], u = s.byId.velitel; if (s.world.forts.length) continue; u.x = 0; u.z = 6; e.x = 0; e.z = 6 - Math.max(3, WEAPONS[weapon].range * 0.5); e.hp = 1e6; e.weapon = 'katana'; e.go = 0; e.via = null;
    const d = P.newDraft(); P.toggle(s, d, 'velitel'); P.action(s, d, 'attack'); commit(s, d); let close = 0, n = 0; u.hp = 1e6;
    for (let t = 0; t < 15; t += 0.05) { foesOf(s).forEach((o, i) => { if (o !== e) { o.x = -19 + i; o.z = -19.4; o.cooldown = 1e9; } }); ALLIES.slice(1).forEach((id, i) => { s.byId[id].x = 18 - i; s.byId[id].z = 19; }); step(s); n++; if (D(u, e) < 1.8) close++; }
    all++; share.push(close / n); if (close / n < 0.5) gained++;
  }
  info[weapon] += `; pronásledovaný je u těla ${(avg(share) * 100).toFixed(0)} % času`;
}
for (let seed = 1; seed <= N; seed++) { // smíšená formace: střelec nevystoupí z místa, čelo jde na tělo, i když má luk
  for (const w of [['katana', 'jumi', 'teppo'], ['jumi', 'katana', 'jari']]) {
    const s = setup(seed, 3, w), e = foesOf(s)[0]; if (s.world.forts.length) continue; e.hp = e.hp0 = 1e6; const at = nearestFree(s.grid, 0, -2);
    const d = P.newDraft(); P.selectAll(s, d); P.action(s, d, 'wedge'); P.action(s, d, 'attack'); commit(s, d); let out = 0, n = 0, hit = false;
    for (let t = 0; t < 45; t += 0.05) { park(s, [e]); Object.assign(e, at); step(s); if (t > 12) for (const id of ALLIES.slice(1)) if (WEAPONS[s.byId[id].weapon].ranged) { n++; if (offSlot(s, id) > 1.4) out++; } hit ||= s.events.some(q => q.type === 'hit' && !WEAPONS[q.weapon].ranged); }
    if (n && out > n * 0.12) bad('střelec z formace', seed, w.join(), (out / n).toFixed(2));
    if (!hit) bad('šermíři nedosáhli', seed, w.join(), D(s.byId.velitel, e).toFixed(1), s.byId.velitel.status);
  }
  { // formace samých střelců
    const s = setup(seed, 3, ['jumi', 'jumi', 'jumi']), e = foesOf(s)[0]; if (s.world.forts.length) continue; e.hp = e.hp0 = 1e6; const at = nearestFree(s.grid, 0, -3); if (bushy(s, at)) continue;
    const d = P.newDraft(); P.selectAll(s, d); P.action(s, d, 'line'); P.action(s, d, 'attack'); commit(s, d); let low = 99;
    for (let t = 0; t < 45; t += 0.05) { park(s, [e]); foesOf(s).forEach(o => { if (o !== e) { o.x = 0.5; } }); Object.assign(e, at); step(s); low = Math.min(low, ...ALLIES.map(id => D(s.byId[id], e))); }
    const who = new Set(s.events.filter(q => q.type === 'shot').map(q => q.src));
    if (ALLIES.filter(id => who.has(id)).length < 3) bad('formace střelců: nestřílejí všichni', seed, [...who].join(), D(s.byId.velitel, e).toFixed(1));
    if (low < 7) bad('formace střelců moc blízko', seed, low.toFixed(1)); if (ALLIES.slice(1).some(id => offSlot(s, id) > 1.4)) bad('formace střelců se rozpadla', seed);
  }
}
for (let seed = 1; seed <= N; seed++) for (const shape of ['wedge', 'column', 'line', 'scales']) { // padlí: tvar zůstává, vede nejbližší čelu
  const s = setup(seed, 5, ['katana', 'jari', 'naginata', 'odaci', 'jumi']), d = P.newDraft(); P.selectAll(s, d); P.action(s, d, shape); P.tap(s, d, { point: { x: 0, z: 10 } }); commit(s, d);
  for (let t = 0; t < 25; t += 0.05) { park(s); step(s); }
  const f = formationIn(s, s.byId.velitel.squad), order = [...f.order], pos = Object.fromEntries(order.map(id => [id, { x: s.byId[id].x, z: s.byId[id].z }])), dead = seed % 2 ? order[0] : order[1];
  s.byId[dead].hp = 0; for (let t = 0; t < 4; t += 0.05) { park(s); step(s); }
  const g = formationIn(s, f === null ? 0 : s.byId[order[2]].squad); if (g?.order.length !== 4) { bad('padlý: formace', seed, shape, g?.order); continue; }
  if (dead !== order[0] && g.order[0] !== order[0]) bad('padlý: vedoucí', seed, shape);
  const want = order.filter(id => id !== dead).map(id => D(pos[id], pos[dead])), lead = D(pos[g.order[0]], pos[dead]);
  if (dead === order[0] && shape !== 'line' && lead > Math.min(...want) + 1.6) bad('nevede nejbližší', seed, shape, lead, want);
  const move = Math.max(...g.order.map(id => D(pos[id], s.byId[id]))); if (move > (shape === 'column' ? 3 : 1.7)) bad('přeskupili se', seed, shape, dead === order[0], move.toFixed(1));
  const e = P.newDraft(); P.selectAll(s, e); P.tap(s, e, { point: { x: 6, z: 12 } }); commit(s, e); for (let t = 0; t < 20; t += 0.05) { park(s); step(s); }
  if (D(s.byId[g.order[0]], { x: 6, z: 12 }) > 2.5 || g.order.slice(1).some(id => offSlot(s, id) > 1.6)) bad('po ztrátě nejde', seed, shape, s.byId[g.order[0]].status);
}
for (let seed = 1; seed <= N; seed++) for (const shape of ['wedge', 'column', 'line', 'crane', 'double', 'scales']) { // čelo jde samo pryč: formace pokračuje za tím, kdo je nejvíc vpředu, čísla zůstanou a po návratu je vše jako dřív
  const s = setup(seed, 5, ['katana', 'jumi', 'naginata', 'odaci', 'jumi']); if (s.world.forts.length) continue; let d = P.newDraft(); P.selectAll(s, d); P.action(s, d, shape); P.tap(s, d, { point: { x: -6, z: 12 } }); commit(s, d);
  const run = sec => { for (let t = 0; t < sec; t += 0.05) { park(s); step(s); } }, form = () => formationIn(s, s.byId.velitel.squad); run(25); const order = [...form().order], at = Object.fromEntries(order.map((id, i) => [id, paper(form())[i]]));
  d = P.newDraft(); P.toggle(s, d, 'velitel'); P.tap(s, d, { point: { x: 12, z: 15 } }); commit(s, d); run(1); const f = form(), lead = f.order[0];
  if (lead === 'velitel') { bad('čelo nepředalo vedení', seed, shape); continue; } if (numbers(f).join() !== order.join()) bad('dočasný odchod přečísloval', seed, shape, numbers(f));
  if (at[lead].back > Math.min(...order.slice(1).map(id => at[id].back)) + 0.01) bad('nevede nejpřednější', seed, shape, lead);
  d = P.newDraft(); pick(s, d, order.slice(1)); P.tap(s, d, { point: { x: -2, z: 9 } }); commit(s, d); let near = 99; for (let k = 0; k < 16; k++) { run(1); near = Math.min(near, D(s.byId[form().order[0]], { x: -2, z: 9 })); } if (near > 3) bad('formace nepokračuje', seed, shape, near.toFixed(1), s.byId[lead].status);
  run(45); if (form().order.join() !== order.join()) bad('po návratu jinak', seed, shape, form().order.join());
  d = P.newDraft(); P.toggle(s, d, 'hattori'); P.action(s, d, 'detach'); commit(s, d); run(1); if (numbers(form()).join() !== order.filter(id => id !== 'hattori').join() || form().order[0] !== 'velitel') bad('čísla po odchodu', seed, shape, numbers(form()));
  const pos = Object.fromEntries(form().order.map(id => [id, { x: s.byId[id].x, z: s.byId[id].z }])); s.byId.velitel.hp = 0; run(2); if (numbers(form()).join() !== order.filter(id => !['velitel', 'hattori'].includes(id)).join()) bad('čísla po smrti', seed, shape, numbers(form()));
  if (!P.describe(s, P.newDraft(), s.byId.takeda.squad).some(t => /^1\. Takeda/.test(t))) bad('popis čísel', P.describe(s, P.newDraft(), s.byId.takeda.squad));
}
for (let seed = 1; seed <= N; seed++) { // útok části formace nic neznamená; celé formace a osamocených ano
  const s = setup(seed, 5, ['katana', 'jari', 'jumi', 'odaci', 'katana']), [a, b, c, x, y] = ALLIES; let d = P.newDraft(); pick(s, d, [a, b, c]); P.action(s, d, 'wedge'); commit(s, d); for (let t = 0; t < 3; t += 0.05) { park(s); step(s); }
  d = P.newDraft(); pick(s, d, [b]); P.action(s, d, 'attack'); if (!P.isEmpty(d) || !/nic neznamená/.test(d.msg)) bad('útok člena', d.msg);
  d = P.newDraft(b, s.byId[b].squad); say(s, d, 'Zaútočím na nejbližšího nepřítele.'); if (!P.isEmpty(d) || !/odděl/.test(d.muted)) bad('útok sám slovem', d.muted, d.units);
  d = P.newDraft(); pick(s, d, [a, b, c, x, y]); P.action(s, d, 'attack'); commit(s, d);
  if (types(s, a) !== 'engage' || types(s, b) !== 'formation_follow' || types(s, x) !== 'engage' || types(s, y) !== 'engage') bad('útok všech', types(s, a), types(s, b), types(s, x), types(s, y));
  // Útok, Čekat 3 s: po třech vteřinách končí
  const q = setup(seed, 3, ['katana', 'jumi', 'jari']); d = P.newDraft(); pick(q, d, ['takeda']); P.action(q, d, 'attack'); P.action(q, d, 'wait:after_seconds:2,5'); if (!/čeká 2,5 s/.test(P.describe(q, d).join())) bad('popis čekání', P.describe(q, d));
  commit(q, d); let end = 0; for (let t = 0; t < 6; t += 0.05) { park(q); step(q); if (!end && q.byId.takeda.queue[q.byId.takeda.step]?.type !== 'engage') end = q.t; } if (Math.abs(end - 2.5) > 0.15) bad('konec útoku', seed, end);
}
for (let seed = 1; seed <= N; seed++) { // Drž
  const s = setup(seed, 5, ['katana', 'jari', 'jumi', 'odaci', 'tate']), [a, b, c, x, y] = ALLIES; if (s.world.forts.length) continue; let d = P.newDraft(); pick(s, d, [a, b, c]); P.action(s, d, 'wedge'); commit(s, d); for (let t = 0; t < 10; t += 0.05) { park(s); step(s); }
  // jeden z formace a dva volní na stejné místo
  const spot = [[8, 11], [6, 12], [10, 12], [4, 10], [12, 10], [-8, 11], [0, 12]].map(([x, z]) => ({ x, z })).find(p => !bushy(s, p) && [...Array(48).keys()].every(i => walkable(s.grid, p.x + Math.sin(i) * (1 + i % 3), p.z + Math.cos(i) * (1 + i % 3)))); if (!spot) continue; d = P.newDraft(); pick(s, d, [b, x, y]); P.tap(s, d, { point: spot }); P.action(s, d, 'hold'); P.action(s, d, 'wait:after_seconds:20'); commit(s, d); for (let t = 0; t < 16; t += 0.05) { park(s); step(s); }
  if ([b, x, y].some(id => D(s.byId[id], s.byId[id].queue[s.byId[id].step].at ?? spot) > 1.3 || D(s.byId[id], spot) > 2.6)) bad('nebrání místo', seed, [b, x, y].map(id => D(s.byId[id], spot).toFixed(1) + s.byId[id].status));
  const e = foesOf(s)[0], w = 'nagae'; e.weapon = w; let drift = 0, turned = 0, n = 0, hit = false; e.hp = 1e6;
  for (let t = 0; t < 3; t += 0.05) { park(s, [e]); const r = t * 2; e.x = spot.x + Math.sin(r) * 5; e.z = spot.z - Math.cos(r) * 5; step(s); for (const id of [b, x, y]) { const u = s.byId[id]; drift = Math.max(drift, D(u, spot)); n++; const o = Math.atan2(e.x - u.x, e.z - u.z) - u.face; if (Math.cos(o) > 0.7 || s.t - u.atk < 0.5) turned++; } }
  if (drift > 3) bad('vyběhl', seed, drift.toFixed(1)); if (turned < n * 0.75) bad('nehledí na nepřítele', seed, turned / n);
  for (let t = 0; t < 1.5; t += 0.05) { park(s, [e]); e.x = spot.x; e.z = spot.z - 1.4; step(s); } if (!s.events.some(q => q.type === 'hit' && [b, x, y].includes(q.src))) bad('neudeřil', seed);
  e.x = -19; e.z = -19.4; for (let t = 0; t < 22; t += 0.05) { park(s); step(s); }
  if (types(s, b) !== 'formation_follow' || offSlot(s, b) > 1.6) bad('nevrátil se do formace', seed, types(s, b), offSlot(s, b));
  // formace brání jako celek
  d = P.newDraft(); P.action(s, d, 'squad:' + s.byId[a].squad); P.tap(s, d, { point: { x: -5, z: 11 } }); P.action(s, d, 'hold'); commit(s, d); for (let t = 0; t < 25; t += 0.05) { park(s); step(s); }
  const at = s.byId[a].queue[s.byId[a].step].at; let inside = 0, front = 0, k = 0, slot = 0; if (!at) { bad('formace nedošla', seed, types(s, a)); continue; }
  for (let t = 0; t < 24; t += 0.05) { park(s, [e]); const r = -0.9 + t * 0.12; e.x = at.x + Math.sin(r) * 7; e.z = at.z - Math.cos(r) * 7; step(s); if (t < 4) continue; k++; const men = [a, b, c].map(id => s.byId[id]); if (inOval(oval(men), at)) inside++; slot += offSlot(s, b) < 1.5 && offSlot(s, c) < 1.5; const o = Math.atan2(e.x - at.x, e.z - at.z) - s.byId[a].face; if (Math.cos(o) > 0.7) front++; }
  if (inside < k * 0.97) bad('místo mimo ovál', seed, inside / k); if (front < k * 0.8) bad('formace nehledí na nepřítele', seed, front / k); if (slot < k * 0.85) bad('formace se při bránění rozpadla', seed, slot / k);
}
{ // slovem
  const s = makeSim(makeWorld(5)), q = t => { const p = validatePlan(parseOrder(t, s), s.world); return (p.units.takeda?.steps ?? []).map(x => x.type + (x.guard ? '*' : '') + (x.until?.value ? ':' + x.until.value : '')).join(); };
  for (const [t, want] of [['Počkejte 2,5 sekundy a pak zaútočte', 'wait_until:2.5,engage'], ['Za 3 vteřiny zaútočte', 'wait_until:3,engage'], ['Útočte 5 s, potom ustupte', 'engage,wait_until:5,retreat_to'], ['Držte pozici deset sekund a pak zaútočte', 'hold_position*,wait_until:10,engage'], ['Takeda počká půl sekundy', 'wait_until:0.5'], ['Všichni počkejte minutu', 'wait_until:60'], ['Držte pozici', 'hold_position*'], ['Po 1.5 sekundě jděte za balvany', 'wait_until:1.5,take_cover']]) if (q(t) !== want) bad('slovem', t, q(t), want);
}
console.log(info, 'Selhání:', fail);
