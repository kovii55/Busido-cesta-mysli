// Text → plán: AI, a když není nebo selže, offline čeština. Hlídá, že formace sedí s tím, co v rozkazu doslova stojí.
import { SHAPES } from './formations.js';
import { parseOrder, norm, SPACING } from './parser.js';
import { validatePlan } from './plan.js';
import { makeSim, applyPlan, step } from './sim.js';
import { loadSettings, callTacticalAI, buildPrompt } from './ai.js';
import * as planner from './planner.js';
import { foreign, offlineOrders, original } from './lang.js';

const formsOf = p => [...(p.forms ?? []), ...(p.formation?.order ? [p.formation] : []), ...Object.values(p.per ?? {}).map(q => q.formation).filter(f => f?.order), ...(p.march?.order?.length ? [p.march] : [])];
const kin = (a, b) => a === b || [a, b].sort().join() === 'arrow,wedge'; // malý šíp je klín
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
// Sedí formace od AI s tím, co je v textu doslova? Vrací popis chyby pro opravu.
export function formGap(lines, plan, sim, d) {
  repairSets(lines, plan);
  const got = formsOf(plan), now = planner.groups(sim, d).map(g => g.formation).filter(Boolean);
  for (const f of lines ?? []) {
    const ok = got.some(g => kin(g.shape, f.shape) && (!f.who || sameSet(g.order, f.who))) || (!f.who && [...now, ...Object.values(plan.per ?? {}).map(q => q.formation).filter(Boolean), plan.formation].some(g => g?.shape === f.shape));
    if (!ok) return `V rozkazu je formace „${SHAPES[f.shape].name}“ (${f.shape})${f.who ? ` z těchto bojovníků: ${f.who.join(', ')}` : ''}, ale v "formations" máš: ${JSON.stringify(got.map(g => ({ shape: g.shape, order: g.order })))}. Oprav ji přesně podle rozkazu, ostatní nech.`;
  }
  return '';
}
// AI nesmí přidat útok, o kterém hráč nemluvil
const FIGHT = /proraz|prolom|pronikn|smet|utoc|utok|napad|znic|zabi|sejm|vrhn|vyraz|bojuj|\bboj|pobij|poraz|dobyj|dobijt|obejd|obejit|obchv|oblic|obklic|sevr|kridl|zleva|zprava|bodn|bodej|lecc|leck|vsichni na ne|do nich|chran|kryj/;
function trim(plan, text) {
  if (FIGHT.test(text)) return;
  for (const u of Object.values(plan.units)) { const l = u.steps.filter(s => s.type !== 'engage'); if (l.length) u.steps = l; }
}
// Správný tvar, ale sestava o někoho vedle: jména, která hráč řekl, mají přednost
function repairSets(lines, plan) {
  const free = [...formsOf(plan)];
  for (const l of lines ?? []) {
    if (!l.who) continue;
    const near = free.filter(f => kin(f.shape, l.shape)).map(f => [f, f.order.filter(id => l.who.includes(id)).length]).sort((a, b) => b[1] - a[1])[0];
    if (!near || near[1] * 2 < l.who.length) continue;
    const f = near[0]; f.shape = l.shape; free.splice(free.indexOf(f), 1);
    if (!sameSet(f.order, l.who)) f.order = [...f.order.filter(id => l.who.includes(id)), ...l.who.filter(id => !f.order.includes(id))];
  }
}

// Co hráč řekl výslovně (pořadí, rozestupy), má přednost před odhadem AI
export function fixForms(plan, local, text) {
  repairSets(local.lines, plan);
  const all = formsOf(plan); // jeden bojovník jen v jedné formaci
  for (const f of plan.forms ?? []) { const l = local.lines?.find(x => x.who && x.shape === f.shape && sameSet(x.who, f.order)); if (l) for (const o of all) if (o !== f) o.order = o.order.filter(id => !f.order.includes(id)); }
  if (plan.forms) plan.forms = plan.forms.filter(f => f.order.length > 1);
  for (const f of formsOf(plan)) {
    const said = local.lines?.find(l => l.shape === f.shape && sameSet(l.order, f.order));
    if ((said?.explicit || said?.ranked) && f.order.join() !== said.order.join()) {
      const [was, now] = [f.order[0], said.order[0]], u = plan.units; f.order = [...said.order];
      if (was !== now && u[was] && !u[now]) { u[now] = u[was]; delete u[was]; } // kroky formace patří novému vedoucímu
    }
    if (said?.spacing !== undefined) f.spacing = said.spacing; else if (!SPACING.test(text)) delete f.spacing;
  }
}

function justFor(plan, only) {
  if (!only) return plan;
  return { ...plan, units: plan.units[only] ? { [only]: plan.units[only] } : {}, formation: null, march: undefined, tail: undefined, squads: undefined, per: undefined };
}

// Zkouška porozumění bez zásahu do hry (konzole prohlížeče: busido.zkus('Kiso a Mori do klínu'))
export async function tryOrder(world, text, { before = [], offline = false } = {}) {
  const sim = makeSim(world), commit = d => applyPlan(sim, validatePlan(planner.buildPlan(d), world)), off = { ...loadSettings(), provider: 'offline' };
  for (const t of before) { const d = planner.newDraft(); planner.mergePlan(sim, d, (await understand({ sim, d, text: t, s: off })).plan); commit(d); for (let i = 0; i < 40; i++) step(sim); }
  const d = planner.newDraft(), was = planner.describeAll(sim, d), r = await understand({ sim, d, text, first: !before.length, ...(offline ? { s: off } : {}) });
  const put = planner.typed(sim, d, r.plan, { said: text, byAI: r.byAI }); if (put.error || put.note) r.note.push(put.error || put.note);
  return { text, was, now: planner.describeAll(sim, d), groups: planner.groups(sim, d).map(g => `${g.group}: ${g.formation ? g.formation.shape + ' ' + g.formation.spacing + ' ' + g.formation.order.join('>') : g.members.join()}`), source: r.source, note: r.note, summary: r.plan.summary, scores: r.plan.scores, raw: r.raw };
}

export async function understand({ sim, d, text, only = null, first = true, s = loadSettings() }) {
  const said = original(text), czech = !foreign() || said !== text; text = said; // hotový příklad v jiném jazyce → jeho česká podoba
  let local = parseOrder(czech ? text : '', sim, only); // cizí slova by čeština pochopila špatně, řídíme se jen AI
  const usable = p => p.clear?.length || p.skip?.length || Object.keys(p.units).length || p.formation || p.forms?.length || p.end?.length || p.tail || p.squads || p.per || p.suspects?.length;
  let plan = null, raw, source = 'offline parser', note = [], byAI = false;
  if (s.provider !== 'offline') {
    try {
      const soFar = planner.isEmpty(d) ? null : planner.describeAll(sim, d);
      let asked = false, last = null; // na nesoulad s textem upozorníme model jen jednou
      const res = await callTacticalAI(s, buildPrompt(sim, text, first ? 'initial_team_order' : only ? 'commander_only' : 'team_order', only, soFar, planner.groups(sim, d)), json => {
        const p = justFor(validatePlan(json, sim.world), only);
        if (!usable(p) && !local.skip) throw new Error('Plán je prázdný: v "units" chybí kroky nebo mají neznámé "type".');
        last = json;
        const wrong = asked || only ? '' : formGap(local.lines, p, sim, d);
        if (wrong) { asked = true; throw new Error(wrong); }
      }).catch(e => { if (last && !/Zrušeno/.test(e.message)) return { json: last, raw: JSON.stringify(last), model: s.model, ms: 0, errors: [e.message] }; throw e; }); // lepší nepřesná odpověď než žádná
      plan = justFor(validatePlan(res.json, sim.world), only); raw = res.raw; byAI = !!usable(plan);
      source = `${res.model}, ${res.ms} ms`; note = res.errors;
      for (const u of Object.values(plan.units)) for (const q of u.steps) if (q.type === 'hold_position') q.guard = true; // „drž“ z rozkazu = bránit místo
    } catch (e) { note = ['AI selhala, použit offline parser.', e.message]; }
  }
  if (!byAI && !czech) { // bez AI: slovenštině rozbor češtiny většinou rozumí, ostatním jazykům ne
    if (offlineOrders()) local = parseOrder(text, sim, only);
    else return { plan: validatePlan(local, sim.world), local, byAI, note: ['Bez AI hra rozumí psaným rozkazům jen česky. Naklikej rozkaz na mapě, ťukni na hotový příklad, nebo zapni AI v Nastavení (⚙).', ...note.slice(1)], source, raw, ok: false };
  }
  if (!byAI) { plan = validatePlan(local, sim.world); note.push(...local.notes); }
  else { if (czech && local.clear.length && !plan.clear.length) plan.clear = local.clear; } // „zahoď…“ hlídáme i po AI
  if (byAI) for (const id of local.quiet) { // „bez boje“ hlídáme i po AI
    const u = plan.units[id];
    if (!u || u.steps.some(q => q.peace)) continue;
    u.steps = u.steps.filter(q => !['engage', 'aim_and_fire', 'ambush_in_bush'].includes(q.type)).map(q => ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'].includes(q.type) ? { ...q, peace: true } : q);
  }
  plan.suspects = [...new Set([...(plan.suspects ?? []), ...local.suspects])];
  if (only) plan.solo = [only]; else { const inForm = formsOf(plan).flatMap(f => f.order); plan.solo = [...new Set([...local.solo, ...(byAI ? plan.solo ?? [] : [])])].filter(id => !inForm.includes(id)); }
  if (byAI && !only && czech) fixForms(plan, local, norm(text));
  for (const f of formsOf(plan)) if (f.order && [...(local.lines ?? []), local.formation].some(l => l?.explicit && l.order && l.order !== 'none' && sameSet(l.order, f.order))) f.head = f.order[0]; // koho hráč do čela jmenoval, ten tam i při shodě bude
  if (byAI && czech) { trim(plan, norm(text)); note.push(...local.notes.filter(n => /^Takové místo/.test(n))); }
  return { plan, local, byAI, note, source, raw, ok: !!usable(plan) || local.skip || local.clear?.length > 0 || local.ask.length > 0 };
}
