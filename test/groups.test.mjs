// Formace trvá, má vlastní oddíl, a úkoly jejích členů přijdou na řadu až po dřívějších krocích
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, formationIn, membersOf, WEAPONS } from '../src/sim.js';
import { validatePlan, ALLIES } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import { SQUADS } from '../src/formations.js';
import * as P from '../src/planner.js';

const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); };
const commit = (sim, d) => applyPlan(sim, validatePlan(P.buildPlan(d), sim.world));
const go = (sim, sec, watch) => { for (let t = 0; t < sec; t += 0.05) { sim.units.forEach((u, i) => { if (u.team === 'enemy') { u.x = -19 + i % 10; u.z = -19; u.cooldown = 1e9; u.lurk = false; } }); step(sim); watch?.(); } };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const types = (sim, id) => sim.byId[id].queue.slice(sim.byId[id].step).map(s => s.type).join();
const say = (sim, d, t) => { const l = parseOrder(t, sim, d.cmd), p = validatePlan(l, sim.world); if (l.solo.length) p.solo = l.solo; P.mergePlan(sim, d, p, { append: id => l.append || !!d.units[id] }); };
const pickSel = (sim, d, ids) => { P.action(sim, d, 'deselect'); ids.forEach(id => P.toggle(sim, d, id)); };
const forms = sim => SQUADS.map((_, k) => formationIn(sim, k)).filter(Boolean).map(f => f.order.join());
const N = +process.env.N || 25, A = { x: -9, z: 14 }, B = { x: 9, z: 14 };

for (let seed = 1; seed <= N; seed++) for (const fresh of [true, false]) for (const who of ['hattori', 'velitel']) {
  // klín dojde na A, teprve tam střelec vystřelí do porostu a teprve potom jdou všichni na B
  const sim = makeSim(makeWorld(seed)); sim.byId[who].weapon = 'jumi';
  const bush = sim.world.features.filter(f => f.type === 'bush').sort((a, b) => far(a, A) - far(b, A))[0]; if (!bush) continue;
  let d = P.newDraft(); P.selectAll(sim, d); P.action(sim, d, 'wedge'); P.tap(sim, d, { point: A });
  if (!fresh) { commit(sim, d); go(sim, 1); d = P.newDraft(); }
  pickSel(sim, d, [who]); P.action(sim, d, 'shoot'); P.tap(sim, d, { feature: bush });
  pickSel(sim, d, ['velitel', 'hattori', 'takeda']); P.tap(sim, d, { point: B });
  const text = P.describe(sim, d); if (!/→ (sám: )?vystřelí do/.test(text.join())) bad('popis', text);
  commit(sim, d);
  let shotAt = null, reached = false, split = false;
  go(sim, 110, () => { reached ||= far(sim.byId.velitel, A) < 2.6; if (!shotAt && sim.shots.length + sim.projectiles.length) { shotAt = sim.t; if (!reached) bad('strilel-driv', seed, fresh, who); if (far(sim.byId.takeda, B) < 5) bad('strilel-pozde', seed); } split ||= sim.formation?.order.length !== 3; });
  if (!shotAt) bad('nevystrelil', seed, fresh, who, types(sim, 'hattori'), types(sim, 'velitel'), sim.byId[who].status);
  if (split) bad('formace-zanikla', seed, who, sim.formation);
  if (ALLIES.some(id => far(sim.byId[id], B) > 5)) bad('nedosli', seed, fresh, who, ALLIES.map(id => types(sim, id) + ' ' + sim.byId[id].status));
}
for (let seed = 1; seed <= N; seed++) {
  // každá formace svůj oddíl, vždycky je další volný
  const sim = makeSim(makeWorld(seed, { size: 10 })); let d = P.newDraft();
  const G = [['velitel', 'hattori', 'takeda'], ['sanada', 'kiso'], ['uesugi', 'mori'], ['asano', 'nagao', 'ikeda']];
  G.forEach((g, i) => { pickSel(sim, d, g); P.action(sim, d, ['wedge', 'column', 'line', 'column'][i]); P.tap(sim, d, { point: { x: -12 + i * 8, z: 13 } }); });
  if (P.ovals(sim, d).length !== 4) bad('ovaly', P.ovals(sim, d).length);
  P.cardHtml(sim, d, true); commit(sim, d); go(sim, 25);
  const same = l => l.map(f => [...f].sort().join()).sort().join('|'); // kdo je z rovnocenných v čele, určuje pravidlo
  if (same(forms(sim).map(f => f.split(','))) !== same(G)) bad('ctyri-formace', seed, forms(sim));
  for (const g of G) if (new Set(g.map(id => sim.byId[id].squad)).size !== 1 || membersOf(sim, sim.byId[g[0]].squad).length !== g.length) bad('vlastni-oddil', seed, g);
  // B jde za A, D za B; zrušení a rozpuštění jen pro označené
  d = P.newDraft(); const sq = i => sim.byId[G[i][0]].squad;
  for (const [i, j] of [[1, 0], [2, 0]]) { pickSel(sim, d, G[i]); P.action(sim, d, 'follow'); P.action(sim, d, 'behind:' + sq(j)); P.action(sim, d, 'followok'); }
  commit(sim, d); go(sim, 2);
  d = P.newDraft(); pickSel(sim, d, G[1]); if (!/✖ Zru/.test(P.cardHtml(sim, d, false))) P.action(sim, d, 'open:more'); if (!/unfollow/.test(P.cardHtml(sim, d, false))) bad('tlacitko'); P.action(sim, d, 'unfollow'); commit(sim, d);
  if (types(sim, 'sanada').includes('follow_group') || !G[2].some(id => types(sim, id).includes('follow_group'))) bad('zrusit-nasledovani', types(sim, 'sanada'), types(sim, 'uesugi'));
  d = P.newDraft(); pickSel(sim, d, G[3]); P.action(sim, d, 'disband'); commit(sim, d); go(sim, 1);
  if (forms(sim).length !== 3 || forms(sim).includes(G[3].join())) bad('rozpustit-jen', forms(sim));
  d = P.newDraft(); P.action(sim, d, 'disband'); if (!P.isEmpty(d)) bad('rozpustit-nic');
  // přesun mezi oddíly nechá rozkazy a cizí formace
  d = P.newDraft(); P.toggle(sim, d, 'asano'); P.tap(sim, d, { point: { x: 0, z: 16 } }); P.tap(sim, d, { point: { x: 4, z: 17 } });
  const before = JSON.stringify(ALLIES.filter(id => id !== 'asano').map(id => d.units[id])); P.action(sim, d, 'move:new');
  if (d.units.asano?.map(s => s.type).join() !== 'move_to,move_to,break_up' || JSON.stringify(ALLIES.filter(id => id !== 'asano').map(id => d.units[id])) !== before) bad('presun-smazal', d.units);
  commit(sim, d); if (types(sim, 'asano') !== 'move_to,move_to,break_up' || forms(sim).length !== 3) bad('presun', types(sim, 'asano'), forms(sim)); go(sim, 2);
  // přidání k formaci a odchod z ní; její ostatní pokračují
  d = P.newDraft(); pickSel(sim, d, G[0]); P.tap(sim, d, { point: { x: 10, z: 15 } }); pickSel(sim, d, ['asano']); P.action(sim, d, 'move:' + sq(0)); commit(sim, d); go(sim, 60);
  if (!forms(sim).includes('velitel,hattori,takeda,asano')) bad('pridat', seed, forms(sim), types(sim, 'asano'), types(sim, 'velitel'));
  d = P.newDraft(); pickSel(sim, d, ['velitel', 'hattori', 'takeda', 'asano']); P.tap(sim, d, { point: { x: -10, z: 15 } }); pickSel(sim, d, ['velitel']); P.action(sim, d, 'move:new'); commit(sim, d); go(sim, 70);
  if (!forms(sim).some(f => f.split(',').sort().join() === 'asano,hattori,takeda') || Math.min(...['hattori', 'takeda', 'asano'].map(id => far(sim.byId[id], { x: -10, z: 15 }))) > 4) bad('odesel-vedouci', seed, forms(sim), types(sim, 'hattori'), types(sim, 'velitel'));
}
// náhodné pokyny bez změny sestavy: formace musí zůstat přesně stejné
const rnd = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 2 ** 32);
let kept = 0;
for (let seed = 1; seed <= (+process.env.M || N * 4); seed++) {
  const r = rnd(seed * 104729), size = [5, 10][seed % 2], sim = makeSim(makeWorld(seed, { size })), log = [], bushes = sim.world.features.filter(f => f.type === 'bush');
  let d = P.newDraft(); const G = size === 5 ? [['velitel', 'hattori', 'takeda']] : [['velitel', 'hattori', 'takeda'], ['sanada', 'kiso', 'uesugi', 'mori']];
  for (const g of G) { pickSel(sim, d, g); P.action(sim, d, 'wedge'); }
  commit(sim, d); const want = G.map(g => [...g].sort().join()).sort().join('|');
  for (let pause = 0; pause < 5; pause++) {
    d = P.newDraft();
    for (let k = 0; k < 8; k++) {
      const a = ['bod', 'bod', 'jeden', 'jeden', 'oddil', 'shoot', 'attack', 'wait:ally_fires', 'rocks', 'skip', 'fresh', 'undo', 'follow', 'unfollow', 'text', 'column', 'wider', 'ker'][Math.floor(r() * 18)]; log.push(a);
      if (a === 'bod') P.tap(sim, d, { point: { x: r() * 30 - 15, z: 6 + r() * 11 } });
      else if (a === 'jeden') pickSel(sim, d, [ALLIES[Math.floor(r() * size)]]);
      else if (a === 'oddil') P.action(sim, d, 'squad:' + sim.byId[ALLIES[Math.floor(r() * size)]].squad);
      else if (a === 'shoot') { P.action(sim, d, 'shoot'); if (d.spot) P.tap(sim, d, { feature: bushes[Math.floor(r() * bushes.length)] }); }
      else if (a === 'ker') P.tap(sim, d, { feature: bushes[0] });
      else if (a === 'follow') { P.action(sim, d, 'follow'); if (d.follow) { P.action(sim, d, 'behind:' + ALLIES[Math.floor(r() * size)]); P.action(sim, d, 'followok'); if (d.follow) P.action(sim, d, 'followno'); } }
      else if (a === 'text') say(sim, d, ['Hattori jdi k bráně', 'Kiso ať se schová za balvan', 'Všichni zaútočte', 'Takeda vystřel do keře'][Math.floor(r() * 4)]);
      else if (a === 'column') { if (d.sel.length > 1 && P.selFormation(sim, d)) P.action(sim, d, a); }
      else P.action(sim, d, a);
      const now = P.ovals(sim, d).length; if (now !== G.length) { bad('koncept-formaci', seed, now, log.join(' ')); break; }
    }
    P.describeAll(sim, d); P.cardHtml(sim, d, false); P.routes(sim, d, false);
    commit(sim, d); log.push('|'); go(sim, 6);
    const now = SQUADS.map((_, k) => formationIn(sim, k)).filter(Boolean).map(f => [...f.order].sort().join()).sort().join('|');
    if (now !== want) { bad('rozpad', seed, now, log.join(' ')); break; } kept++;
  }
}
console.log('Pauz beze změny sestavy:', kept, 'Selhání:', fail);
