// 4.1: kdo jde za někým, schová se s ním; střelba do porostu naslepo; oklika střelců má mez
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, suspect } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as P from '../src/planner.js';
const alive = (s, t) => s.units.filter(u => u.team === t && u.hp > 0);
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const calm = s => s.units.forEach(u => { if (u.team === 'enemy') { u.x = -19.5; u.z = -19.5; u.cooldown = 1e9; u.go = 1e9; u.stun = 1e9; u.hidden = false; u.path = []; } });
const go = (s, sec, stop) => { for (let t = 0; t < sec; t += 0.05) { calm(s); step(s); if (stop?.()) return t; } return sec; };
let n = 0, ok = 0;
for (const size of [3, 5]) for (const type of ['boulder', 'bush']) for (let seed = 1; seed <= 25; seed++) {
  const w = makeWorld(seed, { size }), f = w.features.filter(q => q.type === type && q.z > 2).sort((a, b) => D(a, { x: 0, z: 14 }) - D(b, { x: 0, z: 14 }))[0]; if (!f) continue;
  for (const whole of [false, true]) {
    const s = makeSim(w), [a, b, c] = s.lineup;
    const plan = { units: { [a]: { steps: [{ type: type === 'bush' ? 'hide_in_bush' : 'take_cover', feature: f.id }] }, [b]: { steps: [{ type: 'follow_group', who: { unit: a }, gap: 2 }] } } };
    if (whole) plan.units[c] = { steps: [{ type: 'follow_group', who: { unit: b }, gap: 2 }] };
    applyPlan(s, validatePlan(plan, w)); n++;
    go(s, 45);
    const near = u => type === 'bush' ? D(u, f) < f.radius + 0.35 : u.hide?.id === f.id && D(u, u.hide) < 0.6 && u.low > 0.5;
    const men = [a, b, ...(whole ? [c] : [])].map(id => s.byId[id]);
    if (men.every((u, i) => near(u) && (!i || u.low > 0.5))) ok++; else bad(`schova-${type}`, size, seed, men.map(u => `${u.id} ${near(u)} ${D(u, f).toFixed(1)}/${f.radius} ${u.low?.toFixed(1)} ${u.status}`));
    // vyrazí-li ten vpředu dál, jde zase za ním
    applyPlan(s, validatePlan({ units: { [a]: { steps: [{ type: 'move_to', point: { x: 0, z: 16 } }] } } }, w));
    go(s, 25); if (D(s.byId[b], s.byId[a]) > 5 || s.byId[b].low > 0.5) bad('zase-jde', size, type, seed, D(s.byId[b], s.byId[a]).toFixed(1), s.byId[b].status);
  }
}
// celá formace jde za oddílem, který se schová: schová se tam celá, jen přikrčením
for (const type of ['boulder', 'bush']) for (let seed = 1; seed <= 20; seed++) {
  const w = makeWorld(seed, { size: 5 }), f = w.features.filter(q => q.type === type && q.z > 2).sort((a, b) => D(a, { x: 0, z: 14 }) - D(b, { x: 0, z: 14 }))[0]; if (!f) continue; const s = makeSim(w), d = P.newDraft(), [a, b, c, e, g] = s.lineup;
  for (const id of [c, e, g]) P.toggle(s, d, id); P.action(s, d, 'column'); P.action(s, d, 'follow'); P.action(s, d, 'behind:' + a); P.action(s, d, 'followok'); d.sel = []; P.toggle(s, d, a); P.tap(s, d, { feature: f });
  applyPlan(s, validatePlan(P.buildPlan(d), w)); go(s, 45); const lead = s.byId[a], hid = lead.hide || lead.bush; if (!hid) continue; n++; const men = [c, e, g].map(id => s.byId[id]);
  if (men.every(u => u.low > 0.5 && D(u, f) < f.radius + (type === 'bush' ? 0.35 : 3.5))) ok++; else bad(`formace-${type}`, seed, lead.status, men.map(u => `${u.id} ${D(u, f).toFixed(1)}/${f.radius} ${u.low?.toFixed(1)} ${u.status}`));
}
console.log(`Schová se s tím, za kým jde: ${ok}/${n}`);
// výstřel naslepo: bez hlášení jedna třetina, s hlášením odhalí vždy; po odhalení je hotovo pro všechny
const tally = told => { let shots = 0, hit = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const w = makeWorld(seed), s = makeSim(w), foe = alive(s, 'enemy')[0], f = w.features.find(q => q.type === 'bush'); if (!f) continue;
    const u = s.byId.hattori, m = s.byId.takeda; for (const g of [u, m]) { g.weapon = 'jumi'; }
    if (told) suspect(s, f.id);
    applyPlan(s, validatePlan({ units: { hattori: { steps: [{ type: 'fire_at', feature: f.id }] }, takeda: { steps: [{ type: 'wait_until', until: { event: 'after_seconds', seconds: 30 } }, { type: 'fire_at', feature: f.id }] } } }, w));
    let gone = false; const hp = foe.hp;
    for (let t = 0; t < 28; t += 0.05) {
      for (const e of alive(s, 'enemy')) { if (e === foe) { if (!e.spotted) { e.x = f.x; e.z = f.z; e.path = []; e.lurk = true; e.hidden = true; e.inBush = true; } e.stun = 1e9; e.go = 1e9; } else { e.x = -19.5; e.z = -19.5; e.stun = 1e9; e.go = 1e9; } e.cooldown = 1e9; }
      s.byId.velitel.x = m.x = 15; s.byId.velitel.z = m.z = 17;
      step(s); if (s.log.some(l => /vystřelil do místa/.test(l.text))) { gone = true; break; }
    }
    if (!gone) continue; shots++; const seen = foe.spotted; if (seen) hit++;
    step(s); step(s);
    if (seen && !told && foe.hp >= hp) bad('odhalen-nezranen', seed);
    const left = m.queue.slice(m.step).find(q => q.type === 'fire_at');
    if (seen && !left?.off) bad('neukonceno', seed); if (!seen && left?.off) bad('ukonceno-brzy', seed);
  } return [hit, shots]; };
const [h1, n1] = tally(false), [h2, n2] = tally(true); console.log(`Naslepo ${h1}/${n1}, do nahlášeného ${h2}/${n2}`);
if (Math.abs(h1 / n1 - 1 / 3) > 0.08) bad('tretina', h1 / n1); if (h2 !== n2) bad('nahlaseny', h2, n2);
// oklika: cesta střelce je nejvýš o 5 m delší než přímá za každého nepřítele v cestě (nejvýš tři) a drží se dál od ostří
import { findPath } from '../src/nav.js';
let most = 0, closer = 0, walks = 0;
for (let seed = 1; seed <= 60; seed++) {
  const w = makeWorld(seed), s = makeSim(w), u = s.byId.hattori; u.weapon = 'jumi'; const goal = { x: 0, z: -12 };
  applyPlan(s, validatePlan({ units: { hattori: { steps: [{ type: 'move_to', point: goal }] } } }, w));
  for (let t = 0; t < 12 && u.hp > 0; t += 0.05) {
    const before = u.wary; step(s);
    if (u.wary !== before && u.path.length) { walks++; let d = 0, a = u; for (const q of u.path) { d += D(a, q); a = q; } let p = 0; a = u; for (const q of findPath(s.grid, u, u.goal)) { p += D(a, q); a = q; } most = Math.max(most, d - p); if (d - p > 15.6) bad('oklika', seed, (d - p).toFixed(1)); }
  }
}
console.log(`Rozhodnutí o cestě ${walks}, největší oklika ${most.toFixed(1)} m`); if (most < 0.5) bad('neobchazi');
console.log('Selhání:', fail);
