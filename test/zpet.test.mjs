// 4.6: „Zpět“, „Zahodit dosavadní“ a postupná změna oddílů. Každý zadaný rozkaz je jedna věc: smaže se celý a všem, kdo ho dostali, i s „Čekat…“ za ním.
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan, formationIn, membersOf } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x.map(v => typeof v === 'string' ? v : JSON.stringify(v)).map(v => v?.slice(0, 700))); };
const game = (seed, size = 5) => { const w = makeWorld(seed, { size }), s = makeSim(w); return { w, s, d: P.newDraft(), ids: s.lineup.slice() }; };
const pick = (s, d, ...ids) => { P.action(s, d, 'deselect'); for (const id of ids) P.toggle(s, d, id); }, go = (s, sec) => { for (let t = 0; t < sec && !s.over; t += 0.05) { for (const u of s.units) if (u.team === 'enemy') { u.go = 1e9; u.cooldown = 1e9; } step(s); } };
const commit = (w, s, d) => { applyPlan(s, validatePlan(P.buildPlan(d), w)); return P.newDraft(); }, pt = (x, z) => ({ point: { x, z } });
const text = (s, d, id) => { const k = P.squadOf(s, d, id), l = P.describe(s, d, k); return l.find(t => t.includes(s.byId[id].name)).replace(/^[^:]*: /, ''); }, path = (s, d, id) => new RegExp(`<b class="sq">([^<]+)</b><span><b>(?:\\d+\\. )?${s.byId[id].name}[:,]`).exec(P.ordersHtml(s, d))[1];
const same = d => JSON.stringify([d.units, d.assign, d.raw, d.marks, Object.entries(d.per).map(([k, p]) => [k, p.formation, p.march]).filter(x => x[1] || x[2])].map(v => JSON.parse(JSON.stringify(v, (k, x) => ['n', 'key', 'exc', 'crew'].includes(k) ? undefined : x))));

{ // --- Zpět ---
  const { w, s, d, ids: [a, b, c, e, f] } = game(5);
  pick(s, d, a, b); P.tap(s, d, pt(2, 15)); pick(s, d, c); P.tap(s, d, pt(-5, 15)); pick(s, d, a); P.action(s, d, 'wait:any_fires'); pick(s, d, e); P.action(s, d, 'hold');
  // nikdo neoznačený: poslední ze všech
  P.action(s, d, 'deselect'); P.action(s, d, 'undo'); if (d.units[e] || !d.units[c] || d.units[a].length !== 2 || !/Odebráno \(.*\): brání místo/.test(d.msg)) bad('poslední ze všech', d.units, d.msg);
  // poslední je „Čekat“ jen pro a: patří k přesunu, který má i b, takže zmizí oboje a oběma; c se nic nestane
  P.action(s, d, 'undo'); if (d.units[a] || d.units[b] || !d.units[c] || !/jde na bod na mapě → čeká na výstřel/.test(d.msg)) bad('čekání s příkazem a všem', d.units, d.msg);
  P.action(s, d, 'undo'); if (!P.isEmpty(d)) bad('vše zpět', d.units); P.action(s, d, 'undo'); if (!/Není co vracet/.test(d.msg)) bad('není co vracet', d.msg);
  // označení jen někteří: jejich poslední rozkaz, i když pak přišly rozkazy jiným
  pick(s, d, a); P.tap(s, d, pt(1, 14)); pick(s, d, a, b); P.tap(s, d, pt(2, 15)); pick(s, d, c, e); P.tap(s, d, pt(6, 15)); pick(s, d, b); P.action(s, d, 'undo');
  if (d.units[a]?.length !== 1 || d.units[b] || !d.units[c] || !d.units[e] || d.sel.join() !== b) bad('zpět jen označeným', d.units, d.sel); P.action(s, d, 'undo'); if (!/Označení už žádný rozkaz nemají/.test(d.msg) || !d.units[a]) bad('označený nic nemá', d.msg);
  // všichni označení = jako nikdo
  P.selectAll(s, d, true); P.action(s, d, 'undo'); if (d.units[c] || d.units[e] || !d.units[a]) bad('všichni označení', d.units); P.action(s, d, 'reset');
  // formace, rozestupy, následování, oddíly, keř
  pick(s, d, a, b, c); P.action(s, d, 'wedge'); const was = same(d); P.action(s, d, 'wider'); P.action(s, d, 'wider'); if (P.formationOf(s, d).spacing === 1.7) bad('rozestupy'); P.action(s, d, 'undo'); if (same(d) !== was) bad('rozestupy zpět', same(d), was); P.tap(s, d, pt(0, 14));
  pick(s, d, e); P.action(s, d, 'follow'); P.action(s, d, 'behind:' + P.squadOf(s, d, a)); P.action(s, d, 'followok'); P.action(s, d, 'wait:enemy_near'); if (!/^jde za oddílem/.test(text(s, d, e))) bad('následování', text(s, d, e)); P.action(s, d, 'undo'); if (d.units[e] || !P.formationOf(s, d, P.squadOf(s, d, a))) bad('následování zpět', d.units);
  pick(s, d, b); P.action(s, d, 'undo'); if (!/jde s formací/.test(text(s, d, b)) || Object.keys(d.units).length) bad('rozkaz formace zmizí, formace zůstane', d.units, text(s, d, b)); P.action(s, d, 'undo'); if (!P.isEmpty(d)) bad('formace zpět', d.per, d.units);
  // odebrání uprostřed: pozdější rozkazy jiných se zadají znovu a „Jít za…“ míří pořád na stejné lidi
  pick(s, d, e); P.action(s, d, 'move:new'); pick(s, d, a, b); P.action(s, d, 'wedge'); pick(s, d, c); P.action(s, d, 'follow'); P.action(s, d, 'behind:' + P.squadOf(s, d, a)); P.action(s, d, 'followok'); pick(s, d, e); P.action(s, d, 'undo');
  const g = P.formationOf(s, d, P.squadOf(s, d, a)); if (g?.order.length !== 2 || d.units[c][0].who.squad !== P.squadOf(s, d, a) || P.squadOf(s, d, e) !== 0) bad('zbytek po odebrání', d.units, d.assign, d.per); P.action(s, d, 'reset');
  // smazání omylem vrátí „Zpět“
  pick(s, d, a, b); P.tap(s, d, pt(2, 15)); P.action(s, d, 'wait:any_fires'); const full = same(d); P.action(s, d, 'fresh'); if (!P.isEmpty(d)) bad('zahodit', d.units); P.action(s, d, 'undo'); if (!P.isEmpty(d) || !/všechny, nebo nikoho/.test(d.msg)) bad('s označeným jen někým se smazané nevrací', d.msg, d.units); P.action(s, d, 'deselect'); P.action(s, d, 'undo'); if (same(d) !== full) bad('zahodit a zpět');
  pick(s, d, a); P.action(s, d, 'fresh'); P.selectAll(s, d, true); P.action(s, d, 'undo'); if (same(d) !== full) bad('se všemi označenými se smazané vrátí'); P.action(s, d, 'reset'); P.action(s, d, 'undo'); if (same(d) !== full) bad('smazat změny a zpět');
}
{ // --- rozkazy z dřívější pauzy ---
  let { w, s, d, ids: [a, b, c, e, f] } = game(8); pick(s, d, a, b); P.tap(s, d, pt(2, 12)); P.tap(s, d, pt(6, 14)); P.action(s, d, 'wait:any_fires'); pick(s, d, c); P.tap(s, d, pt(-9, 14)); pick(s, d, e); P.action(s, d, 'hold'); d = commit(w, s, d); go(s, 0.5);
  pick(s, d, a); P.action(s, d, 'undo'); if (P.isEmpty(d) || !/^jde na bod na mapě \(platí dál\)$/.test(text(s, d, a)) || !/^jde na bod na mapě \(platí dál\)$/.test(text(s, d, b))) bad('zpět z minula', text(s, d, a), text(s, d, b), d.msg);
  pick(s, d, c); P.action(s, d, 'fresh'); if (!/nemá rozkaz/.test(text(s, d, c)) || !/brání/.test(text(s, d, e))) bad('zahodit z minula', text(s, d, c), text(s, d, e)); const mid = s.byId[a].queue[s.byId[a].step], run = s.byId[a].stepT; d = commit(w, s, d);
  if (s.byId[a].queue.slice(s.byId[a].step).length !== 1 || s.byId[a].queue[s.byId[a].step] !== mid || s.byId[a].stepT !== run || s.byId[b].queue.slice(s.byId[b].step).length !== 1 || s.byId[c].queue.some(q => q.type === 'move_to')) bad('po potvrzení', s.byId[a].queue, s.byId[c].queue); const at = { ...s.byId[c] }; go(s, 2); if (Math.hypot(at.x - s.byId[c].x, at.z - s.byId[c].z) > 0.5) bad('zahozený pořád jde');
  P.action(s, d, 'fresh'); if (['nemá rozkaz'].some(t => s.lineup.some(id => text(s, d, id) !== t))) bad('zahodit všem', s.lineup.map(id => text(s, d, id))); d = commit(w, s, d); go(s, 1); if (s.lineup.some(id => s.byId[id].path.length)) bad('ještě jdou'); P.action(s, d, 'fresh'); if (!/není co/.test(d.msg)) bad('podruhé není co', d.msg); P.action(s, d, 'undo'); if (!/Není co/.test(d.msg)) bad('podruhé není co vracet', d.msg);
}
{ // „utvoří klín“ a „půjde za…“ z minula zmizí všem, kdo je dostali, i když je označený jediný
  let { w, s, d, ids: [a, b, c, e, f] } = game(11); pick(s, d, a, b, c); P.tap(s, d, pt(0, 9)); P.action(s, d, 'wedge'); P.tap(s, d, pt(5, 9)); pick(s, d, e, f); P.tap(s, d, pt(-6, 15)); P.action(s, d, 'follow'); P.action(s, d, 'behind:' + P.squadOf(s, d, a)); P.action(s, d, 'followok');
  if (path(s, d, a) !== 'A → B' || !/jde na bod na mapě → utvoří klín ▲ \(3, 1.7 m\), změna na oddíl B → (formace jde na bod na mapě|jde s formací)/.test(text(s, d, a))) bad('klín jako další krok', path(s, d, a), text(s, d, a)); d = commit(w, s, d); go(s, 1);
  if (membersOf(s, 1).length) bad('oddíl se změnil moc brzy'); pick(s, d, b); P.action(s, d, 'fresh'); for (const id of [a, b, c]) if (text(s, d, id) !== 'nemá rozkaz' || path(s, d, id) !== 'A') bad('klín nezmizel', text(s, d, id), path(s, d, id)); for (const id of [e, f]) if (!/jde za oddílem B/.test(text(s, d, id))) bad('ostatním zůstává', text(s, d, id));
  P.toggle(s, d, b); pick(s, d, f); P.action(s, d, 'fresh'); if (text(s, d, e) !== 'nemá rozkaz') bad('následování nezmizelo', text(s, d, e)); d = commit(w, s, d); go(s, 6); if (formationIn(s, 1) || s.units.some(u => u.team === 'ally' && u.queue.slice(u.step).some(q => q.type === 'form_up'))) bad('klín přesto vznikl');
}
{ // hotová formace: její rozkaz zmizí, formace trvá; vlastní úkol člena zmizí a vrátí se k ní
  let { w, s, d, ids: [a, b, c] } = game(14); pick(s, d, a, b, c); P.action(s, d, 'wedge'); d = commit(w, s, d); go(s, 1); const k = s.byId[a].squad, lead = formationIn(s, k).order[0], man = formationIn(s, k).order[1]; pick(s, d, man); P.tap(s, d, pt(-12, 2)); if (!/^(jde s formací \([^)]*\) → )?jde na bod na mapě → jde s formací/.test(text(s, d, man))) bad('odskočí a vrátí se', text(s, d, man)); d = commit(w, s, d); go(s, 3); if (s.byId[man].queue[s.byId[man].step].type !== 'move_to') bad('nešel sám', s.byId[man].step, s.byId[man].status, s.byId[man].queue); pick(s, d, a, b, c); P.tap(s, d, pt(8, 6));
  d = commit(w, s, d); go(s, 0.2); pick(s, d, man); const mineN = s.byId[man].queue[s.byId[man].step].n; if (P.orders(s, d).findLast(o => o.ids.includes(man)).n === mineN) bad('pořadí rozkazů'); P.action(s, d, 'fresh'); P.action(s, d, 'deselect'); P.action(s, d, 'undo'); pick(s, d, man); d.cut.push(mineN); if (!/^jde s formací/.test(text(s, d, man)) || !/^formace jde na bod/.test(text(s, d, lead))) bad('vlastní úkol zpět', text(s, d, man), text(s, d, lead)); P.action(s, d, 'undo'); if (!/^formace nemá rozkaz/.test(text(s, d, lead)) || !/^jde s formací/.test(text(s, d, man))) bad('rozkaz formace zpět', text(s, d, lead)); d = commit(w, s, d); go(s, 2);
  if (formationIn(s, k)?.order.length !== 3 || s.byId[lead].queue[s.byId[lead].step]?.type === 'move_to' || s.byId[man].queue[s.byId[man].step].type !== 'formation_follow') bad('formace po zrušení', formationIn(s, k), s.byId[man].queue);
}
{ // --- postupné oddíly ---
  let { w, s, d, ids: [a, b, c, e] } = game(17); pick(s, d, a); P.tap(s, d, pt(s.byId[a].x, s.byId[a].z - 4)); P.action(s, d, 'move:new'); P.tap(s, d, pt(s.byId[a].x + 3, s.byId[a].z - 4)); P.action(s, d, 'move:new');
  if (path(s, d, a) !== 'A → B → C' || text(s, d, a) !== 'jde na bod na mapě → přejde do oddílu B → jde na bod na mapě → přejde do oddílu C') bad('A → B → C', path(s, d, a), text(s, d, a)); pick(s, d, b); P.action(s, d, 'follow'); P.action(s, d, 'behind:2'); P.action(s, d, 'followok');
  d = commit(w, s, d); if (s.byId[a].squad !== 0) bad('hned změnil oddíl'); const seen = new Set(); let far = 0; for (let i = 0; i < 300; i++) { go(s, 0.05); seen.add(s.byId[a].squad); if (i === 60) far = Math.hypot(s.byId[a].x - s.byId[b].x, s.byId[a].z - s.byId[b].z); } if ([...seen].join() !== '0,1,2') bad('postup oddílů', [...seen]); if (far > 9) bad('za budoucím oddílem nejde', far); if (path(s, P.newDraft(), a) !== 'C') bad('na konci C');
}
{ // --- pauza, kde hráč velí jen sobě: zruší jen to svoje ---
  let { w, s, d, ids } = game(23); const me = 'velitel', b = ids.find(id => id !== me); pick(s, d, me, b); P.tap(s, d, pt(3, 9)); d = commit(w, s, d); go(s, 0.3); d = P.newDraft(me, 0); P.action(s, d, 'undo'); if (text(s, d, me) !== 'nemá rozkaz') bad('sám sobě zpět', text(s, d, me), d.cut); commit(w, s, d); if (!s.byId[b].queue.slice(s.byId[b].step).some(q => q.type === 'move_to') || s.byId[me].queue.slice(s.byId[me].step).some(q => q.type === 'move_to')) bad('sám sobě: ostatní jdou dál', s.byId[b].queue, s.byId[me].queue);
  ({ w, s, d } = game(24)); pick(s, d, ...ids.slice(0, 3)); P.action(s, d, 'wedge'); P.tap(s, d, pt(3, 9)); d = commit(w, s, d); go(s, 0.3); d = P.newDraft(ids[1], 1); P.action(s, d, 'undo'); P.action(s, d, 'fresh'); if (!P.isEmpty(d) || !/Velíš teď jen sobě/.test(d.msg)) bad('sám sobě: rozkaz formace zůstává', d.cut, d.msg); }
{ // --- text: každý pokyn zvlášť, společný všem ---
  const { s, d, ids: [a, b, c, e] } = game(21), T = t => P.mergePlan(s, d, validatePlan(parseOrder(t, s), s.world), { append: true }), A = s.byId[a].name, B = s.byId[b].name, C = s.byId[c].name;
  T(`${A} a ${B} do krytu. ${C} zaútočí.`); P.action(s, d, 'undo'); if (d.units[c] || !d.units[a] || !d.units[b]) bad('text po jednom', d.units, d.msg); P.action(s, d, 'undo'); if (!P.isEmpty(d)) bad('text společný', d.units);
}
// --- náhodné klikání ---
let total = 0, back = 0;
for (const size of [3, 5, 10]) for (let seed = 1; seed <= 40; seed++) {
  let { w, s, d, ids } = game(seed, size), r = seed * 104729 + size; const rnd = n => { r = (r + 0x6D2B79F5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }, ACT = ['wedge', 'column', 'line', 'move:new', 'move:0', 'disband', 'detach', 'wait:any_fires', 'wait:after_seconds:2', 'attack', 'hold', 'rocks', 'skip', 'wider', 'tighter', 'quiet', 'unfollow'];
  for (let i = 0; i < 60; i++) {
    const live = ids.filter(id => s.byId[id].hp > 0); if (!live.length || s.over) break; if (rnd(3)) pick(s, d, ...live.filter(() => rnd(2)));
    const was = same(d), n0 = d.log.length, cut0 = d.cut.length, q = rnd(12);
    if (q < 5) P.action(s, d, ACT[rnd(ACT.length)]); else if (q === 5) { P.action(s, d, 'follow'); const k = rnd(4); if (d.follow) { P.action(s, d, 'behind:' + (rnd(2) ? k : ids[rnd(ids.length)])); P.action(s, d, 'followok'); if (d.follow) P.action(s, d, 'followno'); } } else if (q === 6) { const f = s.world.features[rnd(s.world.features.length)]; P.tap(s, d, { feature: f }); } else if (q < 10) P.tap(s, d, pt(rnd(30) - 15, rnd(30) - 15));
    else { // mazání
      const sel = [...d.sel], list = P.orders(s, d), part = sel.length && sel.length < live.length; total++;
      if (q === 10) { const bin = d.trash; P.action(s, d, 'fresh'); const left = P.orders(s, d), who = sel.length ? sel : live; const hers = new Set(list.filter(o => o.ids.some(id => who.includes(id))).map(o => o.n)); if (left.some(o => hers.has(o.n))) bad('po zahození něco zbylo', seed, left, who); for (const id of who) if (left.length === 0 && !/^(formace )?nemá rozkaz$|^jde s formací \([^)]*\)$|^drží|beze změny|^zpět k formaci/.test(text(s, d, id).replace(/ \(platí dál\)$/, '')) && !d.per[P.squadOf(s, d, id)]?.formation) bad('text po zahození', seed, id, text(s, d, id), s.byId[id].queue.slice(s.byId[id].step), d.cut, list);
        const now = same(d); if (rnd(2) && d.trash && d.trash !== bin) { const part = sel.length && sel.length < live.length; if (part && rnd(2)) { const bin2 = d.trash, t = JSON.stringify(bin2); P.action(s, d, 'undo'); if (same(d) !== now) bad('s označeným jen někým se smazané nevrací', seed); if (JSON.stringify(d.trash) !== t) bad('smazané se ztratilo', seed); } const keep = [...d.sel]; if (part) d.sel = []; P.action(s, d, 'undo'); if (same(d) !== was) bad('vrátit zahozené', seed, was, same(d)); d.sel = keep; } else if (d.trash === bin && now !== was) bad('zahodit beze slova', seed); }
      else { const trash = !!d.trash, last = list.findLast(o => !part || o.ids.some(id => sel.includes(id))); P.action(s, d, 'undo'); if (!trash) { const left = P.orders(s, d).map(o => o.n); if (last && (left.includes(last.n) || left.length >= list.length)) bad('zpět nic neodebralo', seed, last, left); if (!last && left.length !== list.length) bad('zpět odebralo cizí', seed); for (const id of live) for (const q of d.units[id] ?? []) if (last && q.n === last.n && q.type !== 'formation_follow') bad('zbyl kus rozkazu', seed, q); } }
      if (d.sel.join() !== sel.join()) bad('označení se změnilo', seed);
    }
    if (q < 10 && d.log.length === n0 + 1 && !d.trash && rnd(4) === 0) { const e = d.log.at(-1); if (e.parts.every(p => !p.wait) && e.on === undefined && !d.log.some(x => x !== e && x.prep)) { const sel = d.sel; d.sel = []; P.action(s, d, 'undo'); d.sel = sel; back++; if (same(d) !== was) bad('zpět = stav předtím', seed, e.act ?? 'tap', was, same(d)); } }
    for (const id of live) if (/undefined|null|NaN/.test(text(s, d, id))) bad('divný text', text(s, d, id)); P.cardHtml(s, d, true); P.routes(s, d, false);
    if (rnd(7) === 0) { const cut = d.cut.filter(x => typeof x === 'number'); d = commit(w, s, d); for (const id of live) for (const q of s.byId[id].queue.slice(s.byId[id].step)) if (cut.includes(q.n) && !q.rejoin && q.type !== 'formation_follow') bad('zrušený krok v boji', seed, q); for (let t = 0; t < 50 && !s.over; t++) step(s); }
  }
  for (const u of s.units) if (u.team === 'ally' && u.hp > 0) { const f = formationIn(s, u.squad), q = u.queue.slice(u.step).find(x => x.type === 'formation_follow' && !x.tail); if (q && !s.byId[q.leader]) bad('jde za nikým', seed); }
}
{ // --- napsané rozkazy a „Zpět“ až do konce ---
  const dice = v => { let r = v; return k => { r = (r + 0x6D2B79F5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % k; }; };
const T = ['Kiso a Mori do krytu. Ostatní zaútočte.', 'Všichni do klínu a na most.', 'Hattori a Takeda do zástupu, pak na kopec. Velitel do keře.', 'Rozdělte se na dva oddíly. Oddíl A se schová za balvany. Oddíl B je obejde zprava.', 'Rozpusťte formaci.', 'Všichni do krytu, čekejte na výstřel a pak zaútočte.', 'Takeda jde za Hattorim.', 'Hattori se oddělí a jde doleva.', 'Takeda do krytu a potom zaútoč.', 'Čekejte 3 sekundy.'];
let n = 0;
for (const size of [3, 5, 10]) for (let seed = 1; seed <= 25; seed++) { const w = makeWorld(seed, { size }), s = makeSim(w), r = dice(seed * 77 + size); let d = P.newDraft();
  for (let i = 0; i < 8; i++) { const said = []; for (let k = 0; k <= r(3); k++) { const t = T[r(T.length)], l = parseOrder(t, s), p = validatePlan(l, w); p.solo = l.solo; P.mergePlan(s, d, p, { append: !!r(2), said: t }); said.push(t); if (r(2)) { P.toggle(s, d, s.lineup[r(size)]); P.tap(s, d, { point: { x: r(20) - 10, z: r(20) - 10 } }); P.action(s, d, 'deselect'); } }
    for (const id of s.lineup) if (s.byId[id].hp > 0) { const q = P.describeAll(s, d).join(); if (/undefined|null|NaN/.test(q)) bad('divný text u psaní', q); }
    if (r(2)) { let k = 0; while (d.log.length && k++ < 60) { const a = P.orders(s, d).length; if (r(4) === 0) { P.toggle(s, d, s.lineup[r(size)]); } P.action(s, d, 'undo'); P.action(s, d, 'deselect'); n++; } if (k >= 60) bad('nekonečné zpět', said, d.log); if (r(2)) { d.cut = []; } }
    applyPlan(s, validatePlan(P.buildPlan(d), w)); d = P.newDraft(); for (let t = 0; t < 60 && !s.over; t++) step(s); if (s.over) break; } }
}
console.log('mazání', total, 'vrácení', back, 'Selhání:', fail);
