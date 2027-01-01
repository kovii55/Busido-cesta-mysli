// Turnaj: strom, postupy a vyřazování. Bez obrazu a bez sítě, ze stejných výsledků vyjde všem stejný strom.
import { rng } from './terrain.js';

export const CLANS = ['Akagi', 'Kuroda', 'Šimazaki', 'Morikawa', 'Kanzaki', 'Išigami', 'Hajabusa', 'Tacumi', 'Fudžita', 'Ogata', 'Sakai', 'Tanigawa', 'Ueda', 'Wadai', 'Jamada', 'Arima', 'Iwasaki', 'Kadžiwara', 'Macuda', 'Niwa', 'Okabe', 'Sató', 'Ucumi', 'Jošida', 'Hidaka', 'Kumagai', 'Cukino', 'Nagata', 'Ošima', 'Rokkaku', 'Tokita', 'Inaba'];
export const SIZES = [3, 5, 10], ROUNDS = [2, 3, 4, 5], MAXTEAMS = 32;
const luck = (cup, ...n) => rng(n.reduce((a, b) => (a * 31 + b + 7) % 2147483647, cup.seed % 2147483647 + 1));

// teams: [{ n: jméno, id?: hráč, bot?: true }]; size 0 = v každém zápase náhodná velikost
export function newCup({ id = '', kind, size = 0, even = true, teams, seed }) {
  const cup = { v: 1, id, kind, size: SIZES.includes(size) ? size : 0, even: even !== false, seed, teams: teams.map(t => ({ ...t })), rounds: [], away: {}, won: null, rev: 0 };
  openRound(cup, teams.map((_, i) => i));
  return cup;
}
export function botCup({ size, even, wins, name = '', seed = Math.floor(Math.random() * 1e9) }) {
  const r = rng(seed + 5), n = 2 ** (ROUNDS.includes(wins) ? wins : 3), clans = CLANS.map(c => [r(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, n - 1);
  const teams = clans.map(c => ({ n: c, bot: true, p: Math.round((0.35 + r() * 0.65) * 100) / 100 })), me = Math.floor(r() * n);
  teams.splice(me, 0, { n: name || 'Ty', me: true });
  return { cup: newCup({ kind: 'bots', size, even, teams, seed }), me };
}

// Sudý počet: vyřazovací dvojice. Lichý: každý s každým. Z něj vypadne nejhorší; když z turnaje mezitím vypadl někdo jinak
// (away: 1 = v boji dlouho bez spojení, 2 = nenastoupil k zápasu, 3 = odešel), je horší než všichni ostatní a vypadne místo nejhoršího.
// Tím je o kole rozhodnuto: skončí hned (x = kdo vypadl) a nedohrané zápasy se už nehrají.
function openRound(cup, list) {
  if (list.length < 2) { cup.won = list[0] ?? null; return; }
  const r = cup.rounds.length, q = luck(cup, r, 77), m = [], one = (a, b, step = 0) => m.push({ a, b, w: null, l: [0, 0], s: cup.size || SIZES[Math.floor(q() * 3)], step });
  if (list.length % 2 === 0) for (let i = 0; i < list.length; i += 2) one(list[i], list[i + 1]);
  else for (let step = 0, l = [...list, null], n = l.length; step < n - 1; step++) { for (let i = 0; i < n / 2; i++) if (l[i] !== null && l[n - 1 - i] !== null) one(l[i], l[n - 1 - i], step); l = [l[0], l[n - 1], ...l.slice(1, n - 1)]; }
  cup.rounds.push({ t: list.length % 2 ? 'rr' : 'ko', in: list, m });
}
export const seedOf = (cup, r, i) => Math.floor(luck(cup, r, i, 13)() * 1e9);
export const openMatches = cup => cup.won !== null ? [] : cup.rounds.at(-1).m.map((m, i) => ({ ...m, r: cup.rounds.length - 1, i })).filter(m => m.w === null);
export const nextMatch = cup => openMatches(cup)[0] ?? null;
// Co má tým hrát teď: v „každý s každým“ až tehdy, když oba dohráli svoje předchozí zápasy
export function matchOf(cup, team) {
  const list = openMatches(cup), mine = list.find(m => m.a === team || m.b === team); if (!mine) return null;
  const foe = mine.a === team ? mine.b : mine.a; return { ...mine, foe, ready: list.find(m => m.a === foe || m.b === foe)?.i === mine.i };
}
// Pořadí v „každý s každým“: výhry, pak rozdíl životů, které komu v zápasech zbyly, nakonec los. Kdo z turnaje vypadl jinak, je poslední.
export function standings(cup, r) {
  const q = luck(cup, r, 991), t = Object.fromEntries(cup.rounds[r].in.map(k => [k, { team: k, wins: 0, played: 0, diff: 0, lot: q() }]));
  for (const m of cup.rounds[r].m) if (m.w !== null) { t[m.w].wins++; t[m.a].played++; t[m.b].played++; t[m.a].diff += m.l[0] - m.l[1]; t[m.b].diff += m.l[1] - m.l[0]; }
  const away = cup.rounds[r].x ?? Object.keys(cup.away).map(Number), here = s => away.includes(s.team) ? 0 : 1;
  return Object.values(t).sort((a, b) => here(b) - here(a) || b.wins - a.wins || b.diff - a.diff || b.lot - a.lot);
}
export const roundDone = (cup, r = cup.rounds.length - 1) => cup.rounds[r].m.every(m => m.w !== null) || !!cup.rounds[r].x?.length;
// Kdo z „každý s každým“ nepostoupil
export function fell(cup, r) {
  const R = cup.rounds[r]; if (R.t !== 'rr' || !roundDone(cup, r)) return []; const x = R.x ?? [], last = standings(cup, r);
  return x.length >= R.in.length ? last.slice(1).map(s => s.team) : x.length ? x : [last.at(-1).team];
}
// kdo z kola postoupil, v pořadí ve stromu
export const through = (cup, r) => !roundDone(cup, r) ? null : cup.rounds[r].t === 'ko' ? cup.rounds[r].m.map(m => m.w) : cup.rounds[r].in.filter(k => !fell(cup, r).includes(k));
function put(cup, r, i, w, l, more) {
  const m = cup.rounds[r]?.m[i]; if (!m || m.w !== null || r !== cup.rounds.length - 1 || (w !== m.a && w !== m.b)) return false;
  m.w = w; m.l = [0, 1].map(k => Math.round(Math.max(0, Math.min(1, Number(l?.[k]) || 0)) * 100) / 100); if (more) m.d = true; cup.rev++; return true;
}
function close(cup, x = null) { // dohrané kolo otevře další
  const r = cup.rounds.length - 1, R = cup.rounds[r], out = R.in.filter(k => x ? x.includes(k) : cup.away[k]); if (!roundDone(cup, r) && !(R.t === 'rr' && out.length)) return false;
  if (R.t === 'rr') R.x = out; // x = kdo vypadl jinak ještě v tomhle kole; pozdější odchody už pořadí nemění
  openRound(cup, through(cup, r)); return true;
}
// Kdo z turnaje vypadl, ten ve dvojici prohrál (d = bez boje); „každý s každým“ tím končí celé
function settle(cup) {
  for (let go = true; go && cup.won === null;) {
    go = false; const r = cup.rounds.length - 1; if (cup.rounds[r].t === 'rr') { go = cup.rounds[r].in.some(k => cup.away[k]) && close(cup); continue; }
    cup.rounds[r].m.forEach((m, i) => { if (m.w !== null || (!cup.away[m.a] && !cup.away[m.b])) return; const w = !cup.away[m.a] ? m.a : !cup.away[m.b] ? m.b : seedOf(cup, r, i) % 2 ? m.a : m.b; put(cup, r, i, w, [0, 0], true); });
    go = close(cup);
  }
}
// w = číslo vítězného týmu, l = [kolik životů zbylo a, b] (0 až 1), out = tým, který při zápase vypadl ze spojení, a tím i z turnaje
export function record(cup, r, i, w, l = [0, 0], out = null) { if (!put(cup, r, i, w, l)) return false; if (out !== null && cup.teams[out]) { cup.away[out] ??= 1; cup.rev++; } close(cup); settle(cup); return true; }
// Tým (nebo víc týmů najednou) vypadl jinak než prohrou
export function drop(cup, team, why = 3) {
  const list = [team].flat().filter(k => cup.teams[k] && !cup.away[k] && outOf(cup, k) === null); if (cup.won !== null || !list.length) return false;
  for (const k of list) { cup.away[k] = [1, 2, 3].includes(why) ? why : 3; cup.rev++; } settle(cup); return true;
}
// Dvě verze téhož turnaje (někdo byl chvíli bez spojení): výsledky se sečtou. Při rozporu platí ta, která je dál a kde se odehrálo víc zápasů,
// takže to všem vyjde stejně, ať je srovnává kdokoli.
const weight = c => { const m = c.rounds.flatMap(R => R.m).filter(q => q.w !== null); return [c.won !== null ? 1 : 0, c.rounds.length, m.filter(q => !q.d).length, m.length, JSON.stringify(c.rounds)]; };
const before = (a, b) => { const x = weight(a), y = weight(b), i = x.findIndex((v, k) => v !== y[k]); return i < 0 || x[i] > y[i]; };
export function merge(p, q) {
  const [a, b] = before(p, q) ? [p, q] : [q, p];
  const out = newCup({ ...a, teams: a.teams }); out.away = { ...a.away };
  if (a.won === null || JSON.stringify(a.rounds) === JSON.stringify(b.rounds)) for (const k in b.away) out.away[k] = Math.min(out.away[k] ?? 9, b.away[k]); const same = (q, R) => q && JSON.stringify(q.in) === JSON.stringify(R.in);
  while (out.won === null) {
    const r = out.rounds.length - 1, R = out.rounds[r], [A, B] = [a, b].map(c => same(c.rounds[r], R) ? c.rounds[r] : null), done = [A, B].find(q => q && (q.m.every(m => m.w !== null) || q.x?.length));
    R.m.forEach((m, i) => { const q = [A, B].map(z => z?.m[i]).find(z => z && z.w !== null); if (q) put(out, r, i, q.w, q.l, q.d); });
    if (!close(out, done ? done.x ?? [] : null)) break;
  }
  settle(out); out.rev = Math.max(out.rev + Object.keys(out.away).length, a.rev, b.rev); return out;
}
export function playBots(cup, r, i) { // zápas dvou botů rozhodne síla týmu a náhoda
  const m = cup.rounds[r].m[i], q = luck(cup, r, i, 401), p = k => cup.teams[k].p ?? 0.6, win = q() < p(m.a) ** 1.6 / (p(m.a) ** 1.6 + p(m.b) ** 1.6), left = 0.15 + q() * 0.7;
  return record(cup, r, i, win ? m.a : m.b, win ? [left, 0] : [0, left]);
}
// Vypadl už tým? out = kolo, ve kterém skončil
export function outOf(cup, team) {
  if (cup.away[team] && cup.won !== team) return cup.rounds.findLastIndex(R => R.in.includes(team));
  for (let r = 0; r < cup.rounds.length; r++) if (roundDone(cup, r) && cup.rounds[r].in.includes(team) && !through(cup, r).includes(team)) return r;
  const now = cup.rounds.at(-1); return now.t === 'ko' && now.m.some(m => m.w !== null && m.w !== team && (m.a === team || m.b === team)) ? cup.rounds.length - 1 : null;
}
// Kolik týmů bude v kterém kole (pro prázdná políčka stromu)
export function plan(n) { const out = [n]; while (n > 1) out.push(n = n % 2 ? n - 1 : n / 2); return out; }
export function roundName(cup, r) {
  const n = cup.rounds[r]?.in.length ?? plan(cup.teams.length)[r];
  return n % 2 ? `${r + 1}. kolo, každý s každým` : { 2: 'finále', 4: 'semifinále', 8: 'čtvrtfinále' }[n] ?? `${r + 1}. kolo`;
}
// Turnaj z cizího zařízení nebo z paměti prohlížeče: přijme se jen to, co dává smysl
export function safeCup(c) {
  try {
    if (c?.v !== 1 || !['bots', 'players'].includes(c.kind) || !Number.isSafeInteger(c.seed) || c.seed < 0 || !Array.isArray(c.teams) || c.teams.length < 2 || c.teams.length > MAXTEAMS || !Array.isArray(c.rounds) || c.rounds.length > 40) return null;
    const teams = c.teams.map(t => ({ n: String(t?.n ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 18) || '?', ...(typeof t?.id === 'string' ? { id: t.id.slice(0, 24) } : {}), ...(t?.bot ? { bot: true, p: Math.max(0.1, Math.min(1, Number(t.p) || 0.6)) } : {}), ...(t?.me ? { me: true } : {}) }));
    const out = newCup({ id: String(c.id ?? '').slice(0, 24), kind: c.kind, size: c.size, even: c.even, teams, seed: c.seed });
    // strom se poskládá znovu z výsledků, takže nemůže být nesmyslný
    for (const k in c.away ?? {}) if (teams[k] && [1, 2, 3].includes(c.away[k])) out.away[k] = c.away[k];
    for (let r = 0; r < c.rounds.length && out.won === null; r++) { const m = c.rounds[r]?.m; if (!Array.isArray(m) || m.length !== out.rounds[r]?.m.length) return null; m.forEach((q, i) => { if (q?.w !== null && q?.w !== undefined) put(out, r, i, q.w, q.l, q.d === true); }); if (!close(out, Array.isArray(c.rounds[r].x) ? c.rounds[r].x : [])) break; }
    out.rev = Math.max(out.rev, Number.isSafeInteger(c.rev) ? Math.min(c.rev, 1e6) : 0); return out;
  } catch { return null; }
}
