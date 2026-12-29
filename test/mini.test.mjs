// Minihry: každá úloha má právě jedno řešení, odměny a úrovně drží meze, záloha se čistí
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const M = await import('../src/mini.js'), { BANK } = await import('../src/quiz.js'), P = await import('../src/profile.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, count = {};
let q = 11; const r = () => (q = (q * 48271) % 2147483647) / 2147483647;
if (new Set(BANK.map(b => b[0])).size !== BANK.length) bad('stejne-id');
for (const [id, t, a, w, why] of BANK) { if (w.length !== 3 || new Set([a, ...w]).size !== 4 || !t.endsWith('?') || !why.endsWith('.')) bad('otazka', id); if (id.length > 39) bad('dlouhe-id', id); }
const perms = l => l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p]));
for (let g = 0; g < 1500; g++) for (const kind of Object.keys(M.GAMES)) {
  const s = M.load(), level = 1 + g % 10; for (const k in s.lvl) s.lvl[k] = level;
  const round = M.makeRound(kind, s, r); if (round.length !== (kind === 'mix' ? 6 : 5)) bad('pocet');
  const quiz = round.filter(t => t.type === 'kviz').map(t => t.id); if (new Set(quiz).size !== quiz.length) bad('opakuje-se', quiz);
  for (const t of round) {
    count[t.type] = (count[t.type] ?? 0) + 1;
    if (/undefined|NaN/.test(JSON.stringify(t))) bad('text', t);
    if (t.type === 'poradi') { const all = perms(t.men.map((_, i) => i)).filter(o => t.check.every(c => c(o))); if (all.length !== 1 || all[0].join() !== t.men.map((_, i) => i).join()) bad('poradi', all, t.clues); if (t.clues.length > 8) bad('moc-napoved', t.clues.length); }
    if (t.type === 'lhar') { const n = t.says.length, sets = t.lies === 1 ? t.says.map((_, i) => [i]) : t.says.flatMap((_, i) => t.says.slice(i + 1).map((_, j) => [i, i + 1 + j])); const ok = t.where.flatMap((_, x) => sets.filter(L => t.valid(x, L)).map(() => x)); if (ok.length !== 1 || ok[0] !== t.answer) bad('lhar', ok, t); }
    if (t.type === 'kryt' && (t.options.filter(o => !o.seen.includes(1)).length !== 1 || t.options[t.answer].seen.includes(1) || t.options.length !== 4)) bad('kryt', t);
    if (t.type === 'kviz' && (t.options.length < 3 || t.options.filter(o => o === t.right).length !== 1)) bad('kviz', t);
    if (t.type === 'hlaseni') for (const a of t.asks) if (new Set(a.options).size !== 4 || !a.options.includes(a.right)) bad('hlaseni', a);
    if (t.type === 'mista' && (new Set(t.men.map(m => m.cell)).size !== t.men.length || new Set(t.men.map(m => m.arm)).size !== t.men.length)) bad('mista');
    if (t.type === 'zmena') { const diff = [...Array(t.size ** 2).keys()].filter(c => { const f = l => { const m = l.find(q => q.cell === c); return m ? m.name + m.arm : ''; }; return f(t.men) !== f(t.after); }); if (diff.sort().join() !== [...t.cells].sort().join()) bad('zmena', diff, t.cells, t.why); }
    if (t.look && (t.look < 3 || t.look > 16)) bad('cas', t.look);
  }
}
for (const t of ['mista', 'zmena', 'hlaseni', 'poradi', 'lhar', 'kryt', 'kviz']) if (!count[t]) bad('chybi', t);
// odměny: plná třikrát denně, denní bonus jednou, žádné výhody do bitvy
const s = M.load(), a = [1, 2, 3, 4].map(() => M.finishRound(s, 'pamet', 100, '2026-12-29'));
if (a[0].mon !== 22 || a[0].extra !== 10 || a[1].extra || a[3].full || a[3].mon >= a[2].mon / 2 || s.lvl.pamet !== 5) bad('odmeny', a, s);
for (let d = 1; d < 9; d++) M.finishRound(s, 'pamet', 100, '2027-01-0' + d); if (s.lvl.pamet !== 10) bad('strop', s);
if (M.PERKS || M.usePerk || 'perks' in M.clean({ perks: { zved: 3 } })) bad('vyhody-zustaly');
M.finishRound(s, 'logika', 10, '2027-01-09'); if (s.lvl.logika !== 1) bad('dno');
s.mon = 100; M.save(s); if (M.buy('armor.x', 120) || !M.buy('armor.x', 60) || M.buy('armor.x', 10) || M.load().mon !== 40) bad('obchod', M.load());
const t0 = { type: 'kviz', id: 'jumi' }; M.learned(s, t0, false); if (!s.miss.includes('jumi')) bad('uceni'); M.learned(s, t0, true); if (s.miss.includes('jumi')) bad('uceni2');
const z = P.exportData(); localStorage.removeItem('busido.minihry'); P.importData(z); if (M.load().mon !== 40 || !M.load().own.includes('armor.x')) bad('zaloha', M.load());
for (const x of [null, 5, { lvl: { pamet: 99 }, mon: 'x', own: [1, 'a', 'a'] }]) { const c = M.clean(x); if (c.lvl.pamet > 10 || c.own.length > 1) bad('ciste', c); }
const L = d => d.map(x => ({ d: x })), R = d => P.recentBattles(L(d), '2026-12-29').length;
if (R(['2026-12-20', '2026-12-27', '2026-12-28', '2026-12-28']) !== 3 || R(['2026-12-27']) || R(['2026-12-26', '2026-12-28', '2026-12-29']) !== 2 || R([])) bad('posledni-bitvy');
console.log(count, 'Selhání:', fail);
