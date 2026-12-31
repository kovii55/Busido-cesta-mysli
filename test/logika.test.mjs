// Podklady pro známku z Logiky: zbraně, místa, co hráč věděl, výsledek každého rozkazu a pauzy bez rozkazu
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES, NAMES } from '../src/plan.js';
import { buildPrompt } from '../src/ai.js';
import { reviewPrompt } from '../src/memory.js';
import * as L from '../src/logika.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }; let longest = 0;
for (let seed = 1; seed <= 12; seed++) for (const size of [3, 10]) {
  const w = makeWorld(seed, { size }), s = makeSim(w), d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, 'wedge'); P.action(s, d, 'deselect'); P.selectAll(s, d, true); P.action(s, d, 'attack');
  const before = L.situation(s); applyPlan(s, validatePlan(P.buildPlan(d), w)); s.seg = 1; for (let i = 0; i < 300 && !s.over; i++) step(s); const now = L.situation(s), guide = L.weaponGuide(s);
  if (before.nasi.length !== size || !before.nasi.every((t, i) => t.includes(NAMES[ALLIES[i]]) && t.includes(WEAPONS[s.byId[ALLIES[i]].weapon].name))) bad('chybí naše zbraně', before.nasi);
  for (const e of s.units.filter(u => u.team === 'enemy')) { const armed = s.seen[e.id]?.armed; if (!armed && !ALLIES.some(id => s.byId[id].weapon === e.weapon) && !s.units.some(o => o.team === 'enemy' && o !== e && s.seen[o.id]?.armed && o.weapon === e.weapon) && guide.some(t => t.startsWith(WEAPONS[e.weapon].name + ':'))) bad('prozradil neznámou zbraň', seed, e.weapon); if (size === 3 && e.lurk && JSON.stringify(now.znamiNepratele).includes(WEAPONS[e.weapon].name) && !armed) bad('prozradil skrytého', seed); }
  if (s.byId[ALLIES[0]].squad !== undefined && !/v čele/.test(JSON.stringify(now.formace ?? 'v čele'))) bad('chybí čelo', now.formace);
  const hits = s.events.filter(e => e.type === 'hit'), done = L.outcome(s, 0); if (hits.length && !/způsobeno \d+, utrženo \d+/.test(done)) bad('chybí výsledek', done); if (L.outcome(s, 7) !== 'bez zásahů') bad('výsledek z cizí pauzy');
  if (L.deeds(s).length !== size) bad('chybí bojovníci');
  const p = buildPrompt(s, 'Všichni zaútočte.'), battle = { rozkazy: L.fit(Array.from({ length: 8 }, () => ({ text: 'x', situace: now, potom: done }))), zbrane: guide, bojovnici: L.deeds(s), mista: L.terrain(s) }, r = reviewPrompt([], battle); longest = Math.max(longest, r.length);
  for (const t of [p, r]) if (!/PŘIMĚŘENOST/.test(t) || !/ZBRANĚ/.test(t) || /undefined|NaN|\$\{/.test(t)) bad('zadání pro AI', /undefined|NaN|\$\{.{20}/.exec(t)?.[0]);
}
if (longest > 17000) bad('zadání je moc dlouhé', longest);
console.log('nejdelší závěrečné zadání', longest, 'znaků. Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
