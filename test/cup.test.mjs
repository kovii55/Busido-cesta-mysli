// Turnaj: strom, každý s každým, převod přes síť, hra botů až do vítěze
import * as C from '../src/cup.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
for (let n = 2; n <= 16; n++) for (let seed = 1; seed <= 30; seed++) {
  const cup = C.newCup({ kind: 'players', size: seed % 4 ? 3 : 0, teams: Array.from({ length: n }, (_, i) => ({ n: 'T' + i, id: 'h' + i })), seed }); let guard = 0; const want = C.plan(n);
  while (cup.won === null && guard++ < 500) {
    const R = cup.rounds.at(-1), r = cup.rounds.length - 1; if (R.in.length !== want[r]) bad('počet v kole', n, r, R.in.length, want);
    if (R.t !== (R.in.length % 2 ? 'rr' : 'ko')) bad('druh kola', n, R.in.length, R.t);
    if (R.t === 'rr' && R.m.length !== R.in.length * (R.in.length - 1) / 2) bad('dvojic', n, R.m.length);
    for (const s of new Set(R.m.map(m => m.step))) { const l = R.m.filter(m => m.step === s).flatMap(m => [m.a, m.b]); if (new Set(l).size !== l.length) bad('hraje dvakrát naráz', n); }
    // všichni, kdo můžou hrát, hrají naráz; pořadí dokončení je libovolné
    const ready = R.in.map(t => C.matchOf(cup, t)).filter(m => m?.ready); if (!ready.length) { bad('nikdo nemůže hrát', n, r); break; }
    const m = ready[(seed * 7 + guard) % ready.length], w = (seed + guard) % 3 ? m.a : m.b; const before = JSON.stringify(cup); if (C.record(cup, r, m.i, 99)) bad('cizí vítěz'); if (JSON.stringify(cup) !== before) bad('změna'); C.record(cup, r, m.i, w, [w === m.a ? 0.5 : 0, w === m.b ? 0.5 : 0]);
    if (R.t === 'rr' && C.roundDone(cup, r)) { const s = C.standings(cup, r), low = Math.min(...s.map(x => x.wins)); if (s.at(-1).wins !== low || C.through(cup, r).length !== R.in.length - 1) bad('vypadl špatný', s); }
    const copy = C.safeCup(JSON.parse(JSON.stringify(cup))); if (JSON.stringify(copy) !== JSON.stringify(cup)) bad('kopie', n, seed);
  }
  if (cup.won === null) bad('bez vítěze', n, seed); else if (C.outOf(cup, cup.won) !== null) bad('vítěz vypadl'); if (Array.from({ length: n }, (_, i) => i).filter(i => C.outOf(cup, i) === null).length !== 1) bad('zbylo víc', n);
}
let mine = 0; for (let seed = 1; seed <= 200; seed++) for (const wins of C.ROUNDS) { const { cup, me } = C.botCup({ size: 0, even: true, wins, name: 'Karel', seed }); if (cup.teams.length !== 2 ** wins || !cup.teams[me].me || new Set(cup.teams.map(t => t.n)).size !== cup.teams.length) bad('týmy', wins); let k = 0; while (cup.won === null && k++ < 99) { const m = C.nextMatch(cup); C.playBots(cup, m.r, m.i); } if (cup.rounds.length !== wins || cup.won === null) bad('počet kol', wins, cup.rounds.length); mine += cup.won === me; }
for (const x of [null, {}, { v: 1, kind: 'bots', seed: 1, teams: [1], rounds: [] }, { v: 1, kind: 'players', seed: 1, teams: [{ n: 'a' }, { n: 'b' }], rounds: [{ m: [{ w: 'x' }, {}] }] }]) if (C.safeCup(x)) bad('nesmysl prošel', x);
// kdo z turnaje vypadl jinak, je horší než nejhorší: nepostoupí, i kdyby měl nejvíc výher, a nikdo další už nevypadne
const fresh = (n, seed) => C.newCup({ kind: 'players', size: 3, teams: Array.from({ length: n }, (_, i) => ({ n: 'T' + i, id: 'h' + i })), seed }), copyOk = cup => JSON.stringify(C.safeCup(JSON.parse(JSON.stringify(cup)))) === JSON.stringify(cup);
for (let seed = 1; seed <= 60; seed++) for (const n of [3, 5]) for (const many of [1, 2]) for (const late of n === 3 ? many === 1 ? [0, 1, 2] : [0] : [0, 1, 2, 3]) {
  const cup = fresh(n, seed), gone = Array.from({ length: many }, (_, i) => (seed + i * 2) % n); let k = 0;
  while (cup.rounds.length === 1 && cup.won === null) { if (k++ === late) { for (const g of gone) C.drop(cup, g, 2); continue; } const m = C.openMatches(cup)[0]; if (!m) break; C.record(cup, m.r, m.i, gone.includes(m.a) ? m.a : gone.includes(m.b) ? m.b : m.a, [1, 0]); }
  if (!C.roundDone(cup, 0)) bad('kolo nedohrané', n, seed); const next = cup.rounds[1]?.in ?? [cup.won]; if (next.length !== n - many || gone.some(g => next.includes(g))) bad('kdo postoupil', n, many, late, next); if (next.length === 1 && cup.won !== next[0]) bad('jediný zbylý nevyhrál');
  if (gone.some(g => C.outOf(cup, g) !== 0)) bad('odešel a postoupil', n, seed); if (!copyOk(cup)) bad('kopie s odchodem', seed); const s = C.standings(cup, 0); if (gone.some(g => s.findIndex(x => x.team === g) < n - many)) bad('pořadí vypadlých'); }
{ const cup = fresh(3, 1); C.record(cup, 0, 0, cup.rounds[0].m[0].a, [0.5, 0], cup.rounds[0].m[0].b); if (!cup.away[cup.rounds[0].m[0].b] || cup.rounds[0].m.filter(m => m.w !== null).length !== 2 || cup.rounds[0].m.filter(m => m.d).length !== 1) bad('výpadek v boji', cup.rounds[0].m); for (const k of [0, 1, 2]) C.drop(cup, k, 2); if (cup.won === null) bad('všichni pryč'); }
// odchod v pozdějším kole nemění, kdo vypadl v tom dřívějším
for (let seed = 1; seed <= 40; seed++) { const cup = fresh(5, seed); while (cup.rounds.length === 1) { const m = C.openMatches(cup)[0]; C.record(cup, m.r, m.i, (seed + m.i) % 3 ? m.a : m.b, [0.3, 0.1]); } const was = JSON.stringify(cup.rounds[1].in), g = cup.rounds[1].in[seed % 4]; C.drop(cup, g, 1); if (JSON.stringify(C.through(cup, 0)) !== was || C.outOf(cup, g) !== 1 || !copyOk(cup) || JSON.stringify(C.merge(cup, C.safeCup(cup)).rounds) !== JSON.stringify(cup.rounds)) bad('odchod změnil minulé kolo', seed); }
// dvě rozdílné verze se srovnají a je jedno, kdo s kým je srovná; výsledky se neztratí
for (let seed = 1; seed <= 150; seed++) for (const n of [3, 4, 5, 6]) { const base = fresh(n, seed), a = C.safeCup(base), b = C.safeCup(base), play = (c, q, odd) => { for (let i = 0; i < q && c.won === null; i++) { const l = C.openMatches(c), m = l[(seed + i * 3 + odd) % l.length]; C.record(c, m.r, m.i, (seed + i + odd) % 2 ? m.a : m.b, [0.4, 0.1]); if (seed % 5 === i) C.drop(c, (seed + odd) % n, 2); } };
  play(a, seed % 7, 0); play(b, (seed * 3) % 8, seed % 2); const ab = C.merge(a, b), ab2 = C.merge(a, ab), b2 = C.merge(ab, b); const key = c => JSON.stringify([c.won, c.rounds, c.away]); if (key(ab) !== key(ab2) || key(ab) !== key(b2)) bad('srovnání se neustálí', n, seed); if (!copyOk(ab)) bad('kopie srovnaného', n, seed);
  if (key(C.merge(b, a)) !== key(ab)) bad('záleží na pořadí', n, seed); a.rounds[0].m.forEach((m, i) => { if (m.w !== null && ab.rounds[0].m[i].w === null) bad('ztracený výsledek', n, seed); }); }
console.log('Selhání:', fail);
