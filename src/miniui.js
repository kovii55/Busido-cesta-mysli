// Obrazovky miniher: přehled, úloha, vyhodnocení. Úlohy skládá mini.js.
import * as mini from './mini.js';
import { WEAPONS } from './sim.js';
import * as hold from './resume.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const starText = n => '★'.repeat(n) + '☆'.repeat(3 - n);
// zbraně jako jednoduché obrysy, svisle kolem (0,0), výška asi 34
const ARM = {
  katana: '<path d="M0 14V9M-4 9H4" class="a2"/><path d="M0 8Q3 -6 -2 -17" class="a1"/>',
  jari: '<path d="M0 17V-12" class="a2"/><path d="M0 -19L3 -11H-3Z" class="af"/>',
  naginata: '<path d="M0 17V-7" class="a2"/><path d="M-2 -7H2Q6 -13 1 -19Q2 -12 -2 -7Z" class="af"/>',
  jumi: '<path d="M-3 -17Q9 -2 -3 15" class="a2" fill="none"/><path d="M-3 -17V15" class="a0"/>',
  teppo: '<path d="M0 -17V6" class="a3"/><path d="M0 4L4 16" class="a4"/>',
  kanabo: '<path d="M0 16V4" class="a2"/><path d="M0 4V-16" class="a5"/><path d="M-4 -13H4M-4 -7H4M-4 -1H4" class="a0"/>',
  tate: '<rect x="-8" y="-13" width="16" height="26" rx="2" class="aw"/><path d="M-8 -5H8M-8 5H8" class="a0"/>',
  kusarigama: '<path d="M0 14V-10" class="a2"/><path d="M0 -10Q-12 -13 -11 0" class="a1" fill="none"/><path d="M0 14Q8 16 8 6T8 -4" class="a0" fill="none" stroke-dasharray="2 2"/>',
};
const arm = (k, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${ARM[k]}</g>`;
const man = (p, x, y, k) => `<g transform="translate(${x} ${y})"><path d="M-13 22Q-12 2 0 2T13 22Z" fill="${p.color}" class="ol"/><circle cx="0" cy="-3" r="7" fill="#e0b58c" class="ol"/><path d="M-14 -5L0 -17L14 -5Z" fill="#3a2a1e" class="ol"/>${k ? arm(k, 20, 2, 0.95) : ''}</g><text x="${x}" y="${y + 35}" class="mn">${p.name}</text>`;
const CELL = 84;
const yard = (size, body, extra = '') => `<svg class="yard" viewBox="-2 -2 ${size * CELL + 4} ${size * CELL + 4}">${Array.from({ length: size * size }, (_, i) => `<rect data-cell="${i}" x="${i % size * CELL + 2}" y="${Math.floor(i / size) * CELL + 2}" width="${CELL - 4}" height="${CELL - 4}" rx="6" class="yc"/>`).join('')}${body}${extra}</svg>`;
const mid = (size, c) => [c % size * CELL + CELL / 2, Math.floor(c / size) * CELL + CELL / 2];
const group = (size, men) => `<g pointer-events="none">${men.map(m => { const [x, y] = mid(size, m.cell); return man(m, x - 8, y - 8, m.arm); }).join('')}</g>`;
const mark = (size, c, cls) => `<rect pointer-events="none" x="${c % size * CELL + 2}" y="${Math.floor(c / size) * CELL + 2}" width="${CELL - 4}" height="${CELL - 4}" rx="6" class="${cls}"/>`;

// root = kam kreslit, back() = zpět do menu, badges() = získané odznaky (kvůli novinkám), today() = dnešní den
export function createMini({ root, back, home, badges, today, version }) {
  let run = 0, S = null; // rozehrané kolo: { kind, tasks, i, scores, had }
  const page = (title, body) => { root.innerHTML = `<div class="page mini-play"><div class="mhead"><button data-quit>${S ? '⌂ Menu' : '‹ Zpět'}</button><h2>${title}</h2></div>${body}</div>`; root.querySelector('[data-quit]').onclick = quit; };
  const $ = q => root.querySelector(q), all = q => [...root.querySelectorAll(q)];
  const quit = () => { const on = !!S; run++; S = null; on ? home() : back(); }; // rozehrané kolo počká v menu
  const store = () => hold.save({ id: S.id, v: version, kind: 'mini', game: S.kind }, { S });
  // Zpátky do rozehraného kola. Úlohu na zapamatování, kterou už viděl, nahradí nová stejného druhu.
  function resume() {
    const h = hold.head(), was = h?.kind === 'mini' && h.v === version ? hold.load(h)?.S : null;
    if (h?.kind !== 'mini' || !mini.GAMES[h.game]) return hold.clear(h?.id), false;
    if (!was?.tasks?.length) return start(h.game), true;
    run++; S = was; S.i = S.scores.length; if (S.i >= S.tasks.length) return end(), true;
    const t = S.tasks[S.i]; if (t.look) S.tasks[S.i] = mini.makeRound(S.kind, mini.load()).find(q => q.type === t.type) ?? t;
    return task(), true;
  }
  const dots = () => `<div class="dots">${S.tasks.map((_, i) => `<i class="${i < S.scores.length ? S.scores[i] >= 1 ? 'ok' : S.scores[i] > 0 ? 'half' : 'no' : i === S.i ? 'now' : ''}"></i>`).join('')}</div>`;
  const frame = body => page(`${mini.GAMES[S.kind].icon} ${mini.GAMES[S.kind].sub}`, dots() + body);
  function start(kind) {
    run++; const s = mini.load();
    S = { id: hold.newId(), kind, tasks: mini.makeRound(kind, s), i: 0, scores: [], had: badges() };
    task();
  }
  function task() { const t = S.tasks[S.i]; store(); ({ mista, zmena, hlaseni, poradi, lhar, kryt, kviz })[t.type](t); root.querySelector('.page').scrollTop = 0; }
  // čas na zapamatování s ubíhajícím proužkem; jde ukončit dřív
  function watch(sec, body, then) {
    const mine = ++run; let done = false;
    frame(`${body}<div class="bar wait"><i style="animation-duration:${sec}s"></i></div><button class="seal" data-ready>Mám to v hlavě ▸</button>`);
    const go = () => { if (done || mine !== run) return; done = true; then(); };
    $('[data-ready]').onclick = go; setTimeout(go, sec * 1000);
  }
  function result(t, score, body, text) {
    S.scores.push(score); if (t.type === 'kviz') { const s = mini.load(); mini.learned(s, t, score === 1); mini.save(s); } store();
    frame(`${body}<p class="verdict ${score >= 1 ? 'up' : score ? '' : 'down'}">${score >= 1 ? 'Správně!' : score ? 'Zčásti správně.' : 'Tentokrát ne.'}</p>${text ? `<p>${esc(text)}</p>` : ''}<button class="seal stick" data-next>${S.i < S.tasks.length - 1 ? 'Další úloha ▸' : 'Vyhodnotit ▸'}</button>`);
    $('[data-next]').onclick = () => { S.i++; S.i < S.tasks.length ? task() : end(); };
  }

  // --- paměť ---
  function mista(t) {
    watch(t.look, `<p class="ask">Zapamatuj si hlídku na dvoře.</p>${yard(t.size, group(t.size, t.men))}`, () => {
      const got = [], ask = () => {
        const a = t.ask[got.length];
        frame(`<p class="ask">${got.length + 1}. z ${t.ask.length}: ${a.by === 'jméno' ? `Kde stál <b>${a.m.name}</b>?` : `Kde stál ten, kdo měl zbraň <b>${WEAPONS[a.m.arm].name}</b>? <svg viewBox="-17 -21 34 42">${ARM[a.m.arm]}</svg>`}</p>${yard(t.size, got.map(c => mark(t.size, c, 'ym')).join(''))}`);
        all('[data-cell]').forEach(c => c.onclick = () => { got.push(+c.dataset.cell); if (got.length < t.ask.length) return ask(); const right = got.filter((c2, i) => c2 === t.ask[i].cell).length; result(t, right / t.ask.length, yard(t.size, group(t.size, t.men), got.map((c2, i) => mark(t.size, c2, c2 === t.ask[i].cell ? 'yok' : 'yno')).join('') + t.ask.filter((q, i) => got[i] !== q.cell).map(q => mark(t.size, q.cell, 'yok')).join('')), `${right} z ${t.ask.length} míst správně. Zeleně jsou správná místa.`); });
      };
      ask();
    });
  }
  function zmena(t) {
    watch(t.look, `<p class="ask">Dobře si hlídku prohlédni. Potom se něco změní.</p>${yard(t.size, group(t.size, t.men))}`, () => {
      const mine = ++run; frame('<p class="ask">Mrknul jsi…</p><div class="blink"></div>');
      setTimeout(() => {
        if (mine !== run) return;
        frame(`<p class="ask">Co se změnilo? Ťukni na to místo (i prázdné, odkud někdo zmizel).</p>${yard(t.size, group(t.size, t.after))}`);
        all('[data-cell]').forEach(c => c.onclick = () => { const k = +c.dataset.cell, ok = t.cells.includes(k); result(t, ok ? 1 : 0, `<p class="small">Takhle to bylo na začátku:</p>${yard(t.size, group(t.size, t.men), t.cells.map(q => mark(t.size, q, 'yok')).join('') + (ok ? '' : mark(t.size, k, 'yno')))}`, t.why); });
      }, 900);
    });
  }
  const choose = (list, fn, cls = '') => { const h = `<div class="answers ${cls}">${list.map((o, i) => `<button class="opt" data-a="${i}">${esc(o)}</button>`).join('')}</div>`; return [h, () => all('[data-a]').forEach(b => b.onclick = () => fn(+b.dataset.a))]; };
  function hlaseni(t) {
    watch(t.look, `<p class="ask">Zapamatuj si hlášení hlídek.</p>${t.facts.map(f => `<p class="report">${esc(f.text)}</p>`).join('')}`, () => {
      const got = [], ask = () => {
        const a = t.asks[got.length], [html, bind] = choose(a.options, i => { got.push(a.options[i]); if (got.length < t.asks.length) return ask(); const n = got.filter((g, k) => g === t.asks[k].right).length; result(t, n / t.asks.length, t.asks.map((q, k) => `<p class="report"><b>${esc(q.q)}</b><br>${got[k] === q.right ? `✓ ${esc(q.right)}` : `✗ ${esc(got[k])}, správně: <b>${esc(q.right)}</b>`}</p>`).join(''), ''); }, 'two');
        frame(`<p class="ask">${esc(a.q)}</p>${html}`); bind();
      };
      ask();
    });
  }

  // --- logika ---
  function poradi(t) {
    const got = [], row = (ids, cls = '') => `<div class="line ${cls}">${t.men.map((_, i) => `<div>${ids[i] === undefined ? `<span class="slot">${i + 1}</span>` : `<svg viewBox="-24 -22 48 62">${man(t.men[ids[i]], 0, 0)}</svg>`}</div>`).join('')}</div>`;
    const draw = () => {
      frame(`<p class="ask">Kdo kde stojí? Ťukej na jména zleva doprava.</p><ul class="clues">${t.clues.map(c => `<li>${c}</li>`).join('')}</ul>${row(got)}<div class="chips">${t.start.map(i => `<button data-man="${i}" ${got.includes(i) ? 'disabled' : ''}>${t.men[i].name}</button>`).join('')}${got.length ? '<button data-undo>↶ Zpět</button>' : ''}</div>${got.length === t.men.length ? '<button class="seal stick" data-done>Hotovo ▸</button>' : ''}`);
      all('[data-man]').forEach(b => b.onclick = () => { got.push(+b.dataset.man); draw(); });
      if ($('[data-undo]')) $('[data-undo]').onclick = () => { got.pop(); draw(); };
      if ($('[data-done]')) $('[data-done]').onclick = () => { const ok = got.every((g, i) => g === i); result(t, ok ? 1 : 0, `<ul class="clues">${t.clues.map((c, i) => `<li>${c}</li>`).join('')}</ul>${ok ? '' : `<p class="small">Tvoje pořadí:</p>${row(got, 'wrong')}<p class="small">Správně:</p>`}${row(t.men.map((_, i) => i))}`, ''); };
    };
    draw();
  }
  function lhar(t) {
    const says = lies => t.says.map(s => `<p class="report${lies && s.lie ? ' lie' : ''}"><b style="border-color:${s.color}">${s.name}</b> „${esc(s.text)}“${lies && s.lie ? ' <i>lež</i>' : ''}</p>`).join('');
    const [html, bind] = choose(t.where, i => result(t, i === t.answer ? 1 : 0, says(true), t.why), 'two');
    frame(`<p class="ask">${t.lies > 1 ? 'Právě dva z hlídky lžou' : 'Právě jeden z hlídky lže'}. Kde je nepřítel?</p>${says(false)}${html}`); bind();
  }
  function kryt(t) {
    const C = 60, at = c => [c.x * C + C / 2, c.y * C + C / 2], board = (lines, pick) => `<svg class="yard" viewBox="-2 -2 ${t.n * C + 4} ${t.n * C + 4}"><rect width="${t.n * C}" height="${t.n * C}" rx="8" class="yc"/>${Array.from({ length: t.n - 1 }, (_, i) => `<path d="M${(i + 1) * C} 0V${t.n * C}M0 ${(i + 1) * C}H${t.n * C}" class="gr"/>`).join('')}
      ${lines ? t.options.flatMap(o => t.guns.map((g, i) => o.seen[i] ? `<path d="M${at(g)}L${at(o)}" class="shot"/>` : '')).join('') : ''}
      ${t.rocks.map(k => { const [x, y] = at(k); return `<path d="M${x - 25} ${y + 16}L${x - 20} ${y - 13}L${x - 3} ${y - 23}L${x + 19} ${y - 14}L${x + 25} ${y + 14}L${x + 6} ${y + 22}Z" class="rock"/>`; }).join('')}
      ${t.guns.map(k => { const [x, y] = at(k); return `<g>${man({ color: '#2b2622', name: '' }, x - 6, y - 4, 'teppo')}</g>`; }).join('')}
      ${t.options.map((o, i) => { const [x, y] = at(o); return `<g data-o="${i}" class="pick${lines ? i === t.answer ? ' ok' : i === pick ? ' no' : '' : ''}"><circle cx="${x}" cy="${y}" r="20"/><text x="${x}" y="${y + 7}">${'ABCD'[i]}</text></g>`; }).join('')}</svg>`;
    frame(`<p class="ask">Kam se schováš, aby tě ${t.guns.length > 1 ? 'žádný střelec' : 'střelec'} neviděl?</p>${board(false)}<p class="small">Střelci vidí rovně všemi směry, balvan výhled zastaví.</p>`);
    all('[data-o]').forEach(b => b.onclick = () => { const i = +b.dataset.o; result(t, i === t.answer ? 1 : 0, board(true, i), `Bezpečné je místo ${'ABCD'[t.answer]}. Na ostatní vede čára střely.`); });
  }

  // --- znalosti ---
  function kviz(t) {
    const [html, bind] = choose(t.options, i => { const ok = t.options[i] === t.right; result(t, ok ? 1 : 0, `<p class="ask">${esc(t.q)}</p>${ok ? '' : `<p class="report">✗ ${esc(t.options[i])}</p>`}<p class="report">✓ <b>${esc(t.right)}</b></p>`, t.why); });
    frame(`<p class="ask">${esc(t.q)}</p>${html}`); bind();
  }

  function end() {
    const K = S, pct = Math.round(K.scores.reduce((a, b) => a + b, 0) / K.scores.length * 100), s = mini.load(), r = mini.finishRound(s, K.kind, pct, today()); mini.save(s);
    const news = badges().filter(b => !K.had.includes(b)), again = K.kind; hold.clear(K.id); S = null; run++;
    page(`${mini.GAMES[K.kind].icon} ${mini.GAMES[K.kind].sub}`, `<p class="starsbig">${starText(r.stars)}</p><p class="big mid">${pct} %</p>${news.map(n => `<p class="news mid">🎉 Odznak ${esc(n)}</p>`).join('')}
      <div class="stat"><p>🪙 <b>+${r.mon} mon</b> <span class="small">(máš ${s.mon})</span></p>${r.extra ? `<p class="small">Z toho ${r.extra} za dnešní první kolo na ${K.kind === 'mix' ? '★★' : '★★★'}.</p>` : ''}
      ${K.kind !== 'mix' ? `<p>${r.now > r.was ? `⬆ Postupuješ na úroveň <b>${r.now}</b>.` : r.now < r.was ? `⬇ Klesáš na úroveň <b>${r.now}</b>, ať to zase jde.` : `Úroveň <b>${r.now}</b>${r.now < mini.MAX_LEVEL ? ', na další je potřeba aspoň 80 %' : ', výš už to nejde'}.`}</p>` : ''}</div>
      ${r.full ? '' : `<p class="small">Plná odměna je za první ${mini.FULL} kola každé minihry denně, tohle bylo navíc.</p>`}<button class="seal" data-again>Ještě jedno kolo</button><button class="shout" data-back>Zpět na minihry</button>`);
    $('[data-again]').onclick = () => start(again); $('[data-back]').onclick = quit;
  }

  // přehled miniher (vkládá ho menu)
  function overview() {
    const s = mini.load(), now = s.day === today();
    return `<p class="small">Kolo trvá minutu až tři. Těžší je, čím vyšší máš úroveň.</p><p>🪙 <b>${s.mon} mon</b> <span class="small">Utratíš je v editoru Velitele za vzhled.</span></p>
      ${Object.entries(mini.GAMES).map(([k, g]) => `<button class="big-mode" data-mini="${k}"><span class="ico">${g.icon}</span><span><b>${g.name} · ${g.sub}</b><small>${g.info}</small><small>Úroveň ${mini.levelOf(s, k)}${s.best[k] ? ` · nejlíp ${s.best[k]} %` : ''}${now && s.done[k] ? ` · dnes ${s.done[k]}×` : ''}</small></span><em>▸</em></button>`).join('')}
      <p class="small">Mince: ★ 4, ★★ 8, ★★★ 12, na vyšší úrovni víc a ve zkoušce o polovinu víc. Plně platí první ${mini.FULL} kola každé minihry denně. První kolo dne na ★★★ (ve zkoušce stačí ★★) přidá ještě ${mini.DAILY}. Do bitev minihry nezasahují a hodnost se získává jen tam.</p>`;
  }
  return { start, resume, overview, get playing() { return !!S; }, stop() { run++; S = null; } };
}
