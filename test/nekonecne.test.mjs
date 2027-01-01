// Pokyny, které samy neskončí („Útok“, „Drž“, „Jít za…“): další se vždy řadí za ně, skončí je jen přeskočení, smazání nebo „Čekat“ hned za nimi (4.8)
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), S = await import('../src/sim.js'), { validatePlan, setTeam } = await import('../src/plan.js'), P = await import('../src/planner.js'), { parseOrder } = await import('../src/parser.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const calm = s => s.units.filter(u => u.team === 'enemy').forEach((e, i) => Object.assign(e, { lurk: false, hidden: false, go: 1e9, hp: 1e9, x: -19 + (i % 5) * 0.1, z: -19, stun: 1e9, cooldown: 1e9 }));
const fresh = (seed, size = 3) => { setTeam(size); const w = makeWorld(seed, { size }), s = S.makeSim(w); s.corps = []; calm(s); return s; }, give = (s, d) => S.applyPlan(s, validatePlan(P.buildPlan(d), s.world)), run = (s, sec) => { for (let t = 0; t < sec; t += 0.05) { calm(s); S.step(s); } };
const now = (s, id) => s.byId[id].queue[s.byId[id].step], row = (s, d, id) => P.describe(s, d)[s.lineup.indexOf(id)] ?? '', only = (s, d, id) => { P.action(s, d, 'deselect'); P.toggle(s, d, id); };
const ENDLESS = { 'Útok': ['engage', (s, d) => P.action(s, d, 'attack')], 'Drž': ['hold_position', (s, d) => P.action(s, d, 'hold')], 'Jít za': ['follow_group', (s, d) => { P.action(s, d, 'follow'); P.action(s, d, 'behind:takeda'); P.action(s, d, 'followok'); }] };
const LATER = { 'místo': ['move_to', (s, d) => P.tap(s, d, { point: { x: 0, z: 12 } })], 'Útok': ['engage', (s, d) => P.action(s, d, 'attack')], 'Drž': ['hold_position', (s, d) => P.action(s, d, 'hold')] };
for (let seed = 1; seed <= 6; seed++) for (const [a, [ta, fa]] of Object.entries(ENDLESS)) for (const [b, [tb, fb]] of Object.entries(LATER)) if (a !== b) {
  // bez čekání: druhý pokyn je v řadě, ale nezačne, dokud hráč první nepřeskočí
  let s = fresh(seed * 131), d = P.newDraft(); only(s, d, 'hattori'); fa(s, d); const had = (d.units.hattori ?? []).length; if (!had) { bad('nekonečný pokyn nejde zadat', a, seed, d.msg); continue; } fb(s, d);
  const types = d.units.hattori.map(q => q.type); if (types.indexOf(ta) < 0 || types.lastIndexOf(tb) <= types.indexOf(ta)) { bad('další pokyn se neřadí za', a, b, types.join()); continue; }
  if (!/sám neskončí/.test(d.msg ?? '')) bad('hráč se nedozví, že první sám neskončí', a, b, d.msg); if (!P.cardHtml(s, d).includes(' → nemá rozkaz/drží')) bad('na konci chybí „nemá rozkaz/drží“', a, b);
  give(s, d); run(s, 14); if (now(s, 'hattori')?.type !== ta) bad('nekonečný pokyn skončil sám', a, b, seed, now(s, 'hattori')?.type);
  d = P.newDraft(); only(s, d, 'hattori'); P.action(s, d, 'skip'); give(s, d); run(s, 0.3); if (now(s, 'hattori')?.type !== tb) bad('po přeskočení nejde další', a, b, seed, now(s, 'hattori')?.type);
  // s čekáním hned za ním: po splnění podmínky jde na další
  s = fresh(seed * 131); d = P.newDraft(); only(s, d, 'hattori'); fa(s, d); P.action(s, d, 'wait:after_seconds:3'); fb(s, d); give(s, d); run(s, 2); if (now(s, 'hattori')?.type !== ta) bad('pokyn skončil před podmínkou', a, b, seed, now(s, 'hattori')?.type);
  run(s, 2.5); if (now(s, 'hattori')?.type !== tb && !(tb === 'move_to' && !now(s, 'hattori'))) bad('podmínka za pokynem ho neukončila', a, b, seed, now(s, 'hattori')?.type);
}
// „Čekat…“ bez rozkazu: chyba a nic se nepřidá; s rozkazem se připojí za poslední
{ const s = fresh(5), d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, 'wait:enemy_fires'); if (!/^❌.*nemá za co připojit/.test(d.msg) || Object.values(d.units).some(l => l.length)) bad('čekání bez rozkazu', d.msg);
  P.action(s, d, 'deselect'); only(s, d, 'velitel'); P.action(s, d, 'hold'); P.selectAll(s, d, true); P.action(s, d, 'wait:enemy_fires'); if (!/^❌/.test(d.msg) || /Velitel/.test(d.msg) || !/Hattori/.test(d.msg)) bad('chyba nejmenuje ty bez rozkazu', d.msg);
  P.action(s, d, 'deselect'); only(s, d, 'velitel'); P.action(s, d, 'wait:enemy_fires'); if (d.units.velitel.map(q => q.type).join() !== 'hold_position,wait_until') bad('čekání se nepřipojilo', d.units.velitel.map(q => q.type).join()); }
// totéž psaným rozkazem
for (const [t, err, want] of [['Počkejte na výstřel', true], ['Hattori počká 5 sekund', true], ['Držte a počkejte na výstřel, pak zaútočte', false, 'hold_position,wait_until,engage'], ['Schovejte se za balvany a počkejte na výstřel, pak zaútočte', false, 'take_cover,wait_until,engage'], ['Počkejte na výstřel a pak zaútočte', false]]) {
  const s = fresh(1782), d = P.newDraft(), p = validatePlan(parseOrder(t, s), s.world), no = P.waitsForNothing(s, d, p); if (!!no !== err) bad('psané čekání', t, no); if (want && p.units.hattori?.steps.map(q => q.type).join() !== want) bad('psaný rozkaz má jiné kroky', t, p.units.hattori?.steps.map(q => q.type).join()); }
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
