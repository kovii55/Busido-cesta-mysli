// 4.5: část „Rozkazy“ (každý bojovník, vlevo oddíl, u formace rozkaz jen u toho v čele) a oddíly u jmen: zmizí jen prázdný, který je poslední v abecedě, A nikdy
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as P from '../src/planner.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
const rows = (s, d) => [...P.ordersHtml(s, d).matchAll(/<li><b class="sq">([^<]+)<\/b><span><b>(?:\d+\. )?([^,:<]+)(, v čele)?:<\/b> (.*?)<\/span><\/li>/g)].map(m => ({ sq: m[1].at(-1), path: m[1], name: m[2], head: !!m[3], end: / → nemá rozkaz\/drží$|^nemá rozkaz\/drží$/.test(m[4]), text: m[4].replace(/ → nemá rozkaz\/drží$/, ''), icon: /s formací|^formace/.test(m[4]) || !!m[3] }));
const letters = (s, d) => [...P.cardHtml(s, d, true).matchAll(/data-act="squad:(\d+)"[^>]*><b>(\w)/g)].map(m => m[2]).join('');
const pick = (s, d, ...ids) => { P.action(s, d, 'deselect'); for (const id of ids) P.toggle(s, d, id); }, game = (seed, size = 5) => { const w = makeWorld(seed, { size }), s = makeSim(w); return { w, s, d: P.newDraft(), ids: s.lineup.slice() }; };
const go = (w, s, d) => applyPlan(s, validatePlan(P.buildPlan(d), w));

{ // oddíly u jmen
  const { s, d, ids: [a, b, c, e, f] } = game(4); if (letters(s, d) !== 'A') bad('na začátku má být A', letters(s, d));
  pick(s, d, a); P.action(s, d, 'move:new'); pick(s, d, b); P.action(s, d, 'move:new'); pick(s, d, c); P.action(s, d, 'move:new'); if (letters(s, d) !== 'ABCD') bad('nové oddíly', letters(s, d));
  pick(s, d, b); P.action(s, d, 'move:0'); if (letters(s, d) !== 'ABCD') bad('prázdný uprostřed má zůstat', letters(s, d)); if (!/data-act="move:2"/.test(P.cardHtml(s, d, true)) && (P.action(s, d, 'open:squads'), pick(s, d, b), !/data-act="move:2"/.test(P.cardHtml(s, d, true)))) bad('do prázdného nejde přesunout');
  P.action(s, d, 'squad:2'); if (d.sel.length || !/nikdo není/.test(d.msg)) bad('prázdný oddíl', d.sel, d.msg);
  pick(s, d, e); P.action(s, d, 'move:new'); if (letters(s, d) !== 'ABCDE') bad('nový je za posledním', letters(s, d)); pick(s, d, e); P.action(s, d, 'move:0');
  pick(s, d, c); P.action(s, d, 'move:0'); if (letters(s, d) !== 'AB') bad('zmizí všechny prázdné na konci', letters(s, d));
  pick(s, d, b, c, e, f); P.action(s, d, 'move:1'); if (letters(s, d) !== 'AB' || rows(s, d).some(r => r.sq !== 'B')) bad('prázdné A má zůstat', letters(s, d)); pick(s, d, a, b, c, e, f); P.action(s, d, 'move:0'); if (letters(s, d) !== 'A') bad('zůstane jen A', letters(s, d)); }
{ // mrtvý poslední v oddílu
  const { w, s, d, ids: [a] } = game(5); pick(s, d, a); P.action(s, d, 'move:new'); go(w, s, d); const n = P.newDraft(); if (letters(s, n) !== 'AB') bad('po potvrzení', letters(s, n)); s.byId[a].hp = 0; if (letters(s, n) !== 'A') bad('po padlém má B zmizet', letters(s, n)); }
for (const size of [3, 5, 10]) for (let seed = 1; seed <= 20; seed++) { // náhodné klikání: v Rozkazech je vždycky každý živý právě jednou a formace má rozkaz jen u toho v čele
  const { w, s, d: d0, ids } = game(seed, size); let d = d0, r = seed * 7919; const rnd = n => (r = Math.imul(r ^ (r >>> 13), 1540483477) + 0x6D2B79F5 | 0, (r >>> 8) % n);
  for (let i = 0; i < 40; i++) {
    const live = ids.filter(id => s.byId[id].hp > 0), some = live.filter(() => rnd(2)); if (!live.length || s.over) break; pick(s, d, ...some);
    const q = rnd(9); if (q < 2) P.action(s, d, ['wedge', 'column', 'line'][rnd(3)]); else if (q === 2) P.action(s, d, 'move:new'); else if (q === 3) P.action(s, d, 'disband'); else if (q === 4) P.action(s, d, 'wait:any_fires'); else if (q === 5) P.action(s, d, 'attack'); else if (q === 6) { P.action(s, d, 'follow'); const k = rnd(3); if (d.follow) { P.action(s, d, 'behind:' + k); P.action(s, d, 'followok'); } if (d.follow) P.action(s, d, 'followno'); } else P.tap(s, d, { point: { x: rnd(30) - 15, z: rnd(30) - 15 } });
    const l = rows(s, d), names = live.map(id => s.byId[id].name).sort().join(); if (l.map(x => x.name).sort().join() !== names) bad('v Rozkazech má být každý jednou', seed, l.map(x => x.name).join(), names);
    for (const k of new Set(l.map(x => x.sq))) { const team = l.filter(x => x.sq === k), heads = team.filter(x => x.head); const form = P.formationOf(s, d, 'ABCDEFGHIJKLMNOPQRSTUVWX'.indexOf(k)); if (heads.length !== (form ? 1 : 0)) bad('v čele je jeden', seed, team); for (const id of form?.order.slice(1) ?? []) if (!/jde s formací \([^)]+\)( \(platí dál\))?$/.test(team.find(x => x.name === s.byId[id].name).text)) bad('nejde s formací', seed, team.find(x => x.name === s.byId[id].name)); }
    for (const x of l) { if (!x.end || /nemá rozkaz.*→/.test(x.text)) bad('na konci řádku má být, že dál rozkaz nemá', x); if (/^(formace |sám: )?čeká/.test(x.text) && !/platí dál/.test(x.text) && !s.t) bad('čekání bez rozkazu před ním', x); if (/undefined|null|NaN/.test(x.text)) bad('divný text', x.text); if (/formace [A-X] /.test(x.text)) bad('rozkaz patří formaci, ne oddílu', x); }
    if (rnd(4) === 0) { go(w, s, d); d = P.newDraft(); for (let t = 0; t < 60 && !s.over; t++) step(s); } } }
{ // „jít za oddílem B“ a potom „Čekat“: v Rozkazech je obojí a v boji jde za ním, dokud výstřel nepadne
  let n = 0; for (let seed = 1; seed <= 40; seed++) { const { w, s, d, ids: [a, b, c, e] } = game(seed); for (const u of s.units) if (u.team === 'enemy') { u.x = 19; u.z = -19; u.go = 1e9; u.cooldown = 1e9; }
    pick(s, d, a, b); P.action(s, d, 'move:new'); pick(s, d, c, e); P.action(s, d, 'follow'); P.action(s, d, 'behind:1'); P.action(s, d, 'followok'); P.action(s, d, 'wait:any_fires');
    for (const x of rows(s, d).filter(x => [c, e].some(id => s.byId[id].name === x.name))) if (!/^jde za oddílem B \(4 m\) → čeká na výstřel$/.test(x.text)) bad('text následování', x);
    pick(s, d, a, b); P.tap(s, d, { point: { x: -8, z: 4 } }); go(w, s, d); const at = { x: s.byId[c].x, z: s.byId[c].z }; for (let i = 0; i < 160; i++) { step(s); for (const u of s.units) if (u.team === 'enemy') { u.cooldown = 1e9; u.go = 1e9; } }
    if (s.shots.length) continue; n++; const u = s.byId[c], near = Math.min(...[a, b].map(id => Math.hypot(s.byId[id].x - u.x, s.byId[id].z - u.z))); if (near > 9) bad('nejde za oddílem', seed, near.toFixed(1), at); if (!/jde za oddílem B/.test(rows(s, P.newDraft()).find(x => x.name === u.name).text)) bad('po potvrzení zmizelo', seed, rows(s, P.newDraft())); }
  if (n < 15) bad('málo případů', n); }
{ // formace A má rozkaz jen u toho v čele; kdo jde za ní, má „jde za oddílem“
  const { s, d, ids: [a, b, c, e] } = game(7); pick(s, d, a, b, c); P.action(s, d, 'wedge'); P.tap(s, d, { point: { x: 0, z: 0 } }); const l = rows(s, d), t = l.filter(x => x.icon), h = t.find(x => x.head); if (!/^utvoří klín ▲ \(3, 1.7 m\), změna na oddíl B → formace jde na bod na mapě$/.test(h.text) || h.path !== 'A → B' || t.length !== 3 || t.some(x => !x.head && !/^utvoří klín ▲ \(3, 1.7 m\), změna na oddíl B → jde s formací \(klín ▲, 1.7 m\)$/.test(x.text))) bad('rozkaz formace', l); if (P.describe(s, d).length < 1) bad('popis'); }
console.log('Selhání:', fail);
