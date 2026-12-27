// Rozkazy ťukáním do mapy: sestaví stejný plán jako parser nebo AI, jen přesně a bez psaní.
import { findPath } from './nav.js';
import { seenByTeam } from './sim.js';
import { ALLIES, NAMES } from './plan.js';

const SHAPE = { wedge: 'klín ▲', column: 'zástup', line: 'řada' };
const living = sim => ALLIES.filter(id => sim.byId[id].hp > 0);

export const newDraft = () => ({ units: {}, formation: undefined, march: undefined, quiet: false, sel: [], used: false, msg: '' });
export const formationOf = (sim, d) => d.formation === undefined ? sim.formation : d.formation === 'none' ? null : d.formation;
export const buildPlan = d => ({ units: Object.fromEntries(Object.entries(d.units).map(([id, steps]) => [id, { steps }])), formation: d.formation,
  solo: Object.keys(d.units).filter(id => !d.detached?.includes(id)),
  march: d.march && Object.values(d.units).some(s => s.some(q => q.peace)) ? d.march : undefined });
export const isEmpty = d => !Object.keys(d.units).length && d.formation === undefined;

// Čísla nepřátel podle toho, jak je tým poprvé spatřil (neprozrazují celkový počet)
export function markNo(sim, id) {
  sim.marks ??= [];
  if (!sim.marks.includes(id)) sim.marks.push(id);
  return sim.marks.indexOf(id) + 1;
}

export function toggle(sim, d, id) {
  if (sim.byId[id].hp <= 0) return;
  if (d.used) { d.sel = []; d.used = false; } // po vydaném pokynu začíná nový výběr
  d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : [...d.sel, id];
  d.msg = '';
}

export function selectAll(sim, d) {
  const order = formationOf(sim, d)?.order ?? [];
  d.sel = [...order, ...living(sim).filter(id => !order.includes(id))];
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
  if (d.quiet) { // bez boje: formaci dočasně nerušíme, po příchodu se sama obnoví
    if (f && ids.includes(f.order[0])) ids = [...new Set([...ids, ...f.order])];
    for (const id of ids) d.units[id] = [...(d.units[id] ?? []).filter(s => s.peace), ...steps.map(s => ({ ...s, peace: true }))].slice(-8);
    d.used = true;
    d.msg = `${ids.map(id => NAMES[id]).join(', ')}: bez boje – ${label}`;
    return;
  }
  if (f && ids.includes(f.order[0])) { // formaci velí první, ostatní dělají všechno s ním
    followed = ids.some(id => id !== f.order[0] && f.order.includes(id));
    for (const id of ids) if (id !== f.order[0] && f.order.includes(id)) delete d.units[id];
    ids = ids.filter(id => id === f.order[0] || !f.order.includes(id));
  }
  ids.forEach((id, i) => {
    const list = d.units[id] ??= [];
    while (['hold_position', 'ambush_in_bush'].includes(list.at(-1)?.type)) list.pop(); // nový pokyn nahradí „stůj“
    const off = [0, -1.1, 1.1][i] ?? 0;
    list.push(...steps.map(s => s.point ? { ...s, point: { x: s.point.x + off, z: s.point.z } } : { ...s }));
    if (list.length > 8) list.splice(0, list.length - 8);
  });
  d.used = true;
  d.msg = `${ids.map(id => NAMES[id]).join(', ')}: ${label}${followed ? ' (formace jde za ním)' : ''}`;
}

// Kolečko kolem formace: jen ti, kdo jsou právě pohromadě s velitelem
export function formationCircle(sim, d) {
  const f = formationOf(sim, d);
  if (!f) return null;
  const head = sim.byId[f.order[0]];
  const near = f.order.map(id => sim.byId[id]).filter(u => u.hp > 0 && Math.hypot(u.x - head.x, u.z - head.z) < 9);
  if (near.length < 2) return null;
  const x = near.reduce((a, u) => a + u.x, 0) / near.length, z = near.reduce((a, u) => a + u.z, 0) / near.length;
  return { x, z, r: Math.max(...near.map(u => Math.hypot(u.x - x, u.z - z))) + 2.4, selected: f.order.every(id => d.sel.includes(id)) && !d.used };
}

export function tap(sim, d, hit) {
  const f0 = formationOf(sim, d);
  if (hit.unit) { // přímo na člověka = jen on
    if (f0?.order.includes(hit.unit)) { d.sel = [hit.unit]; d.used = false; d.msg = `Vybrán jen ${NAMES[hit.unit]}.`; return; }
    return toggle(sim, d, hit.unit);
  }
  if (hit.formation && !(f0.order.every(id => d.sel.includes(id)) && !d.used)) { // do kolečka = celá formace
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
  if (name === 'quiet') {
    d.quiet = !d.quiet; d.used = false;
    if (d.quiet && !d.sel.length) selectAll(sim, d);
    d.msg = d.quiet ? 'Bez boje: ťukni, kam mají dojít. Chceš-li pro tu cestu zvláštní formaci, vyber ji teď.' : 'Režim bez boje vypnut.';
    return;
  }
  if (['attack', 'hold', 'wait'].includes(name)) d.quiet = false;
  if (d.quiet && ['wedge', 'column', 'line'].includes(name)) {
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
  } else if (name === 'reset') Object.assign(d, newDraft(), { msg: 'Vše smazáno, platí dosavadní rozkazy.' });
  else if (['wedge', 'column', 'line'].includes(name)) {
    const ids = d.sel.length >= 2 && (!d.used || !f) ? d.sel : f?.order ?? d.sel;
    if (ids.length < 2) { d.msg = 'Vyber aspoň dva bojovníky v pořadí, v jakém mají jít.'; return; }
    d.formation = { shape: name, order: [...ids], spacing: f?.spacing ?? 1.7 };
    for (const id of ids.slice(1)) delete d.units[id];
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

const featureName = (sim, id) => sim.world.features.find(f => f.id === id)?.name ?? 'místo';
function stepText(sim, s) {
  if (s.peace) return `bez boje ${stepText(sim, { ...s, peace: false })}`;
  if (s.type === 'move_to') return s.feature ? featureName(sim, s.feature) : 'bod na mapě';
  if (s.type === 'take_cover') return `kryt: ${featureName(sim, s.feature)}`;
  if (s.type === 'hide_in_bush') return featureName(sim, s.feature);
  if (s.type === 'ambush_in_bush') return 'léčka';
  if (s.type === 'hold_position') return 'drží';
  if (s.type === 'wait_until') return 'čeká na výstřel';
  if (s.type === 'engage') return sim.byId[s.target] ? `útok na ${markNo(sim, s.target)}` : 'útok';
  return s.type;
}

export function describe(sim, d) {
  const f = formationOf(sim, d);
  return living(sim).map(id => {
    const n = f ? f.order.indexOf(id) : -1, pre = n >= 0 ? `${n + 1}. ` : '';
    if (d.march?.order.includes(id) && d.units[id]) return `${d.march.order.indexOf(id) + 1}. ${NAMES[id]}: ${d.units[id].map(s => stepText(sim, s)).join(' → ')} (${SHAPE[d.march.shape]} jen na cestu)`;
    if (n > 0 && !d.units[id]) return `${pre}${NAMES[id]}: jde za: ${NAMES[f.order[0]]} (${SHAPE[f.shape]}, ${f.spacing} m)`;
    const back = n > 0 && d.units[id] ? ' → zpět do formace' : '';
    return `${pre}${NAMES[id]}: ${d.units[id] ? d.units[id].map(s => stepText(sim, s)).join(' → ') + back : 'beze změny (' + sim.byId[id].status + ')'}`;
  });
}

// Trasy pro vykreslení: skutečná cesta po mapě přes všechny naplánované body
export function routes(sim, d, briefing) {
  const f = formationOf(sim, d);
  return living(sim).map(id => {
    const u = sim.byId[id], planned = !!d.units[id];
    const steps = d.units[id] ?? (f && f.order.indexOf(id) > 0 ? [] : u.queue.slice(u.step));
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
  const f = formationOf(sim, d);
  const chip = id => {
    const i = d.sel.indexOf(id);
    return `<button data-pick="${id}" class="u-${id}${i >= 0 ? ' on' : ''}">${i >= 0 && d.sel.length > 1 ? `<b>${i + 1}.</b> ` : ''}${NAMES[id]}</button>`;
  };
  const b = (a, t) => `<button data-act="${a}">${t}</button>`;
  return `<div class="chips">${living(sim).map(chip).join('')}<button data-all>Všichni</button><button data-act="quiet" class="${d.quiet ? 'on' : ''}">🏃 Bez boje</button></div>
    <p class="small hint">${d.msg || 'Vyber bojovníka (víc = v pořadí formace) a ťukni na zem, místo nebo nepřítele. Více ťuknutí = trasa.'}</p>
    <div class="chips">${b('attack', '⚔ Útok')}${b('hold', '✋ Drž')}${b('wait', '⏳ Čekat na výstřel')}${b('undo', '↶ Zpět')}${b('reset', '✕ Vše')}</div>
    <div class="chips">${b('wedge', '▲ Klín')}${b('column', '⋮ Zástup')}${b('line', '⋯ Řada')}${f || d.quiet ? `${b('tighter', '− blíž')}${b('wider', '+ dál')}${d.quiet ? '' : b('detach', 'Oddělit') + b('disband', 'Rozpustit')}` : ''}</div>
    <ul class="small">${describe(sim, d).map(t => `<li>${t}</li>`).join('')}</ul>
    <button class="seal stick" id="confirm">${first ? 'Do boje' : 'Potvrdit a pokračovat'}</button>`;
}
