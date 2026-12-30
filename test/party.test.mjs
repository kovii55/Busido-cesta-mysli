// Party: domluva na bitvě, chat, odchod, výpadek. Spojení nahrazuje dvojice front v paměti.
import { createParty, tidyText, cond } from '../src/party.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
let clock = 1e6; const rooms = {}, waiting = {}, later = []; const flush = () => { let n = 0; while (later.length && n++ < 5000) later.shift()(); };
globalThis.setTimeout = (fn, ms) => { later.push(fn); return 0; }; // vše hned, jen v pořadí
function wire(guest, joined) {
  const mk = host => { const l = { host, open: true, on() {}, gone() {}, send(m) { const o = l.peer; if (l.open) later.push(() => o.open && o.on(structuredClone(m))); }, close() { if (!l.open) return; l.open = false; const o = l.peer; later.push(() => { if (o.open) { o.open = false; o.gone(); } }); }, cut() { l.open = false; const o = l.peer; o.open = false; l.gone(); o.gone(); } }; return l; };
  const a = mk(true), b = mk(false); a.peer = b; b.peer = a; guest(a); joined(b); return [a, b];
}
let codes = 0, link = null;
const net = { newCode: () => { const n = codes++, L = 'ABCDEFGHJK'; return 'AB' + [1000, 100, 10, 1].map(k => L[Math.floor(n / k) % 10]).join(''); }, openRoom({ code, say, guest, fail, again }) { if (rooms[code]) { later.push(() => fail(null)); return { stop() {} }; } const r = rooms[code] = { busy: null, guest, again }; later.push(say); return { stop() { delete rooms[code]; } }; },
  meet({ mode, code, size, ready, fail, meta }) { let off = false; later.push(() => { if (off) return; if (mode === 'join') { const r = rooms[code]; if (!r) return fail('nenašel'); const back = r.busy?.some(l => l.open) && r.again?.(meta); if (back || (meta && r.again?.(meta))) { r.busy = link = wire(l => r.guest(l, true), ready); return; } if (r.busy?.some(l => l.open)) { const [a] = wire(l => l, ready); return a.send({ k: 'full' }); } r.busy = link = wire(r.guest, ready); } else if (waiting[size]) { const g = waiting[size]; delete waiting[size]; link = wire(g, ready); } else waiting[size] = ready; }); return { stop() { off = true; } }; } };
function player(name, v = '3.3') { const o = { name, points: 100, games: [], what: [], inBattle: false }; o.p = createParty({ version: v, me: () => ({ name: o.name, points: o.points, tag: 'ABCDEFGH', look: { helmet: 'kasa' } }), busy: () => o.inBattle, begin: (ch, c, seed) => { o.inBattle = true; o.games.push({ ch, c, seed, got: [] }); const g = o.games.at(-1); ch.on = m => g.got.push(m); ch.gone = () => g.gone = true; }, changed: w => o.what.push(w), net, now: () => clock }); return o; }
const pairUp = (v) => { const a = player('Karel'), b = player('Eva', v); let code = ''; a.p.create(c => code = c); flush(); b.p.join(code); flush(); return [a, b, code]; };
const tick = (...l) => { for (const o of l) o.p.tick(); flush(); };
{ const [a, b, code] = pairUp(); if (a.p.state.state !== 'on' || b.p.state.state !== 'on' || a.p.state.other.name !== 'Eva' || b.p.state.other.name !== 'Karel' || b.p.state.code !== code) bad('spojeni', a.p.state, b.p.state);
  const c = player('Třetí'); c.p.join(code); flush(); if (c.p.state || !/plná/.test(c.p.note)) bad('plna', c.p.note);
  // kdo začne, ten vybírá
  b.p.take(); flush(); if (b.p.state.pen !== 'me' || a.p.state.pen !== 'other' || a.p.canTake()) bad('vyber'); a.p.take(); if (a.p.state.pen === 'me') bad('vzal-druhy');
  b.p.set({ size: 5, even: false, time: 60 }); flush(); if (a.p.state.cond.size !== 5 || a.p.state.cond.even) bad('nahled'); b.p.propose(); flush(); if (!a.p.state.offer || a.p.state.offer.mine || a.p.state.offer.cond.time !== 60) bad('navrh'); if (a.games.length) bad('bez-souhlasu');
  a.p.answer(false); flush(); if (b.p.state.offer || a.p.state.offer || !b.what.includes('odmitl') || b.games.length) bad('odmitnuti'); if (!a.p.canTake() || !b.p.canTake()) bad('po-odmitnuti');
  a.p.take(); a.p.set({ size: 10 }); a.p.propose(); flush(); b.p.answer(true); flush(); const A = a.games[0], B = b.games[0]; if (!A || !B || A.seed !== B.seed || JSON.stringify(A.c) !== JSON.stringify(B.c) || A.c.size !== 10 || !A.ch.host || B.ch.host) bad('zacatek', A?.c, B?.c);
  A.ch.send({ k: 's', t: 1, u: [], e: [], s: 5 }); flush(); if (B.got[0]?.k !== 's') bad('zpravy-bitvy'); tick(a, b); if (!a.p.state.other.busy) bad('v-bitve');
  // první se vrátí do menu, party trvá, dokud druhý hraje, nejde nic navrhnout
  A.ch.send({ k: 'bye' }); A.ch.close(); a.inBattle = false; tick(a, b); if (!a.p.state?.other || B.got.at(-1).k !== 'bye' || a.p.canTake()) bad('navrat', a.p.state); B.ch.close(); b.inBattle = false; tick(a, b); if (!a.p.canTake() || !b.p.canTake()) bad('znovu');
  // chat
  a.p.say('  Ahoj\u202e   <b>Evo</b>\n '); flush(); if (b.p.state.chat.at(-1).x !== 'Ahoj <b>Evo</b>' || b.p.state.unread !== 1) bad('chat', b.p.state.chat.at(-1)); if (a.p.say('moc rychle')) bad('zahlceni'); clock += 500; if (a.p.say('   ')) bad('prazdna'); b.p.seen(); if (b.p.state.unread) bad('prectene');
  // oba vyberou naráz: platí zakladatel
  a.p.take(); b.p.take(); flush(); if (a.p.state.pen !== 'me' || b.p.state.pen !== 'other') bad('narazy', a.p.state.pen, b.p.state.pen); a.p.propose(); flush(); a.p.recall(); flush(); if (b.p.state.offer) bad('vzato-zpet');
  // kdo vybírá moc dlouho, o výběr přijde
  a.p.take(); flush(); clock += 31000; tick(a, b); clock += 31000; tick(a, b); if (!b.p.canTake()) bad('dlouhy-vyber'); b.p.take(); flush(); if (b.p.state.pen !== 'me' || a.p.state.pen !== 'other') bad('prevzeti', a.p.state.pen, b.p.state.pen); b.p.drop(); flush();
  // výpadek: host se vrátí na stejný kód, chat zůstane
  link[0].cut(); flush(); if (b.p.state?.state !== 'on' || a.p.state?.state !== 'on' || !b.p.state.chat.some(m => /Ahoj/.test(m.x ?? ''))) bad('vypadek', a.p.state?.state, b.p.state?.state, b.p.note);
  b.p.leave(); flush(); if (b.p.state || a.p.state?.state !== 'wait' || a.p.state.other) bad('odchod', a.p.state); b.p.join(code); flush(); if (a.p.state.state !== 'on') bad('zpet'); a.p.leave(); flush(); if (b.p.state || !/odešel/.test(b.p.note)) bad('odchod-zakladatele', b.p.note, b.p.state); if (rooms[code]) bad('kod-zustal'); }
{ // výpadek uprostřed bitvy: hra běží dál, kanál se naváže znovu a cizí se místo něj nepřipojí
  const [a, b, code] = pairUp(); a.p.take(); a.p.set({ rated: false }); a.p.propose(); flush(); if (b.p.state.offer?.cond.rated !== false) bad('pratelska', b.p.state.offer); b.p.answer(true); flush(); const A = a.games[0], B = b.games[0]; if (A.c.rated || B.c.rated) bad('pratelska-hra', A.c);
  link[0].cut(); flush(); if (A.gone || B.gone || !a.p.state?.game || !b.p.state?.game) bad('vypadek-ukoncil-bitvu'); clock += 9000; tick(a, b); if (A.gone || B.gone) bad('tik-ukoncil');
  const c = player('Cizí'); c.p.join(code); flush(); if (a.p.state.game && A.ch.host && c.games.length) bad('cizi'); c.p.leave(); flush();
  B.ch.mend(); flush(); A.ch.send({ k: 's', t: 9 }); B.ch.send({ k: 's', t: 8 }); flush(); if (B.got.at(-1)?.t !== 9 || A.got.at(-1)?.t !== 8) bad('kanal-neobnoven', A.got.at(-1), B.got.at(-1));
  A.ch.close(); B.ch.close(); a.inBattle = b.inBattle = false; tick(a, b); if (!a.p.canTake() || !b.p.canTake()) bad('po-obnove-party', a.p.state?.state, b.p.state?.state); }
{ const a = player('A'), b = player('B'); a.p.random({ size: 3, rated: true }); flush(); b.p.random({ size: 3, rated: false }); flush(); if (a.games.length || b.games.length) bad('nahodny-jine-hodnoceni'); a.p.leave(); b.p.leave(); for (const k in waiting) delete waiting[k];
  a.p.random({ size: 10 }); flush(); b.p.random({ size: 10 }); flush(); link[0].cut(); flush(); const G = [a.games.at(-1), b.games.at(-1)], g = G.find(x => !x.ch.host), h = G.find(x => x.ch.host); g.ch.mend(); flush(); h.ch.send({ k: 's', t: 5 }); flush(); if (g.got.at(-1)?.t !== 5) bad('nahodny-neobnoven', g.got); }
{ const [a, b] = pairUp('3.2'); if (a.p.state?.other || b.p.state || !/verzi/.test(b.p.note)) bad('verze', a.p.state, b.p.note); }
{ // podvodné zprávy: start bez dohody, cizí nabídka, nesmysly
  const [a, b] = pairUp(); link[0].send({ k: 'start', size: 3, even: true, time: 90, seed: 7 }); link[0].send({ k: 'yes', id: 1 }); link[0].send({ k: 'offer', id: 'x' }); link[0].send({ k: 'msg', x: { a: 1 } }); flush(); if (b.games.length || b.p.state.offer) bad('podvrh', b.games.length); for (let i = 0; i < 9; i++) link[0].send({ k: 'msg', x: 'x'.repeat(9999) }); flush(); if (b.p.state) bad('zahlceni-textem'); }
{ const a = player('A'), b = player('B'); a.p.random({ size: 5, even: true }); flush(); b.p.random({ size: 5, even: false }); flush(); if (a.games.length !== 1 || b.games.length !== 1 || a.games[0].seed !== b.games[0].seed) bad('nahodny', a.games.length, b.games.length); if (a.p.say('ahoj')) bad('chat-s-cizim'); a.games[0].ch.close(); flush(); if (b.games[0].gone) bad('ukonceno-hned'); b.games[0].ch.close(); flush(); /* o tichu v bitvě rozhoduje bitva sama */ if (a.p.state || b.p.state) bad('nahodny-konec'); }
{ const [a, b] = pairUp(); clock += 50000; a.p.tick(); if (a.p.state.other) bad('mlceni'); }
if (tidyText('a\u0000b\u200fc') !== 'a b c' || JSON.stringify(cond({ size: 99, time: 5 })) !== '{"size":3,"even":true,"time":90,"rated":true}') bad('cisteni');
console.log('Selhání:', fail); process.exit(0);
