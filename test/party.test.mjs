// Party pro víc hráčů: spojení každý s každým, domluva, chat, odchod zakladatele, výpadky, prostředník a turnaj hráčů. Síť nahrazují fronty v paměti.
import { createParty, tidyText, cond } from '../src/party.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
let clock = 1e6, later = []; const flush = () => { let n = 0; while (later.length && n++ < 60000) later.shift()(); if (later.length) bad('nekonečná smyčka'); };
globalThis.setTimeout = fn => { later.push(fn); return 0; };
// svět = zařízení, seznamovací server a kdo je zrovna bez internetu nebo se s kým nespojí
// kód drží ten, kdo ho má nejdéle a je připojený; když vypadne, platí další v pořadí (jako v relay.js)
const stack = {}, rooms = new Proxy({}, { get: (_, k) => stack[k]?.find(r => !off.has(r.who)) ?? stack[k]?.[0], set: (_, k, r) => (stack[k] = [r], true), deleteProperty: (_, k) => delete stack[k] }), off = new Set(), walls = new Set(), links = []; const wall = (a, b) => walls.has(a + b) || walls.has(b + a);
let codes = 0; const code6 = () => { const n = codes++, L = 'ABCDEFGHJK'; return 'AB' + [1000, 100, 10, 1].map(k => L[Math.floor(n / k) % 10]).join(''); };
function netOf(who) {
  return { newCode: code6,
    openRoom({ code, say, guest, fail, again, many }) { const held = (stack[code] ??= []).filter(x => x.who !== who); if (held.some(x => !off.has(x.who))) { later.push(() => fail(null)); return { stop() {}, renew() {} }; } const r = { who, guest, again, many }; stack[code].push(r); later.push(say); return { stop() { stack[code] = stack[code].filter(x => x !== r); }, renew() {} }; },
    meet({ mode, code, size, ready, fail, meta }) { let over = false; later.push(() => { if (over) return; const key = mode === 'join' ? code : 'lobby' + size, r = rooms[key];
      if (off.has(who) || (r && off.has(r.who)) || (r && r.who !== who && wall(who, r.who))) return fail('nejde to'); if (!r) { if (mode === 'random') { rooms[key] = { who, once: true, guest: l => { delete rooms[key]; ready(l); }, again: () => false }; return; } return fail('nenašel'); }
      const mk = (host, me, you) => { const l = { host, me, you, open: true, on() {}, gone() {}, send(m) { const o = l.peer; const x = JSON.stringify(m); if (l.open) later.push(() => { if (o.open && !off.has(me) && !off.has(you)) o.on(JSON.parse(x)); }); }, close() { if (!l.open) return; l.open = false; const o = l.peer; later.push(() => { if (o.open) { o.open = false; o.gone(); } }); }, cut() { l.open = false; l.peer.open = false; l.gone(); l.peer.gone(); } }; return l; };
      const a = mk(true, r.who, who), b = mk(false, who, r.who); a.peer = b; b.peer = a; links.push(a); r.guest(a, r.again?.(meta)); ready(b); }); return { stop() { over = true; } }; } };
}
const all = []; const drop = p => { for (const l of links) if (l.open && (l.me === p || l.you === p)) l.cut(); };
function player(name, v = '3.7') { const o = { name, points: 100, games: [], what: [], inBattle: false, tree: true };
  o.p = createParty({ version: v, net: netOf(name), now: () => clock, me: () => ({ name: o.name, points: o.points, tag: 'ABCDEFGH', look: { helmet: 'kasa' } }), busy: () => o.inBattle, held: () => !!o.held, watching: () => o.tree && !o.inBattle, changed: w => o.what.push(w),
    begin: (ch, c, seed) => { o.inBattle = true; const g = { ch, c, seed, got: [] }; o.games.push(g); ch.on = m => g.got.push(m); ch.gone = () => { g.gone = true; }; } }); all.push(o); return o; }
const tick = (sec, l) => { for (let i = 0; i < sec * 2; i++) { clock += 500; for (const o of l) o.p.tick(); flush(); } };
const names = o => (o.p.state?.men ?? []).map(m => m.name).join();
function party(n) { const l = Array.from({ length: n }, (_, i) => player('H' + i + '_' + all.length)); let code = ''; l[0].p.create(c => code = c); flush(); for (const o of l.slice(1)) { o.p.join(code); flush(); } tick(1, l); return [l, code]; }

{ // dva hráči: domluva, odmítnutí, bitva, chat
  const [[a, b], code] = party(2); if (a.p.state.state !== 'on' || b.p.state.state !== 'on' || !a.p.state.other || b.p.state.code !== code) bad('spojení', a.p.state?.state, b.p.state?.state, b.p.note);
  b.p.take(); flush(); if (b.p.state.pen?.by !== b.p.state.id || a.p.state.pen?.by !== b.p.state.id || a.p.canTake()) bad('výběr'); a.p.take(); if (a.p.state.pen?.by === a.p.state.id) bad('vzal druhý');
  b.p.set({ size: 5, even: false, time: 60 }); flush(); if (a.p.state.pen.cond.size !== 5 || a.p.state.pen.cond.even) bad('náhled'); b.p.propose(); flush(); if (!a.p.state.offer || a.p.state.offer.mine || a.p.state.offer.cond.time !== 60) bad('návrh', a.p.state.offer); if (a.games.length) bad('bez souhlasu');
  a.p.answer(false); flush(); if (b.p.state.offer || a.p.state.offer || !b.what.includes('odmitl') || b.games.length) bad('odmítnutí'); if (!a.p.canTake() || !b.p.canTake()) bad('po odmítnutí');
  a.p.take(); a.p.set({ size: 10, rated: false }); a.p.propose(); flush(); b.p.answer(true); flush(); const A = a.games[0], B = b.games[0]; if (!A || !B || A.seed !== B.seed || JSON.stringify(A.c) !== JSON.stringify(B.c) || A.c.size !== 10 || A.c.rated || !A.ch.host || B.ch.host) bad('začátek', A?.c, B?.c);
  A.ch.send({ k: 's', t: 1, u: [], e: [], s: 5 }); flush(); if (B.got[0]?.k !== 's') bad('zprávy bitvy'); tick(1, [a, b]); if (!a.p.state.other.busy || a.p.canTake()) bad('v bitvě');
  // výpadek uprostřed bitvy: party ho nechá na bitvě a kanál se naváže znovu
  drop(b.name); flush(); tick(9, [a, b]); if (A.gone || B.gone || !a.p.state?.game || !b.p.state?.game) bad('výpadek ukončil bitvu'); B.ch.mend(); A.ch.mend(true); flush(); A.ch.send({ k: 's', t: 9 }); B.ch.send({ k: 's', t: 8 }); flush(); if (B.got.at(-1)?.t !== 9 || A.got.at(-1)?.t !== 8) bad('kanál neobnoven', A.got.at(-1), B.got.at(-1));
  A.ch.send({ k: 'bye' }); A.ch.close(); a.inBattle = false; tick(1, [a, b]); if (!a.p.state?.other || B.got.at(-1).k !== 'bye' || a.p.canTake()) bad('návrat'); B.ch.close(); b.inBattle = false; tick(1, [a, b]); if (!a.p.canTake() || !b.p.canTake()) bad('znovu');
  a.p.say('  Ahoj\u202e   <b>Evo</b>\n '); flush(); if (b.p.state.chat.at(-1).x !== 'Ahoj <b>Evo</b>' || b.p.state.unread !== 1) bad('chat', b.p.state.chat.at(-1)); if (a.p.say('moc rychle')) bad('zahlcení'); clock += 500; if (a.p.say('   ')) bad('prázdná');
  a.p.take(); b.p.take(); flush(); if (a.p.state.pen?.by !== a.p.state.id || b.p.state.pen?.by !== a.p.state.id) bad('naráz'); a.p.propose(); flush(); a.p.recall(); flush(); if (b.p.state.offer) bad('vzato zpět');
  a.p.take(); flush(); tick(61, [a, b]); if (!b.p.canTake()) bad('dlouhý výběr'); b.p.take(); flush(); if (a.p.state.pen?.by !== b.p.state.id) bad('převzetí'); b.p.drop(); flush();
  b.p.leave(); flush(); if (b.p.state || a.p.state?.state !== 'wait' || a.p.state.other) bad('odchod', a.p.state?.state); b.p.join(code); flush(); if (a.p.state.state !== 'on') bad('zpět'); a.p.leave(); flush(); tick(8, [b]); if (b.p.state?.state !== 'wait' || !/odešel/.test(b.p.note)) bad('odchod zakladatele', b.p.note, b.p.state?.state); if (!rooms[code]) bad('kód nepřevzal zbylý hráč');
  const c = player('Třetí', '3.6'); c.p.join(code); flush(); if (c.p.state || !/verzi/.test(c.p.note)) bad('jiná verze', c.p.note); b.p.leave(); flush(); if (rooms[code]) bad('kód zůstal'); }
{ // šest hráčů: každý vidí každého, devátý se nevejde, odchod zakladatele party nezruší
  const [l, code] = party(6); for (const o of l) if (o.p.state.men.length !== 5 || new Set(o.p.state.men.map(m => m.o)).size !== 5) bad('síť šesti', names(o)); for (const o of l) if (o.p.state.men.some(m => !m.links.some(k => k.open))) bad('chybí přímé spojení', o.name);
  l[3].p.say('Zdar'); flush(); if (l.filter(o => o.p.state.chat.some(m => m.x === 'Zdar')).length !== 6) bad('chat šesti');
  // souboj dvou, ostatní mezitím zůstávají v menu a dva další můžou hrát taky
  l[3].held = true; tick(1, l); l[1].p.take(); l[1].p.propose(); flush(); if ([0, 2, 4, 5].some(i => l[i].p.state.offer?.by !== l[1].p.state.id) || l[3].p.state.offer) bad('návrh všem, kdo mají dohráno'); l[2].p.answer(false); flush(); if (!l[1].p.state.offer || l[1].p.state.offer.to.length !== 3) bad('jedno odmítnutí bitvu nezruší'); l[4].p.answer(true); l[5].p.answer(true); flush(); if (l[1].games.length !== 1 || l[4].games.length !== 1 || l.filter(o => o.games.length).length !== 2) bad('hrají jen ti dva'); if (l.some(o => o.p.state.offer || (o.p.state.agreed && !o.inBattle))) bad('návrh zůstal viset'); if (!l[5].p.state.chat.some(m => /někdo jiný/.test(m.sys ?? ''))) bad('druhý v pořadí to neví'); l[3].p.take(); if (l[3].p.state.pen || l[3].p.canTake()) bad('nedohraný smí navrhovat'); l[3].held = false;
  tick(1, l); l[0].p.take(); l[0].p.propose(); flush(); l[2].p.answer(true); flush(); if (l[2].games.length !== 1) bad('druhá dvojice'); if (l[5].p.state.men.filter(m => m.busy).length < 2) bad('kdo je v bitvě');
  for (const o of l) { for (const g of o.games) g.ch.close(); o.inBattle = false; } tick(1, l);
  l[0].p.leave(); flush(); tick(8, l.slice(1)); if (l.slice(1).some(o => o.p.state?.men.length !== 4)) bad('po odchodu zakladatele', l.slice(1).map(names)); const n = player('Nový'); n.p.join(code); flush(); tick(1, [...l.slice(1), n]); if (n.p.state?.men.length !== 5 || l[5].p.state.men.length !== 5) bad('nový po odchodu zakladatele', names(n), n.p.note);
  const more = [player('G1'), player('G2'), player('G3')]; for (const m of more) { m.p.join(code); flush(); } if (more[1].p.state?.men.length !== 7 || more[2].p.state) bad('strop osmi', more.map(m => m.p.state?.men.length), more[2].p.note);
  for (const o of [...l.slice(1), n, ...more]) o.p.leave(); flush(); }
{ // dva z party se nedokážou spojit přímo: zprávy předá třetí, i jejich bitva
  const n0 = all.length; walls.add(`H1_${n0 + 1}H2_${n0 + 2}`); const [l] = party(3); if (l[1].p.state.men.length !== 2 || l[2].p.state.men.length !== 2) bad('přes prostředníka se nevidí', names(l[1]), names(l[2])); tick(30, l); if (l[1].p.state?.men.length !== 2) bad('prostředník neudržel party');
  l[1].p.take(); l[1].p.propose(); flush(); l[2].p.answer(true); flush(); const A = l[1].games[0], B = l[2].games[0]; if (!A || !B) bad('bitva přes prostředníka nezačala'); else { for (let i = 0; i < 100; i++) { clock += 80; A.ch.send({ k: 's', t: i }); B.ch.send({ k: 's', t: i }); flush(); } if (A.got.length < 99 || B.got.length < 99) bad('bitva přes prostředníka', A.got.length, B.got.length); } for (const o of l) o.p.leave(); flush(); }
{ // vypadne internet jednomu ze tří: ostatní jedou dál, on se vrátí na stejný kód
  const [l] = party(3); off.add(l[0].name); drop(l[0].name); flush(); tick(15, l); if (l[1].p.state.men.length !== 1 || l[2].p.state.men.length !== 1) bad('vypadlý zůstal', names(l[1])); off.delete(l[0].name); l[0].p.state && tick(10, l); if (l[0].p.state && l[0].p.state.men.length !== 2) bad('návrat po výpadku', names(l[0]), l[0].p.state.state); for (const o of l) o.p.leave(); flush(); }
{ // stejná jména se poznají podle čísla a všem vyjdou stejně
  const a = player('Velitel'), b = player('Velitel'), c = player('Velitel'); let code = ''; a.p.create(x => code = x); flush(); b.p.join(code); flush(); c.p.join(code); flush(); tick(1, [a, b, c]);
  if (names(a) !== 'Velitel 2,Velitel 3' || names(b) !== 'Velitel,Velitel 3' || names(c) !== 'Velitel,Velitel 2' || c.p.state.name !== 'Velitel 3') bad('stejná jména', names(a), names(b), names(c), c.p.state.name); for (const o of [a, b, c]) o.p.leave(); flush(); }
{ // náhodný soupeř
  const a = player('R1'), b = player('R2'); a.p.random({ size: 5, rated: false }); flush(); b.p.random({ size: 5, rated: false }); flush(); const A = a.games[0], B = b.games[0]; if (!A || !B || A.seed !== B.seed || A.c.size !== 5 || A.c.rated || A.ch.host === B.ch.host) bad('náhodný', a.p.note, b.p.note, A?.c); else { drop('R1'); flush(); A.ch.mend(true); B.ch.mend(true); flush(); A.ch.send({ k: 's', t: 5 }); flush(); if (B.got.at(-1)?.t !== 5) bad('náhodný: obnova'); A.ch.close(); flush(); if (a.p.state) bad('náhodný: party zůstala'); } }

// --- turnaj hráčů ---
function cupGame(n, { quit = null, leave = null, lost = null, late = false } = {}) {
  const [l, code] = party(n), S = l.length; const lead = l[1 % S]; lead.p.take('cup'); if (n !== 3 && n !== 5 && (n % 2 || n < 4)) { if (lead.p.canCup() || lead.p.state.pen) bad('lichý nebo malý počet smí začít'); lead.p.take(); lead.p.set({ q: 'cup' }); if (lead.p.state.pen?.cond.q === 'cup') bad('přepnul na turnaj'); for (const o of l) o.p.leave(); flush(); return; }
  lead.p.set({ size: 0, even: false }); lead.p.propose(); flush(); for (const o of l) if (o !== lead) { if (o.p.state.offer?.cond.q !== 'cup') bad('návrh turnaje', n); o.p.answer(true); flush(); }
  if (l.some(o => !o.p.cup.state || !o.what.includes('turnaj-zacal'))) return bad('turnaj nezačal', n, l.map(o => !!o.p.cup.state)); const ids = new Set(l.map(o => JSON.stringify(o.p.cup.state.cup.teams))); if (ids.size !== 1) bad('různé stromy');
  let live = [...l], done = new Map(), watcher = null, k = 0, both = 0;
  for (; k < 900; k++) {
    tick(0.5, live); const busy = live.filter(o => o.inBattle); both = Math.max(both, busy.length);
    if (k === 30 && leave !== null) { const o = l[leave]; o.p.leave(); live = live.filter(x => x !== o); flush(); }
    if (k === 30 && lost !== null) { const o = l[lost]; off.add(o.name); drop(o.name); live = live.filter(x => x !== o); flush(); }
    if (k === 30 && quit !== null) { const o = l[quit], g = o.games.at(-1); if (o.inBattle) { g.ch.send({ k: 'bye' }); g.ch.close(); o.inBattle = false; } o.p.quitCup(); flush(); }
    if (k === 20 && late) { watcher = player('Pozdní'); watcher.p.join(code); live.push(watcher); flush(); }
    for (const o of busy) { const g = o.games.at(-1), foe = live.find(x => x.p.state?.id === g.ch.foe && x.inBattle && x.games.at(-1).seed === g.seed); const at = done.get(g) ?? done.set(g, k).get(g); if (k - at < 6) continue;
      const win = foe ? (g.seed % 2 === 0) === g.ch.host : true; if (!foe && k - at < 24) continue; g.c.cup.done(win, win ? 0.6 : 0, win ? 0 : 0.6, !foe); g.ch.close(); o.inBattle = false; flush(); }
    if (live.every(o => o.p.cup.state?.cup.won !== null && o.p.cup.state)) break;
  }
  const cups = live.map(o => o.p.cup.state?.cup); if (k >= 900) return bad('turnaj nedohrán', n, { quit, leave, lost }, live.map(o => [o.name, o.inBattle, o.p.cup.note(), o.p.state?.state, o.p.cup.state?.cup.rounds.length].join(' ')));
  if (new Set(cups.map(c => JSON.stringify([c.won, c.rounds]))).size !== 1) bad('různé výsledky', n); if (!late && leave === null && lost === null && quit === null && both < (n % 2 ? n - 1 : n)) bad('nehráli naráz', n, both);
  if (watcher && (watcher.p.cup.state.mine !== null || watcher.games.length)) bad('pozorovatel hraje'); const c = cups[0], me = o => c.teams.findIndex(t => t.id === o.p.state?.id); for (const i of [leave, lost, quit]) if (i !== null && c.teams[c.won].n.startsWith(l[i].name)) bad('vyhrál, kdo odešel');
  if (live.some(o => o.games.some(g => g.c.cup === undefined))) bad('jiná bitva'); for (const o of live) o.p.leave(); flush(); off.clear();
}
for (const n of [2, 3, 3, 3, 4, 5, 6, 7, 8]) cupGame(n);
for (const n of [3, 4, 5, 6]) for (const i of [0, 1, 2]) { cupGame(n, { leave: i }); cupGame(n, { lost: i }); cupGame(n, { quit: i }); }
cupGame(6, { late: true }); cupGame(4, { late: true, leave: 0 });
// --- „každý s každým“: kdo vypadne a kdy ---
// plays: každý zápas dohrají oba; what(o, k) může hráče na chvíli odpojit, poslat pryč od stromu a podobně
function league(n, { step = () => {}, len = 6, lag = () => 0, max = 1500, say = () => null } = {}) {
  const [l] = party(n); l[1].p.take('cup'); l[1].p.set({ size: 3 }); l[1].p.propose(); flush(); for (const o of l) if (o !== l[1]) { o.p.answer(true); flush(); } const done = new Map(), ended = new Map(), stops = [], pairs = []; let k = 0;
  for (; k < max; k++) { tick(0.5, l.filter(o => !o.asleep)); step(l, k);
    for (const o of l) { if (!o.inBattle || o.asleep) continue; const g = o.games.at(-1); if (!done.has(g)) { const rest = (k - (ended.get(o) ?? 0)) / 2; if (rest < 9.5) bad('málo času na stromu', o.name, rest); } const at = done.get(g) ?? done.set(g, k).get(g);
      const why = g.c.cup.stop(); if (why) { stops.push([o.name, why, k]); g.ch.close(); o.inBattle = false; ended.set(o, k); flush(); continue; } /* kolo už je rozhodnuté */ const foe = l.find(x => x !== o && x.games.some(y => y.seed === g.seed)), on = foe && !off.has(foe.name) && !foe.asleep; if (on || off.has(o.name)) g.cut = 0; else g.cut = (g.cut ?? 0) + 1;
      const end = (win, x) => { if (!x) pairs.push([o.name, foe?.name].sort().join('+')); const [a, b, c] = say(o, g, win) ?? [win, win ? 0.6 : 0, win ? 0 : 0.6]; g.c.cup.done(a, b, c, x); g.ch.close(); o.inBattle = false; ended.set(o, k); flush(); };
      if (g.cut >= 20) end(true, true); else if (foe && k - at >= len + lag(o)) end((g.seed % 2 === 0) === g.ch.host, false); }
    if (l.every(o => off.has(o.name) || o.asleep || (o.p.cup.state && o.p.cup.state.cup.won !== null))) break; }
  const cups = l.filter(o => !off.has(o.name) && !o.asleep).map(o => o.p.cup.state?.cup), c = cups[0], t = o => c.teams.findIndex(x => x.n === o.name || x.id === o.p.state?.id), out = { l, k, c, cups, stops, t, pairs: new Set(pairs) };
  if (k >= max) bad('liga nedohrána', n, l.map(o => [o.name, o.inBattle, o.p.cup.note()].join(' '))); if (new Set(cups.map(x => JSON.stringify([x.won, x.rounds, x.away]))).size !== 1) bad('liga: různé stromy'); return out;
}
const over = o => { for (const x of o.l) { x.asleep = false; off.delete(x.name); x.p.leave(); } flush(); };
for (const n of [3, 5]) { // všechno v pořádku: hraje opravdu každý s každým a vypadne jediný
  const g = league(n, { lag: o => o.name.charCodeAt(1) % 3 * 4 }), R = g.c.rounds[0]; if (R.m.some(m => m.w === null || m.d) || R.m.length !== n * (n - 1) / 2 || Object.keys(g.c.away).length) bad('nehrál každý s každým', n, R.m); if (g.c.rounds[1].in.length !== n - 1) bad('do dalšího kola', n); if (g.pairs.size < R.m.length) bad('chybí dvojice', n, g.pairs.size); over(g); }
for (const sec of [5, 9, 12, 16, 22]) for (const how of ['off', 'asleep']) { // krátký výpadek na stromu (zhasnutý mobil, jiná aplikace) nikoho nevyřadí
  let from = null, who = null; const g = league(3, { step(l, k) { if (from === null && k > 12) { who = l.find(o => !o.inBattle); if (who && l.filter(o => o.inBattle).length === 2) { from = k; if (how === 'off') { off.add(who.name); drop(who.name); flush(); } else who.asleep = true; } } if (from !== null && k === from + sec * 2) { off.delete(who.name); who.asleep = false; } } });
  if (!who) bad('nebylo koho odpojit'); if (Object.keys(g.c.away).length) bad('krátký výpadek vyřadil', sec, how, g.c.away); if (g.c.rounds[0].m.some(m => m.d)) bad('zápas bez boje po krátkém výpadku', sec, how); over(g); }
{ // kdo nenastoupí do 30 sekund, prohrál a vypadl; ostatní se mezi sebou dohrají
  let gone = null, at = null; const g = league(5, { step(l, k) { if (gone === null && k > 20) { gone = l.find(o => !o.inBattle); if (gone) { gone.tree = false; at = k; } } } }); const t = g.t(gone);
  if (g.c.away[t] !== 2) bad('nenastoupil a nevypadl', g.c.away); const R = g.c.rounds[0]; if (R.m.some(m => m.d) || !R.m.some(m => m.w === null)) bad('kolo nemělo čekat na zbylé zápasy', R.m); if (R.m.some(m => m.d && m.w === t)) bad('vyhrál, kdo nenastoupil'); if (g.c.rounds[1].in.includes(t) || g.c.rounds[1].in.length !== 4) bad('postup po odpadnutí', g.c.rounds[1].in); over(g); }
{ // 10 sekund bez spojení v boji: druhý vyhrál, odpojený je z turnaje pryč
  let who = null; const g = league(5, { len: 60, step(l, k) { if (!who && k === 30) { who = l.find(o => o.inBattle); off.add(who.name); drop(who.name); flush(); } } }), t = g.t(who); if (g.c.away[t] !== 1 && g.c.away[t] !== 2) bad('odpojený v boji nevypadl', g.c.away); if (g.c.rounds[0].m.some(m => m.w === t && m.d) || g.c.rounds[1].in.includes(t)) bad('odpojený postoupil'); over(g); }
{ // výpadek v boji ukončí celé „každý s každým“: kdo zrovna bojuje, přestane, a hned jede další kolo
  let who = null, at = 0, next = null; const g = league(5, { len: 80, step(l, k) { if (!who && k === 40) { const on = l.filter(o => o.inBattle); if (on.length === 4) { who = on[0]; at = k; off.add(who.name); drop(who.name); flush(); } } if (who && next === null) { const c = l.find(o => o !== who).p.cup.state.cup; if (c.rounds.length > 1) next = k; } } });
  if (!who || next === null || (next - at) / 2 > 24) bad('další kolo nezačalo hned', who?.name, at, next); if (g.stops.length !== 2 || g.stops.some(x => x[1] !== who.name)) bad('rozehraný zápas měl skončit', g.stops); if (g.c.rounds[1].in.length !== 4 || g.c.rounds[0].m.filter(m => m.w !== null).length > 3) bad('zbytečně dohrané zápasy', g.c.rounds[0].m); over(g); }
{ // oba hlásí výhru: rozhodne, komu zbylo víc; nikdo kvůli tomu z turnaje nevypadne
  const g = league(3, { say: (o, x, win) => [true, win ? 0.7 : 0.1, win ? 0.1 : 0.7] }); if (Object.keys(g.c.away).length || g.c.rounds[0].m.some(m => Math.max(...m.l) !== 0.7 || (m.l[0] > m.l[1]) !== (m.w === m.a))) bad('spor o výhru', g.c.rounds[0].m); over(g); }
{ // kdo turnaj vzdá, uvolní místo nejhoršího: ze tří zbydou dva do finále
  const g = league(3, { step(l, k) { if (k === 14) l[0].p.quitCup(); } }); if (g.c.away[g.t(g.l[0])] !== 3 || g.c.rounds[1].in.length !== 2) bad('vzdal', g.c.away, g.c.rounds[1]?.in); over(g); }
{ // všichni kromě jednoho odejdou: turnaj vyhrál on
  const [l] = party(3); l[1].p.take('cup'); l[1].p.propose(); flush(); l[0].p.answer(true); l[2].p.answer(true); flush(); l[0].p.leave(); l[1].p.leave(); flush(); tick(3, [l[2]]); const c = l[2].p.cup.state?.cup; if (!c || c.won === null || c.teams[c.won].id !== l[2].p.state.id) bad('zbyl sám a nevyhrál', c?.won, c?.away); l[2].p.leave(); flush(); }
{ // turnaj hrají jen ti, kdo mají dohráno: z šesti dva ne, čtyři ano; z pěti jeden ne
  for (const [n, out] of [[6, [2, 5]], [5, [0]]]) { const [l] = party(n), lead = l[1], play = l.filter((_, i) => !out.includes(i)); for (const i of out) l[i].held = true; tick(1, l);
    if (lead.p.ready !== 4 || !lead.p.canCup() || out.some(i => l[i].p.canCup() || l[i].p.canTake())) bad('počet dohraných', n, lead.p.ready); lead.p.take('cup'); lead.p.propose(); flush();
    if (out.some(i => l[i].p.state.offer) || play.some(o => o !== lead && o.p.state.offer?.n !== 4)) bad('komu přišel turnaj', n); for (const o of play.slice(1)) o.p.answer(true); play[0] !== lead && play[0].p.answer(true); flush();
    if (lead.p.cup.state?.cup.teams.length !== 4 || play.some(o => !o.p.cup.plays()) || out.some(i => l[i].p.cup.plays())) bad('kdo hraje turnaj', n);
    for (const i of out) l[i].held = false; tick(1, l); if (out.length === 2) { l[2].p.take(); l[2].p.propose(); flush(); if (l[2].p.state.offer?.to.length !== 1 || play.some(o => o.p.state.offer)) bad('bitva mimo turnaj', l[2].p.state.offer); l[5].p.answer(true); flush(); if (!l[2].games.length) bad('bitva mimo turnaj nezačala'); } for (const o of l) o.p.leave(); flush(); }
  { const a = player('Hraje'), b = player('Host'); a.held = true; let code = ''; a.p.create(c => code = c); flush(); b.p.join(code); flush(); if (b.p.state?.state !== 'on' || !b.p.state.other?.held || b.p.canTake()) bad('vstup k nedohranému', b.p.state?.state, b.p.note); a.p.leave(); b.p.leave(); flush(); }
  const [l] = party(4); l[0].p.take('cup'); l[0].p.propose(); flush(); l[1].p.answer(true); l[2].p.answer(false); flush(); if (l.some(o => o.p.state.offer || o.p.state.agreed || o.p.cup.state)) bad('odmítnutý turnaj visí'); l[3].held = true; tick(1, l); if (!l[0].p.canCup() || l[0].p.ready !== 3) bad('tři stačí'); l[2].held = true; tick(1, l); if (l[0].p.canCup()) bad('dva nestačí'); l[2].held = false;
  l[0].p.random({}); if (!l[0].p.state?.quick) bad('náhodný'); l[1].held = true; l[1].p.random({}); if (l[1].p.state?.quick) bad('nedohraný hledá soupeře'); for (const o of l) o.p.leave(); flush(); }
if (tidyText('a'.repeat(500)).length !== 200 || cond({ size: 99 }).size !== 3) bad('úprava vstupů');
console.log('Selhání:', fail);
