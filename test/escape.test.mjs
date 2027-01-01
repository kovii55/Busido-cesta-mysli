import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, blockedBy } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import * as P from '../src/planner.js';

const ids = ['velitel', 'hattori', 'takeda'];
const fail = {};
const bad = (k, ...info) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3 && info.length) console.log(k, ...info); };
const run = (sim, raw) => applyPlan(sim, validatePlan(raw, sim.world));
// nepřátele drží v rohu a bez útoku, aby se dal měřit jen pohyb
const calm = sim => sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -18 + i % 3; u.z = -19; u.cooldown = 1e9; } });
const go = (sim, sec, each) => { for (let t = 0; t < sec; t += 0.05) { calm(sim); step(sim, 0.05); each?.(t); } };
const all = steps => ({ units: Object.fromEntries(ids.map(id => [id, { steps: steps.map(s => ({ ...s })) }])) });
const near = (u, p, r) => Math.hypot(u.x - p.x, u.z - p.z) < r;
const home = { x: 9, z: 15 };
let moved = 0, musters = 0, covered = 0, spots = 0, recovered = 0;

for (let seed = 1; seed <= 100; seed++) {
  const world = makeWorld(seed);
  // formace → útěk bez boje → obnovení
  let sim = makeSim(world);
  run(sim, { units: { velitel: { steps: [{ type: 'move_to', point: { x: -8, z: 9 } }] } }, formation: { shape: 'wedge', order: ids, spacing: 2 } });
  const start = { x: sim.byId.velitel.x, z: sim.byId.velitel.z };
  let walked = false, mustered = false;
  go(sim, 25, () => { if (sim.muster) { mustered = true; if (!near(sim.byId.velitel, start, 0.3)) walked = true; } });
  if (mustered) { musters++; if (walked) moved++; }
  run(sim, all([{ type: 'move_to', point: home, peace: true }]));
  if (!sim.formation?.temp || sim.formation.shape !== 'column') bad('docasna', seed, sim.formation);
  go(sim, 60);
  if (sim.march || sim.formation?.temp || sim.formation?.order.join() !== ids.join() || sim.formation.shape !== 'wedge') bad('obnova', seed, sim.formation, !!sim.march);
  if (!ids.every(id => near(sim.byId[id], home, 6))) bad('nedosli', seed, ids.map(id => [sim.byId[id].x | 0, sim.byId[id].z | 0, sim.byId[id].status]));

  // bez formace → po příchodu zase bez formace
  sim = makeSim(world);
  run(sim, all([{ type: 'move_to', point: home, peace: true }]));
  go(sim, 60);
  if (sim.march || sim.formation) bad('bez-formace', seed, sim.formation);

  // sám se odpojí, formace zbylých drží
  sim = makeSim(world);
  run(sim, { units: {}, formation: { shape: 'column', order: ids } });
  run(sim, { units: { takeda: { steps: [{ type: 'move_to', point: home, peace: true }] } } });
  let there = false;
  go(sim, 90, () => { there ||= near(sim.byId.takeda, home, 2); });
  if (!there || sim.formation?.order.join() !== ids.join() || !near(sim.byId.takeda, sim.byId.velitel, 6)) bad('sam-zpet', seed, there, sim.formation?.order, sim.byId.takeda.status);
  // jen oddělení z formace opravdu odděluje
  run(sim, { units: { takeda: { steps: [{ type: 'detach_from_formation' }, { type: 'move_to', point: home }] } } });
  go(sim, 45);
  if (sim.formation?.order.join() !== 'velitel,hattori' || !near(sim.byId.takeda, home, 2)) bad('oddeleni', seed, sim.formation?.order, sim.byId.takeda.status);
  // dva uteknou bez velitele a vrátí se za ním
  run(sim, { units: {}, formation: { shape: 'column', order: ids } });
  run(sim, { units: Object.fromEntries(['hattori', 'takeda'].map(id => [id, { steps: [{ type: 'move_to', point: home, peace: true }] }])) });
  go(sim, 90);
  if (sim.march || sim.formation?.order.join() !== ids.join() || !near(sim.byId.takeda, sim.byId.velitel, 6)) bad('dva-zpet', seed, sim.formation?.order, sim.byId.takeda.status);

  // vlastní formace na cestu a nový rozkaz uprostřed cesty
  sim = makeSim(world);
  run(sim, { units: {}, formation: { shape: 'column', order: ids } });
  run(sim, { ...all([{ type: 'move_to', point: home, peace: true }]), march: { shape: 'line', order: ['takeda', 'velitel', 'hattori'] } });
  if (sim.formation?.order.join() !== 'takeda,velitel,hattori' || sim.formation.shape !== 'line') bad('vlastni', seed, sim.formation);
  go(sim, 3);
  run(sim, { units: { takeda: { steps: [{ type: 'engage', target: 'nearest' }] } } });
  if (sim.march || sim.formation?.temp) bad('preruseni', seed, sim.formation);

  // bez boje neútočí ani na nepřítele po boku
  sim = makeSim(world);
  const foe = sim.units.find(u => u.team === 'enemy');
  run(sim, all([{ type: 'move_to', point: home, peace: true }]));
  for (let t = 0; t < 2; t += 0.05) { calm(sim); foe.x = sim.byId.velitel.x + 1; foe.z = sim.byId.velitel.z; step(sim, 0.05); }
  if (foe.hp < 100 || (sim.march && sim.units.some(u => u.team === 'ally' && u.atk > 0))) bad('utoci', seed, foe.hp);

  // kryt: nejdřív jih, potom odvráceně od střelce
  sim = makeSim(world);
  const rock = world.features.filter(f => f.type === 'boulder' && f.side === 'south')[0];
  if (!rock) continue;
  run(sim, all([{ type: 'take_cover', feature: rock.id }]));
  const gun = sim.units.find(u => u.team === 'enemy' && ['teppo', 'jumi'].includes(u.weapon));
  gun.cooldown = 1e9;
  const hold = g => { for (let t = 0; t < 14; t += 0.05) { sim.units.forEach(u => { if (u.team !== 'enemy') return; if (u !== gun) u.hp = 0; u.cooldown = 1e9; u.reveal = 0; u.path = []; u.x = g?.x ?? -19; u.z = g?.z ?? -19; }); sim.known = g ? { [gun.id]: g } : {}; step(sim, 0.05); sim.known = g ? { [gun.id]: g } : {}; } };
  hold(null);
  // zkouška střelce každý krok „zapomene“, takže se někdo může zrovna přesouvat: počítá se, kdo stojí (točení okolo úkrytu hlídá kruhy.test.mjs)
  for (const id of ids) if (sim.byId[id].z < rock.z && !sim.byId[id].path.length) bad('jih', seed, id, sim.byId[id].z, rock.z);
  for (const g of [{ x: rock.x + 12, z: rock.z - 1 }, { x: rock.x - 12, z: rock.z + 1 }]) {
    hold(g);
    for (const id of ids) { spots++; const u = sim.byId[id]; if (blockedBy(sim, g, u)) covered++; else if (spots < 60) console.log('nekryt', seed, id, 'poloha', u.x.toFixed(1), u.z.toFixed(1), 'hide', u.hide && [u.hide.x.toFixed(1), u.hide.z.toFixed(1), u.hide.a.toFixed(2)], 'balvan', rock.x, rock.z, rock.radius, u.status, u.path.length); }
  }
}

const sim = makeSim(makeWorld(5));
const p = t => parseOrder(t, sim);
const peaceful = r => ids.filter(id => r.units[id]?.steps.some(s => s.peace));
let r = p('Všichni utečte k bráně bez boje');
if (peaceful(r).length !== 3 || r.ask.length) bad('text-vsichni', JSON.stringify(r));
r = p('Takeda ať bez boje uteče k bráně, a Hattori zaútočí');
if (peaceful(r).join() !== 'takeda') bad('text-jeden', JSON.stringify(r));
r = p('Seřaďte se do zástupu a bez boje přejděte k bráně');
if (!r.march || r.formation) bad('text-pochod', JSON.stringify(r));
r = p('Utečte!');
if (r.ask.length !== 3) bad('text-kam', JSON.stringify(r));
r = p('Jděte k bráně, ale na nikoho neútočte');
if (peaceful(r).length !== 3 || Object.values(r.units).some(u => u.steps.some(s => s.type === 'engage'))) bad('text-neutocte', JSON.stringify(r));
r = p('Zaútočte na nepřítele');
if (r.quiet.length || !r.units.velitel.steps.some(s => s.type === 'engage')) bad('text-utok', JSON.stringify(r));

// ťukání v režimu bez boje
const s2 = makeSim(makeWorld(8)); run(s2, { units: {}, formation: { shape: 'column', order: ids } });
const d = P.newDraft(); P.action(s2, d, 'quiet'); P.tap(s2, d, { point: home });
if (!ids.every(id => d.units[id]?.[0].peace) || d.formation !== undefined) bad('mapa', JSON.stringify(d));
P.describe(s2, d); P.cardHtml(s2, d, false); P.routes(s2, d, false);

console.log(`Řazení: ${musters}× potřeba, z toho vedoucí šel naproti ${moved}× · kryt před střelcem ${(100 * covered / spots).toFixed(1)} %`);
console.log('Selhání (100 map):', fail);
