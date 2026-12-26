// Ověření obou vzorových rozkazů na mnoha mapách: node test/sim.test.mjs
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { parseOrder } from '../src/parser.js';
import { validatePlan } from '../src/plan.js';

const A = 'Všichni se schovejte za balvany na naší straně, a až nepřátelský střelec vystřelí, společně zaútočte ve formaci — ten s kopím první a ostatní dva hned za ním.';
const B = 'Takeda s kopím ať se schová do keře a bodá každého, kdo se přiblíží, a my dva se od něj oddělíme a obejdeme je zleva.';
const show = p => Object.fromEntries(Object.entries(p.units).map(([k, v]) => [k, v.steps.map(s => s.type + (s.target ? ':' + s.target : '')).join(' > ')]));
const N = 200;
let fail = { coverHit: 0, cover: 0, lead: 0, noAttack: 0, stuck: 0, bush: 0, flank: 0 };
for (let seed = 1; seed <= N; seed++) {
  let sim = makeSim(makeWorld(seed), { fixed: true });
  let plan = validatePlan(parseOrder(A, sim), sim.world);
  if (seed === 1) console.log('A', show(plan), plan.warnings);
  applyPlan(sim, plan);
  let shot = false, hitBefore = false, coverOk = null, attacked = false;
  for (let i = 0; i < 20 * 60 && !sim.over; i++) {
    const hp = ['velitel', 'hattori', 'takeda'].map(k => sim.byId[k].hp);
    step(sim);
    const hurtNow = ['velitel', 'hattori', 'takeda'].some((k, j) => sim.byId[k].hp < hp[j]);
    if (!shot && sim.lastEnemyShot >= 0) { shot = true; coverOk = ['velitel', 'hattori', 'takeda'].every(k => sim.byId[k].crouch || sim.byId[k].queue[sim.byId[k].step]?.type !== 'take_cover'); }
    if (hurtNow && sim.t < 7) hitBefore = true;
    if (sim.byId.takeda.queue[sim.byId.takeda.step]?.type === 'engage') attacked = true;
  }
  if (hitBefore) fail.coverHit++;
  if (!coverOk) fail.cover++;
  if (!attacked) fail.lead++;
  if (sim.byId.e_gun.hp > 0 && sim.units.some(u => u.team === 'ally' && u.hp > 0)) fail.stuck++;

  sim = makeSim(makeWorld(seed), { fixed: true });
  plan = validatePlan(parseOrder(B, sim), sim.world);
  if (seed === 1) console.log('B', show(plan), plan.warnings);
  applyPlan(sim, plan);
  let inBush = false, maxLeft = 0;
  for (let i = 0; i < 20 * 25 && !sim.over; i++) {
    step(sim);
    if (sim.byId.takeda.queue[sim.byId.takeda.step]?.type === 'ambush_in_bush') inBush = true;
    maxLeft = Math.min(maxLeft, sim.byId.velitel.x);
  }
  if (!inBush) fail.bush++;
  if (maxLeft > -11) fail.flank++;
}
console.log(`Selhání z ${N} map:`, fail);
