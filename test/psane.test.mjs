// Psaný rozkaz dělá totéž co ťukání na mapě: jde na konec řady, v pořadí, v jakém ho hráč řekl; maže a přeskakuje jen na přání (5.0)
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), S = await import('../src/sim.js'), { validatePlan, setTeam } = await import('../src/plan.js'), P = await import('../src/planner.js'), { parseOrder } = await import('../src/parser.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); };
const row = (s, d, id) => P.describe(s, { ...d, cmd: null }, P.squadOf(s, d, id)).find(t => t.replace(/^\d+\. /, '').startsWith(s.byId[id].name))?.replace(/^[^:]*: /, '').replace(/ \(platí dál\)$/, '').replace(/ ?\([^)]*m\)|, změna na oddíl \w| [▲⋯⋮]/g, '');
const E = { type: 'engage', target: 'nearest' }, F = { type: 'form_up' }, form = (...order) => [{ shape: 'wedge', order }];
// [dřívější pauza, teď (text nebo odpověď AI), { kdo: co má stát v Rozkazech }]
const CASES = [
  ['Držte pozici', 'Všichni zaútočte', { velitel: 'brání místo → útočí', takeda: 'brání místo → útočí' }], ['Držte pozici', 'A pak zaútočte.', { hattori: 'brání místo → útočí' }],
  ['Všichni zaútočte', 'Všichni do klínu', { velitel: 'útočí → utvoří klín' }],
  ['Držte pozici', 'Zahoď všechny dosavadní pokyny, a pak ať Takeda a Hattori utvoří formaci a zaútočí', { velitel: 'nemá rozkaz', takeda: 'utvoří klín → formace útočí', hattori: 'utvoří klín → jde s formací' }],
  ['Držte pozici', 'Zahoď všechny dosavadní pokyny, a pak ať Takeda a Hattori zaútočí a utvoří formaci', { velitel: 'nemá rozkaz', hattori: 'útočí → utvoří klín', takeda: 'útočí → utvoří klín → jde s formací' }],
  ['Držte pozici', 'Takedovi smaž rozkazy, ať zaútočí', { takeda: 'útočí' }], ['Držte pozici', 'Místo toho zaútočte', { velitel: 'útočí' }], ['Držte pozici', 'Zahoďte všechny rozkazy', { velitel: 'nemá rozkaz' }],
  ['Všichni zaútočte', 'Hattori ať přestane útočit a jde do krytu', { hattori: 'kryje se', velitel: 'útočí' }], ['Držte pozici, počkejte na výstřel a zaútočte', 'Nečekejte', { velitel: 'útočí' }], ['Držte pozici', 'Přeskočte pokyn a zaútočte', { takeda: 'útočí' }],
  [null, 'Takeda do krytu a počká na výstřel, pak zaútočí', { takeda: 'kryje se → čeká na výstřel nepřítele → útočí', velitel: 'nemá rozkaz' }],
  [null, 'Všichni za balvany, a až střelec vystřelí, zaútočte v klínu, Takeda první, Hattori druhý', { takeda: 'kryje se → čeká na výstřel nepřítele → utvoří klín → formace útočí', velitel: 'kryje se → čeká na výstřel nepřítele → utvoří klín → jde s formací' }],
  [null, 'Všichni do klínu, pak do krytu a počkejte 3 sekundy a potom zaútočte', { velitel: 'utvoří klín → formace kryje se → čeká 3 s → útočí', takeda: 'utvoří klín → jde s formací' }],
  ['Všichni do klínu', 'Zaútočte a pak se seřaďte do řady', { velitel: 'formace útočí → utvoří řadu' }], ['Všichni do klínu', 'Změňte formaci na řadu a zaútočte', { velitel: 'utvoří řadu → formace útočí' }], ['Všichni do klínu a zaútočte', 'Rozpusťte formaci', { velitel: 'formace útočí → rozpustí formaci' }],
  ['Držte pozici', { clear: ['all'], units: { 'takeda,hattori': { steps: [E, F] } }, formations: form('takeda', 'hattori') }, { velitel: 'nemá rozkaz', hattori: /^útočí → utvoří klín/ }], ['Držte pozici', { clear: 'all', units: { takeda: { steps: [E] } }, formations: form('takeda', 'hattori') }, { takeda: 'utvoří klín → formace útočí' }],
  ['Držte pozici', { units: { all: { steps: [{ type: 'hold_position', guard: true }, E] } } }, { velitel: 'brání místo → útočí' }], ['Držte pozici', { skip: ['takeda'], units: { takeda: { steps: [E] } } }, { takeda: 'útočí', velitel: 'brání místo' }],
];
for (const seed of [1782, 1656, 5]) for (const [before, now, want] of CASES) {
  setTeam(3); const s = S.makeSim(makeWorld(seed, { size: 3 })); s.corps = []; const calm = () => s.units.filter(u => u.team === 'enemy').forEach((e, i) => Object.assign(e, { lurk: false, hidden: false, go: 1e9, hp: 1e9, x: -19 + i * 0.1, z: -19, stun: 1e9, cooldown: 1e9 })); calm();
  const say = (d, t) => { const ai = typeof t !== 'string', p = validatePlan(ai ? t : parseOrder(t, s), s.world); return P.typed(s, d, p, { said: 'x', byAI: ai }); }, give = d => S.applyPlan(s, validatePlan(P.buildPlan(d), s.world));
  if (before) { const d = P.newDraft(); say(d, before); give(d); for (let i = 0; i < 70; i++) { calm(); S.step(s); } }
  const d = P.newDraft(), r = say(d, now); if (r.error) { bad('chyba', now, r.error); continue; }
  for (const [id, w] of Object.entries(want)) { const got = row(s, d, id); if (w instanceof RegExp ? !w.test(got) : got !== w && got !== w.replace(/^nemá rozkaz$/, 'formace nemá rozkaz')) bad('jiné pořadí', seed, JSON.stringify(now).slice(0, 90), id, '|', got, '|', w); }
  give(d); for (let i = 0; i < 40; i++) { calm(); S.step(s); }
}
{ // Hattori padl: „Takeda a Hattori utvoří formaci“ do ní nevezme nikoho jiného
  setTeam(3); const s = S.makeSim(makeWorld(5, { size: 3 })), d = P.newDraft(); s.byId.hattori.hp = 0; const l = parseOrder('Ať Takeda a Hattori utvoří formaci a zaútočí', s); P.typed(s, d, validatePlan(l, s.world), { said: 'x' }); if (row(s, d, 'takeda') !== 'útočí' || row(s, d, 'velitel') !== 'nemá rozkaz' || !l.notes.length) bad('padlého nahradil někdo jiný', row(s, d, 'takeda'), row(s, d, 'velitel'), l.notes); }
{ // samotné „počkejte“ po zahození: chyba, a nic se nezahodí
  setTeam(3); const s = S.makeSim(makeWorld(5, { size: 3 })), d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, 'hold'); const was = JSON.stringify(d.units), r = P.typed(s, d, validatePlan(parseOrder('Zahoď všechny rozkazy a počkejte na výstřel', s), s.world), { said: 'x' }); if (!r.error || JSON.stringify(d.units) !== was) bad('zahozeno, i když rozkaz nevyšel', r, d.units); }
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
