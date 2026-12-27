// Rozkazy ťukáním do mapy: sestaví stejný plán jako parser nebo AI, jen přesně a bez psaní.
import { findPath } from './nav.js';
import { seenByTeam, markNo, anon, membersOf, formationIn, awayIn, spacingFrom } from './sim.js';
import { ALLIES, NAMES } from './plan.js';
import { SHAPES, SQUADS } from './formations.js';

const SHAPE = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, `${v.name} ${v.icon}`]));
const squadOf = (sim, d, id) => d.assign[id] ?? sim.byId[id].squad ?? 0;
const everyone = sim => ALLIES.filter(id => sim.byId[id].hp > 0);
const living = (sim, d) => everyone(sim).filter(id => d.cmd ? id === d.cmd : squadOf(sim, d, id) === d.squad);

// Rozpracovaný rozkaz. Formace, vedení a doprovod má každý oddíl (squad) svoje.
export function newDraft(cmd = null, squad = 0) {
  const d = { cmd, squad, units: {}, per: {}, assign: {}, reactions: {}, soft: [], quiet: false, gap: 3, sel: cmd ? [cmd] : [], used: false, msg: '' };
  for (const key of ['formation', 'march', 'command', 'tail', 'detached'])
    Object.defineProperty(d, key, { get() { return this.per[this.squad]?.[key]; }, set(v) { (this.per[this.squad] ??= {})[key] = v; } });
  return d;
}
export const formationOf = (sim, d) => d.formation === undefined ? (sim.squads ? formationIn(sim, d.squad) : sim.formation) : d.formation === 'none' ? null : d.formation;
export function buildPlan(d) {
  const parts = Object.entries(d.per), commands = parts.map(([, p]) => p.command), out = parts.flatMap(([, p]) => p.detached ?? []);
  const marchOf = p => p.march && Object.values(d.units).some(s => s.some(q => q.peace)) ? p.march : undefined;
  const plan = { units: Object.fromEntries(Object.entries(d.units).map(([id, steps]) => [id, { steps, reactions: d.reactions[id] ?? [] }])),
    solo: Object.keys(d.units).filter(id => !commands.includes(id) && !out.includes(id) && !d.soft.includes(id)) };
  if (Object.keys(d.assign).length || parts.some(([k]) => k !== '0')) {
    plan.squads = Object.fromEntries(Object.entries(d.assign).map(([id, k]) => [id, SQUADS[k]]));
    plan.per = Object.fromEntries(parts.map(([k, p]) => [k, { formation: p.formation, march: marchOf(p), tail: p.tail }]));
  } else Object.assign(plan, { formation: d.formation, tail: d.tail, march: d.per[0] && marchOf(d.per[0]) });
  return plan;
}
export const isEmpty = d => !Object.keys(d.units).length && !Object.keys(d.assign).length && Object.values(d.per).every(p => p.formation === undefined && !p.tail);

// Co bojovníkovi ještě zbývá z dřívějších rozkazů – na to nové pokyny navazují
const INNER = ['pick', 'own', 'attacking', 'reaction', 'rejoin'];
export function standing(sim, id, whole = false) {
  const u = sim.byId[id], left = u.queue.slice(u.step), cut = left.findIndex(s => s.rejoin);
  const mine = whole && cut >= 0 ? left.slice(cut + 1) : cut >= 0 ? left.slice(0, cut) : left;
  return mine.filter(s => s.type !== 'formation_follow' && !s.reaction).map(s => Object.fromEntries(Object.entries(s).filter(([k]) => !INNER.includes(k))));
}

// Přidá do konceptu plán z textu (od AI nebo z češtiny)
export function mergePlan(sim, d, plan, { append = false } = {}) {
  Object.assign(d.assign, plan.squads ?? {});
  for (const [id, u] of Object.entries(plan.units)) {
    const old = (typeof append === 'function' ? append(id) : append) ? d.units[id] ?? standing(sim, id) : [];
    while (u.steps.length && ENDLESS.includes(old.at(-1)?.type)) old.pop();
    d.units[id] = [...old, ...u.steps].slice(-10);
    d.reactions[id] = u.reactions;
    if (!plan.solo?.includes(id) && !d.soft.includes(id)) d.soft.push(id);
  }
  const at = d.squad, part = (k, p) => {
    d.squad = k;
    const now = formationOf(sim, d), f = p.formation;
    if (f === 'none') d.formation = 'none';
    else if (f && !(f.derived && now)) {
      const order = (f.order ?? now?.order ?? []).filter(id => sim.byId[id].hp > 0 && squadOf(sim, d, id) === k);
      if (order.length > 1) d.formation = { shape: f.shape ?? now?.shape ?? 'column', order, spacing: spacingFrom(f.spacing, now?.spacing), slots: f.slots };
    }
    if (p.march) d.march = p.march;
    if (p.tail?.ids.length) d.tail = p.tail;
    const head = formationOf(sim, d)?.order[0];
    if (head && plan.units[head] && !plan.solo?.includes(head)) d.command = head;
  };
  if (plan.per) for (const [k, p] of Object.entries(plan.per)) part(+k, p);
  else {
    const lead = plan.formation?.order?.[0] ?? Object.keys(plan.units)[0];
    part(lead ? squadOf(sim, d, lead) : at, plan);
  }
  d.squad = at;
  d.sel = []; d.used = false;
}

const ENDLESS = ['hold_position', 'ambush_in_bush'];
const whole = (f, sel) => !!f && f.order.every(id => sel.includes(id));

export function toggle(sim, d, id) {
  if (sim.byId[id].hp <= 0) return;
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; d.msg = id === d.cmd ? '' : `V téhle pauze velíš jen sobě (${NAMES[d.cmd]}). Ostatní plní, co mají.`; return; }
  // k označené formaci se další bojovník přidává
  if (squadOf(sim, d, id) !== d.squad) { d.squad = squadOf(sim, d, id); d.sel = [id]; d.used = false; d.msg = `Oddíl ${SQUADS[d.squad]}, vybrán ${NAMES[id]}.`; return; }
  if (d.used && !(whole(formationOf(sim, d), d.sel) && !d.sel.includes(id))) { d.sel = []; d.used = false; } // po vydaném pokynu začíná nový výběr
  d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : [...d.sel, id];
  d.used = false; d.msg = '';
}

export function selectAll(sim, d) {
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; return; }
  const order = formationOf(sim, d)?.order ?? [];
  d.sel = [...order, ...living(sim, d).filter(id => !order.includes(id))];
  d.used = false; d.msg = '';
}

function leaveFormation(sim, d, ids) {
  const f = formationOf(sim, d);
  if (!f || !ids.some(id => f.order.includes(id))) return;
  const order = f.order.filter(id => !ids.includes(id));
  d.formation = order.length > 1 ? { ...f, order } : 'none';
}

function give(sim, d, steps, label) {
  if (!d.sel.length) { d.msg = 'Nejdřív vyber bojovníka (nahoře v kartě nebo ťuknutím na něj).'; return; }
  const f = formationOf(sim, d);
  let ids = d.sel.filter(id => sim.byId[id].hp > 0), followed = false;
  const all = whole(f, ids);
  if (all) { // rozkaz celé formaci; kdo je navíc, půjde za ní
    const head = f.order[0], extra = ids.filter(id => !f.order.includes(id));
    d.command = head;
    followed = true;
    for (const id of f.order) if (id !== head) delete d.units[id];
    d.soft = d.soft.filter(id => !ids.includes(id));
    if (d.quiet) { // bez boje jdou společně všichni označení
      for (const id of ids) d.units[id] = [...(d.units[id] ?? []).filter(s => s.peace), ...steps.map(s => ({ ...s, peace: true }))].slice(-8);
      d.used = true;
      d.msg = `Formace bez boje – ${label}`;
      return;
    }
    if (extra.length) { d.tail = { ids: extra, gap: d.gap }; for (const id of extra) delete d.units[id]; }
    ids = [head];
  } else if (ids.includes(d.command)) d.command = null;
  if (d.tail) { d.tail.ids = d.tail.ids.filter(id => !ids.includes(id)); if (!d.tail.ids.length) d.tail = undefined; }
  ids.forEach((id, i) => {
    let list = d.units[id] ??= standing(sim, id, all); // navazuje na to, co má bojovník rozdělané
    d.soft = d.soft.filter(x => x !== id);
    if (d.quiet) list = d.units[id] = list.filter(s => s.peace);
    while (ENDLESS.includes(list.at(-1)?.type)) list.pop(); // nový pokyn nahradí „stůj“
    const off = d.quiet ? 0 : i ? (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 : 0;
    list.push(...steps.map(s => ({ ...s, ...(s.point ? { point: { x: s.point.x + off, z: s.point.z } } : {}), ...(d.quiet ? { peace: true } : {}) })));
    if (list.length > 8) list.splice(0, list.length - 8);
  });
  d.used = true;
  const who = followed ? 'Formace' : ids.map(id => NAMES[id]).join(', ');
  const behind = followed && d.tail ? ` · ${d.tail.ids.map(id => NAMES[id]).join(', ')} půjde ${d.gap} m za ní` : '';
  d.msg = `${who}: ${d.quiet ? 'bez boje – ' : ''}${label}${behind}`;
}

// Kolečko kolem formace: jen ti, kdo jsou právě pohromadě s velitelem
export function formationCircle(sim, d) {
  const f = formationOf(sim, d);
  if (!f) return null;
  const head = sim.byId[f.order[awayIn(sim, d.squad) === f.order[0] ? 1 : 0]];
  const near = f.order.map(id => sim.byId[id]).filter(u => u.hp > 0 && Math.hypot(u.x - head.x, u.z - head.z) < 7 + f.order.length);
  if (near.length < 2) return null;
  const x = near.reduce((a, u) => a + u.x, 0) / near.length, z = near.reduce((a, u) => a + u.z, 0) / near.length;
  return { x, z, r: Math.max(...near.map(u => Math.hypot(u.x - x, u.z - z))) + 2.4, selected: whole(f, d.sel) };
}

export function tap(sim, d, hit) {
  if (hit.unit && !d.cmd && squadOf(sim, d, hit.unit) !== d.squad) return toggle(sim, d, hit.unit);
  const f0 = formationOf(sim, d);
  if (hit.unit && d.cmd) return toggle(sim, d, hit.unit);
  if (hit.unit) { // přímo na člověka = jen on
    if (f0?.order.includes(hit.unit) && !(d.sel.length === 1 && d.sel[0] === hit.unit)) { d.sel = [hit.unit]; d.used = false; d.msg = `Vybrán jen ${NAMES[hit.unit]}.`; return; }
    return toggle(sim, d, hit.unit);
  }
  if (hit.formation && !d.sel.length && !d.cmd) { // jen když není nikdo označený // do kolečka = celá formace
    d.sel = [...f0.order]; d.used = false; d.msg = 'Vybrána celá formace. Ťukni, kam má jít.';
    return;
  }
  if (hit.enemy && d.quiet) { d.msg = 'V režimu „Bez boje“ se neútočí. Ťukni na místo.'; return; }
  if (hit.enemy) return give(sim, d, [{ type: 'engage', target: hit.enemy }], `útok na nepřítele ${markNo(sim, hit.enemy)}`);
  const f = hit.feature;
  if (f?.type === 'boulder') return give(sim, d, [{ type: 'take_cover', feature: f.id }], `do krytu (${f.name})`);
  if (f?.type === 'bush') return give(sim, d, [{ type: 'hide_in_bush', feature: f.id }, ...(d.quiet ? [] : [{ type: 'ambush_in_bush' }])], `${d.quiet ? 'úkryt' : 'léčka'} (${f.name})`);
  if (f) return give(sim, d, [{ type: 'move_to', feature: f.id }], f.name);
  if (hit.point) give(sim, d, [{ type: 'move_to', point: hit.point }], 'přesun na vybrané místo');
}

export function action(sim, d, name) {
  const f = formationOf(sim, d);
  if (name === 'deselect') { d.sel = []; d.used = false; d.msg = 'Označení zrušeno. Dosavadní pokyny platí.'; return; }
  if (name === 'gapless' || name === 'gapmore') {
    d.gap = Math.max(2, Math.min(10, d.gap + (name === 'gapmore' ? 1 : -1)));
    const now = tailOf(sim, d);
    if (now.length) d.tail = { ids: now, gap: d.gap };
    d.msg = `Odstup za formací ${d.gap} m`;
    return;
  }
  if (name === 'quiet') {
    d.quiet = !d.quiet; d.used = false;
    if (d.quiet && !d.sel.length) selectAll(sim, d);
    d.msg = d.quiet ? 'Bez boje: ťukni, kam mají dojít. Chceš-li pro tu cestu zvláštní formaci, vyber ji teď.' : 'Režim bez boje vypnut.';
    return;
  }
  if (name === 'skip' || name === 'fresh') { // vynechá právě plněný pokyn, nebo zahodí všechny
    let ids = d.sel.length ? d.sel : living(sim, d);
    if (f && whole(f, ids)) { d.command = f.order[0]; ids = [f.order[0], ...ids.filter(id => !f.order.includes(id))]; }
    else if (f && ids.length && ids.every(id => f.order.includes(id) && id !== f.order[0] && !(d.units[id] ?? standing(sim, id)).length)) { d.command = f.order[0]; ids = [f.order[0]]; }
    const done = [];
    for (const id of ids) {
      const list = d.units[id] ?? standing(sim, id, d.command === id);
      if (!list.length) continue;
      const gone = name === 'skip' ? list.shift() : null;
      if (gone?.type === 'hide_in_bush' && list[0]?.type === 'ambush_in_bush') list.shift();
      if (name === 'fresh') list.length = 0;
      done.push(`${NAMES[id]}${gone ? ` (${stepText(sim, gone)})` : ''}`);
      d.units[id] = list.length ? list : [{ type: 'hold_position' }];
      d.soft = d.soft.filter(x => x !== id);
    }
    d.msg = !done.length ? 'Tady není co přeskočit.' : name === 'skip' ? `Přeskočeno: ${done.join(', ')}. Pokračuje se dalším pokynem.` : `Dosavadní pokyny zahozeny: ${done.join(', ')}. Ťukni, co mají udělat místo nich.`;
    d.used = false;
    return;
  }
  if (name.startsWith('squad:')) { d.squad = +name.slice(6); d.sel = []; d.used = false; d.msg = ''; return; }
  if (name.startsWith('move:')) { // přesun vybraných do jiného oddílu
    const k = +name.slice(5), ids = [...d.sel];
    if (!ids.length) { d.msg = 'Nejdřív vyber, koho chceš přesunout.'; return; }
    leaveFormation(sim, d, ids);
    for (const id of ids) { d.assign[id] = k; delete d.units[id]; }
    d.squad = k; d.sel = ids; d.used = false;
    d.msg = `${ids.map(id => NAMES[id]).join(', ')} teď tvoří oddíl ${SQUADS[k]}. Dej jim formaci nebo ťukni na cíl.`;
    return;
  }
  if (['attack', 'hold', 'wait'].includes(name)) d.quiet = !!d.only && d.quiet;
  if (d.quiet && SHAPES[name]) {
    if (d.sel.length < 2) { d.msg = 'Vyber aspoň dva bojovníky v pořadí, v jakém mají jít.'; return; }
    d.march = { shape: name, order: [...d.sel], spacing: d.march?.spacing ?? f?.spacing ?? 1.7 };
    d.used = false;
    d.msg = `Jen pro tuto cestu ${SHAPE[name]}: ${d.sel.map((id, i) => `${i + 1}. ${NAMES[id]}`).join(', ')}. Teď ťukni na cíl.`;
    return;
  }
  if (d.quiet && ['wider', 'tighter'].includes(name)) {
    d.march ??= { shape: 'column', order: [], spacing: f?.spacing ?? 1.7 };
    d.march.spacing = +Math.max(1.2, Math.min(4, d.march.spacing + (name === 'wider' ? 0.5 : -0.5))).toFixed(1);
    d.msg = `Rozestupy na cestě ${d.march.spacing} m`;
    return;
  }
  if (name === 'attack') give(sim, d, [{ type: 'engage', target: 'nearest' }], 'útok na nejbližšího');
  else if (name === 'hold') give(sim, d, [{ type: 'hold_position' }], 'držet pozici');
  else if (name === 'wait') give(sim, d, [{ type: 'wait_until', until: { event: 'enemy_fires' } }], 'čekat na výstřel, pak další pokyn');
  else if (name === 'undo') {
    for (const id of d.sel) { d.units[id]?.pop(); if (!d.units[id]?.length) delete d.units[id]; }
    d.msg = 'Poslední pokyn vybraných zrušen.';
  } else if (name === 'reset') Object.assign(d, { units: {}, per: {}, assign: {}, reactions: {}, soft: [], sel: d.cmd ? [d.cmd] : [], used: false, squad: 0, msg: 'Vše smazáno, platí dosavadní rozkazy.' });
  else if (SHAPES[name]) {
    const ids = d.sel.length >= 2 && (!d.used || !f || whole(f, d.sel)) ? d.sel : f?.order ?? d.sel;
    if (ids.length < SHAPES[name].min) { d.msg = `Na tvar ${SHAPES[name].name} vyber aspoň ${SHAPES[name].min} bojovníky v pořadí, v jakém mají jít.`; return; }
    d.formation = { shape: name, order: [...ids], spacing: f?.spacing ?? 1.7 };
    for (const id of ids.slice(1)) delete d.units[id];
    if (d.tail) { d.tail.ids = d.tail.ids.filter(id => !ids.includes(id)); if (!d.tail.ids.length) d.tail = undefined; }
    d.sel = [...ids]; d.used = false;
    d.msg = `${SHAPE[name]}: ${ids.map((id, i) => `${i + 1}. ${NAMES[id]}`).join(', ')}. Teď ťukni, kam má formace jít.`;
  } else if (name === 'wider' || name === 'tighter') {
    if (!f) { d.msg = 'Rozestupy jdou měnit jen ve formaci.'; return; }
    d.formation = { ...f, spacing: +Math.max(1.2, Math.min(4, f.spacing + (name === 'wider' ? 0.5 : -0.5))).toFixed(1) };
    d.msg = `Rozestupy ${d.formation.spacing} m`;
  } else if (name === 'detach') {
    if (!f || !d.sel.some(id => f.order.includes(id))) { d.msg = 'Vyber člena formace, kterého chceš oddělit.'; return; }
    if (d.sel.length === f.order.length) { d.msg = 'Vyber jen ty, které chceš oddělit, ne celou formaci.'; return; }
    const out = [...d.sel];
    d.detached = [...(d.detached ?? []), ...out];
    leaveFormation(sim, d, out);
    for (const id of out) d.units[id] ??= [{ type: 'hold_position' }];
    d.used = true;
    d.msg = `${out.map(id => NAMES[id]).join(', ')} mimo formaci. Ťukni, kam má jít.`;
  } else if (name === 'disband') { d.formation = 'none'; d.msg = 'Formace zrušena.'; }
}

// kdo (podle rozpracovaného plánu nebo už teď) jde za formací
export function tailOf(sim, d) {
  if (d.tail) return d.tail.ids;
  return living(sim, d).filter(id => !d.units[id] && sim.byId[id].queue.slice(sim.byId[id].step).some(s => s.tail));
}

const featureName = (sim, id) => sim.world.features.find(f => f.id === id)?.name ?? 'místo';
function stepText(sim, s) {
  if (s.peace) return `bez boje ${stepText(sim, { ...s, peace: false })}`;
  if (s.type === 'move_to') return s.feature ? featureName(sim, s.feature) : 'bod na mapě';
  if (s.type === 'take_cover') return s.feature ? `kryt: ${featureName(sim, s.feature)}` : 'do krytu';
  if (s.type === 'hide_in_bush') return s.feature ? featureName(sim, s.feature) : 'do porostu';
  if (s.type === 'ambush_in_bush') return 'léčka';
  if (s.type === 'hold_position') return 'drží';
  if (s.type === 'wait_until') return { enemy_fires: 'čeká na výstřel', all_allies_in_position: 'čeká na ostatní', target_reloading: 'čeká, až nabíjí' }[s.until?.event] ?? 'čeká';
  if (s.type === 'engage') return sim.byId[s.target] ? `útok na ${markNo(sim, s.target)}` : s.target === 'shooter' ? 'útok na střelce' : 'útok';
  return { flank: `obchvat ${s.side === 'right' ? 'zprava' : 'zleva'}`, retreat_to: 'ústup', shield_wall: 'štítová hradba', aim_and_fire: 'střelba', protect_ally: `chrání: ${NAMES[s.ally] ?? ''}`, feint_and_retreat: 'klamný výpad', detach_from_formation: 'oddělit' }[s.type] ?? s.type;
}

// popis celého konceptu, i když je rozdělený na oddíly
export function describeAll(sim, d) {
  const at = d.squad, used = d.cmd ? [at] : [...new Set(everyone(sim).map(id => squadOf(sim, d, id)))].sort();
  const out = used.flatMap(k => { d.squad = k; const l = describe(sim, d); return used.length > 1 ? [`Oddíl ${SQUADS[k]} – ${l.join('; ')}`] : l; });
  d.squad = at;
  return out;
}

export function describe(sim, d) {
  const f = formationOf(sim, d);
  return living(sim, d).map(id => {
    const n = f ? f.order.indexOf(id) : -1, pre = n >= 0 ? `${n + 1}. ` : '';
    if (d.march?.order.includes(id) && d.units[id]) return `${d.march.order.indexOf(id) + 1}. ${NAMES[id]}: ${d.units[id].map(s => stepText(sim, s)).join(' → ')} (${SHAPE[d.march.shape]} jen na cestu)`;
    if (d.tail?.ids.includes(id)) return `${NAMES[id]}: za formací (${d.tail.gap} m)`;
    if (n > 0 && !d.units[id]) return `${pre}${NAMES[id]}: ${f.order[0] !== d.command && d.units[f.order[0]] ? 'čeká na místě' : 'jde s formací'} (${SHAPE[f.shape]}, ${f.spacing} m)`;
    const rest = d.units[id] ? [] : standing(sim, id);
    const back = d.units[id] && (n > 0 || (n === 0 && d.command !== id)) ? ' → zpět do formace' : '';
    return `${pre}${NAMES[id]}: ${d.units[id] ? d.units[id].map(s => stepText(sim, s)).join(' → ') + back : rest.length ? rest.map(s => stepText(sim, s)).join(' → ') + ' (platí dál)' : 'beze změny (' + anon(sim, sim.byId[id].status) + ')'}`;
  });
}

// Trasy pro vykreslení: skutečná cesta po mapě přes všechny naplánované body
export function routes(sim, d, briefing) {
  return everyone(sim).map(id => {
    const at = d.squad; d.squad = squadOf(sim, d, id);
    const f = formationOf(sim, d), tail = d.tail; d.squad = at;
    const u = sim.byId[id], planned = !!d.units[id];
    if (tail?.ids.includes(id)) return { id, pts: [], stops: [], planned: false };
    const steps = d.units[id] ?? (f && f.order.indexOf(id) > 0 ? [] : standing(sim, id));
    const pts = [{ x: u.x, z: u.z }], stops = [];
    for (const s of steps) {
      let p = s.point;
      const ft = s.feature && sim.world.features.find(x => x.id === s.feature);
      if (ft) p = { x: ft.x, z: ft.type === 'bridge' || ft.type === 'ford' ? sim.world.riverZ(ft.x) : ft.z };
      const foe = s.type === 'engage' && sim.byId[s.target];
      if (foe && foe.hp > 0 && seenByTeam(sim, foe, briefing)) p = foe;
      if (!p) continue;
      pts.push(...findPath(sim.grid, pts.at(-1), p));
      stops.push(pts.at(-1));
    }
    return { id, pts, stops, planned };
  });
}

export function cardHtml(sim, d, first) {
  const f = formationOf(sim, d), big = everyone(sim).length > 3 && !d.cmd, mates = living(sim, d);
  const chip = id => {
    const i = d.sel.indexOf(id);
    return `<button data-pick="${id}" class="u-${id}${i >= 0 ? ' on' : ''}">${i >= 0 && d.sel.length > 1 ? `<b>${i + 1}.</b> ` : ''}${NAMES[id]}</button>`;
  };
  const b = (a, t, on) => `<button data-act="${a}"${on ? ' class="on"' : ''}>${t}</button>`;
  const orders = `<div class="chips">${b('attack', '⚔ Útok')}${b('hold', '✋ Drž')}${b('wait', '⏳ Čekat na výstřel')}${first ? '' : b('skip', '⏭ Přeskočit pokyn')}</div>
    <div class="chips">${b('undo', '↶ Zpět')}${first ? '' : b('fresh', '✂ Zahodit dosavadní')}${b('reset', '🗑 Smazat změny')}`;
  const list = `<ul class="small">${describe(sim, d).map(t => `<li>${t}</li>`).join('')}</ul>`;
  if (d.cmd) return `<div class="chips">${chip(d.cmd)}</div>
    <p class="small hint">${d.msg || 'Velíš jen sobě. Ťukni na zem, místo nebo nepřítele. Nové pokyny navazují na dosavadní.'}</p>
    ${orders}${f?.order.includes(d.cmd) && !d.quiet ? b('detach', 'Oddělit se') : ''}</div>${list}
    <button class="seal stick" id="confirm">Potvrdit a pokračovat</button>`;
  const count = k => everyone(sim).filter(id => squadOf(sim, d, id) === k).length;
  const squads = !big ? '' : `<div class="chips squads"><span class="small">Oddíl</span>${SQUADS.map((n, k) => count(k) || k === d.squad ? b('squad:' + k, `${n} (${count(k)})`, k === d.squad) : '').join('')}${d.sel.length ? `<span class="small">vybrané do</span>${SQUADS.map((n, k) => k === d.squad ? '' : b('move:' + k, '→ ' + n)).join('')}` : ''}</div>`;
  const quick = ['wedge', 'column', 'line'].map(k => b(k, `${SHAPES[k].icon} ${SHAPES[k].name[0].toUpperCase()}${SHAPES[k].name.slice(1)}`, f?.shape === k)).join('');
  return `${squads}<div class="chips">${mates.map(chip).join('')}<button data-all>Všichni</button></div>
    <p class="small hint">${d.msg || 'Vyber bojovníka (víc = v pořadí formace) a ťukni na zem, místo nebo nepřítele. Více ťuknutí = trasa, nové pokyny navazují na dosavadní.'}</p>
    ${orders}${d.sel.length ? b('deselect', '✕ Zrušit označení') : ''}</div>
    <div class="chips">${quick}${mates.length > 1 && !d.quiet ? '<button data-form>⛶ Okno formace</button>' : ''}${f || d.quiet ? `${b('tighter', '− blíž')}${b('wider', '+ dál')}${d.quiet ? '' : b('detach', 'Oddělit') + b('disband', 'Rozpustit')}` : ''}</div>
    ${tailOf(sim, d).length || (whole(f, d.sel) && d.sel.length > f.order.length) ? `<div class="chips"><span class="small">Odstup za formací: ${d.gap} m</span>${b('gapless', '− blíž')}${b('gapmore', '+ dál')}</div>` : ''}
    ${list}
    <button class="seal stick" id="confirm">${first ? 'Do boje' : 'Potvrdit a pokračovat'}</button>`;
}
