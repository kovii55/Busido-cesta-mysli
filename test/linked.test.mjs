// Psaní + klikání = jeden plán; navazování, přeskočení, oddíly; grafy a záloha
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
const { makeWorld } = await import('../src/terrain.js');
const { makeSim, applyPlan, step, formationIn, membersOf, WEAPONS } = await import('../src/sim.js');
const { validatePlan, ALLIES } = await import('../src/plan.js');
const { parseOrder } = await import('../src/parser.js');
const P = await import('../src/planner.js');
const S = await import('../src/profile.js');

const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3 && x.length) console.log(k, ...x); };
const say = (sim, d, t, append = false) => { const l = parseOrder(t, sim, d.cmd); const p = validatePlan(l, sim.world); if (l.solo.length) p.solo = l.solo; P.mergePlan(sim, d, p, { append }); return l; };
const commit = (sim, d) => applyPlan(sim, validatePlan(P.buildPlan(d), sim.world));
const shape = sim => JSON.stringify([sim.units.filter(u => u.team === 'ally').map(u => u.queue.map(({ slot, label, pick, n, ...s }) => s)), formationIn(sim, 0) && { ...formationIn(sim, 0), slots: undefined }]);
const go = (sim, sec) => { for (let t = 0; t < sec; t += 0.05) { sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10; u.z = -19; u.cooldown = 1e9; u.lurk = false; } }); step(sim); } };

const orders = ['Všichni se schovejte za balvany na naší straně, a až nepřátelský střelec vystřelí, společně zaútočte ve formaci — ten s kopím první a ostatní dva hned za ním.',
  'Takeda s kopím ať se schová do keře a bodá každého, kdo se přiblíží, a my dva se od něj oddělíme a obejdeme je zleva.', 'Seřaďte se za sebou, Takeda první, Hattori druhý a já třetí', 'Zaútočte', 'Hattori jdi k bráně', 'Všichni za balvany'];
for (let seed = 1; seed <= 60; seed++) for (const t of orders) { // text přes společný plán = totéž co dřív přímo
  const a = makeSim(makeWorld(seed), { fixed: true }), b = makeSim(makeWorld(seed), { fixed: true });
  const l = parseOrder(t, a), p = validatePlan(l, a.world); if (l.solo.length) p.solo = l.solo; applyPlan(a, p);
  const d = P.newDraft(); say(b, d, t); commit(b, d);
  if (Object.values(p.units).some(u => u.steps.some(q => q.early))) { if (b.units.some(u => u.team === 'ally' && u.queue.slice(0, 3).map(q => q.type).join() !== 'take_cover,wait_until,form_up')) bad('formace má přijít až po tom, co zaznělo před ní', seed, b.units.slice(0, 3).map(u => u.id + ' ' + u.queue.map(q => q.type))); continue; } // pořadí jako ve větě (5.0)
  if (shape(a) !== shape(b)) bad('text-jinak', seed, t, '\n', shape(a), '\n', shape(b));
}
for (let seed = 1; seed <= 40; seed++) {
  // napsat, pak doklikat
  let sim = makeSim(makeWorld(seed)), d = P.newDraft();
  say(sim, d, 'Všichni za balvany'); P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 8, z: 12 } }); commit(sim, d);
  if (sim.byId.takeda.queue.map(s => s.type).join() !== 'take_cover,move_to' || sim.byId.hattori.queue[0].type !== 'take_cover') bad('doklikat', sim.byId.takeda.queue);
  // naklikat, pak dopsat
  sim = makeSim(makeWorld(seed)); d = P.newDraft();
  P.toggle(sim, d, 'hattori'); P.tap(sim, d, { point: { x: -8, z: 12 } }); say(sim, d, 'Hattori potom zaútočí', id => !!d.units[id]); commit(sim, d);
  if (sim.byId.hattori.queue.map(s => s.type).join() !== 'move_to,engage') bad('dopsat', sim.byId.hattori.queue.map(s => s.type));
  // další pauza navazuje na minulý rozkaz a čekání jde přeskočit
  sim = makeSim(makeWorld(seed)); d = P.newDraft();
  P.toggle(sim, d, 'takeda'); P.action(sim, d, 'wait:enemy_fires'); if (!P.isEmpty(d) || !/nemá za co připojit/.test(d.msg)) bad('čekat bez rozkazu', d.msg); P.action(sim, d, 'hold'); P.action(sim, d, 'wait:enemy_fires'); P.action(sim, d, 'attack'); commit(sim, d); go(sim, 2);
  d = P.newDraft(); if (!P.describe(sim, d).some(t => t.includes('brání místo → čeká na výstřel nepřítele → útočí'))) bad('popis', P.describe(sim, d));
  P.toggle(sim, d, 'takeda'); P.action(sim, d, 'skip'); commit(sim, d); // „Čekat…“ patří k „Drž“, přeskočí se s ním
  if (sim.byId.takeda.queue.map(s => s.type).join() !== 'engage') bad('preskocit', sim.byId.takeda.queue);
  sim = makeSim(makeWorld(seed)); d = P.newDraft(); P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 15, z: 14 } }); commit(sim, d); go(sim, 0.5);
  d = P.newDraft(); P.toggle(sim, d, 'takeda'); P.tap(sim, d, { point: { x: 15, z: 8 } }); commit(sim, d);
  if (sim.byId.takeda.queue.length !== 2) bad('navazat', sim.byId.takeda.queue);
  d = P.newDraft(); P.toggle(sim, d, 'takeda'); P.action(sim, d, 'fresh'); P.tap(sim, d, { point: { x: 0, z: 15 } }); commit(sim, d);
  if (sim.byId.takeda.queue.length !== 1 || sim.byId.takeda.queue[0].point.x !== 0) bad('zahodit', sim.byId.takeda.queue);
  // celá formace přeskočí čekání přes vedoucího
  sim = makeSim(makeWorld(seed)); d = P.newDraft(); P.selectAll(sim, d); P.action(sim, d, 'column'); P.action(sim, d, 'wait:enemy_fires'); P.action(sim, d, 'attack'); commit(sim, d); go(sim, 1);
  d = P.newDraft(); P.action(sim, d, 'skip'); commit(sim, d);
  if (sim.formation?.order.length !== 3 || sim.byId.velitel.queue[0].type !== 'engage') bad('preskocit-formace', sim.formation, sim.byId.velitel.queue);
}
for (let seed = 1; seed <= 30; seed++) { // deset: oddíly na mapě i slovem
  let sim = makeSim(makeWorld(seed, { size: 10 })), d = P.newDraft();
  for (const id of ['kiso', 'mori', 'asano', 'ikeda']) P.toggle(sim, d, id);
  P.action(sim, d, 'move:1'); P.action(sim, d, 'scales'); P.tap(sim, d, { point: { x: 9, z: 10 } });
  P.action(sim, d, 'squad:0'); P.selectAll(sim, d); P.action(sim, d, 'crane'); P.tap(sim, d, { point: { x: -8, z: 10 } });
  P.describeAll(sim, d); P.cardHtml(sim, d, true); P.routes(sim, d, true); P.formationCircle(sim, d); commit(sim, d);
  if (formationIn(sim, 1)?.order.join() !== 'kiso,mori,asano,ikeda' || formationIn(sim, 1).shape !== 'scales' || formationIn(sim, 0)?.order.length !== 6) bad('oddily-mapa', formationIn(sim, 1), formationIn(sim, 0));
  go(sim, 20); if (formationIn(sim, 1)?.order.length !== 4) bad('oddily-drzi');
  sim = makeSim(makeWorld(seed, { size: 10 })); d = P.newDraft();
  say(sim, d, 'Rozdělte se na dva oddíly. Oddíl A se schová za balvany. Oddíl B je obejde zprava.'); commit(sim, d);
  const B = membersOf(sim, 1), A = membersOf(sim, 0);
  if (A.length !== 5 || B.length !== 5 || !A.every(id => sim.byId[id].queue[0]?.type === 'take_cover') || !B.every(id => sim.byId[id].queue[0]?.type === 'flank' && sim.byId[id].queue[0].side === 'right')) bad('oddily-text', A, B, sim.units.slice(0, 10).map(u => u.queue[0]?.type));
  sim = makeSim(makeWorld(seed, { size: 10 })); d = P.newDraft();
  say(sim, d, 'Střelci se schovají za balvany, Sanada a Kisa ať zaútočí.'); commit(sim, d);
  for (const u of sim.units.slice(0, 10)) { const want = ['sanada', 'kiso'].includes(u.id) ? 'engage' : WEAPONS[u.weapon].ranged ? 'take_cover' : undefined; if (u.queue[0]?.type !== want && !(WEAPONS[u.weapon].ranged && ['sanada', 'kiso'].includes(u.id))) bad('role', u.id, u.weapon, u.queue[0]?.type, want); }
  for (const [t, s] of [['Utvořte jeřábí křídla', 'crane'], ['Seřaďte se do kruhu', 'circle'], ['Udělejte rybí šupiny, Mori první', 'scales'], ['Jděte v dvojstupu', 'double']]) { const f = parseOrder(t, sim).formation; if (f?.shape !== s || f.order.length !== 10 || (s === 'scales' && f.order[0] !== 'mori')) bad('tvar-slovem', t, f); }
}
// grafy
const day = n => { const t = new Date(); t.setDate(t.getDate() - n); return S.dayOf(t); };
const L = [{ d: day(5), memory: 10 }, { d: day(2), memory: 60 }, { d: day(1), memory: 80 }, { d: day(1), memory: 60 }, { d: day(0), memory: 50 }].map(b => ({ size: 3, logic: null, ...b }));
const g = S.progress('memory', L); if (g.value !== 0.5 * (60 + 70) || g.days.length !== 2) bad('postup', g);
if (S.improvement('memory', L, 0).avg !== 52 || S.improvement('memory', L, 4).avg !== 50) bad('zlepseni');
S.saveBattle({ size: 10, win: true, memory: 80, logic: 60, top: false }); mem['busido.ai'] = '{"geminiKey":"TAJNE"}';
const back = S.exportData(); if (back.includes('TAJNE')) bad('klic-v-zaloze');
mem['busido.bitvy'] = '[]'; if (S.importData(back) !== 1 || S.battles()[0].memory !== 80) bad('zaloha');
for (const x of ['x', '{}', '[]']) try { S.importData(x); bad('spatna-zaloha'); } catch {}
if (!S.hasBadge('deset') || S.lockOf('badge:deset') || !S.lockOf('rank:2')) bad('odznaky');
console.log('Selhání:', fail);
