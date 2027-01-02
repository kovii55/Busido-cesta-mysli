// Vykonatelný jazyk akcí (DSL) a jeho kontrola. Sem sahá offline parser i AI.
import { plain, findPlace } from './places.js';
import { SHAPES as FORMS, SQUADS } from './formations.js';
export const ACTIONS = ['move_to', 'take_cover', 'hide_in_bush', 'ambush_in_bush', 'hold_position', 'wait_until', 'formation_follow',
  'detach_from_formation', 'flank', 'shield_wall', 'aim_and_fire', 'engage', 'protect_ally', 'feint_and_retreat', 'retreat_to', 'follow_group', 'fire_at'];
export const EVENTS = ['arrived', 'after_seconds', 'all_allies_in_position', 'enemy_fires', 'ally_fires', 'any_fires', 'enemy_near', 'enemy_fires_or_near', 'enemy_enters_range', 'ally_hit', 'target_reloading', 'target_eliminated'];
// Celá sestava; do bitvy jde prvních „size“. Každý má jiné první písmeno (značky na mapě).
export const ROSTER = ['velitel', 'hattori', 'takeda', 'sanada', 'kiso', 'uesugi', 'mori', 'asano', 'nagao', 'ikeda'];
export const ALLIES = ROSTER.slice(0, 3); // mění se na místě přes setTeam
export function setTeam(size) { ALLIES.splice(0, ALLIES.length, ...ROSTER.slice(0, size)); }
export const NAMES = { velitel: 'Velitel', hattori: 'Hattori', takeda: 'Takeda', sanada: 'Sanada', kiso: 'Kiso', uesugi: 'Uesugi', mori: 'Mori', asano: 'Asano', nagao: 'Nagao', ikeda: 'Ikeda' };
export const COLORS = { velitel: '#f0d9a0', hattori: '#8fc7b5', takeda: '#f08a7a', sanada: '#9db7ea', kiso: '#e6b35a', uesugi: '#c79be0', mori: '#a5cf6a', asano: '#f3a9cd', nagao: '#7fd0e0', ikeda: '#d8cfc2' };
// kmeny jmen v českých pádech (bez diakritiky)
export const STEMS = { velitel: 'velitel', hattori: 'hattor', takeda: 'taked', sanada: 'sanad', kiso: 'kis(?:o|a|u|ovi|em|ovo|e)\\b', uesugi: 'uesug', mori: 'mori(?:ho|mu|m|)\\b', asano: 'asan(?:o|a|u|ovi|em|e)\\b', nagao: 'naga(?:o|a|u|ovi|em)\\b', ikeda: 'iked' };
export const stemOf = id => new RegExp('\\b' + STEMS[id]);

function cleanStep(s, id, world, featureIds, warnings) {
  const type = s?.type ?? s?.action;
  if (!ACTIONS.includes(type)) { warnings.push(`${NAMES[id]}: neznámá akce „${type}“`); return null; }
  const step = { ...s, type };
  delete step.action;
  if (step.peace) step.peace = true; else delete step.peace;
  if (step.leader) step.leader = allyId(step.leader) ?? step.leader;
  if (step.ally) step.ally = allyId(step.ally) ?? 'velitel';
  if (step.feature && !featureIds.has(step.feature)) { // AI občas pošle jméno místo id
    const byName = world.features.find(f => plain(f.name ?? '') === plain(step.feature));
    if (byName) step.feature = byName.id;
    else step.feature = findPlace(plain(step.feature), world, { x: 0, z: 8 })?.feature?.id ?? step.feature;
  }
  if (type === 'follow_group') { // za kým: oddíl (písmeno) nebo bojovník
    const t = step.who?.squad ?? step.who?.unit ?? step.who ?? step.squad ?? step.leader, k = typeof t === 'number' ? t : SQUADS.indexOf(String(t ?? '').trim().toUpperCase().replace(/^ODD[IÍ]L\s*/, ''));
    step.who = k >= 0 && k < SQUADS.length ? { squad: k } : { unit: allyId(t) };
    step.gap = Math.max(2, Math.min(12, Number(step.gap) || 4));
    if (step.who.unit !== undefined && (!ALLIES.includes(step.who.unit) || step.who.unit === id)) { warnings.push(`${NAMES[id]}: nevím, za kým jít`); return null; }
  }
  if (step.point && !(Number.isFinite(step.point.x) && Number.isFinite(step.point.z))) delete step.point;
  else if (step.point) step.point = { x: Math.max(-19, Math.min(19, step.point.x)), z: Math.max(-19, Math.min(19, step.point.z)) };
  for (const k of ['core', 'at']) if (step[k] && !(Number.isFinite(step[k].x) && Number.isFinite(step[k].z))) delete step[k];
  if (typeof step.until === 'string') step.until = { event: step.until };
  if (step.when && !step.until) step.until = typeof step.when === 'string' ? { event: step.when } : step.when;
  if (step.until && !EVENTS.includes(step.until.event)) { warnings.push(`${NAMES[id]}: neznámý spouštěč „${step.until.event}“`); delete step.until; }
  if (step.until?.event === 'after_seconds') { const n = parseFloat(String(step.until.value ?? '').replace(',', '.')); step.until = { ...step.until, value: Number.isFinite(n) ? Math.max(0.1, Math.min(300, Math.round(n * 10) / 10)) : 3 }; }
  if (type === 'wait_until' && !step.until) return null;
  if (step.feature && !featureIds.has(step.feature)) { warnings.push(`${NAMES[id]}: terénní prvek „${step.feature}“ neexistuje, vybírám nejbližší`); delete step.feature; }
  if (type === 'aim_and_fire' && world.features.some(f => f.id === step.feature && f.type === 'bush')) step.type = 'fire_at';
  if (type === 'formation_follow' && (!ALLIES.includes(step.leader) || step.leader === id)) { warnings.push(`${NAMES[id]}: formace bez platného vůdce`); return null; }
  return step;
}

// Vrátí čistý plán; neznámé věci zahodí a zapíše do warnings.
export function validatePlan(raw, world) {
  const warnings = [];
  const units = {};
  const featureIds = new Set(world.features.map(f => f.id));
  // AI někdy vrátí „plans“, seznam místo objektu nebo jména s velkým písmenem
  const src = raw?.units ?? raw?.plans ?? raw ?? {}, given = {};
  for (const [k, v] of Array.isArray(src) ? src.map(o => [o?.id ?? o?.unit ?? '', o]) : Object.entries(src)) for (const id of /^(all|vsichni|tym)$/.test(plain(k)) ? ALLIES : String(k).split(/[,;+]\s*/).map(allyId)) if (ALLIES.includes(id)) given[id] ??= v; // „hattori,kiso“ = stejné kroky pro oba
  for (const id of Object.keys(given)) { // v pořadí, v jakém o nich rozkaz mluví
    const u = given[id];
    if (!u) continue;
    const list = Array.isArray(u) ? u : u.steps ?? u.stepQueue;
    if (!Array.isArray(list)) continue;
    const here = list.findIndex(s => s?.type === 'form_up' && s.key === undefined); // značka od AI: tady se utvoří formace, co je před ní, udělá každý ještě sám
    const steps = list.map((s, i) => i < here && s && typeof s === 'object' ? { ...s, early: true } : s).filter(s => !(s?.type === 'form_up' && s.key === undefined)).slice(0, 16).map(s => cleanStep(s, id, world, featureIds, warnings)).filter(Boolean);
    // reakce: {when: událost, do: krok}
    const reactions = (Array.isArray(u.reactions) ? u.reactions : []).slice(0, 4).map(r => {
      let when = r?.when ?? r?.trigger ?? r?.event, todo = r?.do ?? r?.then ?? r?.action;
      if (typeof when === 'string') when = { event: when, value: r.value };
      if (typeof todo === 'string') todo = { type: todo };
      const step = EVENTS.includes(when?.event) && todo && cleanStep(todo, id, world, featureIds, warnings);
      if (!step || step.type === 'wait_until') { warnings.push(`${NAMES[id]}: nesrozumitelná reakce`); return null; }
      return { when, do: step };
    }).filter(Boolean);
    if (steps.length) units[id] = { steps, reactions };
  }
  // rozdělení na oddíly A, B, C
  const squads = {}, per = {}, letter = k => { const i = SQUADS.indexOf(String(k).trim().toUpperCase().slice(-1)); return i >= 0 ? i : k !== '' && Number(k) >= 0 && Number(k) < SQUADS.length ? Number(k) : -1; };
  for (const [k, v] of Object.entries(raw?.squads ?? {})) {
    if (Array.isArray(v)) { if (letter(k) >= 0) for (const id of v.map(allyId)) if (ALLIES.includes(id)) squads[id] = letter(k); }
    else if (allyId(k) && letter(v) >= 0) squads[allyId(k)] = letter(v);
  }
  // „formations“: seznam nových formací (každá dostane vlastní oddíl sama), nebo změna podle písmene oddílu
  const forms = [], end = (Array.isArray(raw?.disband) ? raw.disband : raw?.disband ? [raw.disband] : []).map(x => allyId(x) ?? letter(x)).filter(x => x !== -1);
  const list = raw?.forms ?? raw?.formations;
  if (Array.isArray(list)) { for (const f of list) { const g = readFormation({ formation: f }, {}); if (g?.order) forms.push(g); else if (g && g !== 'none' && letter(f.group ?? '') >= 0) per[letter(f.group)] = { formation: g }; } }
  else for (const [k, f] of Object.entries(list ?? {})) { const g = readFormation({ formation: f }, {}); if (g?.order) forms.push(g); else if (letter(k) >= 0) per[letter(k)] = { formation: g }; }
  // každý smí být jen v jedné formaci; pohyb patří prvnímu
  const used = new Set();
  for (const f of forms) { f.order = f.order.filter(id => !used.has(id)); f.order.forEach(id => used.add(id)); }
  const single = raw?.formation && !forms.length ? readFormation(raw, units) : null;
  for (const f of [...forms, ...(single?.order && !single.derived ? [single] : [])]) {
    const lead = f.order[0], from = f.order.slice(1).find(id => units[id]?.steps.some(s => ['move_to', 'engage', 'flank', 'retreat_to', 'follow_group'].includes(s.type)));
    if (!units[lead] && from && !raw?.solo?.length) units[lead] = { steps: units[from].steps.map(s => ({ ...s })), reactions: [] };
  }
  for (const id of (Array.isArray(raw?.release) ? raw.release : []).map(allyId).filter(id => ALLIES.includes(id))) { units[id] ??= { steps: [], reactions: [] }; if (!units[id].steps.some(s => s.type === 'detach_from_formation')) units[id].steps.unshift({ type: 'detach_from_formation' }); }
  for (const [k, p] of Object.entries(raw?.per ?? {})) per[k] = { formation: readFormation(p, {}), march: readMarch(p), tail: readTail(p) };
  const who = v => v === true || v === 'all' || (Array.isArray(v) && v.some(x => /^(all|vsichni|tym)$/.test(plain(x)))) ? [...ALLIES] : (Array.isArray(v) ? v : v && typeof v === 'string' ? [v] : []).map(allyId).filter(id => ALLIES.includes(id));
  return { clear: who(raw?.clear), skip: who(raw?.skip), summary: String(raw?.summary ?? ''), units, warnings, forms: forms.filter(f => f.order.length > 1), end, said: raw?.said, formation: Object.keys(per).length || forms.length ? null : readFormation(raw, units), march: readMarch(raw), solo: Array.isArray(raw?.solo) ? raw.solo.map(allyId).filter(Boolean) : [],
    tail: readTail(raw), squads: Object.keys(squads).length ? squads : undefined, per: Object.keys(per).length ? per : undefined, scores: readScores(raw), raw: raw?.raw, cut: Array.isArray(raw?.cut) ? raw.cut.filter(x => typeof x === 'number' || typeof x === 'string') : undefined, suspects: readSuspects(raw, world) };
}
// Porosty, o kterých hráč řekl, že v nich někdo je
function readSuspects(raw, world) {
  const list = (Array.isArray(raw?.suspects) ? raw.suspects : []).map(v => world.features.find(f => f.type === 'bush' && (f.id === v || plain(f.name) === plain(v)))?.id).filter(Boolean);
  return [...new Set(list)];
}
function readMarch(raw) {
  const m = raw?.march;
  if (!m || typeof m !== 'object') return undefined;
  return { shape: shapeOf(m.shape), order: Array.isArray(m.order) ? [...new Set(m.order.map(allyId).filter(Boolean))] : [], spacing: m.spacing };
}
const readTail = raw => Array.isArray(raw?.tail?.ids) ? { ids: raw.tail.ids.map(allyId).filter(Boolean), gap: Number(raw.tail.gap) || 3 } : undefined;

function readScores(raw) {
  const one = k => Number.isFinite(raw?.[k + 'Score']) ? { value: Math.round(Math.max(0, Math.min(100, raw[k + 'Score']))), why: String(raw[k + 'Reason'] ?? '') } : null;
  const logic = one('logic'), memory = one('memory');
  return logic || memory ? { logic, memory } : undefined;
}

const shapeOf = x => x === 'triangle' ? 'wedge' : FORMS[x] ? x : undefined;
export function allyId(name) {
  const p = plain(name ?? '').trim();
  return ROSTER.includes(p) ? p : /^(ja|me|velitel)/.test(p) ? 'velitel' : ROSTER.find(id => stemOf(id).test(p)) ?? null;
}
// Formaci určuje hra, ne jednotlivé kroky: jeden vůdce, pevné pořadí, žádné kruhy.
function readFormation(raw, units) {
  const f = raw?.formation;
  if (f === 'none' || f?.shape === 'none') return 'none';
  const order = Array.isArray(f?.order) ? [...new Set(f.order.map(allyId).filter(id => ALLIES.includes(id)))] : [];
  if (order.length > 1) return { shape: shapeOf(f.shape) ?? 'column', order, spacing: f.spacing, ...(f.slots ? { slots: f.slots } : {}), ...(order.includes(f.head) ? { head: f.head } : {}), ...(Array.isArray(f.rank) ? { rank: f.rank.filter(id => order.includes(id)), ...(order.includes(f.chief) ? { chief: f.chief } : {}) } : {}) };
  const follows = Object.entries(units).flatMap(([id, u]) => u.steps.filter(s => s.type === 'formation_follow').map(s => ({ id, s })));
  if (!follows.length) return f && (shapeOf(f.shape) || f.spacing) ? { shape: shapeOf(f.shape), order: null, spacing: f.spacing } : null;
  // řetěz „C za B, B za A“ se čte jako pořadí A, B, C
  const after = Object.fromEntries(follows.map(x => [x.id, x.s.leader]));
  const root = follows.map(x => x.s.leader).find(id => !(id in after)) ?? follows[0].s.leader;
  const depth = (id, seen = []) => id === root || seen.includes(id) || !after[id] ? 0 : 1 + depth(after[id], [...seen, id]);
  const list = [root, ...follows.map(x => x.id).filter(id => id !== root)].sort((a, b) => depth(a) - depth(b));
  const shape = shapeOf(f?.shape) ?? (follows.every(x => x.s.slot && !x.s.slot.side) ? 'column' : shapeOf(follows[0].s.shape) ?? 'wedge');
  for (const x of follows) x.s.leader = root;
  if (units[root]) units[root].steps = units[root].steps.filter(s => s.type !== 'formation_follow');
  return { shape, order: [...new Set(list)], spacing: f?.spacing, derived: true };
}
