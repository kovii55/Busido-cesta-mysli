// Hlášení nepřítele v porostu: slovem i ťuknutím, střelba naslepo, střeh
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, suspectsLeft, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const say = (sim, t) => { const l = parseOrder(t, sim), d = P.newDraft(), p = validatePlan(l, sim.world); if (l.solo.length) p.solo = l.solo; P.mergePlan(sim, d, p); return { l, d }; };
let spies = 0, hit = 0, seen = 0, calm = 0, tried = 0;
for (let seed = 1; seed <= 200; seed++) {
  const sim = makeSim(makeWorld(seed)), spy = sim.units.find(u => u.lurk);
  for (const b of sim.world.features.filter(f => f.type === 'bush')) {
    const { l } = say(sim, `Pozor, v místě ${b.name} je nepřítel.`); if (l.suspects[0] !== b.id) bad('jmeno', seed, b.name, l.suspects[0] && sim.world.features.find(f => f.id === l.suspects[0]).name);
    if (Object.keys(l.units).length) bad('nikdo-se-nema-hnout', b.name, l.units);
  }
  if (say(sim, 'Takeda ať se schová do keře a bodá každého, kdo se přiblíží.').l.suspects.length) bad('lecka-neni-hlaseni');
  if (!spy) continue; spies++;
  const bush = sim.world.features.filter(f => f.type === 'bush').sort((a, b) => Math.hypot(a.x - spy.x, a.z - spy.z) - Math.hypot(b.x - spy.x, b.z - spy.z))[0];
  const alone = s => s.units.forEach(u => { if (u.team === 'enemy' && !u.lurk && u.id !== spy.id) { u.x = -19; u.z = -19; u.cooldown = 1e9; u.go = 1e9; u.stun = 1e9; } });
  // střelba
  let s = makeSim(makeWorld(seed)); s.byId.hattori.weapon = 'jumi';
  let d = P.newDraft(); P.toggle(s, d, 'hattori'); P.action(s, d, 'shoot'); P.tap(s, d, { feature: bush }); if (d.units.hattori?.[0].type !== 'fire_at') bad('krok', d.msg, d.units);
  P.cardHtml(s, d, true); P.describeAll(s, d); applyPlan(s, validatePlan(P.buildPlan(d), s.world));
  const hp = s.byId[spy.id].hp; for (let t = 0; t < 25 && s.byId[spy.id].lurk; t += 0.05) { alone(s); step(s); } tried++;
  if (!s.byId[spy.id].lurk) seen++; if (s.byId[spy.id].hp < hp) hit++;
  // hlášení: na místo dojdou a nepřekvapí je
  s = makeSim(makeWorld(seed)); d = P.newDraft(); P.action(s, d, 'spot'); P.tap(s, d, { feature: bush }); if (d.marks[0] !== bush.id || P.isEmpty(d)) bad('znacka');
  P.toggle(s, d, 'velitel'); P.tap(s, d, { point: { x: bush.x, z: bush.z } }); applyPlan(s, validatePlan(P.buildPlan(d), s.world)); if (suspectsLeft(s) !== 0) bad('pocet', suspectsLeft(s));
  let shock = false; for (let t = 0; t < 30 && s.byId[spy.id].lurk; t += 0.05) { alone(s); step(s); if (s.log.some(e => /Přepad/.test(e.text))) shock = true; } if (!shock) calm++;
}
{ const s = makeSim(makeWorld(3)); const b = s.world.features.filter(f => f.type === 'bush'), d = P.newDraft(); for (const f of b) { P.action(s, d, 'spot'); P.tap(s, d, { feature: f }); } if (d.marks.length !== 1) bad('limit', d.marks); const v = say(s, 'Hattori vystřel do keře u nepřítele.'); if (WEAPONS[s.byId.hattori.weapon].ranged ? !v.d.units.hattori : !v.l.notes.length) bad('text-strelba', v.l); }
console.log(`Léček ${spies}: po výstřelu odhalen ${seen}/${tried}, zasažen ${hit}, s hlášením nepřekvapil ${calm}/${spies}`); console.log('Selhání:', fail);
