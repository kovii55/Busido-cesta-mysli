// Trvání rozkazů a formace: node test/orders.test.mjs
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { parseOrder } from '../src/parser.js';
import { validatePlan } from '../src/plan.js';
const ids = ['velitel', 'hattori', 'takeda'];
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = { poradi: 0, tlaceni: 0, vydrzi: 0, rozpad: 0, utok: 0, ai: 0 };
const give = (s, t) => applyPlan(s, validatePlan(parseOrder(t, s), s.world));
const run = (s, sec) => { for (let i = 0; i < sec * 20; i++) { s.over = null; step(s); } };
const quiet = seed => { const s = makeSim(makeWorld(seed), { fixed: true }); s.units = s.units.filter(u => u.team === 'ally'); return s; };
const lined = s => { const [t, h, v] = ['takeda', 'hattori', 'velitel'].map(k => s.byId[k]); return d(t, h) < 2.6 && d(h, v) < 2.6 && d(t, v) > 2.4; };
const apart = s => ids.every((a, i) => ids.slice(i + 1).every(b => d(s.byId[a], s.byId[b]) > 0.85));
for (let seed = 1; seed <= 200; seed++) {
  let s = quiet(seed);
  give(s, 'Seřaďte se za sebou, Takeda první, Hattori druhý a já poslední');
  run(s, 8);
  if (!lined(s)) fail.poradi++;
  if (!apart(s)) fail.tlaceni++;
  const gate = s.world.features.find(f => f.type === 'torii');
  give(s, `Všichni jděte k bráně`);
  run(s, 25);
  if (ids.filter(k => s.byId[k].queue[0].type === 'formation_follow').length !== 2) fail.vydrzi++;
  if (!lined(s) || !apart(s)) fail.rozpad++;
  // útok trvá i po prvním padlém
  s = makeSim(makeWorld(seed), { fixed: true });
  give(s, 'Všichni zaútočte');
  for (let i = 0; i < 1200 && !s.over; i++) step(s);
  if (!s.over) fail.utok++;
  // AI pošle oběma stejné místo a kruh ve vůdcích
  s = quiet(seed);
  const bad = { type: 'formation_follow', slot: { back: 1.6, side: 0 } };
  applyPlan(s, validatePlan({ units: { velitel: { steps: [{ ...bad, leader: 'hattori' }] }, hattori: { steps: [{ ...bad, leader: 'takeda' }] }, takeda: { steps: [{ ...bad, leader: 'velitel' }] } } }, s.world));
  run(s, 8);
  if (!apart(s)) fail.ai++;
}
console.log('Selhání z 200 map:', fail);
