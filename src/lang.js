// Výběr jazyka. Hra uvnitř běží celá česky (rozkazy, záznam bitvy i zprávy mezi hráči), překládá se až to, co je vidět na stránce.
// Díky tomu můžou spolu hrát hráči s různými jazyky. Hotové překlady jsou v jazyky/<kód>.json, ostatní jazyky přeloží AI hráče.
export const LANGS = {
  cs: { name: 'Čeština', ai: 'čeština', speech: 'cs-CZ' },
  en: { name: 'English', ai: 'angličtina (English)', speech: 'en-US', dot: true },
  sk: { name: 'Slovenčina', ai: 'slovenština (slovenčina)', speech: 'sk-SK' },
  de: { name: 'Deutsch', ai: 'němčina (Deutsch), hráči tykej', speech: 'de-DE', nouns: true },
  // přeloží AI
  pl: { name: 'Polski', ai: 'Polish', speech: 'pl-PL' }, uk: { name: 'Українська', ai: 'Ukrainian', speech: 'uk-UA' }, es: { name: 'Español', ai: 'Spanish', speech: 'es-ES' }, fr: { name: 'Français', ai: 'French', speech: 'fr-FR' },
  it: { name: 'Italiano', ai: 'Italian', speech: 'it-IT' }, pt: { name: 'Português (Brasil)', ai: 'Brazilian Portuguese', speech: 'pt-BR' }, nl: { name: 'Nederlands', ai: 'Dutch', speech: 'nl-NL' }, hu: { name: 'Magyar', ai: 'Hungarian', speech: 'hu-HU' },
  ro: { name: 'Română', ai: 'Romanian', speech: 'ro-RO' }, hr: { name: 'Hrvatski', ai: 'Croatian', speech: 'hr-HR' }, sl: { name: 'Slovenščina', ai: 'Slovenian', speech: 'sl-SI' }, bg: { name: 'Български', ai: 'Bulgarian', speech: 'bg-BG' },
  sv: { name: 'Svenska', ai: 'Swedish', speech: 'sv-SE' }, da: { name: 'Dansk', ai: 'Danish', speech: 'da-DK' }, no: { name: 'Norsk', ai: 'Norwegian Bokmål', speech: 'nb-NO' }, fi: { name: 'Suomi', ai: 'Finnish', speech: 'fi-FI' },
  el: { name: 'Ελληνικά', ai: 'Greek', speech: 'el-GR' }, tr: { name: 'Türkçe', ai: 'Turkish', speech: 'tr-TR' }, ru: { name: 'Русский', ai: 'Russian', speech: 'ru-RU' }, vi: { name: 'Tiếng Việt', ai: 'Vietnamese', speech: 'vi-VN' },
  id: { name: 'Bahasa Indonesia', ai: 'Indonesian', speech: 'id-ID' }, ja: { name: '日本語', ai: 'Japanese', speech: 'ja-JP', dot: true }, ko: { name: '한국어', ai: 'Korean', speech: 'ko-KR', dot: true }, zh: { name: '中文（简体）', ai: 'Simplified Chinese', speech: 'zh-CN', dot: true }, hi: { name: 'हिन्दी', ai: 'Hindi', speech: 'hi-IN', dot: true },
};
export const READY = ['cs', 'en', 'sk', 'de'];
const KEY = 'busido.jazyk', OWN = c => 'busido.preklad.' + c;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
let code = LANGS[read(KEY)] ? read(KEY) : 'cs';
let exact = new Map(), patterns = [], broad = [], cache = new Map(), memo = new Map(), back = new Map();
export const missing = new Set(); // co se nepodařilo přeložit (pro testy)
export const current = () => code;
export const foreign = () => code !== 'cs';
export const speech = () => LANGS[code].speech;
export const offlineOrders = () => ['cs', 'sk'].includes(code); // psaným rozkazům bez AI rozumí hra česky, slovensky zhruba

const PART = /\{(\d+|a)\}/g, letters = /\p{L}/u, lower = s => s.charAt(0).toLowerCase() + s.slice(1), upper = s => s.charAt(0).toUpperCase() + s.slice(1);
const flatten = s => s.replace(/\s+/g, ' ').trim();
export const holes = s => [...new Set(s.match(PART) ?? [])].filter(x => x !== '{a}').sort().join();
// Slovník {česky: překlad} → přesné texty a vzory s mezerami na doplnění
export function useDict(dict, lang = code) {
  code = lang; exact = new Map(); patterns = []; broad = []; cache = new Map(); memo = new Map(); back = new Map();
  for (const [cs, to] of Object.entries(dict ?? {})) {
    if (typeof to !== 'string' || !to) continue;
    if (!/\{(\d+|a)\}/.test(cs)) { exact.set(cs, to); back.set(flatten(to), cs); continue; }
    const names = [], lits = cs.split(PART).filter((x, i) => i % 2 ? (names.push(x), false) : true), weight = lits.join('').replace(/[^\p{L}]/gu, '').length; if (weight < 2) continue;
    const src = lits.map((l, i) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + (i < names.length ? names[i] === 'a' ? '(a?)' : i === names.length - 1 && lits.at(-1) === '' ? '([\\s\\S]*)' : '([\\s\\S]*?)' : '')).join('');
    const open = !lits[0].trim() * 2 + !lits.at(-1).trim(); // vzory s pevným začátkem i koncem mají přednost
    (/[.!?]\s+[^\p{Ll}\d\s]|[·→;•]| \/ /u.test(lits.join('\u0001').trim()) || /^\s*(Pravda|A k tomu)/.test(lits[1] ?? '') ? broad : patterns).push({ open, re: new RegExp('^' + src + '$', 'u'), names, to, weight, key: lits.join(' ').match(/\p{L}+/gu).sort((a, b) => b.length - a.length)[0] });
  }
  broad.sort((a, b) => a.open - b.open || b.weight - a.weight); patterns.sort((a, b) => a.open - b.open || b.weight - a.weight);
}

function lookup(s) {
  if (exact.has(s)) return exact.get(s);
  const l = lower(s), u = upper(s);
  if (l !== s && exact.has(l)) return upper(exact.get(l));
  if (u !== s && exact.has(u)) return LANGS[code].nouns ? exact.get(u) : lower(exact.get(u));
}
// věty mimo uvozovky: „…“ zůstává pohromadě
function sentences(t) {
  const out = []; let from = 0, deep = 0;
  for (let i = 0; i < t.length; i++) {
    if ('„‚'.includes(t[i])) deep++; else if ('“‘'.includes(t[i]) && deep) deep--;
    if (deep || !/[.!?…]/.test(t[i] === '“' ? t[i - 1] : t[i])) continue; const m = /^\s+(?=[\p{Lu}\p{Extended_Pictographic}„(+−]|nepřítel \d)/u.exec(t.slice(i + 1, i + 16)); if (!m || i + 1 + m[0].length >= t.length) continue;
    out.push(t.slice(from, i + 1), m[0]); from = i + 1 + m[0].length;
  }
  return [...out, t.slice(from)];
}
const STRONG = ['\n', ' • ', ' · ', ' → ', '; ', ' / '], WEAK = [': ', ' – ', ' — ', ', ', ' (', ' a ', ' nebo '], AND_OF = { ' a ': 1, ' nebo ': 2 };
const AND = { en: [' and ', ' or '], sk: [' a ', ' alebo '], de: [' und ', ' oder '] };
function fit(list, t, dotted, bare, depth) {
  for (const p of list) {
    if (!t.includes(p.key)) continue;
    let how = x => x, m = p.re.exec(t); if (!m) { m = p.re.exec(lower(t)); how = upper; } if (!m && dotted) { m = p.re.exec(dotted); how = bare; } if (!m) continue;
    const got = {}; p.names.forEach((n, i) => got[n] = n === 'a' ? m[i + 1] : inner(m[i + 1], depth + 1));
    return how(p.to.replace(PART, (_, n) => got[n] ?? ''));
  }
}
function work(s, depth) {
  const t = flatten(s); if (LANGS[code].dot && /^\D{0,3}\d+,\d+\D{0,3}$/.test(t)) return t.replace(/(\d),(\d)/, '$1.$2'); if (!t || !letters.test(t)) return s;
  let r = memo.get(t); if (r === undefined) { r = solve(t, depth); if (memo.size > 9000) memo.clear(); memo.set(t, r); } return r;
}
const OPEN = '„‚(', SHUT = '“‘)';
function cutting(t, cuts, depth) { // rozdělit v prvním oddělovači mimo uvozovky a závorky a přeložit obě části
  for (const cut of cuts) {
    let i = 0, deep = 0; for (; i < t.length; i++) { if (!deep && i && t.startsWith(cut, i)) break; if (OPEN.includes(t[i])) deep++; else if (SHUT.includes(t[i]) && deep) deep--; }
    if (i >= t.length || (cut === ': ' && !/\p{L}/u.test(t.slice(0, i)))) continue;
    const a = t.slice(0, i), b = t.slice(i + cut.length), A = inner(a, depth + 1), and = AND_OF[cut];
    if (cut === ' (') { let k = 0, d = 1; for (; k < b.length && d; k++) d += b[k] === '(' ? 1 : b[k] === ')' ? -1 : 0; const mid = b.slice(0, k - 1), rest = b.slice(k), out = A + ' (' + inner(mid, depth + 1) + ')' + inner(rest, depth + 1); if (!d && out !== t) return out; continue; }
    if (and) { const B = inner(b, depth + 1); if (A !== a || B !== b || (/^\p{Lu}\p{L}+$/u.test(a) && b.length < 30)) return A + (AND[code] ?? AND.en)[and - 1] + B; continue; }
    const tail = cut.trimStart() + b, B = work(tail, depth + 1); if (A !== a || B !== tail) return A + (cut.startsWith(' ') ? ' ' : '') + B;
  }
}
const trimmed = t => { const e = /[.…:!?,]+$/.exec(t); const r = lookup(t); return r ?? (e && (x => x === undefined ? x : x + e[0])(lookup(t.slice(0, e.index)))) ?? undefined; };
function solve(t, depth) {
  const hit = trimmed(t); if (hit !== undefined) return hit;
  const lead = /^([^\p{L}\d„‚(]+\s)(.+)$/u.exec(t); if (lead) { const r = trimmed(lead[2]) ?? trimmed(t.slice(t.indexOf(' ') + 1)); if (r !== undefined) return (trimmed(lead[2]) !== undefined ? lead[1] : t.slice(0, t.indexOf(' ') + 1)) + r; }
  const dotted = /[\p{L}\d)“]$/u.test(t) ? t + '.' : null, bare = r => dotted ? r.replace(/\.$/, '') : r, full = dotted && lookup(dotted); if (full) return bare(full);
  if (depth > 80) return t;
  const says = /^([^„“:]{1,40}): „([^„“]*)“$/.exec(t); if (says) return inner(says[1], depth + 1) + ': „' + inner(says[2], depth + 1) + '“'; // Rybář: „…“
  const q = /^([„‚(])([^„“‚‘]*|[^„“]*)([“‘)])([.,]?)$/.exec(t); if (q) { const r = inner(q[2], depth + 1); return r === q[2] ? t : q[1] + r + q[3] + q[4]; }
  const wide = fit(broad, t, dotted, bare, depth); if (wide !== undefined) return wide;
  const parts = sentences(t); if (parts.length > 1) { // víc vět: nejdřív souvislé kusy, které jsou ve slovníku celé
    let out = ''; for (let i = 0; i < parts.length;) { let end = i, r; for (let k = parts.length - 1; k > i; k -= 2) { const chunk = parts.slice(i, k + 1).join(''); r = k - i > 7 ? undefined : trimmed(chunk); if (r !== undefined) { end = k; break; } } out += (r ?? inner(parts[i], depth + 1)) + (parts[end + 1] ?? ''); i = end + 2; }
    return out;
  }
  const row = cutting(t, STRONG, depth); if (row !== undefined) return row;
  const one = fit(patterns, t, dotted, bare, depth); if (one !== undefined) return one;
  const amount = /^(\p{L}.*?) ([−+]?\d+(?:,\d+)?(?: ?(?:m|s|%|×|ms))?)$/u.exec(t); if (amount) { const r = lookup(amount[1]); if (r !== undefined) return r + ' ' + inner(amount[2], depth + 1); }
  if (/^\p{Lu}[\p{L}-]+( \p{Lu}[\p{L}-]+){1,2}$/u.test(t)) return t.split(' ').map(x => lookup(x) ?? x).join(' '); // jména
  const [, pre, mid, post] = /^([^\p{L}\d„“‚(]*)([\s\S]*?)([^\p{L}\d“”‘’)%]*)$/u.exec(t); // značka na začátku, tečka na konci
  if (mid && mid !== t) { const r = lookup(mid) ?? (pre ? inner(mid, depth + 1) : mid); if (r !== mid) return pre + r + (/[.!?…]$/.test(r) && /^[.!?…]/.test(post) ? '' : post); }
  const bits = cutting(t, WEAK, depth); if (bits !== undefined) return bits;
  if (mid && mid !== t && post) { const r = inner(mid, depth + 1); if (r !== mid) return r + post; }
  return t;
}
function inner(s, depth) { const [, a, m, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); return m ? a + work(m, depth) + b : s; }
export function tr(s) {
  if (code === 'cs' || typeof s !== 'string' || !letters.test(s) && !/\d,\d/.test(s)) return s;
  let r = cache.get(s); if (r !== undefined) return r;
  r = inner(s, 0); if (!['sk', 'de'].includes(code)) r = r.replace(/„([^„“”]*)“/g, '“$1”').replace(/‚([^‚‘’]*)‘/g, '‘$1’');
  if (r === s && !exact.has(s.trim()) && /\p{L}{2}/u.test(s)) missing.add(s.trim());
  if (cache.size > 6000) cache.clear(); cache.set(s, r); return r;
}
export const known = s => exact.has(s);
// Hotové příklady rozkazů se ukazují přeložené, hra ale rozumí jejich české podobě
export const original = s => code === 'cs' ? s : back.get(flatten(s)) ?? s;
export const remember = cs => { const t = tr(cs); if (t !== cs) back.set(flatten(t), cs); return t; };

const COUNT = { en: 'zero no one two three four five six seven eight nine ten', sk: 'nula ziad jed dv tri styr pat sest sed osem dev des', de: 'null kein ein zwei drei vier funf sechs sieben acht neun zehn' };
export const counted = (said, n) => { const l = (COUNT[code] ?? COUNT.en).split(' '); return (n ? [l[n + 1]] : [l[0], l[1]]).some(w => w && new RegExp('\\b' + w).test(said)); }; // číslo slovem

// --- překlad stránky ---
const ATTRS = ['placeholder', 'title', 'aria-label'], done = new WeakMap(), raw = n => (n.nodeType === 1 ? n : n.parentElement)?.closest('[data-raw],script,style,textarea');
function text(n) { const was = done.get(n), src = was && was.out === n.data ? was.src : n.data, out = tr(src); if (out !== n.data) n.data = out; if (out !== src || was) done.set(n, { src, out }); }
function attrs(e) { let was = done.get(e); for (const a of ATTRS) { const v = e.getAttribute(a); if (!v) continue; const src = was?.[a]?.out === v ? was[a].src : v, out = tr(src); if (out !== v) e.setAttribute(a, out); if (out !== src) { was ??= {}; was[a] = { src, out }; done.set(e, was); } } }
function sweep(root) {
  if (root.nodeType === 3) { if (!raw(root)) text(root); return; }
  if (root.nodeType !== 1 || root.closest('[data-raw],script,style')) return;
  attrs(root); const w = document.createTreeWalker(root, 5, n => n.nodeType === 1 && (n.hasAttribute('data-raw') || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName)) ? (n.tagName === 'TEXTAREA' && attrs(n), 2) : 1);
  for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? text(n) : attrs(n);
}
let eye = null, title = '';
function watch() {
  title ||= document.title; document.title = tr(title); document.documentElement.lang = code; sweep(document.body);
  if (eye || code === 'cs') return;
  eye = new MutationObserver(list => { if (code === 'cs') return; for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(sweep); else if (m.type === 'characterData') { if (!raw(m.target)) text(m.target); } else if (!raw(m.target) || m.target.tagName === 'TEXTAREA') attrs(m.target); } eye.takeRecords(); });
  eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

// --- načtení ---
let size = 0; // kolik textů má hra
const own = c => { try { return JSON.parse(read(OWN(c))) ?? {}; } catch { return {}; } };
async function dictOf(c) {
  if (c === 'cs') return {};
  const get = async f => { const r = await fetch(`jazyky/${f}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  if (READY.includes(c)) return get(c); const en = await get('en'); size = Object.keys(en).length; return { ...en, ...own(c) }; // co AI ještě nepřeložila, je zatím anglicky
}
export async function setLang(c) { const d = await dictOf(c); useDict(d, c); write(KEY, c); watch(); }
export async function start() { // volá se jednou při spuštění hry
  if (code === 'cs') return; const want = code;
  document.documentElement.style.visibility = 'hidden'; const show = setTimeout(() => document.documentElement.style.visibility = '', 4000);
  try { useDict(await dictOf(want), want); watch(); } catch { code = 'cs'; } // bez internetu zůstane pro tentokrát čeština
  clearTimeout(show); document.documentElement.style.visibility = '';
}

// --- AI: texty pro hráče v jeho jazyce ---
export const context = { names: () => [] };
export function note() {
  if (code === 'cs') return '';
  const names = Object.fromEntries(['Velitel', ...context.names()].map(n => [n, tr(n)]).filter(([a, b]) => a !== b));
  return `\n\nJAZYK HRÁČE: ${LANGS[code].ai}. Všechno, co si hráč přečte (hodnoty jako summary, title, briefing, text, question, answer, what, comment, overall, why, label, logicReason, memoryReason), napiš v tomhle jazyce, přirozeně a bez českých slov. Klíče JSON, id, výčtové hodnoty a hodnoty "who" nech přesně podle zadání, i když jsou česky. Rozkazy a odpovědi hráče můžou být v jeho jazyce, rozuměj jim stejně jako českým. V textech pro hráče používej tyhle překlady názvů: ${JSON.stringify(names)}`;
}
let pause = 20000; export const setPause = ms => { pause = ms; };
const PACK = 3200; // znaků v jednom dotazu
const DONE = c => OWN(c) + '.verze';
export const started = c => Object.keys(own(c)).length > 0, finished = c => READY.includes(c) || (!!read(DONE(c)) && read(DONE(c)) === String(size)); // po nové verzi hry se dopřeloží jen přidané texty
// ask(prompt, check) → odpověď AI. Hotové části se ukládají, takže přerušený překlad naváže.
export async function translateAll(c, ask, tell = () => {}) {
  const src = await (await fetch('jazyky/en.json')).json(), have = own(c), all = Object.entries(src);
  const packs = []; let pack = [], long = 0;
  for (const e of all) { if (have[e[0]]) continue; pack.push(e); long += e[1].length; if (long > PACK) { packs.push(pack); pack = []; long = 0; } }
  if (pack.length) packs.push(pack);
  for (const p of packs) {
    tell(Object.keys(have).length, all.length);
    const prompt = `Translate the texts of a samurai strategy game from English to ${LANGS[c].ai}. Answer ONLY with one JSON object with the same keys and translated values.
RULES: Natural, short, informal (address the player familiarly). Keep every placeholder like {0} exactly, also {a}, emoji, symbols and punctuation at the ends. Do not translate names of people and Japanese words (use the usual transcription). Same term = same translation.
TEXTS: ${JSON.stringify(Object.fromEntries(p.map(([, en], i) => [i, en])))}`, check = j => { if (p.filter((_, i) => typeof j[i] === 'string').length < p.length * 0.7) throw new Error('V odpovědi chybí texty.'); };
    let json; for (let k = 0; !json; k++) try { json = await ask(prompt, check); } catch (e) { if (k > 2) throw e; await new Promise(r => setTimeout(r, pause * (k + 1))); } // AI zdarma má strop dotazů za minutu
    p.forEach(([cs, en], i) => { const t = json[i]; if (typeof t === 'string' && t.trim() && holes(t) === holes(en)) have[cs] = t.trim(); else have[cs] = en; });
    if (!write(OWN(c), JSON.stringify(have))) throw new Error('V prohlížeči není místo na uložení překladu.');
    if (code === c) { useDict({ ...src, ...have }, c); watch(); }
  }
  write(DONE(c), String(all.length)); size = all.length; tell(all.length, all.length);
}
