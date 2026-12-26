// Pořadí ve formaci, výklad pořadí z textu a náhodné zbraně: node test/order.test.mjs
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan, setWeapon, WEAPONS } from '../src/sim.js';
import { parseOrder, parseFormation, norm } from '../src/parser.js';
import { validatePlan, ALLIES } from '../src/plan.js';
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const cases = [
  ['Seřaďte se za sebou, Takeda první, Hattori druhý a já třetí', 'takeda,hattori,velitel'],
  ['Seřaďte se za sebou, první půjde Hattori, druhý já a třetí Takeda', 'hattori,velitel,takeda'],
  ['Hattori druhý a Takeda třetí, do zástupu', 'velitel,hattori,takeda'],
  ['Za Takedou půjde Hattori a za ním já', 'takeda,hattori,velitel'],
  ['Takeda první, za ním Hattori a nakonec já, seřadit', 'takeda,hattori,velitel'],
  ['Utvořte trojúhelník, v čele bude Takeda, druhý Velitel', 'takeda,velitel,hattori'],
  ['Já půjdu první Hattori druhý Takeda třetí za sebou', 'velitel,hattori,takeda'],
  ['Seřaďte se za mnou, druhý Takeda', 'velitel,takeda,hattori'],
];
for (const [text, want] of cases) {
  const got = parseFormation(norm(text), ALLIES, 'takeda')?.order?.join();
  if (got !== want) console.log('ŠPATNĚ:', text, '→', got, 'má být', want);
}
const fail = { zastup: 0, klin: 0, retez: 0, zbrane: 0, hraci: 0 };
let good = 0, total = 0;
for (let seed = 1; seed <= 200; seed++) {
  const s = makeSim(makeWorld(seed));
  for (const team of ['ally', 'enemy']) if (new Set(s.units.filter(u => u.team === team).map(u => u.weapon)).size !== 3) fail.zbrane++;
  if (!s.units.some(u => u.team === 'enemy' && WEAPONS[u.weapon].ranged)) fail.zbrane++;
  setWeapon(s, 'velitel', s.byId.takeda.weapon);
  if (new Set(ALLIES.map(k => s.byId[k].weapon)).size !== 3) fail.zbrane++;
  s.units = s.units.filter(u => u.team === 'ally');
  const give = t => applyPlan(s, validatePlan(parseOrder(t, s), s.world));
  const run = sec => { for (let i = 0; i < sec * 20; i++) { s.over = null; step(s); } };
  const [a, b, c] = ['takeda', 'velitel', 'hattori'].map(k => s.byId[k]);
  give('Seřaďte se za sebou, Takeda první, já druhý a Hattori třetí'); run(7);
  const gates = s.world.features.filter(f => f.type === 'torii');
  give('Všichni jděte k bráně');
  for (let i = 0; i < 25 * 20; i++) {
    s.over = null; step(s);
    if (i % 20 === 0 && a.path.length) { total++; if (d(a, b) < d(a, c)) good++; }
  }
  if (!(d(a, b) < d(a, c) && d(a, b) < 3)) fail.zastup++;
  give('Utvořte trojúhelník'); 
  applyPlan(s, validatePlan({ units: {}, formation: { shape: 'wedge', order: ['takeda', 'velitel', 'hattori'] } }, s.world)); run(8);
  const side = o => (o.x - a.x) * Math.cos(a.face) - (o.z - a.z) * Math.sin(a.face);
  if (!(side(b) > 0.3 && side(c) < -0.3)) fail.klin++;
  // AI pošle jen řetěz „kdo za kým“
  applyPlan(s, validatePlan({ units: { hattori: { steps: [{ type: 'formation_follow', leader: 'Velitel' }] }, velitel: { steps: [{ type: 'formation_follow', leader: 'Takeda' }] } } }, s.world));
  if (s.formation?.order.join() !== 'takeda,velitel,hattori') fail.retez++;
}
console.log('Selhání z 200 map:', fail, `| pořadí drženo za pochodu ${(100 * good / total).toFixed(1)} %`);
