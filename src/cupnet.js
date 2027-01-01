// Turnaj hráčů v party. Strom má u sebe každý. Výsledky potvrzuje nejstarší přítomný člen party; když odejde, převezme to další,
// takže turnaj doběhne, i když odejde kdokoli. Kdo je chvíli bez spojení, o nic nepřijde, dokud na něj nečeká jeho zápas.
import * as C from './cup.js';

// jak dlouho je hráč před každým zápasem nejméně na stromu; jak dlouho se čeká na hráče, který nejde hrát; kdy se zápas, ve kterém nikdo není, bere jako opuštěný; kdy se vzdá pokus spojit dva přítomné
export const REST = 10000, WAIT = 30000; const LOST = 30000, STUCK = 90000, HERE = 4500, NAP = 4000, QUIET = 7000, GIVEUP = 180000;
export function createCupNet({ now, newCode, id, o, men, man, name, cast, post, free, watching, tell, begin, cutOff = () => false }) {
  let Q = null; // { cup, mine, quit, claims, gone, here, due, wait, live, went, beat }
  const key = m => `${m.r}.${m.i}`, chief = () => men().every(q => q.o > o() || (q.o === o() && q.id > id())), teamOf = pid => Q.cup.teams.findIndex(t => t.id === pid);
  const take = cup => { Q = { cup, mine: null, quit: false, claims: {}, gone: {}, here: {}, due: {}, wait: {}, live: {}, went: {}, set: {}, fight: null, on: null, beat: now() }; const k = teamOf(id()); if (k >= 0) Q.mine = k; };
  const share = () => cast({ k: 'cup', c: Q.cup });
  const set = (K, t) => here(K, t) && !!Q.set[K]?.[t]; // je na stromu dost dlouho, může se začít
  const here = (K, t) => now() - (Q.here[K]?.[t] ?? -9e9) < HERE;
  // Jsem odříznutý od ostatních? Potom o nikom nerozhoduju, čeká se, až se spojení vrátí.
  const alone = () => { const off = cutFrom(); if (!off) Q.lonely = null; else Q.lonely ??= now(); return off && now() - Q.lonely < GIVEUP; };
  const cutFrom = () => { const rest = Q.cup.teams.filter(t => t.id !== id() && !Q.gone[t.id] && !Q.cup.away[teamOf(t.id)]); return rest.length > 0 && !men().some(q => now() - (q.heard ?? now()) < QUIET); };

  // Co z hlášení obou hráčů plyne: { w, l, out } nebo null, když se ještě neví
  function verdict(m) {
    const c = Q.claims[key(m)] ?? {}, a = c[m.a], b = c[m.b], coin = C.seedOf(Q.cup, m.r, m.i) % 2 ? m.a : m.b, out = q => q.x ? q.w === m.a ? m.b : m.a : null;
    if (a && b) {
      if (a.w === b.w) return { w: a.w, l: a.l, out: out(a) ?? out(b) };
      if (a.w === m.b && b.w === m.a) return { w: coin, l: [0, 0], out: null }; // oba prohru přiznali: remíza, rozhodne los
      const l = [0, 1].map(k => ((Number(a.l[k]) || 0) + (Number(b.l[k]) || 0)) / 2); return { w: l[0] > l[1] ? m.a : l[1] > l[0] ? m.b : coin, l, out: null }; // oba hlásí výhru: komu zbylo víc životů
    }
    const q = a ?? b; return q && now() - q.t > 3000 ? { w: q.w, l: q.l, out: out(q) } : null;
  }
  function decide() { // jen ten, kdo potvrzuje výsledky
    if (cutOff() || Q.cup.won !== null) return; const t = now(); let moved = false;
    for (let go = true; go && Q.cup.won === null;) {
      go = C.drop(Q.cup, Q.cup.teams.map((k, i) => Q.gone[k.id] ? i : -1).filter(i => i >= 0), 3);
      for (const m of go ? [] : C.openMatches(Q.cup)) {
        const K = key(m), res = verdict(m);
        if (res) { if (C.record(Q.cup, m.r, m.i, res.w, res.l, res.out)) { go = true; break; } continue; }
        if (!C.matchOf(Q.cup, m.a)?.ready || C.matchOf(Q.cup, m.a).i !== m.i || alone()) continue;
        const A = here(K, m.a), B = here(K, m.b), live = Q.live[K]; if (live && t - live < LOST) continue; // bojuje se
        const since = Math.max(live ? live + LOST - WAIT : 0, Q.wait[K] ?? (Q.due[K] ?? t) + WAIT / 2); // čeká se od chvíle, kdy nastoupil první z nich
        if (t - since < WAIT) continue;
        if (A && B) { if (t - since > STUCK) { C.record(Q.cup, m.r, m.i, C.seedOf(Q.cup, m.r, m.i) % 2 ? m.a : m.b, [0, 0]); go = true; break; } continue; } // oba tu jsou, ale nejde je spojit
        C.drop(Q.cup, [...(A ? [] : [m.a]), ...(B ? [] : [m.b])], 2); go = true; break;
      }
      moved ||= go;
    }
    if (moved) { share(); marks(); tell('turnaj'); }
  }
  // Odkdy je který zápas na řadě; počítá si to každý, aby mohl kdykoli převzít rozhodování
  function marks() { for (const m of C.openMatches(Q.cup)) { const q = C.matchOf(Q.cup, m.a); if (q?.ready && q.i === m.i) Q.due[key(m)] ??= now(); } }
  // Hra spala (zhasnutý mobil) nebo byla odříznutá: za tu dobu nikomu nic neběželo
  function rebase() { const t = now(); for (const k in Q.due) Q.due[k] = t; for (const k in Q.live) Q.live[k] = t; Q.wait = {}; }
  const present = (K, t, go) => { (Q.here[K] ??= {})[t] = now(); (Q.set[K] ??= {})[t] = go; Q.wait[K] ??= now(); };
  function claim(m, w, l, x) { const q = (Q.claims[key(m)] ??= {})[Q.mine] ??= { w, l, t: now(), ...(x ? { x: 1 } : {}) }; Q.fight = null; cast({ k: 'cupr', c: Q.cup.id, m: key(m), w: q.w, l: q.l, ...(q.x ? { x: 1 } : {}) }); if (chief()) decide(); tell('turnaj'); }
  const mineNow = () => !Q || Q.mine === null || Q.quit || Q.cup.won !== null ? null : C.matchOf(Q.cup, Q.mine);
  function adopt(c) { // cizí verze stromu: výsledky se sečtou
    const next = C.merge(Q.cup, c), text = JSON.stringify(next); if (text !== JSON.stringify(Q.cup)) { Q.cup = next; marks(); tell('turnaj'); } return text;
  }

  const api = {
    get state() { return Q; },
    running: () => !!Q && Q.cup.won === null,
    active(pid) { if (!Q || Q.cup.won !== null || Q.gone[pid]) return false; const t = teamOf(pid); return t >= 0 && C.outOf(Q.cup, t) === null; }, // ještě v turnaji hraje
    plays: () => !!Q && Q.cup.won === null && Q.mine !== null && !Q.quit && C.outOf(Q.cup, Q.mine) === null,
    create(c, ids) { // všichni oslovení přijali; ostatní se můžou dívat
      const teams = [{ n: name(), id: id() }, ...men().filter(q => ids.includes(q.id)).map(q => ({ n: q.name, id: q.id }))].map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]), seen = {};
      for (const t of teams) { seen[t.n] = (seen[t.n] ?? 0) + 1; if (seen[t.n] > 1) t.n = `${t.n.slice(0, 15)} ${seen[t.n]}`; } // dva stejní „Velitelé“ se musí poznat
      take(C.newCup({ id: newCode() + newCode(), kind: 'players', size: c.size, even: c.even, teams, seed: Math.floor(Math.random() * 1e9) })); marks(); share(); tell('turnaj-zacal');
    },
    joined(q) { if (Q) post(q.id, { k: 'cup', c: Q.cup }); },
    stop() { if (Q) { Q = null; tell('turnaj-konec'); } },
    left(pid) { if (Q && teamOf(pid) >= 0) { Q.gone[pid] = true; if (chief()) decide(); tell('turnaj'); } }, // sám odešel z party
    quit() { if (!Q || Q.mine === null) return; Q.quit = true; Q.gone[id()] = true; cast({ k: 'cupx', c: Q.cup.id }); if (chief()) decide(); tell('turnaj'); },
    read(q, m) {
      if (m.k === 'cup') {
        const c = C.safeCup(m.c); if (c?.kind !== 'players' || !c.id || c.teams.some(t => !t.id)) return;
        if (Q?.cup.id === c.id) { if (JSON.stringify(c.teams) !== JSON.stringify(Q.cup.teams) || c.seed !== Q.cup.seed) return; if (adopt(c) !== JSON.stringify(c) && now() - (q.told ?? -9e9) > 2000) { q.told = now(); post(q.id, { k: 'cup', c: Q.cup }); } return; }
        if (Q && Q.cup.won === null && c.rev === 0 && !c.teams.some(t => t.id === id())) return;
        if (Q && Q.cup.won === null && !men().every(x => x.o >= q.o)) return; // nový turnaj přes rozehraný smí poslat jen nejstarší
        take(c); marks(); return tell(c.rev === 0 && Q.mine !== null ? 'turnaj-zacal' : 'turnaj');
      }
      if (!Q || m.c !== Q.cup.id) return; const t = teamOf(q.id); if (t < 0) return;
      if (m.k === 'cupx') { Q.gone[q.id] = true; if (chief()) decide(); return tell('turnaj'); }
      const [r, i] = String(m.m).split('.').map(Number), M = Q.cup.rounds[r]?.m[i], K = key({ r, i }); if (!M || (M.a !== t && M.b !== t)) return;
      if (m.k === 'cupg') {
        if (m.b) { Q.live[K] = now(); return; } // „bojujeme“
        present(K, t, !m.z); if (Q.fight?.K === K && now() - Q.fight.t < 15000 && now() - (Q.fight.say ?? 0) > 400) { Q.fight.say = now(); post(q.id, { k: 'cupg', c: Q.cup.id, m: K }); } return; // já už jsem v bitvě, on to ještě neví
      }
      if (m.w !== M.a && m.w !== M.b) return; (Q.claims[K] ??= {})[t] ??= { w: m.w, l: Array.isArray(m.l) ? m.l.slice(0, 2) : [0, 0], t: now(), ...(m.x ? { x: 1 } : {}) }; if (chief()) decide();
    },
    // co je teď pod stromem napsané a jestli je na řadě hráčův zápas
    call() { const m = mineNow(); return m?.ready && !Q.claims[key(m)]?.[Q.mine] ? m : null; },
    // Zápas, který zrovna hraju, už o ničem nerozhoduje: kolo skončilo, protože z něj někdo vypadl
    void(K) { if (!Q || Q.mine === null) return ''; const r = +K.split('.')[0], R = Q.cup.rounds[r]; if (!R || (Q.cup.won === null && r === Q.cup.rounds.length - 1) || Q.claims[K]?.[Q.mine] || R.m[+K.split('.')[1]]?.w !== null) return ''; return (R.x ?? []).filter(k => k !== Q.mine).map(k => Q.cup.teams[k].n).join(', '); },
    // jak dlouho (ms) už je na řadě můj další zápas; null = zatím žádný
    due() { const m = api.call(); return m && !Q.went[key(m)] && Q.due[key(m)] !== undefined ? now() - Q.due[key(m)] : null; },
    note() {
      if (!Q || Q.cup.won !== null) return ''; const m = mineNow(); if (!m) return C.outOf(Q.cup, Q.mine ?? -1) === null && Q.mine !== null ? 'Čeká se na ostatní zápasy…' : 'Sleduješ, jak se hraje dál.';
      const K = key(m); if (Q.claims[K]?.[Q.mine]) return 'Čeká se na potvrzení výsledku…'; if (alone()) return 'Spojení s ostatními vypadlo, zkouším ho obnovit…';
      const foe = Q.cup.teams[m.foe].n, left = Math.ceil((WAIT - now() + (Q.wait[K] ?? now())) / 1000), rest = Math.ceil((REST - now() + (Q.on ?? now())) / 1000); return !m.ready ? `Čeká se, až ${foe} dohraje svůj zápas.` : rest > 0 ? `Oddech na stromu. Zápas proti hráči ${foe} může začít za ${rest} s.` : here(K, m.foe) ? set(K, m.foe) ? `Připravuje se zápas proti hráči ${foe}…` : `${foe} se právě vrátil na strom, zápas začne za chvilku.` : `Čeká se na hráče ${foe}, zbývá mu ${Math.max(0, left)} s.`;
    },
    tick() {
      if (!Q) return; const t = now(); if (t - Q.beat > NAP || alone() || cutOff()) rebase(); Q.beat = t; if (watching() && free()) Q.on ??= t; else Q.on = null;
      if (Q.cup.won === null) { marks(); if (chief()) decide(); } if (!Q) return;
      if (chief() && t - (Q.cast ?? 0) > 3000) { Q.cast = t; share(); }
      const m = mineNow(); if (!m) return; const K = key(m), done = Q.claims[K]?.[Q.mine];
      if (done) { if (t - (Q.again ?? 0) > 2000) { Q.again = t; cast({ k: 'cupr', c: Q.cup.id, m: K, w: done.w, l: done.l, ...(done.x ? { x: 1 } : {}) }); } return; }
      if (!free()) { if (Q.fight?.K === K) { Q.live[K] = t; if (t - (Q.said ?? 0) > 2500) { Q.said = t; cast({ k: 'cupg', c: Q.cup.id, m: K, b: 1 }); } } return; }
      if (Q.fight?.K === K && t - Q.fight.t > 3000) { Q.fight = null; delete Q.went[K]; } // bitva skončila bez výsledku, může začít znovu
      if (!m.ready || Q.on === null) return;
      const foe = Q.cup.teams[m.foe], q = man(foe.id), go = t - Q.on >= REST; present(K, Q.mine, go); cast({ k: 'cupg', c: Q.cup.id, m: K, ...(go ? {} : { z: 1 }) }); // z = jsem tu, ale ještě si odpočívám
      if (go && q && set(K, m.foe)) start(m, q);
    },
  };
  return api;
  function start(m, q) {
    const cup = Q.cup, K = key(m); if (Q.went[K]) return; Q.went[K] = true; Q.fight = { K, t: now() }; Q.live[K] = now(); const cid = cup.id;
    begin(q, { size: m.s, even: cup.even, time: 90, rated: true, cup: { kind: 'players', title: `Turnaj: ${C.roundName(cup, m.r)}`, foe: cup.teams[m.foe].n, due: () => api.due(), stop: () => api.void(K),
      done: (win, mine, his, x) => { if (Q?.cup.id === cid) claim(m, win ? Q.mine : m.foe, m.a === Q.mine ? [mine, his] : [his, mine], x); } } }, C.seedOf(cup, m.r, m.i));
  }
}
