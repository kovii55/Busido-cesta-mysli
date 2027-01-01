// Řada rozkazů s „Čekat…“, seřazení formace před cestou, přímé střely a štít Tate
import { makeWorld, rng } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn, offSlot, countdown, canSee, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import { nearestFree, clearLine } from '../src/nav.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, N = +process.env.N || 24;
const commit = (s, d) => applyPlan(s, validatePlan(P.buildPlan(d), s.world));
const far = s => s.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10; u.z = -19.4; u.cooldown = 1e9; u.go = 1e9; u.path = []; } });
const all = (s, d, what, n = 'tap') => { P.action(s, d, 'deselect'); P.selectAll(s, d, true); n === 'tap' ? P.tap(s, d, what) : P.action(s, d, what); };
const now = (s, id = 'velitel') => s.byId[id].queue[s.byId[id].step];
// průběh kroků čela: [krok, jak dlouho trval]
function run(s, sec, quiet = true) { const out = []; let cur = null, t0 = 0; for (let t = 0; t < sec; t += 0.05) { if (quiet) far(s); step(s); const f = formationIn(s, s.byId.velitel.squad), q = now(s, f?.order[0] ?? 'velitel'); if (q !== cur) { if (cur) out.push([cur.type + (cur.guard ? '*' : ''), s.t - t0]); cur = q; t0 = s.t; } } if (cur) out.push([cur.type + (cur.guard ? '*' : ''), s.t - t0]); return out; }

for (let seed = 1; seed <= N; seed++) {
  const size = [3, 5, 10][seed % 3], w = makeWorld(seed, { size });
  { // rozkaz z hlášení hráče: jít, Útok, Čekat 5 s, Drž, Čekat, až přijdou blízko, rozpustit, Útok
    const s = makeSim(w), d = P.newDraft(); all(s, d, 'wedge', 'a'); all(s, d, { point: { x: 0, z: 10 } }); for (const a of ['attack', 'wait:after_seconds:5', 'hold', 'wait:enemy_near', 'disband', 'attack']) all(s, d, a, 'a'); commit(s, d);
    const log = run(s, 30), text = log.map(x => x[0]).join(), attack = log.find(x => x[0] === 'engage');
    if (text !== 'move_to,engage,hold_position*') bad('pořadí', seed, text);
    else if (Math.abs(attack[1] - 5) > 0.2 && Math.abs(log[1][1] - 5) > 5) bad('útok netrval 5 s', seed, attack);
    const e = s.units.find(u => u.team === 'enemy'), lead = s.byId[formationIn(s, s.byId.velitel.squad)?.order[0] ?? 'velitel'];
    if (!/blízko/.test(countdown(s, lead))) bad('není vidět, na co se čeká', seed, countdown(s, lead));
    for (let t = 0; t < 12; t += 0.05) { far(s); Object.assign(e, { x: lead.x, z: lead.z - 3, hidden: false, lurk: false, hp: 1e6 }); step(s); }
    if (e.inBush || formationIn(s, 0) && !canSee(s, lead, e)) continue; // postavil jsem ho do porostu nebo za balvan
    if (formationIn(s, 0)) bad('formace se nerozpustila', seed); if (ALLIES.some(id => now(s, id)?.type !== 'engage')) bad('po rozpuštění neútočí', seed, ALLIES.map(id => now(s, id)?.type).join());
  }
  { // každý do svého úkrytu, čekat, útok 3 s, přesun: vedoucí v úkrytu nezůstane trčet
    const s = makeSim(w), d = P.newDraft(); all(s, d, 'line', 'a'); for (const a of ['rocks', 'wait:after_seconds:8', 'attack', 'wait:after_seconds:3']) all(s, d, a, 'a'); all(s, d, { point: { x: 0, z: 12 } }); commit(s, d);
    let hid = 0; for (let t = 0; t < 7; t += 0.05) { far(s); step(s); } hid = ALLIES.filter(id => s.byId[id].hide).length; if (hid < size * 0.7) bad('neschovali se', seed, hid);
    const f0 = formationIn(s, 0); if (f0?.order[0] !== 'velitel') bad('nevede Velitel', seed); run(s, 45); const L = s.byId.velitel;
    if (now(s)) bad('řada se zastavila', seed, size, L.queue.slice(L.step).map(q => q.type).join()); if (Math.hypot(L.x, L.z - 12) > 3) bad('nedošli', seed, size, L.x.toFixed(1), L.z.toFixed(1));
  }
  { // totéž slovy
    const s = makeSim(w), d = P.newDraft(); all(s, d, 'wedge', 'a'); commit(s, d); for (let t = 0; t < 6; t += 0.05) { far(s); step(s); }
    const e = P.newDraft(), l = parseOrder('Všichni se schovejte za úkryty u nás, počkejte 6 sekund a pak zaútočte 4 sekundy a vraťte se k táboru.', s), p = validatePlan(l, w); if (l.solo.length) p.solo = l.solo; P.mergePlan(s, e, p, { append: false }); commit(s, e);
    const log = run(s, 50); if (now(s)?.type === 'hold_position' && !now(s).guard && s.byId.velitel.hide) bad('slovy: vedoucí trčí v úkrytu', seed, log.map(x => x[0]).join());
  }
}
// formace se před cestou seřadí a čelo neuteče
const gaps = [];
for (let seed = 1; seed <= N * 2; seed++) for (const quiet of [false, true]) {
  const size = [3, 5, 10][seed % 3], w = makeWorld(seed, { size }), s = makeSim(w), d = P.newDraft(), r = rng(seed); s.corps = [];
  for (const id of ALLIES) Object.assign(s.byId[id], nearestFree(s.grid, r() * 20 - 10, 8 + r() * 8));
  if (quiet) all(s, d, 'quiet', 'a'); all(s, d, ['wedge', 'line', 'column'][seed % 3], 'a'); all(s, d, { point: { x: r() * 16 - 8, z: 4 } }); commit(s, d);
  let start = null, ran = 0; for (let t = 0; t < 40; t += 0.05) { far(s); step(s); const f = formationIn(s, s.byId.velitel.squad); if (!f || now(s, f.order[0])?.type !== 'move_to') continue; const L = s.byId[f.order[0]]; if (L.status.includes('řadí')) continue; const off = Math.max(...f.order.slice(1).map(id => offSlot(s, id) ?? 0)); start ??= off; ran = Math.max(ran, off); }
  if (start === null) { /* místo srazu mohlo být rovnou v cíli */ const L = s.byId[formationIn(s, 0)?.order[0] ?? 'velitel'], q = d.units[L.id]?.at(-1)?.point; if (!q || Math.hypot(L.x - q.x, L.z - q.z) > 2) bad('nevyrazili', seed, size, quiet); continue; } gaps.push(start); if (start > (size > 5 ? 6 : 3)) bad('vyrazili neseřazení', seed, size, quiet, start.toFixed(1));
}
// střela na toho, kdo jde přímo proti střelci
let shots = 0, hits = 0;
for (const weapon of ['jumi', 'suriken', 'kusarigama']) for (let seed = 1; seed <= N * 2; seed++) {
  const w = makeWorld(seed, { size: 3 }), s = makeSim(w); if (w.forts.length) continue; s.corps = []; const a = s.byId.velitel, b = s.units.find(u => u.team === 'enemy'); for (const u of s.units) if (u !== a && u !== b) u.hp = 0;
  Object.assign(a, nearestFree(s.grid, 0, 15), { weapon, lurk: false, hidden: false }); Object.assign(b, { x: a.x, z: a.z - WEAPONS[weapon].range * 0.95, weapon: 'katana', lurk: false, hidden: false, go: 0, via: null }); if (!clearLine(s.grid, a, b)) continue;
  const at = { x: a.x, z: a.z }, n0 = s.log.length; for (let t = 0; t < 9 && Math.hypot(a.x - b.x, a.z - b.z) > 2.2; t += 0.05) { Object.assign(a, at); b.go = 0; a.hp = b.hp = 1e5; step(s); } for (let k = 0; k < 20; k++) { b.hp = 1e5; step(s); }
  const l = s.log.slice(n0).filter(e => e.text.startsWith('Velitel')); shots += l.filter(e => /vystřelil|hodil/.test(e.text)).length; hits += l.filter(e => /zasáhl/.test(e.text)).length;
}
if (shots < 20 || hits < shots) bad('přímá střela minula', shots, hits);
if (!(WEAPONS.tate.dmg > 12) || !/40 % z rány nablízko i ze střely/.test(WEAPONS.tate.info)) bad('štít');
console.log(`Při vyražení mimo místo průměrně ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(2)} m · přímé střely ${hits}/${shots} · Selhání:`, fail);
