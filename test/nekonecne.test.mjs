// Pokyny, které samy neskončí („Útok“, „Drž“, „Jít za…“): další se vždy řadí za ně, skončí je jen přeskočení, smazání nebo „Čekat“ hned za nimi (4.8)
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), S = await import('../src/sim.js'), { validatePlan, setTeam } = await import('../src/plan.js'), P = await import('../src/planner.js'), { parseOrder } = await import('../src/parser.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const calm = s => s.units.filter(u => u.team === 'enemy').forEach((e, i) => Object.assign(e, { lurk: false, hidden: false, go: 1e9, hp: 1e9, x: -19 + (i % 5) * 0.1, z: -19, stun: 1e9, cooldown: 1e9 }));
const fresh = (seed, size = 3) => { setTeam(size); const w = makeWorld(seed, { size }), s = S.makeSim(w); s.corps = []; calm(s); return s; }, give = (s, d) => S.applyPlan(s, validatePlan(P.buildPlan(d), s.world)), run = (s, sec) => { for (let t = 0; t < sec; t += 0.05) { calm(s); S.step(s); } };
const now = (s, id) => s.byId[id].queue[s.byId[id].step], row = (s, d, id) => P.describe(s, d).find(t => t.replace(/^\d+\. /, '').startsWith(s.byId[id].name)) ?? '', only = (s, d, id) => { P.action(s, d, 'deselect'); P.toggle(s, d, id); };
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
  P.action(s, d, 'deselect'); only(s, d, 'velitel'); P.action(s, d, 'hold'); P.selectAll(s, d, true); P.action(s, d, 'wait:enemy_fires'); if (!/^❌[^:]*: Hattori, Takeda zatím/.test(d.msg)) bad('chyba nejmenuje ty bez rozkazu', d.msg); if (d.units.hattori || d.units.takeda) bad('čekání se připojilo k „nemá rozkaz“');
  P.action(s, d, 'deselect'); if (d.units.velitel.map(q => q.type).join() !== 'hold_position,wait_until') bad('čekání se nepřipojilo tomu, kdo rozkaz má', d.units.velitel.map(q => q.type).join()); }
{ // bez označení patří za úplně poslední rozkaz
  const s = fresh(5), d = P.newDraft(); P.action(s, d, 'wait:enemy_near'); if (!/^❌/.test(d.msg)) bad('čekání bez označení a bez rozkazu', d.msg); only(s, d, 'velitel'); P.action(s, d, 'hold'); only(s, d, 'takeda'); P.action(s, d, 'attack'); P.action(s, d, 'deselect'); P.action(s, d, 'wait:enemy_near');
  if (d.units.takeda.map(q => q.type).join() !== 'engage,wait_until' || d.units.velitel.length !== 1 || d.sel.length) bad('čekání bez označení', d.units, d.sel); P.action(s, d, 'undo'); if (d.units.takeda || !d.units.velitel) bad('zpět po čekání bez označení', d.units); }
// Tvar, jeho změna i rozpuštění jsou pokyn v řadě jako každý jiný
for (let seed = 1; seed <= 6; seed++) for (const [a, go] of [['Útok', 'attack'], ['Drž', 'hold']]) {
  const typ = a === 'Útok' ? 'engage' : 'hold_position', all = (s, d) => P.selectAll(s, d, true), f = s => s.formation ?? s.squads?.[0]?.formation;
  let s = fresh(seed * 131), d = P.newDraft(); all(s, d); P.action(s, d, go); P.action(s, d, 'wedge'); if (!/sám neskončí/.test(d.msg)) bad('formace za nekonečným: chybí upozornění', a, d.msg); if (!/^Velitel[^→]*(útočí|brání místo) → utvoří klín/.test(row(s, d, 'velitel').replace(/^\d+\. /, ''))) bad('formace za nekonečným: pořadí v Rozkazech', row(s, d, 'velitel'));
  give(s, d); run(s, 8); if (f(s) || s.lineup.some(id => now(s, id)?.type !== typ)) bad('formace předběhla nekonečný pokyn', a, seed, s.lineup.map(id => now(s, id)?.type));
  d = P.newDraft(); all(s, d); P.action(s, d, 'skip'); give(s, d); run(s, 6); if (f(s)?.order.length !== 3) bad('po přeskočení se formace neutvořila', a, seed, s.lineup.map(id => s.byId[id].status));
  d = P.newDraft(); all(s, d); P.action(s, d, go); give(s, d); run(s, 1);
  d = P.newDraft(); all(s, d); P.action(s, d, 'tighter'); give(s, d); run(s, 1); if (f(s)?.spacing !== 1.5 || now(s, f(s).order[0])?.type !== typ) bad('rozestupy mají platit hned a rozkaz trvat', a, seed, f(s)?.spacing, now(s, f(s)?.order[0])?.type);
  d = P.newDraft(); all(s, d); P.action(s, d, 'disband'); give(s, d); run(s, 4); if (f(s)?.order.length !== 3) bad('rozpuštění předběhlo nekonečný pokyn', a, seed);
  d = P.newDraft(); all(s, d); P.action(s, d, 'skip'); give(s, d); run(s, 2); if (f(s)) bad('přeskočení u celé formace: má se rozpustit', a, seed, s.lineup.map(id => s.byId[id].status));
  // kdo odejde z čela, nebere formaci její rozkaz
  s = fresh(seed * 131); d = P.newDraft(); all(s, d); P.action(s, d, 'wedge'); P.action(s, d, go); give(s, d); run(s, 2); const lead = f(s).order[0]; d = P.newDraft(); only(s, d, lead); P.action(s, d, 'detach'); give(s, d); run(s, 1.5); const g = f(s); if (g?.order.length !== 2 || g.order.includes(lead) || now(s, g.order[0])?.type !== typ) bad('po odchodu čela formace ztratila rozkaz', a, seed, g?.order, now(s, g?.order[0])?.type);
}
// napsaný nový rozkaz ale dosavadní „Útok“ nebo „Drž“ ukončí
for (const [t, want] of [['Všichni do klínu', /utvoří klín[^→]*→ formace (útočí|brání místo)$/], ['Všichni do klínu a pak k bráně', /utvoří klín[^→]*→ formace (jde na|útočí|brání)/]]) for (const go of ['attack', 'hold']) {
  const s = fresh(1782); let d = P.newDraft(); P.selectAll(s, d, true); P.action(s, d, go); give(s, d); run(s, 1); d = P.newDraft(); const p = validatePlan(parseOrder(t, s), s.world); P.mergePlan(s, d, p, { append: id => P.joins(p, id) }); if (!want.test(row(s, d, 'velitel'))) bad('psaná formace má platit hned', t, go, row(s, d, 'velitel')); if (/útočí|brání/.test(row(s, d, 'takeda'))) bad('člen formace má v Rozkazech starý rozkaz', row(s, d, 'takeda')); }
{ // „počkejte a pak zaútočte“: naváže na rozkaz, který mají; kdo nemá nic, zatím brání místo
  const s = fresh(1782); let d = P.newDraft(), p = validatePlan(parseOrder('Počkejte na výstřel a pak zaútočte', s), s.world); P.mergePlan(s, d, p, { append: id => P.joins(p, id) }); if (d.units.hattori?.map(q => q.type).join() !== 'hold_position,wait_until,engage') bad('psané čekání a útok', d.units.hattori);
  d = P.newDraft(); only(s, d, 'hattori'); P.tap(s, d, { point: { x: 0, z: 12 } }); p = validatePlan(parseOrder('Hattori počká 3 sekundy a pak zaútočí', s), s.world); P.mergePlan(s, d, p, { append: id => P.joins(p, id) }); if (d.units.hattori?.map(q => q.type).join() !== 'move_to,wait_until,engage') bad('psané čekání se nepřipojilo za poslední rozkaz', d.units.hattori); }
// totéž psaným rozkazem
for (const [t, err, want] of [['Počkejte na výstřel', true], ['Hattori počká 5 sekund', true], ['Držte a počkejte na výstřel, pak zaútočte', false, 'hold_position,wait_until,engage'], ['Schovejte se za balvany a počkejte na výstřel, pak zaútočte', false, 'take_cover,wait_until,engage'], ['Počkejte na výstřel a pak zaútočte', false]]) {
  const s = fresh(1782), d = P.newDraft(), p = validatePlan(parseOrder(t, s), s.world), no = P.waitsForNothing(s, d, p); if (!!no !== err) bad('psané čekání', t, no); if (want && p.units.hattori?.steps.map(q => q.type).join() !== want) bad('psaný rozkaz má jiné kroky', t, p.units.hattori?.steps.map(q => q.type).join()); }
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
