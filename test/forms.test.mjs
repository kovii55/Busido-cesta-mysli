// Čtení formací z textu: kdo, jaký tvar, kdo vede
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, formationIn, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import { SQUADS } from '../src/formations.js';
import * as P from '../src/planner.js';
import { formGap, fixForms } from '../src/understand.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 9) console.log(k, ...x); };
const W = ['katana', 'jumi', 'jari', 'tate', 'odaci', 'naginata', 'teppo', 'katana', 'nagae', 'jumi'];
const fresh = size => { const s = makeSim(makeWorld(5, { size })); ALLIES.forEach((id, i) => s.byId[id].weapon = W[i]); return s; };
export const CASES = [ // [velikost, text, { tvar: 'pořadí nebo množina' }], „!“ = přesné pořadí
  [10, 'Kiso, Mori a Asano udělají klín, Kiso první.', { wedge: '!kiso,mori,asano' }],
  [10, 'Takeda, Sanada a Kiso do klínu, Sanada v čele, a zaútočte zprava. Já s Hattorim v zástupu za balvany.', { wedge: '!sanada,takeda,kiso', column: 'velitel,hattori' }],
  [10, 'Uesugi jde na most a ostatní utvoří kruh.', { circle: 'velitel,hattori,takeda,sanada,kiso,mori,asano,nagao,ikeda' }],
  [10, 'Utvořte klín: Nagao, Ikeda, Mori.', { wedge: '!nagao,ikeda,mori' }],
  [10, 'Střelci se seřadí do řady, kopiníci do čtverce.', { line: 'hattori,uesugi?', block: 'takeda,uesugi,nagao' }],
  [10, 'Všichni kromě Takedy a Sanady udělejte jeřábí křídla.', { crane: 'velitel,hattori,kiso,uesugi,mori,asano,nagao,ikeda' }],
  [5, 'Takeda povede klín z Hattoriho a Sanady, Kiso zůstane.', { wedge: '!takeda,hattori,sanada' }],
  [5, 'Hattori a Kiso za sebou, Kiso první, Velitel, Takeda a Sanada vedle sebe.', { column: '!kiso,hattori', line: 'velitel,takeda,sanada' }],
  [3, 'Seřaďte se za sebou, Takeda první, Hattori druhý a já třetí.', { column: '!takeda,hattori,velitel' }],
  [5, 'Udělejte klín, Takeda první, a jděte na kopec.', { wedge: 'takeda,velitel,hattori,sanada,kiso' }],
  [10, 'Mori, Asano, Nagao a Ikeda ať se seřadí do rybích šupin s rozestupy 2 metry a jdou k bráně.', { scales: 'mori,asano,nagao,ikeda' }],
  [5, 'Velitel s Takedou a Sanadou utvoří šíp, Hattori ať vystřelí do keře.', { wedge: 'velitel,takeda,sanada' }],
];
for (const [size, text, want] of CASES) {
  const sim = fresh(size), l = parseOrder(text, sim), p = validatePlan(l, sim.world), d = P.newDraft(); if (l.solo.length) p.solo = l.solo;
  if (want.line === 'hattori,uesugi?') want.line = ALLIES.filter(id => WEAPONS[sim.byId[id].weapon].ranged).join();
  P.mergePlan(sim, d, p, {}); applyPlan(sim, validatePlan(P.buildPlan(d), sim.world));
  const got = Object.fromEntries(SQUADS.map((_, k) => formationIn(sim, k)).filter(Boolean).map(f => [f.shape, f]));
  for (const [shape, who] of Object.entries(want)) {
    const g = got[shape]?.order, exact = who[0] === '!', ids = who.replace('!', '').split(',');
    if (!g || (exact ? g.join() !== ids.join() : [...g].sort().join() !== [...ids].sort().join())) bad('forma', text, shape, g?.join(), 'čekal', who);
  }
  if (Object.keys(got).length !== Object.keys(want).length) bad('pocet', text, Object.values(got).map(f => f.shape + ':' + f.order));
  if (/2 metry/.test(text) && got.scales?.spacing !== 2) bad('rozestup', got.scales?.spacing);
  // odpověď AI se špatnou sestavou se pozná, správná projde
  const s2 = fresh(size), l2 = parseOrder(text, s2), d2 = P.newDraft();
  if (!formGap(l2.lines, validatePlan({ units: {}, formations: [{ shape: 'block', order: ['velitel', 'hattori'] }] }, s2.world), s2, d2)) bad('nepoznal', text);
  const ok = validatePlan({ units: {}, formations: Object.entries(want).map(([shape, who]) => ({ shape, order: who.replace('!', '').split(',').reverse(), spacing: 3.5 })) }, s2.world), gap = formGap(l2.lines, ok, s2, d2);
  if (gap) bad('zbytecna-vytka', text, gap);
}
// odkaz na formaci, která už existuje
const after = (before, text) => { const sim = fresh(10), act = t => { const l = parseOrder(t, sim), p = validatePlan(l, sim.world), d = P.newDraft(); if (l.solo.length) p.solo = l.solo; P.mergePlan(sim, d, p, {}); applyPlan(sim, validatePlan(P.buildPlan(d), sim.world)); }; before.forEach(act); act(text); return { sim, f: SQUADS.map((_, k) => formationIn(sim, k)).filter(Boolean).map(f => f.shape + ':' + f.order.join()).join(' | ') }; };
const two = ['Takeda, Sanada a Kiso do klínu, Kiso první', 'Mori a Asano za sebou'], both = 'wedge:kiso,takeda,sanada | column:mori,asano', type = (s, id) => s.byId[id].queue.map(q => q.type).join();
{ const { sim, f } = after(two, 'Klín ať jde k pravé bráně.'); if (f !== both || type(sim, 'kiso') !== 'move_to' || sim.byId.velitel.queue.some(s => s.type === 'move_to')) bad('odkaz', f, type(sim, 'kiso')); }
{ const { f } = after(two, 'Rozpusťte zástup, klín ať zůstane jak je.'); if (f !== both.split(' | ')[0]) bad('rozpustit', f); }
{ const { sim, f } = after(two, 'Oddíl C ať jde k levé bráně.'); if (f !== both || type(sim, 'mori') !== 'move_to') bad('oddil-c', f, type(sim, 'mori')); }
{ const { f } = after(two, 'Uesugi, Nagao a Ikeda udělají klín.'); if (f !== both + ' | wedge:uesugi,nagao,ikeda') bad('druhy-klin', f); }
{ const { f } = after(['Všichni do kruhu'], 'Všichni do čtverce, vpředu štíty a kopí.'); if (!/^block:(sanada|takeda|uesugi|nagao),(sanada|takeda|uesugi|nagao)/.test(f)) bad('vpredu', f); }
{ // společné kroky a vlastní výstřel uprostřed: pořadí odpovídá rozkazu
  const { sim } = after(two, 'Uesugi drž.'), w = sim.world, bush = w.features.find(f => f.type === 'bush').id, gate = w.features.find(f => f.type === 'torii').id, d = P.newDraft();
  sim.byId.takeda.weapon = 'jumi';
  const p = validatePlan({ units: { kiso: { steps: [{ type: 'move_to', feature: gate }, { type: 'retreat_to', point: { x: 0, z: 13 } }] }, takeda: { steps: [{ type: 'move_to', feature: gate }, { type: 'fire_at', feature: bush }, { type: 'retreat_to', point: { x: 1, z: 13 } }] } }, solo: ['takeda'] }, w);
  P.mergePlan(sim, d, p, {}); applyPlan(sim, validatePlan(P.buildPlan(d), w));
  if (type(sim, 'kiso') !== 'move_to,signal,retreat_to' || type(sim, 'takeda') !== 'formation_follow,leave,fire_at,formation_follow') bad('uprostred', type(sim, 'kiso'), type(sim, 'takeda'));
}
{ const { sim } = after(two, 'Sanada ať vystřelí do keře, potom ať klín pokračuje k pravé bráně.'); if (WEAPONS[sim.byId.sanada.weapon].ranged && type(sim, 'kiso') !== 'signal,move_to') bad('strela-a-dal', type(sim, 'kiso'), type(sim, 'sanada')); if (type(sim, 'kiso').includes('away')) bad('klin-neni-solo', type(sim, 'kiso')); }
{ const { sim, f } = after([], 'Já povedu Hattoriho s Takedou v zástupu k bráně, Sanada s Kisem ať jdou za námi 6 metrů.'); if (f !== 'column:velitel,hattori,takeda' || type(sim, 'sanada') !== 'follow_group' || type(sim, 'velitel') !== 'move_to') bad('za-nami', f, type(sim, 'sanada'), type(sim, 'velitel')); }
{ // šíp ze dvou až čtyř lidí je klín, AI to smí nazvat šípem
  const sim = fresh(10), l = parseOrder('Mori, Velitel a Uesugi utvoří šíp a prorazí středem.', sim), p = validatePlan({ units: {}, formations: [{ shape: 'arrow', order: ['mori', 'velitel', 'sanada', 'uesugi'] }] }, sim.world);
  if (formGap(l.lines, p, sim, P.newDraft()) || p.forms[0].shape !== 'wedge' || p.forms[0].order.join() !== 'mori,velitel,uesugi') bad('sip', p.forms);
}
console.log('Selhání:', fail);
// každý obrat projde až do hry bez chyby (i bez AI)
const { understand } = await import('../src/understand.js');
for (const text of ['Seřaďte se za sebou, Takeda první, Kiso druhý, pak já, a přejděte most bez boje.', 'Utečte.', 'Rozpusťte formaci.', 'V klínu bez boje na kopec.', 'Pokračujte.', 'Nečekejte.', 'Hattori vystřel do trávy.', 'Kruh!', 'Pozor, v levém keři někdo je.', 'asdf']) for (const before of [[], ['Všichni do klínu']]) {
  const sim = fresh(5), off = { provider: 'offline' };
  try { for (const t of [...before, text]) { const d = P.newDraft(), r = await understand({ sim, d, text: t, s: off }); P.mergePlan(sim, d, r.plan, {}); P.describeAll(sim, d); P.cardHtml(sim, d, true); applyPlan(sim, validatePlan(P.buildPlan(d), sim.world)); } } catch (e) { bad('pad', text, before, e.stack.split('\n').slice(0, 3)); }
}
{ const sim = fresh(5), l = parseOrder('Seřaďte se za sebou, Takeda první, Kiso druhý, pak já, Hattori a Sanada poslední, a přejděte bránu bez boje.', sim); if (l.formation?.order || l.march?.order.join() !== 'takeda,kiso,velitel,hattori,sanada' || !ALLIES.every(id => l.units[id]?.steps[0]?.peace)) bad('ticha-cesta', l.march, l.units); }
console.log('Selhání celkem:', fail);
