// Text → plán: AI, a když není nebo selže, offline čeština. Hlídá, že formace sedí s tím, co v rozkazu doslova stojí.
import { SHAPES } from './formations.js';
import { parseOrder, norm, SPACING } from './parser.js';
import { validatePlan } from './plan.js';
import { makeSim, applyPlan, step } from './sim.js';
import { loadSettings, callTacticalAI, buildPrompt } from './ai.js';
import * as planner from './planner.js';

const formsOf = p => [...(p.forms ?? []), ...(p.formation?.order ? [p.formation] : []), ...Object.values(p.per ?? {}).map(q => q.formation).filter(f => f?.order), ...(p.march?.order?.length ? [p.march] : [])];
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
// Sedí formace od AI s tím, co je v textu doslova? Vrací popis chyby pro opravu.
export function formGap(lines, plan, sim, d) {
  const got = formsOf(plan), now = planner.groups(sim, d).map(g => g.formation).filter(Boolean);
  for (const f of lines ?? []) {
    const ok = got.some(g => g.shape === f.shape && (!f.who || sameSet(g.order, f.who))) || (!f.who && [...now, ...Object.values(plan.per ?? {}).map(q => q.formation).filter(Boolean), plan.formation].some(g => g?.shape === f.shape));
    if (!ok) return `V rozkazu je formace „${SHAPES[f.shape].name}“ (${f.shape})${f.who ? ` z těchto bojovníků: ${f.who.join(', ')}` : ''}, ale v "formations" máš: ${JSON.stringify(got.map(g => ({ shape: g.shape, order: g.order })))}. Oprav ji přesně podle rozkazu, ostatní nech.`;
  }
  return '';
}
// Co hráč řekl výslovně (pořadí, rozestupy), má přednost před odhadem AI
export function fixForms(plan, local, text) {
  for (const f of formsOf(plan)) {
    const said = local.lines?.find(l => l.shape === f.shape && sameSet(l.order, f.order));
    if (said?.explicit) f.order = said.order;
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
  planner.mergePlan(sim, d, r.plan, { append: () => !r.byAI && r.local.append });
  return { text, was, now: planner.describeAll(sim, d), groups: planner.groups(sim, d).map(g => `${g.group}: ${g.formation ? g.formation.shape + ' ' + g.formation.spacing + ' ' + g.formation.order.join('>') : g.members.join()}`), source: r.source, note: r.note, summary: r.plan.summary, scores: r.plan.scores, raw: r.raw };
}

export async function understand({ sim, d, text, only = null, first = true, s = loadSettings() }) {
  const local = parseOrder(text, sim, only), usable = p => Object.keys(p.units).length || p.formation || p.forms?.length || p.end?.length || p.tail || p.squads || p.per || p.suspects?.length;
  let plan = null, raw, source = 'offline parser', note = [], byAI = false;
  if (s.provider !== 'offline') {
    try {
      const soFar = planner.isEmpty(d) ? null : planner.describeAll(sim, d);
      let asked = false; // na nesoulad s textem upozorníme model jen jednou
      const res = await callTacticalAI(s, buildPrompt(sim, text, first ? 'initial_team_order' : only ? 'commander_only' : 'team_order', only, soFar, planner.groups(sim, d)), json => {
        const p = justFor(validatePlan(json, sim.world), only);
        if (!usable(p) && !local.skip) throw new Error('Plán je prázdný: v "units" chybí kroky nebo mají neznámé "type".');
        const wrong = asked || only ? '' : formGap(local.lines, p, sim, d);
        if (wrong) { asked = true; throw new Error(wrong); }
      });
      plan = justFor(validatePlan(res.json, sim.world), only); raw = res.raw; byAI = !!usable(plan);
      source = `${res.model}, ${res.ms} ms`; note = res.errors;
    } catch (e) { note = ['AI selhala, použit offline parser.', e.message]; }
  }
  if (!byAI) { plan = validatePlan(local, sim.world); note.push(...local.notes); }
  else for (const id of local.quiet) { // „bez boje“ hlídáme i po AI
    const u = plan.units[id];
    if (!u || u.steps.some(q => q.peace)) continue;
    u.steps = u.steps.filter(q => !['engage', 'aim_and_fire', 'ambush_in_bush'].includes(q.type)).map(q => ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'].includes(q.type) ? { ...q, peace: true } : q);
  }
  plan.suspects = [...new Set([...(plan.suspects ?? []), ...local.suspects])];
  if (only) plan.solo = [only]; else { const inForm = formsOf(plan).flatMap(f => f.order); plan.solo = [...new Set([...local.solo, ...(byAI ? plan.solo ?? [] : [])])].filter(id => !inForm.includes(id)); }
  if (byAI && !only) fixForms(plan, local, norm(text));
  return { plan, local, byAI, note, source, raw, ok: !!usable(plan) || local.skip || local.ask.length > 0 };
}
