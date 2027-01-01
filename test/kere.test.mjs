// 4.4: koho viděli zalézt do keře, toho v něm vidí; střelec ve skrytu nestřílí sám a výstřel ho prozradí, dokud z keře nevyleze
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, canSee, blockedBy, terrainBlocked } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const still = u => { u.cooldown = 1e9; u.go = 1e9; u.stun = 1e9; u.path = []; u.lurk = false; };
let tooFar = 0, seen = 0, blind = 0, shots = 0, quiet = 0;
for (let seed = 1; seed <= 80; seed++) for (const side of ['ally', 'enemy']) for (const far of [9, 18, 24]) { // přes 20 metrů už zalézání nikdo nevidí
  const w = makeWorld(seed), s = makeSim(w), f = w.features.filter(q => q.type === 'bush')[seed % 2]; if (!f) continue;
  const u = s.units.find(x => x.team === side), foes = s.units.filter(x => x.team !== side), out = { x: f.x, z: f.z + (side === 'ally' ? 1 : -1) * (f.radius + 1) }, eye = { x: Math.max(-19, Math.min(19, f.x + 1)), z: f.z + (side === 'ally' ? -1 : 1) * far }; if (Math.abs(eye.z) > 19 || Math.abs(out.z) > 19) continue;
  const put = (p, hide) => { s.units.forEach(still); Object.assign(u, p); for (const o of foes) Object.assign(o, hide ? { hp: 0 } : eye); for (const o of s.units) if (o.team === side && o !== u) Object.assign(o, { x: 19, z: side === 'ally' ? 19 : -19 }); step(s); };
  // hraniční případy (vidí jen o vlásek) se přeskočí
  const looks = () => [-0.8, 0, 0.8].flatMap(dx => [-0.8, 0, 0.8].map(dz => { const e = { x: eye.x + dx, z: eye.z + dz }; return !blockedBy(s, e, u) && !terrainBlocked(s, e, u); })), got = [];
  put(out); got.push(...looks()); put({ x: f.x, z: f.z }); got.push(...looks()); u.reveal = 0; const clear = got.every(Boolean), visible = clear && far <= 20; if (!clear && got.some(Boolean)) continue;
  for (let i = 0; i < 200; i++) put({ x: f.x, z: f.z });
  if (clear && far > 20) tooFar++; if (visible) { seen++; if (u.hidden) bad('viděli ho a zmizel', seed, side, far); } else { blind++; if (!u.hidden) bad('neviděli ho a je vidět', seed, side, far); }
}
// střelec ve skrytu: drží, číhá, čeká nebo nemá rozkaz = nestřílí; útok a výstřel do porostu ano a pak je vidět
for (let seed = 1; seed <= 60; seed++) for (const weapon of ['jumi', 'teppo']) for (const type of ['hold_position', 'ambush_in_bush', null, 'engage', 'fire_at']) {
  const w = makeWorld(seed), s = makeSim(w), [f, g] = w.features.filter(q => q.type === 'bush'); if (!g || D(f, g) > 15) continue; const u = s.byId.hattori, foe = s.units.filter(x => x.team === 'enemy'); u.weapon = weapon;
  const pin = () => { for (const o of foe) { still(o); Object.assign(o, { x: f.x + 0.5, z: f.z - 9 }); } for (const id of ['velitel', 'takeda']) { still(s.byId[id]); Object.assign(s.byId[id], { x: 19, z: 19 }); } if (!moved) Object.assign(u, { x: f.x, z: f.z, inBush: true }); }; let moved = false; if (f.z - 9 < -19) continue;
  pin(); u.spotted = false; if (type) applyPlan(s, validatePlan({ units: { hattori: { steps: [{ type, ...(type === 'fire_at' ? { feature: g.id } : type === 'engage' ? { target: 'nearest' } : {}) }] } } }, w));
  let fired = false; for (let i = 0; i < 160 && !fired; i++) { pin(); u.cooldown = Math.min(u.cooldown, 0.1); const before = s.shotAt.hattori; step(s); fired = s.shotAt.hattori !== before; }
  if (!['engage', 'fire_at'].includes(type)) { quiet++; if (fired) bad('střílí ze skrytu', seed, weapon, type); if (!u.hidden) bad('prozradil se bez výstřelu', seed, type); continue; }
  if (!fired) continue; shots++; u.queue = []; u.reactions = []; for (let i = 0; i < 200; i++) { pin(); u.cooldown = 1e9; step(s); } if (u.hidden) bad('po výstřelu zase zmizel', seed, weapon, type);
  moved = true; for (const o of foe) o.hp = o === foe[0] ? o.hp : 0; Object.assign(u, { x: f.x, z: f.z + f.radius + 1 }); step(s); if (u.spotted) bad('venku má být znovu čistý');
}
console.log(`viděli ${seen}, neviděli ${blind} (z toho ${tooFar} na víc než 20 m), ve skrytu nestřílel ${quiet}, střílel na rozkaz ${shots}`); if (!tooFar || !blind || !seen || !shots || !quiet) bad('málo případů'); console.log('Selhání:', fail);
