// Tutoriál: každé kolo má přehledné bojiště, vedený rozkaz vede k výhře i s malými odchylkami, bitva vydrží aspoň do první pauzy a otázkám rozumí hra bez AI ve všech hotových jazycích
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const { makeWorld } = await import('../src/terrain.js'), { makeSim, applyPlan, step, setWeapon, WEAPONS } = await import('../src/sim.js'), { validatePlan } = await import('../src/plan.js'), P = await import('../src/planner.js'), T = await import('../src/tutor.js'), { SECTIONS, QUESTIONS } = await import('../src/lessons.js'), M = await import('../src/memory.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); };
const fresh = L => { const w = makeWorld(L.seed, { size: L.size }), s = makeSim(w, { fixed: L.size === 3 }); T.arrange(s, L); return s; };
const pick = (s, d, ...ids) => { P.action(s, d, 'deselect'); if (ids.length) for (const id of ids) P.toggle(s, d, id); else P.selectAll(s, d, true); }, tap = (s, d, x, z) => P.tap(s, d, { point: { x, z } }), bush = (s, d, id) => { const u = s.byId[id], f = s.world.features.filter(f => f.type === 'bush' && f.side === 'south').sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[0]; P.tap(s, d, { point: { x: f.x, z: f.z }, feature: f }); return f; };
// co rádce v kole radí; dx, dz = jak moc se hráč trefí jinam
const PLAY = {
  prvni(s, d, x, z) { pick(s, d); tap(s, d, x, 6 + z); pick(s, d); P.action(s, d, 'attack'); },
  pamet(s, d, x, z) { PLAY.prvni(s, d, x, z); },
  slovy(s, d) { pick(s, d); P.action(s, d, 'wedge'); P.action(s, d, 'attack'); },
  rada(s, d, x, z) { pick(s, d); tap(s, d, x - 2, 9 + z); tap(s, d, x + 2, 7 + z); P.action(s, d, 'wait:enemy_near'); P.action(s, d, 'attack'); },
  formace(s, d, x, z) { pick(s, d, 'velitel', 'hattori', 'takeda'); P.action(s, d, 'wedge'); tap(s, d, x, 7 + z); },
  oddily(s, d, x, z) { pick(s, d, 'sanada', 'kiso'); P.action(s, d, 'move:new'); P.action(s, d, 'squad:1'); P.action(s, d, 'follow'); P.action(s, d, 'behind:0'); P.action(s, d, 'followok'); P.action(s, d, 'squad:0'); tap(s, d, x, 7 + z); },
  zbrane(s, d, x, z) { setWeapon(s, 'velitel', 'tate'); setWeapon(s, 'hattori', 'jumi'); pick(s, d, 'velitel', 'takeda'); tap(s, d, x, 6 + z); P.action(s, d, 'attack'); pick(s, d, 'hattori'); P.action(s, d, 'attack'); },
  kryty(s, d) { pick(s, d, 'hattori'); P.action(s, d, 'rocks'); pick(s, d, 'takeda'); const f = bush(s, d, 'takeda'), u = s.byId.takeda; if (f.x < u.x + 1 || Math.hypot(f.x - u.x, f.z - u.z) > 6) bad('keř není hned vpravo od Takedy', f.name); pick(s, d, 'velitel'); P.action(s, d, 'hold'); },
  obchvat(s, d, x, z) { pick(s, d, 'velitel', 'hattori', 'takeda'); P.action(s, d, 'line'); P.action(s, d, 'hold'); pick(s, d, 'sanada', 'kiso'); tap(s, d, 4 + x / 2, 17); P.action(s, d, 'wait:after_seconds:6'); P.action(s, d, 'quiet'); tap(s, d, 9 + z, 4 + x / 2); P.action(s, d, 'attack'); },
  zkouska(s, d, x, z) { pick(s, d, 'velitel', 'takeda', 'sanada', 'kiso'); P.action(s, d, 'wedge'); tap(s, d, x, 9 + z); P.action(s, d, 'wait:enemy_near'); P.action(s, d, 'attack'); pick(s, d, 'hattori'); P.action(s, d, 'attack'); },
};
// co radí v první pauze (kde o nějaký rozkaz jde)
const LATER = { rada(s, d) { pick(s, d); P.action(s, d, 'fresh'); P.action(s, d, 'attack'); }, oddily(s, d) { pick(s, d); P.action(s, d, 'attack'); P.action(s, d, 'squad:1'); P.action(s, d, 'skip'); }, formace(s, d) { pick(s, d, 'takeda'); tap(s, d, -6, 6); } };
// když se nic nehne, hráč nakonec pošle všechny do útoku
const PUSH = (s, d) => { pick(s, d); P.action(s, d, 'fresh'); P.action(s, d, 'attack'); };
const give = (s, f, ...a) => { const d = P.newDraft(); f(s, d, ...a); const plan = validatePlan(P.buildPlan(d), s.world); applyPlan(s, plan); return d; };
const ids = T.LESSONS.map(l => l.id), only = process.argv.slice(2);
if (new Set(ids).size !== ids.length || T.LESSONS.some(l => !SECTIONS.some(([k]) => k === l.sec)) || SECTIONS.some(([k]) => !T.LESSONS.some(l => l.sec === k))) bad('kola nesedí do sekcí');
for (const L of T.LESSONS) if (!only.length || only.includes(L.id)) {
  const s0 = fresh(L), foes = s0.units.filter(u => u.team === 'enemy'); if (foes.length !== L.size || L.foes.length !== L.size || L.ours.length !== L.size || L.ours.some(w => !WEAPONS[w]) || L.foes.some(f => !WEAPONS[f[2]])) bad('špatné zadání kola', L.id);
  if (!s0.intel.length || !L.end.length || L.steps.some(p => !p.t || !p.when || (!p.next && !p.done))) bad('neúplný výklad', L.id); foes.forEach((u, i) => { if (Math.hypot(u.x - L.foes[i][0], u.z - L.foes[i][1]) > 2.5) bad('nepřítel jinde, než má být', L.id, i, u.x.toFixed(1), u.z.toFixed(1)); });
  let won = 0, n = 0, t1 = 0, short = 99, hp = 0; for (const x of [-3, 0, 3]) for (const z of [-2, 0, 2]) {
    const s = fresh(L); give(s, PLAY[L.id], x, z); let t = 0, later = false, push = 0;
    for (; t < 150 && !s.over; t += 0.05) { step(s); if (!later && t >= 5) { later = true; if (LATER[L.id]) give(s, LATER[L.id]); } if (t >= 40 && push < 1) { push++; give(s, PUSH); } }
    n++; if (s.over === 'win') won++; t1 += t; short = Math.min(short, t); hp += s.units.filter(u => u.team === 'ally' && u.hp > 0).length;
  }
  console.log(L.id.padEnd(8), `výher ${won}/${n}`, `průměr ${(t1 / n).toFixed(0)} s, nejkratší ${short.toFixed(0)} s, přežilo ${(hp / n).toFixed(1)}`);
  if (won < n * 0.8) bad('vedený rozkaz prohrává', L.id, won, n); if (short < 11) bad('bitva skončí dřív, než rádce domluví', L.id, short.toFixed(1));
  const q = T.question(L); if (!!q !== !!L.ask) bad('chybí otázka', L.id);
}
// otázky: [kolo, správné odpovědi, napůl správná]
const SAID = [['pamet', ['Napočítal tři, lučištník je vlevo.', 'Three, on the left', 'Traja, vľavo', 'Drei, links', '3, vlevo', 'tři nepřátelé a luk nalevo'], 'tři, vpravo'],
  ['zbrane', ['Luk', 'má luk', 'lučištník', 'A bow', 'Bogen', 'Jumi'], null], ['kryty', ['Před mušketou', 'mušketa', 'The musket', 'Muskete', 'Teppó', 'před puškou'], null],
  ['obchvat', ['Kiso, má krátký meč', 'Kiso a krátký meč', 'Kiso, a short sword', 'Kiso, krátky meč', 'Kiso, Kurzschwert', 'Kiso, wakizaši'], 'Kiso, kopí'],
  ['zkouska', ['Je jich pět a luk je vpravo', 'Five, on the right', 'Päť, vpravo', 'Fünf, rechts', '5, napravo'], 'pět, vlevo']];
for (const [id, list, part] of SAID) {
  const L = T.lessonOf(id), s = fresh(L), q = T.question(L, s), g = a => M.localGrade(s, q, a).score; for (const a of list) if (g(a) !== 100) bad('správná odpověď neuznaná', id, a, g(a));
  for (const a of ['Nevím', 'čtyři, uprostřed']) if (g(a) > 0) bad('špatná odpověď uznaná', id, a, g(a)); if (part && (g(part) >= 100 || g(part) <= 0)) bad('napůl správná odpověď', id, g(part));
  const foe = s.byId[q.facts[0].enemy], guns = s.units.filter(u => u.team === 'enemy' && WEAPONS[u.weapon].ranged); if (!foe || (guns.length && !guns.includes(foe))) bad('výhoda je proti jinému nepříteli', id, q.facts[0].enemy); if (M.localGrade(s, q, list[0]).effect?.type === 'none') bad('správná odpověď bez výhody', id);
}
// víc normálních bitev: bez „týmu v každé pauze“ je všechno kromě prvního kola, aspoň půlka má i otázky
if (T.LESSONS.some((l, i) => (l.rhythm === 'team') !== (i === 0)) || T.LESSONS.filter(l => !l.rhythm).length * 2 < T.LESSONS.length) bad('málo normálních bitev');
if (T.LESSONS.some(l => !l.rhythm && !l.ask)) bad('normální bitva bez připravené otázky');
// co rádce říká v boji, zůstane do „Dál“
for (const L of T.LESSONS) for (const p of L.steps) { const at = ph => { try { return p.when({ phase: ph, n: 1, kind: 'solo' }); } catch { return false; } }; if (at('fight') && !at('pause') && (!p.stay || !p.next || p.done)) bad('rada z boje zmizí sama', L.id, String(p.t).slice(0, 40)); }
if (Object.keys(QUESTIONS).length !== SAID.length) bad('jiný počet otázek');
const html = T.menuHtml({ prvni: 1 }); if (ids.some(id => !html.includes(`data-lesson="${id}"`)) || !html.includes('✅') || SECTIONS.some(([, n]) => !html.includes(n))) bad('výběr kol není celý');
console.log('Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
