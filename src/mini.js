// Minihry: úlohy (všechny se skládají samy a mají právě jedno řešení), úrovně, mince mon a výhody do bitvy.
import { WEAPONS } from './sim.js';
import { BANK } from './quiz.js';

const KEY = 'busido.minihry';
export const GAMES = {
  pamet: { icon: '🧠', name: 'Paměť', sub: 'Noční hlídka', info: 'Zapamatuj si, kdo kde stál a co hlásili zvědové.', perk: 'zved' },
  logika: { icon: '♟️', name: 'Logika', sub: 'Porada před bitvou', info: 'Kdo z hlídky lže, kdo kde stojí a kde tě netrefí.', perk: 'rozkaz' },
  znalosti: { icon: '📚', name: 'Znalosti', sub: 'U učence', info: 'Japonsko, zbraně a období Sengoku. Co nevíš, se ti vrátí.', perk: 'ucenec' },
  mix: { icon: '🔀', name: 'Zkouška mistra', sub: 'Od každého trochu', info: 'Šest úloh ze všech tří miniher za větší odměnu.' },
};
export const PERKS = {
  zved: { icon: '🔍', name: 'Bystrý zvěd', info: 'Před bitvou prozradí, kde stojí jeden z nepřátel a jakou má zbraň.' },
  rozkaz: { icon: '📣', name: 'Rozkaz navíc', info: 'V jedné bitvě můžeš o jednou víc zavelet celému týmu.' },
  ucenec: { icon: '📜', name: 'Rada učence', info: 'Před bitvou prozradí, jaké zbraně nepřítel nese.' },
};
export const MAX_LEVEL = 10, MAX_PERK = 3, FULL = 3; // FULL = kolik kol denně má plnou odměnu

// --- uložený postup ---
const fresh = () => ({ v: 1, lvl: { pamet: 1, logika: 1, znalosti: 1 }, best: {}, rounds: {}, mon: 0, own: [], perks: { zved: 0, rozkaz: 0, ucenec: 0 }, day: '', done: {}, gave: {}, miss: [], seen: [] });
export function clean(s) { // i ze zálohy jen známé věci ve správném tvaru
  const f = fresh(), int = (v, a, b, d) => Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d;
  if (!s || typeof s !== 'object') return f;
  for (const k in f.lvl) f.lvl[k] = int(s.lvl?.[k], 1, MAX_LEVEL, 1);
  for (const k in GAMES) { f.best[k] = int(s.best?.[k], 0, 100, 0); f.rounds[k] = int(s.rounds?.[k], 0, 1e6, 0); f.done[k] = int(s.done?.[k], 0, 1e6, 0); f.gave[k] = !!s.gave?.[k]; }
  for (const k in PERKS) f.perks[k] = int(s.perks?.[k], 0, MAX_PERK, 0);
  f.mon = int(s.mon, 0, 1e6, 0); f.day = /^\d{4}-\d\d-\d\d$/.test(s.day) ? s.day : '';
  const ids = l => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string' && x.length < 40);
  f.own = [...new Set(ids(s.own))].slice(0, 60); f.miss = ids(s.miss).slice(-40); f.seen = ids(s.seen).slice(-30);
  return f;
}
export function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return fresh(); } }
export function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
export const stars = pct => pct >= 95 ? 3 : pct >= 75 ? 2 : pct >= 50 ? 1 : 0;
export const levelOf = (s, kind) => kind === 'mix' ? Math.round((s.lvl.pamet + s.lvl.logika + s.lvl.znalosti) / 3) : s.lvl[kind];

// Konec kola: úroveň, mince a případně výhoda do bitvy
export function finishRound(s, kind, pct, today, r = Math.random) {
  if (s.day !== today) { s.day = today; for (const k in GAMES) { s.done[k] = 0; s.gave[k] = false; } }
  const n = stars(pct), was = levelOf(s, kind), full = s.done[kind] < FULL;
  const mon = Math.round([0, 4, 8, 12][n] * (1 + 0.15 * (was - 1)) * (kind === 'mix' ? 1.5 : 1) * (full ? 1 : 0.25));
  s.done[kind]++; s.rounds[kind]++; s.mon += mon; s.best[kind] = Math.max(s.best[kind] ?? 0, Math.round(pct));
  let perk = null;
  if (!s.gave[kind] && n >= (kind === 'mix' ? 2 : 3)) {
    const least = Object.keys(PERKS).map(k => [s.perks[k] + r() * 0.5, k]).sort((a, b) => a[0] - b[0])[0][1], k = GAMES[kind].perk ?? least;
    if (s.perks[k] < MAX_PERK) { s.perks[k]++; perk = k; s.gave[kind] = true; }
  }
  if (kind !== 'mix') s.lvl[kind] = Math.max(1, Math.min(MAX_LEVEL, was + (pct >= 80 ? 1 : pct < 40 ? -1 : 0)));
  return { stars: n, mon, perk, full, was, now: levelOf(s, kind) };
}
export function buy(key, price) { const s = load(); if (s.own.includes(key) || s.mon < price) return false; s.mon -= price; s.own.push(key); save(s); return true; }
export function usePerk(k) { const s = load(); if (!s.perks[k]) return false; s.perks[k]--; save(s); return true; }

// --- úlohy ---
const pick = (r, l) => l[Math.floor(r() * l.length)];
const shuffle = (r, l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const PEOPLE = [['Hattori', 'Hattoriho', '#b8292f'], ['Takeda', 'Takedy', '#2f5d8c'], ['Sanada', 'Sanady', '#3f7a3a'], ['Mori', 'Moriho', '#c98a1e'], ['Ikeda', 'Ikedy', '#6a3f86'], ['Uesugi', 'Uesugiho', '#2b7f7a'], ['Honda', 'Hondy', '#8a4a22'], ['Nagai', 'Nagaiho', '#4a4a4a']].map(([name, gen, color]) => ({ name, gen, color }));
export const ARMS = ['katana', 'jari', 'jumi', 'teppo', 'kanabo', 'tate', 'kusarigama', 'naginata'];

function placed(r, level) { // hlídka na čtvercovém dvoře
  const size = level < 4 ? 4 : 5, n = Math.min(8, 3 + Math.floor(level / 2)), cells = shuffle(r, Array.from({ length: size * size }, (_, i) => i));
  const men = shuffle(r, PEOPLE).slice(0, n), arms = shuffle(r, ARMS);
  return { size, men: men.map((p, i) => ({ ...p, cell: cells[i], arm: arms[i] })), free: cells.slice(n), look: Math.round((2.5 + n * 1.1 - Math.min(level, 8) * 0.12) * 10) / 10 };
}
const memory = {
  mista(r, level) { // kde kdo stál
    const f = placed(r, level), ask = shuffle(r, f.men).slice(0, level < 3 ? 2 : 3).map(m => ({ cell: m.cell, by: r() < 0.5 ? 'jméno' : 'zbraň', m }));
    return { type: 'mista', ...f, ask };
  },
  zmena(r, level) { // co se změnilo
    const f = placed(r, level), i = Math.floor(r() * f.men.length), m = f.men[i], kind = pick(r, ['přešel', 'zmizel', 'zbraň']), after = f.men.map(q => ({ ...q }));
    let cells = [m.cell], why;
    if (kind === 'přešel') { after[i].cell = f.free[0]; cells = [m.cell, f.free[0]]; why = `${m.name} přešel na jiné místo.`; }
    else if (kind === 'zmizel') { after.splice(i, 1); why = `${m.name} zmizel.`; }
    else { after[i].arm = pick(r, ARMS.filter(a => !f.men.some(q => q.arm === a)).concat(f.men.length > 7 ? ARMS.filter(a => a !== m.arm) : [])); why = `${m.name} má jinou zbraň: místo ${WEAPONS[m.arm].name} drží ${WEAPONS[after[i].arm].name}.`; }
    return { type: 'zmena', ...f, after, cells, why };
  },
  hlaseni(r, level) { // hlášení zvědů, potom dvě otázky
    const n = Math.min(6, 2 + Math.ceil(level / 2)), who = shuffle(r, PEOPLE).slice(0, n), nums = shuffle(r, [5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 18, 20]);
    const what = shuffle(r, [['jezdce', 'jezdců'], ['lučištníky', 'lučištníků'], ['kopiníky', 'kopiníků'], ['vozy', 'vozů'], ['praporce', 'praporců'], ['bubny', 'bubnů'], ['ohně', 'ohňů']]), where = shuffle(r, ['u mostu', 'u brány', 'v bambusu', 'na kopci', 'u brodu', 'za zdí', 'u studny']);
    const facts = who.map((p, i) => ({ who: p.name, num: nums[i], what: what[i], where: where[i], text: `${p.name} napočítal ${where[i]} ${nums[i]} ${what[i][1]}.` }));
    const others = (f, get, spare) => shuffle(r, [...new Set([...facts.filter(q => q !== f).map(get), ...spare])].filter(v => v !== get(f))).slice(0, 3);
    const kinds = shuffle(r, [
      f => ({ q: `Kolik ${f.what[1]} napočítal ${f.who}?`, right: String(f.num), wrong: others(f, q => String(q.num), nums.map(String)) }),
      f => ({ q: `Kde ${f.who} hlídal?`, right: f.where, wrong: others(f, q => q.where, where) }),
      f => ({ q: `Kdo hlásil ${f.what[0]}?`, right: f.who, wrong: others(f, q => q.who, PEOPLE.map(p => p.name)) }),
      f => ({ q: `Co hlídka napočítala ${f.where}?`, right: f.what[0], wrong: others(f, q => q.what[0], what.map(w => w[0])) }),
    ]), about = shuffle(r, facts);
    return { type: 'hlaseni', facts, look: Math.round((2.5 + n * 2 - Math.min(level, 8) * 0.15) * 10) / 10, asks: [0, 1].map(i => { const k = kinds[i](about[i]); return { q: k.q, right: k.right, options: shuffle(r, [k.right, ...k.wrong]) }; }) };
  },
};

const perms = l => l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p]));
const logic = {
  poradi(r, level) { // kdo kde v řadě stojí
    const n = level < 3 ? 3 : level < 7 ? 4 : 5, men = shuffle(r, PEOPLE).slice(0, n), all = perms(men.map((_, i) => i)), clues = [];
    for (let a = 0; a < n; a++) {
      clues.push([`${men[a].name} stojí na kraji.`, o => o.indexOf(a) % (n - 1) === 0], [`${men[a].name} nestojí na kraji.`, o => o.indexOf(a) % (n - 1) !== 0]);
      for (let b = 0; b < n; b++) if (a !== b) clues.push([`${men[a].name} stojí hned vlevo od ${men[b].gen}.`, o => o.indexOf(b) - o.indexOf(a) === 1], [`${men[a].name} stojí někde vpravo od ${men[b].gen}.`, o => o.indexOf(a) > o.indexOf(b)], [`${men[a].name} nestojí hned vedle ${men[b].gen}.`, o => Math.abs(o.indexOf(a) - o.indexOf(b)) !== 1]);
    }
    const truth = men.map((_, i) => i), fits = l => all.filter(o => l.every(c => c[1](o)));
    let use = [];
    for (const c of shuffle(r, clues.filter(c => c[1](truth)))) { const now = fits(use).length; if (now === 1) break; if (fits([...use, c]).length < now) use.push(c); }
    for (const c of [...use]) { const rest = use.filter(q => q !== c); if (fits(rest).length === 1) use = rest; } // nic zbytečného
    return { type: 'poradi', men, clues: shuffle(r, use).map(c => c[0]), check: use.map(c => c[1]), start: shuffle(r, truth) };
  },
  lhar(r, level) { // právě jeden (později dva) lže
    const lies = level >= 7 ? 2 : 1, n = level < 3 ? 3 : level < 6 ? 4 : 5, m = Math.min(5, 3 + Math.floor(level / 4));
    for (let tries = 0; tries < 4000; tries++) {
      const who = shuffle(r, PEOPLE).slice(0, n), where = shuffle(r, ['u mostu', 'v keři', 'za zdí', 'na kopci', 'u brány', 'u brodu']).slice(0, m);
      const say = who.map((p, i) => { const a = Math.floor(r() * m), b = (a + 1 + Math.floor(r() * (m - 1))) % m, o = (i + 1 + Math.floor(r() * (n - 1))) % n, k = Math.floor(r() * (level < 2 ? 3 : 5));
        return [[`Nepřítel je ${where[a]}.`, x => x === a], [`Nepřítel není ${where[a]}.`, x => x !== a], [`Nepřítel je ${where[a]}, nebo ${where[b]}.`, x => x === a || x === b], [`${who[o].name} lže.`, (x, L) => L.includes(o)], [`${who[o].name} mluví pravdu.`, (x, L) => !L.includes(o)]][k]; });
      if (new Set(say.map(s => s[0].replace(/je (.+), nebo (.+)\./, (_, a, b) => [a, b].sort().join()))).size < n) continue; // žádné dva stejné výroky
      const sets = lies === 1 ? who.map((_, i) => [i]) : who.flatMap((_, i) => who.slice(i + 1).map((_, j) => [i, i + 1 + j]));
      const ok = where.flatMap((_, x) => sets.filter(L => say.every((s, i) => s[1](x, L) !== L.includes(i))).map(L => [x, L]));
      if (ok.length !== 1) continue;
      const [x, L] = ok[0];
      return { type: 'lhar', lies, says: who.map((p, i) => ({ name: p.name, color: p.color, text: say[i][0], lie: L.includes(i) })), where, answer: x, valid: (y, K) => say.every((s, i) => s[1](y, K) !== K.includes(i)), why: `${L.length > 1 ? 'Lžou' : 'Lže'} ${L.map(i => who[i].name).join(' a ')}. Všechno ostatní pak sedí a nepřítel je ${where[x]}.` };
    }
    return logic.poradi(r, level);
  },
  kryt(r, level) { // kde na tebe žádný střelec nevidí
    const n = level < 4 ? 6 : 7, guns = level < 3 ? 1 : level < 7 ? 2 : 3, rocks = 3 + Math.min(5, Math.ceil(level / 2)) + guns;
    for (let tries = 0; tries < 5000; tries++) {
      const cells = shuffle(r, Array.from({ length: n * n }, (_, i) => ({ x: i % n, y: Math.floor(i / n) }))), G = cells.filter(c => c.y < 2).slice(0, guns), R = cells.filter(c => c.y >= 1 && c.y < n - 1 && !G.includes(c)).slice(0, rocks);
      const near = (a, b, c) => { const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy))); return Math.hypot(a.x + dx * k - c.x, a.y + dy * k - c.y); };
      const view = (g, c) => { const d = Math.min(9, ...R.map(q => near(g, c, q))); return d < 0.3 ? 0 : d > 0.58 ? 1 : 2; }; // 2 = nejasné, takové místo se nenabídne
      const spots = cells.filter(c => c.y >= 2 && !G.includes(c) && !R.includes(c)).map(c => ({ ...c, seen: G.map(g => view(g, c)) })).filter(c => !c.seen.includes(2));
      const safe = spots.filter(c => !c.seen.includes(1)), open = spots.filter(c => c.seen.includes(1)).sort((a, b) => a.seen.filter(Boolean).length - b.seen.filter(Boolean).length);
      if (!safe.length || open.length < 3) continue;
      const options = shuffle(r, [safe[0], ...open.slice(0, 3)]);
      return { type: 'kryt', n, guns: G, rocks: R, options, answer: options.indexOf(safe[0]) };
    }
    return logic.poradi(r, level);
  },
};

function knowledge(r, level, s, used) {
  if (r() < 0.2) { // ze zbraní ve hře
    const melee = r() < 0.6, l = shuffle(r, Object.values(WEAPONS).filter(w => !!w.ranged !== melee)), k = pick(r, melee ? [['range', 'má nejdelší dosah', 'm'], ['dmg', 'zraní jednou ranou nejvíc', 'bodů'], ['cd', 'udeří nejrychleji po sobě', 's', -1]] : [['range', 'dostřelí nejdál', 'm'], ['cd', 'se nejrychleji nabíjí', 's', -1]]);
    const four = l.slice(0, 4).sort((a, b) => (b[k[0]] - a[k[0]]) * (k[3] ?? 1)), id = 'zbran:' + k[0] + four.map(w => w.name).join();
    if (four[0][k[0]] !== four[1][k[0]] && !used.includes(id)) return { type: 'kviz', id, q: `Která z těchto zbraní ve hře ${k[1]}?`, right: four[0].name, options: shuffle(r, four.map(w => w.name)), why: four.map(w => `${w.name} ${String(w[k[0]]).replace('.', ',')} ${k[2]}`).join(', ') + '.' };
  }
  const left = BANK.filter(q => !used.includes(q[0])), again = left.filter(q => s.miss.includes(q[0])), news = left.filter(q => !s.seen.includes(q[0]));
  const [id, q, right, wrong, why] = pick(r, again.length && r() < 0.45 ? again : news.length ? news : left);
  return { type: 'kviz', id, q, right, options: shuffle(r, [right, ...wrong]), why };
}

// Kolo: pět úloh, ve zkoušce mistra šest
export function makeRound(kind, s, r = Math.random) {
  const level = levelOf(s, kind), used = [], one = (k, i) => {
    if (k === 'znalosti') { const t = knowledge(r, level, s, used); used.push(t.id); return { ...t, game: k }; }
    const set = k === 'pamet' ? memory : logic, types = Object.keys(set); return { ...set[types[(i + shift) % types.length]](r, level), game: k };
  }, shift = Math.floor(r() * 3);
  return kind === 'mix' ? ['pamet', 'logika', 'znalosti', 'pamet', 'logika', 'znalosti'].map((k, i) => one(k, i)) : [0, 1, 2, 3, 4].map(i => one(kind, i));
}
export function learned(s, t, ok) { // co hráč nevěděl, se vrátí, dokud neodpoví správně
  if (t.type !== 'kviz' || t.id.startsWith('zbran:')) return;
  s.miss = s.miss.filter(x => x !== t.id); if (!ok) s.miss.push(t.id);
  s.seen = [...s.seen.filter(x => x !== t.id), t.id].slice(-30);
}
