// Vykonatelný jazyk akcí (DSL) a jeho kontrola. Sem sahá offline parser i AI.
import { plain } from './places.js';
export const ACTIONS = ['move_to', 'take_cover', 'hide_in_bush', 'ambush_in_bush', 'hold_position', 'wait_until', 'formation_follow',
  'detach_from_formation', 'flank', 'shield_wall', 'aim_and_fire', 'engage', 'protect_ally', 'feint_and_retreat', 'retreat_to'];
export const EVENTS = ['arrived', 'after_seconds', 'all_allies_in_position', 'enemy_fires', 'enemy_enters_range', 'ally_hit', 'target_reloading', 'target_eliminated'];
export const ALLIES = ['velitel', 'hattori', 'takeda'];
export const NAMES = { velitel: 'Velitel', hattori: 'Hattori', takeda: 'Takeda' };

// Vrátí čistý plán; neznámé věci zahodí a zapíše do warnings.
export function validatePlan(raw, world) {
  const warnings = [];
  const units = {};
  const featureIds = new Set(world.features.map(f => f.id));
  for (const id of ALLIES) {
    const u = raw?.units?.[id] ?? raw?.[id];
    if (!u) continue;
    const list = Array.isArray(u) ? u : u.steps ?? u.stepQueue;
    if (!Array.isArray(list)) continue;
    const steps = [];
    for (const s of list.slice(0, 10)) {
      if (!ACTIONS.includes(s?.type)) { warnings.push(`${NAMES[id]}: neznámá akce „${s?.type}“`); continue; }
      const step = { ...s };
      if (step.feature && !featureIds.has(step.feature)) { // AI občas pošle jméno místo id
        const byName = world.features.find(f => plain(f.name ?? '') === plain(step.feature));
        if (byName) step.feature = byName.id;
      }
      if (step.point && !(Number.isFinite(step.point.x) && Number.isFinite(step.point.z))) delete step.point;
      if (typeof step.until === 'string') step.until = { event: step.until };
      if (step.when && !step.until) step.until = typeof step.when === 'string' ? { event: step.when } : step.when;
      if (step.until && !EVENTS.includes(step.until.event)) { warnings.push(`${NAMES[id]}: neznámý spouštěč „${step.until.event}“`); delete step.until; }
      if (step.type === 'wait_until' && !step.until) continue;
      if (step.feature && !featureIds.has(step.feature)) { warnings.push(`${NAMES[id]}: terénní prvek „${step.feature}“ neexistuje, vybírám nejbližší`); delete step.feature; }
      if (step.type === 'formation_follow' && (!ALLIES.includes(step.leader) || step.leader === id)) { warnings.push(`${NAMES[id]}: formace bez platného vůdce`); continue; }
      steps.push(step);
    }
    if (steps.length) units[id] = { steps, reactions: Array.isArray(u.reactions) ? u.reactions.slice(0, 4) : [] };
  }
  return { summary: String(raw?.summary ?? ''), units, warnings, formation: readFormation(raw, units) };
}

const SHAPES = ['column', 'line', 'wedge'];
// Formaci určuje hra, ne jednotlivé kroky: jeden vůdce, pevné pořadí, žádné kruhy.
function readFormation(raw, units) {
  const f = raw?.formation;
  if (f === 'none' || f?.shape === 'none') return 'none';
  const complete = list => [...new Set([...list.filter(id => ALLIES.includes(id)), ...ALLIES.filter(id => list.includes(id))])];
  if (f && Array.isArray(f.order)) {
    const order = complete(f.order);
    if (order.length > 1) return { shape: SHAPES.includes(f.shape) ? f.shape : 'column', order };
  }
  const follows = Object.entries(units).flatMap(([id, u]) => u.steps.filter(s => s.type === 'formation_follow').map(s => ({ id, s })));
  if (!follows.length) return null;
  const followers = follows.map(x => x.id);
  const leader = follows.map(x => x.s.leader).find(id => !followers.includes(id)) ?? follows[0].s.leader;
  const order = [leader, ...followers.filter(id => id !== leader)];
  const shape = follows.every(x => x.s.slot && !x.s.slot.side) ? 'column' : SHAPES.includes(follows[0].s.shape) ? follows[0].s.shape : 'wedge';
  for (const x of follows) { x.s.leader = leader; x.s.shape = shape; }
  if (units[leader]) units[leader].steps = units[leader].steps.filter(s => s.type !== 'formation_follow');
  return { shape, order: [...new Set(order)] };
}
