// Turnaj hráčů v party. Strom má u sebe každý. Výsledky potvrzuje nejstarší přítomný člen party; když odejde, převezme to další,
// takže turnaj doběhne, i když odejde kdokoli.
import * as C from './cup.js';

const REST = 4000, WAIT = 90000; // oddech na stromu před dalším kolem; jak dlouho se čeká na soupeře, který je v party, ale nejde hrát
export function createCupNet({ now, newCode, id, o, men, man, name, cast, post, free, watching, tell, begin, cutOff = () => false }) {
  let Q = null; // { cup, mine, quit, claims, gone, go, went, since, saw }
  const key = m => `${m.r}.${m.i}`, chief = () => men().every(q => q.o > o()), 
    // chybí až ten, kdo je pryč déle; kdybych vypadl já, zmizí mi všichni naráz a nesmím je odepsat
    present = t => { const k = Q.cup.teams[t]; if (Q.gone[k.id]) return false; if (k.id === id() || man(k.id)) { delete Q.miss[k.id]; return true; } return now() - (Q.miss[k.id] ??= now()) < 8000; };
  const take = cup => { Q = { cup, mine: null, quit: false, claims: {}, gone: {}, miss: {}, go: {}, went: {}, since: now(), saw: {} }; const k = cup.teams.findIndex(t => t.id === id()); if (k >= 0) Q.mine = k; };
  const share = () => cast({ k: 'cup', c: Q.cup });

  function decide() { // jen ten, kdo potvrzuje výsledky
    if (cutOff()) return; let moved = true;
    while (moved && Q.cup.won === null) {
      moved = false;
      for (const m of C.openMatches(Q.cup)) {
        const c = Q.claims[key(m)] ?? {}, a = c[m.a], b = c[m.b], coin = C.seedOf(Q.cup, m.r, m.i) % 2 ? m.a : m.b; let res = null;
        if (a && b) res = a.w === b.w ? a : (a.w === m.b) !== (b.w === m.a) ? (a.w === m.b ? a : b) : { w: coin, l: [0, 0] }; // kdo prohru sám přizná, tomu se věří
        else if ((a || b) && now() - (a ?? b).t > 3000) res = a ?? b;
        else if (!a && !b) { const pa = present(m.a), pb = present(m.b); if (!pa || !pb) { if (C.matchOf(Q.cup, m.a)?.i !== m.i && C.matchOf(Q.cup, m.b)?.i !== m.i && (pa || pb)) continue; res = { w: pa ? m.a : pb ? m.b : coin, l: pa || pb ? [pa ? 0.5 : 0, pb ? 0.5 : 0] : [0, 0] }; } }
        if (res && C.record(Q.cup, m.r, m.i, res.w, res.l, Q.cup.rounds[m.r].in.filter(t => !present(t)))) { moved = true; break; }
      }
      if (moved) { share(); saw(); tell('turnaj'); }
    }
  }
  const saw = () => { const r = Q.cup.rounds.length - 1; if (Q.saw.r !== r) Q.saw = { r, t: now() }; };
  function claim(m, w, l) { (Q.claims[key(m)] ??= {})[Q.mine] ??= { w, l, t: now() }; cast({ k: 'cupr', c: Q.cup.id, m: key(m), w, l }); if (chief()) decide(); tell('turnaj'); }
  const mineNow = () => !Q || Q.mine === null || Q.quit || Q.cup.won !== null ? null : C.matchOf(Q.cup, Q.mine);

  return {
    get state() { return Q; },
    running: () => !!Q && Q.cup.won === null,
    active(pid) { if (!Q || Q.cup.won !== null || Q.gone[pid]) return false; const t = Q.cup.teams.findIndex(x => x.id === pid); return t >= 0 && C.outOf(Q.cup, t) === null; }, // ještě v turnaji hraje
    plays: () => !!Q && Q.cup.won === null && Q.mine !== null && !Q.quit && C.outOf(Q.cup, Q.mine) === null,
    create(c, ids) { // všichni oslovení přijali; ostatní se můžou dívat
      const teams = [{ n: name(), id: id() }, ...men().filter(q => ids.includes(q.id)).map(q => ({ n: q.name, id: q.id }))].map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]), seen = {};
      for (const t of teams) { seen[t.n] = (seen[t.n] ?? 0) + 1; if (seen[t.n] > 1) t.n = `${t.n.slice(0, 15)} ${seen[t.n]}`; } // dva stejní „Velitelé“ se musí poznat
      take(C.newCup({ id: newCode() + newCode(), kind: 'players', size: c.size, even: c.even, teams, seed: Math.floor(Math.random() * 1e9) })); saw(); share(); tell('turnaj-zacal');
    },
    joined(q) { if (Q) post(q.id, { k: 'cup', c: Q.cup }); },
    stop() { if (Q) { Q = null; tell('turnaj-konec'); } },
    quit() { if (!Q || Q.mine === null) return; Q.quit = true; Q.gone[id()] = true; cast({ k: 'cupx', c: Q.cup.id }); if (chief()) decide(); tell('turnaj'); },
    read(q, m) {
      if (m.k === 'cup') {
        const c = C.safeCup(m.c); if (c?.kind !== 'players' || !c.id || c.teams.some(t => !t.id)) return;
        if (Q?.cup.id === c.id) { if (c.rev <= Q.cup.rev) return; Q.cup = c; saw(); return tell('turnaj'); }
        if (Q && Q.cup.won === null && c.rev === 0 && !c.teams.some(t => t.id === id())) return;
        if (Q && Q.cup.won === null && !men().every(x => x.o >= q.o)) return; // nový turnaj přes rozehraný smí poslat jen nejstarší
        take(c); saw(); return tell(c.rev === 0 && Q.mine !== null ? 'turnaj-zacal' : 'turnaj');
      }
      if (!Q || m.c !== Q.cup.id) return; const t = Q.cup.teams.findIndex(x => x.id === q.id); if (t < 0) return;
      if (m.k === 'cupx') { Q.gone[q.id] = true; if (chief()) decide(); return tell('turnaj'); }
      const [r, i] = String(m.m).split('.').map(Number), M = Q.cup.rounds[r]?.m[i]; if (!M || (M.a !== t && M.b !== t)) return;
      if (m.k === 'cupg') { Q.go[key({ r, i })] = now(); return; }
      if (m.w !== M.a && m.w !== M.b) return; (Q.claims[key({ r, i })] ??= {})[t] ??= { w: m.w, l: Array.isArray(m.l) ? m.l.slice(0, 2) : [0, 0], t: now() }; if (chief()) decide();
    },
    // co je teď pod stromem napsané a jestli je na řadě hráčův zápas
    call() { const m = mineNow(); return m?.ready && !Q.claims[key(m)]?.[Q.mine] ? m : null; },
    note() {
      if (!Q || Q.cup.won !== null) return ''; const m = mineNow(); if (!m) return C.outOf(Q.cup, Q.mine ?? -1) === null && Q.mine !== null ? 'Čeká se na ostatní zápasy…' : 'Sleduješ, jak se hraje dál.';
      if (Q.claims[key(m)]?.[Q.mine]) return 'Čeká se na potvrzení výsledku…'; const foe = Q.cup.teams[m.foe].n; return !m.ready ? `Čeká se, až ${foe} dohraje svůj zápas.` : `Čeká se na hráče ${foe}…`;
    },
    tick() {
      if (!Q) return; const t = now();
      if (chief()) { if (Q.cup.won === null) decide(); if (!Q || t - (Q.cast ?? 0) > 3000) { Q.cast = t; share(); } }
      const m = mineNow(); if (!m) return; const K = key(m), done = Q.claims[K]?.[Q.mine];
      if (done) { if (t - (Q.again ?? 0) > 2000) { Q.again = t; cast({ k: 'cupr', c: Q.cup.id, m: K, w: done.w, l: done.l }); } return; }
      if (!m.ready || !free() || !watching() || t - Q.saw.t < REST) { if (Q.wait?.K !== K) Q.wait = null; return; }
      const foe = Q.cup.teams[m.foe], q = man(foe.id); Q.wait ??= { K, t }; if (!q || Q.gone[foe.id]) return; // nepřítomného odepíše ten, kdo potvrzuje výsledky
      post(q.id, { k: 'cupg', c: Q.cup.id, m: K });
      if (t - (Q.go[K] ?? -9e9) < 4000) { Q.wait = null; return start(m, q); }
      if (t - Q.wait.t > WAIT) claim(m, Q.mine, m.a === Q.mine ? [0.5, 0] : [0, 0.5]); // je v party, ale hrát nejde
    },
  };
  function start(m, q) {
    const cup = Q.cup; if (Q.went[key(m)]) return; Q.went[key(m)] = true; const id = cup.id;
    begin(q, { size: m.s, even: cup.even, time: 90, rated: true, cup: { kind: 'players', title: `Turnaj: ${C.roundName(cup, m.r)}`, foe: cup.teams[m.foe].n,
      done: (win, mine, his) => { if (Q?.cup.id === id) claim(m, win ? Q.mine : m.foe, m.a === Q.mine ? [mine, his] : [his, mine]); } } }, C.seedOf(cup, m.r, m.i));
  }
}
