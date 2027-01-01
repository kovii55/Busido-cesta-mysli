import { clean } from './story.js';
import * as mini from './mini.js';
import { saved } from './saves.js';
// Uložený postup hráče: vzhled Velitele, výsledky bitev, hodnost, odznaky, grafy a záloha. API klíč sem nepatří.
// nápady z hlášení mají od verze 3.3 nový klíč: ve starém byly pomíchané i věty z příběhu
const K = { look: 'busido.velitel', battles: 'busido.bitvy', reset: 'busido.zlepseni.od', mode: 'busido.rezim', pick: 'busido.volba', old: 'busido.pamet', ideas: 'busido.napady2', story: 'busido.pribeh', lessons: 'busido.tutorial' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} if (k !== K.ideas && k !== K.mode && k !== K.pick) saved(); };
export const dayOf = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

// --- výsledky ---
export function battles() {
  const list = read(K.battles, null);
  if (list) return list;
  // převod výsledků paměti ze starší verze
  return read(K.old, []).map(o => ({ d: o.d, size: 3, win: null, memory: o.score, logic: null, top: false }));
}
export function saveBattle(b, again = false) { // again = oprava právě uložené bitvy (AI ji ohodnotila až napodruhé)
  const l = battles(); if (again) l.pop(); const r = rank(l), honor = Math.max(0, r.points + honorFor(b, r.points));
  l.push({ d: dayOf(), ...b, honor, gain: honor - r.points, best: Math.max(r.best, at(honor)) });
  write(K.battles, l.slice(-1000)); return l;
}
// Seznam „Poslední bitvy“: jen nepřerušená řada dnů až po dnešek nebo včerejšek. Vynechaný den ho vyprázdní, hodnost, grafy a odznaky zůstávají.
export function recentBattles(l = battles(), today = dayOf()) {
  const before = d => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() - 1); return dayOf(t); };
  let d = l.at(-1)?.d, i = l.length;
  if (d !== today && d !== before(today)) return [];
  while (i > 0 && (l[i - 1].d === d || (l[i - 1].d === before(d) && (d = before(d))))) i--;
  return l.slice(i);
}
export const CATS = [['memory', 'Paměť'], ['logic', 'Logika']];
const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const values = (l, cat) => l.filter(b => Number.isFinite(b[cat])).map(b => b[cat]);

// Graf zlepšení: průměr všech bitev od posledního vynulování
export function improvement(cat, list = battles(), from = read(K.reset, 0)) {
  const v = values(list.slice(from), cat);
  return { avg: mean(v), n: v.length, line: v.map((_, i) => mean(v.slice(0, i + 1))) };
}
export function resetImprovement() { write(K.reset, battles().length); }

// Graf postupu: průměr dneška × součet průměrů předchozích dnů v nepřerušené řadě (včetně dne návratu)
export function progress(cat, list = battles(), today = dayOf()) {
  const days = {};
  for (const b of list) if (Number.isFinite(b[cat])) (days[b.d] ??= []).push(b[cat]);
  const before = d => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() - 1); return dayOf(t); };
  const chain = [];
  for (let d = before(today); days[d]; d = before(d)) chain.unshift({ d, avg: mean(days[d]) });
  const now = days[today] ? mean(days[today]) : null, sum = chain.reduce((a, x) => a + x.avg, 0);
  return { today: now, days: chain, sum, value: now === null ? null : chain.length ? now / 100 * sum : now };
}
export function todayLine() {
  const l = battles().filter(b => b.d === dayOf());
  if (!l.length) return 'Dnes ještě žádná bitva';
  const part = CATS.map(([k, n]) => { const m = mean(values(l, k)); return m === null ? null : `${n} ${Math.round(m)} %`; }).filter(Boolean);
  return [`Dnes: ${l.length} ${l.length === 1 ? 'bitva' : l.length < 5 ? 'bitvy' : 'bitev'}`, ...part].join(' • ');
}

// Rozehrané hodnocené souboje. Kdo hru zavře, tomu se po novém spuštění souboj započítá jako prohra. beat = kdy hra naposledy žila (víc otevřených karet)
const OPEN = 'busido.souboje';
export function openDuel(id, rec) { const o = read(OPEN, {}); if (rec) o[id] = { ...rec, beat: Date.now() }; else delete o[id]; try { Object.keys(o).length ? localStorage.setItem(OPEN, JSON.stringify(o)) : localStorage.removeItem(OPEN); } catch {} }
export const deadDuels = (age = 15000) => Object.entries(read(OPEN, {})).filter(([, r]) => r && Date.now() - r.beat > age);

// --- hodnosti a odznaky ---
// Body cti: výhra přidá, prohra ubere. S hodností se výhra vyplácí méně a prohra bolí víc; obojí mění Paměť a Logika.
export const RANKS = [[0, 'Ašigaru'], [100, 'Samuraj'], [300, 'Hatamoto'], [650, 'Karó'], [1150, 'Daimjó'], [1800, 'Šógun']];
const GAIN = [24, 20, 17, 14.5, 12, 10], PAIN = [0, 8, 14, 20, 27, 34], BIG = { 3: 1, 5: 1.1, 10: 1.2 };
const at = p => RANKS.findLastIndex(([need]) => p >= need);
export function honorFor(b, p) {
  if (b.draw || b.win === null || b.cup) return 0; // turnaj cti nic nepřidá ani neubere
  const i = at(p), skill = (mean([b.memory, b.logic].filter(Number.isFinite)) ?? 50) / 100;
  return b.win ? Math.max(1, Math.round(GAIN[i] * (0.3 + skill) * (BIG[b.size] ?? 1))) : i ? -Math.max(1, Math.round(PAIN[i] * (1.3 - 0.8 * skill))) : Math.round(6 * skill);
}
// Bitvy z doby před body cti: hodnost i ušlá část cesty k další zůstanou, jak byly
const OLD = [0, 3, 8, 16, 30, 50];
function oldHonor(l) {
  const p = l.reduce((s, b) => s + (mean([b.memory, b.logic].filter(Number.isFinite)) ?? 0) / 100 + (b.win ? 0.25 : 0), 0), i = OLD.findLastIndex(n => p >= n);
  return Math.round(i > 4 ? RANKS[5][0] : RANKS[i][0] + (p - OLD[i]) / (OLD[i + 1] - OLD[i]) * (RANKS[i + 1][0] - RANKS[i][0]));
}
const oldPart = l => { const k = l.findIndex(b => Number.isFinite(b.honor)); return k < 0 ? l : l.slice(0, k); };
export const points = (l = battles()) => l.findLast(b => Number.isFinite(b.honor))?.honor ?? oldHonor(l);
export function rank(l = battles()) {
  const p = points(l), i = at(p), next = RANKS[i + 1];
  // best = nejvyšší dosažená hodnost: co odemkla, to po sestupu zůstane
  const best = Math.max(i, at(oldHonor(oldPart(l))), ...l.map(b => Number.isFinite(b.best) ? b.best : Number.isFinite(b.honor) ? at(b.honor) : 0));
  return { i, best, name: RANKS[i][1], points: p, next: next?.[1], part: next ? (p - RANKS[i][0]) / (next[0] - RANKS[i][0]) : 1, need: next ? next[0] - p : 0 };
}
export function streak(l = battles()) { let best = 0, run = 0, last = null; for (const d of [...new Set(l.map(b => b.d))].sort()) { const prev = new Date(d + 'T12:00:00'); prev.setDate(prev.getDate() - 1); run = last === dayOf(prev) ? run + 1 : 1; best = Math.max(best, run); last = d; } return best; }
export const BADGES = {
  krev: ['⚔️', 'První vítězství', 'Vyhraj bitvu', l => l.some(b => b.win)],
  pamet3: ['🧠', 'Bystrá paměť', '3 bitvy s Pamětí nad 70 %', l => l.filter(b => b.memory > 70).length >= 3],
  sto: ['💯', 'Nic neuniklo', 'Bitva se 100 % Paměti', l => l.some(b => b.memory === 100)],
  logika3: ['♟️', 'Stratég', '3 bitvy s Logikou nad 70 %', l => l.filter(b => b.logic > 70).length >= 3],
  pet: ['🖐', 'Velitel pětice', 'Vyhraj 5 na 5', l => l.some(b => b.win && b.size === 5)],
  deset: ['🏯', 'Vojevůdce', 'Vyhraj 10 na 10', l => l.some(b => b.win && b.size === 10)],
  poctivy: ['🙈', 'Bez pohledu shora', '5 bitev bez pohledu shora', l => l.filter(b => !b.top).length >= 5],
  hlidka: ['🌙', 'Noční hlídka', 'Paměť v minihrách na úrovni 5', () => mini.load().lvl.pamet >= 5],
  rada: ['🧩', 'Hlava rady', 'Logika v minihrách na úrovni 5', () => mini.load().lvl.logika >= 5],
  ucenec: ['📚', 'Učenec', 'Znalosti v minihrách na úrovni 5', () => mini.load().lvl.znalosti >= 5],
  mistr: ['🎓', 'Zkouška mistra', 'Zkouška mistra bez jediné chyby', () => mini.load().best.mix === 100],
  tyden: ['📅', 'Vytrvalec', 'Hraj 7 dní po sobě', l => streak(l) >= 7],
};
export const hasBadge = (id, l = battles()) => BADGES[id][3](id === 'tyden' ? l : l.filter(b => !b.cup)); // z turnajů trofeje nejsou

// --- vzhled Velitele ---
export const PALETTE = { cervena: ['Karmínová', '#8e2226'], cerna: ['Lakovaná černá', '#23201f'], modra: ['Tmavě modrá', '#253a5e'], bronz: ['Bronzová', '#8a5a2b', 'rank:1'], mech: ['Mechová', '#4a5c33', 'rank:1'], fialova: ['Fialová', '#5a3266', 'badge:pamet3'], bila: ['Sněhová', '#d8d0c2', 'badge:sto'], nefrit: ['Nefritová', '#3d7d68', 'mon:40'], pulnoc: ['Půlnoční', '#2a2352', 'mon:70'], zlato: ['Zlatá', '#b68a34', 'mon:180'] };
export const LACES = { zlata: ['Zlatá', '#e0b45a'], bila: ['Bílá', '#efe6d3'], cervena: ['Červená', '#c8323a'], tyrkys: ['Tyrkysová', '#63b8ad', 'badge:krev'], ruzova: ['Sakurová', '#f0a0b6', 'badge:logika3'], stribro: ['Stříbrná', '#c4ccd2', 'mon:30'], jantar: ['Jantarová', '#e2862a', 'mon:50'] };
export const PARTS = {
  helmet: { name: 'Přilba', of: { kasa: ['Kasa (klobouk)'], kabuto: ['Kabuto'], celenka: ['Čelenka'], rohata: ['Kabuto s límcem', '', 'rank:2'] } },
  crest: { name: 'Hřeben (maedate)', of: { none: ['Žádný'], srpek: ['Srpek měsíce'], kriz: ['Kříž'], rohy: ['Rohy', '', 'badge:krev'], vejir: ['Vějíř', '', 'badge:pamet3'], slunce: ['Slunce', '', 'badge:deset'], plamen: ['Plamen', '', 'mon:80'], vazka: ['Vážka', '', 'mon:120'] } },
  armor: { name: 'Zbroj (dó)', of: PALETTE },
  lace: { name: 'Šňůrování', of: LACES },
  back: { name: 'Záda', of: { none: ['Nic'], plast: ['Plášť'], prapor: ['Praporec', '', 'badge:pet'] } },
  mon: { name: 'Znak klanu (mon)', of: { kruh: ['Kruh'], supiny: ['Tři šupiny'], kvet: ['Květ'], kriz: ['Kříž'], vlna: ['Pruhy', '', 'badge:poctivy'], hvezda: ['Hvězda', '', 'badge:tyden'], sipy: ['Zkřížené šípy', '', 'mon:60'] } },
  monColor: { name: 'Barva znaku', of: LACES },
  weapon: { name: 'Zbraň do menu', of: { katana: ['Katana'], jari: ['Jari'], naginata: ['Naginata'], odaci: ['Ó-dači'], kanabo: ['Kanabó'], jumi: ['Jumi'], teppo: ['Teppó'] } },
};
const DEFAULT = { name: '', helmet: 'kasa', crest: 'none', armor: 'cervena', lace: 'zlata', back: 'none', mon: 'kruh', monColor: 'zlata', weapon: 'katana' };
export const priceOf = need => need?.startsWith('mon:') ? +need.slice(4) : 0;
export const goods = (part, opt) => `${part === 'monColor' ? 'lace' : part}.${opt}`; // barva šňůr platí i pro znak
export function lockOf(need, l = battles(), part = '', opt = '') { // null = odemčeno, jinak podmínka slovy
  if (!need) return null;
  const [kind, v] = need.split(':');
  if (kind === 'mon') return mini.load().own.includes(goods(part, opt)) ? null : `${v} mon`;
  if (kind === 'rank') return rank(l).best >= +v ? null : `Hodnost ${RANKS[+v][1]}`;
  return hasBadge(v, l) ? null : BADGES[v][2];
}
export function profile() {
  const p = { ...DEFAULT, ...read(K.look, {}) };
  for (const k in PARTS) if (!PARTS[k].of[p[k]]) p[k] = DEFAULT[k];
  return p;
}
export const saveProfile = p => write(K.look, p);
export const lookOf = p => ({ helmet: p.helmet, crest: p.crest, armor: PALETTE[p.armor][1], lace: LACES[p.lace][1], back: p.back, mon: p.mon, monColor: LACES[p.monColor][1] });

// vzhled soupeře z party: jen to, co hra opravdu zná
export function safeLook(l) { const c = v => /^#[0-9a-f]{6}$/i.test(v ?? '') ? v : null, has = (p, v) => typeof v === 'string' && Object.hasOwn(PARTS[p].of, v); return l && has('helmet', l.helmet) && has('crest', l.crest) && has('back', l.back) && has('mon', l.mon) && c(l.armor) && c(l.lace) && c(l.monColor) ? { helmet: l.helmet, crest: l.crest, armor: l.armor, lace: l.lace, back: l.back, mon: l.mon, monColor: l.monColor } : lookOf({ ...DEFAULT }); }
export const card = () => { const all = battles(), l = all.filter(b => !b.cup), p = profile(); return { jmeno: p.name, body: rank(all).points, vyhry: l.filter(b => b.win).length, bitvy: l.length }; };
export const rankName = p => RANKS[at(p)][1];

// co spouští HRÁT: 3, 5, 10, duel nebo story
export const lastPick = () => { const v = read(K.pick, null); return ['duel', 'story', 'cup', 'cupnet', 'tutorial'].includes(v) ? v : v === null && read(K.mode, null) === null && !battles().length ? 'tutorial' : lastMode(); }; // úplně nový hráč začíná tutoriálem
export const savePick = v => { write(K.pick, v); if ([3, 5, 10].includes(v)) saveMode(v); };
export const lastMode = () => [3, 5, 10].includes(read(K.mode, 3)) ? read(K.mode, 3) : 3;
export const saveMode = m => write(K.mode, m);
const ideas = tale => { const v = read(K.ideas, null); return (v && !Array.isArray(v) ? v : {})[tale ? 'pribeh' : 'bitvy'] ?? []; };
export const recentIdeas = (tale = false) => ideas(tale);
export const saveIdeas = (l, tale = false) => write(K.ideas, { pribeh: ideas(true), bitvy: ideas(false), [tale ? 'pribeh' : 'bitvy']: [...ideas(tale), ...l].slice(-24) });

// Začít úplně od začátku: smaže všechen postup, klíče k AI nechá být
export function resetAll() { for (const k of [...Object.values(K), 'busido.minihry']) try { localStorage.removeItem(k); } catch {} saved(); }
export const isFresh = () => !battles().length && !read(K.look, null) && !read(K.story, null) && !Object.values(mini.load().rounds).some(Boolean);

// splněná kola tutoriálu: { jméno kola: 1 }
export const lessons = () => { const v = read(K.lessons, null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
export const passLesson = id => { if (!lessons()[id]) { write(K.lessons, { ...lessons(), [id]: 1 }); saved(); } };

// --- záloha ---
// Pro účet: stejný obsah jako záloha, jen bez času vytvoření, aby šly dva postupy porovnat
export const packed = () => { const j = JSON.parse(exportData()); delete j.vytvoreno; return JSON.stringify(j); };
export function unpack(text) { const j = JSON.parse(text); if (!Array.isArray(j?.bitvy)) throw new Error('Postup v účtu je poškozený.'); const mode = lastMode(); resetAll(); importData(text); saveMode(mode); }
export function brief(text) { try { const j = JSON.parse(text), l = j.bitvy, r = rank(l); return `${r.name}, ${r.points} bodů cti, bitev ${l.length}${l.length ? `, naposledy ${+l.at(-1).d.slice(8)}. ${+l.at(-1).d.slice(5, 7)}.` : ''}${j.minihry?.mon ? `, ${j.minihry.mon} mon` : ''}`; } catch { return 'poškozený postup'; } }
export const exportData = () => JSON.stringify({ hra: 'BUŠIDÓ: Cesta mysli', verze: 1, vytvoreno: new Date().toISOString(), velitel: read(K.look, null), bitvy: battles(), zlepseniOd: read(K.reset, 0), rezim: lastMode(), pribeh: read(K.story, null), minihry: mini.load(), ...(Object.keys(lessons()).length ? { tutorial: lessons() } : {}) }, null, 1);
export function importData(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('Soubor není platná záloha (JSON).'); }
  if (!Array.isArray(j?.bitvy)) throw new Error('V souboru chybí výsledky bitev.');
  const num = v => Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
  const list = j.bitvy.filter(b => /^\d{4}-\d\d-\d\d$/.test(b?.d)).map(b => ({ d: b.d, size: [3, 5, 10].includes(b.size) ? b.size : 3, win: typeof b.win === 'boolean' ? b.win : null, memory: num(b.memory), logic: num(b.logic), top: !!b.top, ...(b.story ? { story: true } : {}), ...(Number.isFinite(b.honor) ? { honor: Math.max(0, Math.min(1e6, Math.round(b.honor))), gain: Number.isFinite(b.gain) ? Math.round(b.gain) : 0, best: Number.isFinite(b.best) ? Math.max(0, Math.min(5, Math.round(b.best))) : 0 } : {}) }));
  write(K.battles, list.slice(-1000));
  write(K.reset, Math.max(0, Math.min(list.length, Number(j.zlepseniOd) || 0)));
  if (j.velitel && typeof j.velitel === 'object') { const p = { ...DEFAULT }; for (const k in DEFAULT) if (typeof j.velitel[k] === 'string') p[k] = j.velitel[k].slice(0, 24); write(K.look, p); }
  if (j.minihry) mini.save(mini.clean(j.minihry));
  if (j.tutorial && typeof j.tutorial === 'object') write(K.lessons, Object.fromEntries(Object.keys(j.tutorial).filter(k => /^[a-z]{1,12}$/.test(k)).slice(0, 40).map(k => [k, 1])));
  const tale = clean(j.pribeh); if (tale) write(K.story, tale);
  return list.length;
}
