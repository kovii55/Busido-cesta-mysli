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
// kdo z „každý s každým“ odešel, nepostoupí, i kdyby měl nejvíc výher; a kopie ze sítě to ví taky
for (let seed = 1; seed <= 40; seed++) { const cup = C.newCup({ kind: 'players', size: 3, teams: ['a', 'b', 'c'].map(n => ({ n, id: n })), seed }), m = cup.rounds[0].m, gone = seed % 3; m.map((_, i) => i).forEach(i => C.record(cup, 0, i, m[i].a === gone || m[i].b === gone ? gone : m[i].a, [1, 0], [gone, 'x']));
  if (cup.rounds[0].in.length !== 3 || cup.rounds[1]?.in.length !== 2 || cup.rounds[1].in.includes(gone) || C.outOf(cup, gone) !== 0) bad('odešel a postoupil', seed); if (JSON.stringify(C.safeCup(JSON.parse(JSON.stringify(cup)))) !== JSON.stringify(cup)) bad('kopie s odchodem', seed); }
console.log('Selhání:', fail);
