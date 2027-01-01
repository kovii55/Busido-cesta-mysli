// Obrazovka turnaje: nastavení proti botům, strom, postupné odhalování výsledků, pohár
import * as C from './cup.js';
import { REST } from './cupnet.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'busido.turnaj', BW = 80, GAP = 8, BH = 30, LV = 62, CELL = 22;
const cut = (t, n = 10) => t.length > n ? t.slice(0, n - 1) + '…' : t;
export const SIZE = { 3: '3 na 3', 5: '5 na 5', 10: '10 na 10', 0: '🎲 náhodně' };
const WHY = { 1: 'v boji déle než 10 sekund bez spojení', 2: 'nenastoupil k zápasu do 30 sekund', 3: 'odešel' };
// Jedna věc k nastavení = jedna sekce s nadpisem
export const section = (title, body, hint = '') => `<section class="sec"><h3>${title}</h3>${body}${hint ? `<p class="small">${hint}</p>` : ''}</section>`;
export const SEC = { size: '⚔️ Kolik proti kolika', map: '🗺 Mapa', maps: '🗺 Mapy', time: '⏳ Čas na rozkaz', rated: '🏅 Hodnocení', how: '📖 Jak se turnaj hraje' };
// Popis kola „každý s každým“, dokud se v něm má ještě něco hrát (nebo teprve přijde)
export function aboutRound(cup) {
  if (cup.won !== null) return ''; const now = cup.rounds.at(-1), open = now.t === 'rr', later = C.plan(now.in.length).slice(1).some(n => n % 2 && n > 1); if (!open && !later) return '';
  return `<section class="sec rule"><h3>🔄 Kolo „každý s každým“</h3><p class="small">${open ? `Odehráno ${now.m.filter(m => m.w !== null).length} z ${now.m.length} zápasů.` : 'Přijde na řadu později, až vás zbude lichý počet.'}</p><ul class="small"><li>Každý si zahraje jednou proti každému.</li><li>Kdo má na konci nejmíň výher, vypadne. Ostatní postupují. Při shodě rozhodne, komu v zápasech zbylo víc životů.</li><li>Když někdo vypadne dřív (v boji je 10 s bez spojení, nenastoupí do 30 s, nebo odejde), kolo hned končí a ostatní postupují.</li></ul></section>`;
}
export const teamsText = n => `${n} ${n < 5 ? 'týmy' : 'týmů'}`;

// Strom roste zdola nahoru: dole všechny týmy, nahoře vítěz. fresh = právě odhalený zápas { r, i }
export function drawTree(cup, { me = null, fresh = null, focus = null } = {}) {
  const real = cup.rounds.map(R => R.in.length), counts = cup.won !== null ? [...real, 1] : [...real, ...C.plan(real.at(-1)).slice(1)], n = counts.length, panel = k => 20 + k * CELL, hOf = r => counts[r] % 2 && counts[r] > 1 ? panel(counts[r]) + 44 + BH : LV;
  const wide = Math.max(...counts.map((k, r) => k % 2 && k > 1 && r < n ? 96 + k * CELL + 40 : 0), 0), W = Math.max(counts[0] * (BW + GAP) + GAP, wide + 16, 300);
  const xs = [Array.from({ length: counts[0] }, (_, i) => (W - counts[0] * (BW + GAP) + GAP) / 2 + i * (BW + GAP) + BW / 2)];
  for (let r = 1; r < n; r++) { const p = xs[r - 1], k = counts[r]; xs.push(counts[r - 1] % 2 ? Array.from({ length: k }, (_, i) => { const lo = p[0] + (p.at(-1) - p[0]) * 0.5 / p.length, hi = p.at(-1) - (p.at(-1) - p[0]) * 0.5 / p.length; return k === 1 ? (lo + hi) / 2 : lo + (hi - lo) * i / (k - 1); }) : Array.from({ length: k }, (_, i) => (p[2 * i] + p[2 * i + 1]) / 2)); }
  const ys = Array(n); let y = 34; for (let r = n - 1; r >= 0; r--) { ys[r] = y; if (r) y += hOf(r - 1); } const H = y + BH / 2 + 8;
  let lines = '', gold = '', boxes = '', extra = '', at = null;
  const same = (m, r, i) => m && m.r === r && m.i === i;
  for (let r = 0; r < n; r++) {
    const R = cup.rounds[r], last = r === n - 1, list = last ? (cup.won === null ? [null] : [cup.won]) : R?.in ?? Array(counts[r]).fill(null), next = R && C.through(cup, r), gone = R ? C.fell(cup, r) : [], off = t => t !== null && cup.away[t] !== undefined;
    // kdo je v kole už jistý, i když ještě není dohrané: vítězové dvojic se do dalšího řádku píšou hned
    const early = !last && !R && r > 0 && cup.rounds[r - 1]?.t === 'ko' ? cup.rounds[r - 1].m.map(m => m.w) : null;
    (early ?? list).forEach((t, i) => {
      const x = xs[r][i], k = t === null ? null : cup.teams[t], m = R?.m.findIndex(q => q.a === t || q.b === t), M = R?.t === 'ko' ? R.m[m] : null, lost = (M && M.w !== null && M.w !== t) || (t !== null && (gone.includes(t) || (off(t) && !last && r === cup.rounds.length - 1))), won = last ? t !== null : M?.w === t || (next?.includes(t) && R.t === 'rr');
      boxes += `<g class="tm${k ? '' : ' empty'}${t !== null && t === me ? ' me' : ''}${lost ? ' lost' : ''}${won ? ' won' : ''}${last && t !== null ? ' champ' : ''}"><rect x="${x - BW / 2}" y="${ys[r] - BH / 2}" width="${BW}" height="${BH}" rx="7"/><text x="${x}" y="${ys[r] + 4.5}">${k ? esc(cut(k.n)) : '?'}</text></g>`;
      if (last && t !== null) extra += `<text class="crown" x="${x}" y="${ys[r] - BH / 2 - 3}">🏆</text>`;
    });
    if (last) break;
    const top = ys[r] - BH / 2, up = ys[r + 1] + BH / 2;
    if (counts[r] % 2) { // každý s každým: tabulka vzájemných zápasů
      const k = counts[r], w = 96 + k * CELL + 40, x0 = (xs[r][0] + xs[r].at(-1)) / 2 - w / 2, h = panel(k), y0 = up + 22, table = R ? Object.fromEntries(C.standings(cup, r).map(s => [s.team, s])) : null;
      for (const x of xs[r]) { const e = Math.max(x0 + 8, Math.min(x0 + w - 8, x)); lines += `<path d="M${x} ${top}V${(top + y0 + h) / 2}H${e}V${y0 + h}"/>`; }
      xs[r + 1].forEach((x, i) => { const e = Math.max(x0 + 8, Math.min(x0 + w - 8, x)), d = `M${e} ${y0}V${(y0 + up) / 2}H${x}V${up}`; lines += `<path d="${d}"/>`; if (next?.[i] !== undefined) gold += `<path d="${d}"/>`; });
      extra += `<g class="rr"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="8"/><text class="cap" x="${x0 + 8}" y="${y0 + 14}">Každý s každým</text><text class="cap r" x="${x0 + w - 8}" y="${y0 + 14}">výhry</text>${Array.from({ length: k }, (_, j) => `<text class="cap mid" x="${x0 + 96 + j * CELL + (CELL - 3) / 2}" y="${y0 + 14}">${j + 1}</text>`).join('')}`;
      (R?.in ?? Array(k).fill(null)).forEach((t, i) => {
        const yy = y0 + 20 + i * CELL + CELL / 2; extra += `<text class="nm${t !== null && t === me ? ' me' : ''}${t !== null && (gone.includes(t) || off(t)) ? ' lost' : ''}" x="${x0 + 8}" y="${yy + 4}">${i + 1}. ${t === null ? '?' : esc(cut(cup.teams[t].n, 9))}</text>`;
        for (let j = 0; j < k; j++) {
          const cx = x0 + 96 + j * CELL, o = R?.in[j], mi = R && t !== o ? R.m.findIndex(q => (q.a === t && q.b === o) || (q.a === o && q.b === t)) : -1, q = R?.m[mi], hot = mi >= 0 && (same(fresh, r, mi) || same(focus, r, mi));
          if (hot && !at) at = { x: x0 + w / 2, y: y0 + h / 2 };
          extra += `<rect class="cell${i === j ? ' self' : ''}${hot ? ' hot' : ''}${q?.w === t && t !== undefined && q ? ' win' : q && q.w !== null ? ' loss' : ''}" x="${cx}" y="${yy - CELL / 2 + 1.5}" width="${CELL - 3}" height="${CELL - 3}" rx="3"/>${q && q.w !== null ? `<text class="mark${hot ? ' pop' : ''}" x="${cx + (CELL - 3) / 2}" y="${yy + 4}">${q.w === t ? '✓' : '✗'}</text>` : ''}`;
        }
        extra += `<text class="nm r" x="${x0 + w - 12}" y="${yy + 4}">${table && t !== null ? table[t].wins : ''}${t !== null && (gone.includes(t) || off(t)) ? ' ✗' : ''}</text>`;
      });
      extra += '</g>';
    } else for (let i = 0; i < counts[r] / 2; i++) {
      const a = xs[r][2 * i], b = xs[r][2 * i + 1], c = xs[r + 1][i], mid = (top + up) / 2, M = R?.m[i], hot = same(fresh, r, i), now = same(focus, r, i);
      lines += `<path d="M${a} ${top}V${mid}H${b}V${top}M${c} ${mid}V${up}"/>`;
      if (M && M.w !== null) gold += `<path class="${hot ? 'grow' : ''}" pathLength="1" d="M${M.w === M.a ? a : b} ${top}V${mid}H${c}V${up}"/>`;
      if (hot || now) at = { x: c, y: (ys[r] + ys[r + 1]) / 2 };
      if (now) extra += `<rect class="spot" x="${a - BW / 2 - 4}" y="${ys[r] - BH / 2 - 4}" width="${b - a + BW + 8}" height="${BH + 8}" rx="10"/>`;
      if (M && !cup.size) extra += `<g class="vs"><rect x="${c - 19}" y="${mid - 8}" width="38" height="16" rx="8"/><text x="${c}" y="${mid + 4}">${M.s} v ${M.s}</text></g>`;
    }
  }
  const mine = me !== null && !at ? xs[0][cup.rounds[0].in.indexOf(me)] : null;
  return { html: `<svg class="tree" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Strom turnaje"><g class="ln">${lines}</g><g class="ln gold">${gold}</g>${boxes}${extra}</svg>`, at: at ?? (mine ? { x: mine, y: ys[0] } : { x: W / 2, y: H }), w: W, h: H };
}
// Pohár pro vítěze turnaje
const POHAR = `<svg class="pohar" viewBox="0 0 120 140" width="150" height="175" aria-hidden="true"><defs><linearGradient id="zl" x1="0" x2="1"><stop offset="0" stop-color="#b98322"/><stop offset=".35" stop-color="#ffe9a6"/><stop offset=".6" stop-color="#e2ad3f"/><stop offset="1" stop-color="#8f5f14"/></linearGradient></defs><g stroke="#5e3d0c" stroke-width="2" stroke-linejoin="round"><path d="M28 26C4 22 4 60 36 64M92 26c24-4 24 34-8 38" fill="none" stroke="url(#zl)" stroke-width="8" stroke-linecap="round"/><path d="M26 14h68c0 40-10 62-26 68v14h-16V82C36 76 26 54 26 14z" fill="url(#zl)"/><path d="M44 96h32l5 14H39z" fill="url(#zl)"/><rect x="30" y="110" width="60" height="18" rx="3" fill="#5a1f25"/><ellipse cx="60" cy="14" rx="34" ry="5" fill="#7a5113"/></g><g fill="none" stroke="#7a5113" stroke-width="3"><circle cx="60" cy="44" r="13"/><path d="M50 50q10-14 20 0M53 41h14"/></g></svg>`;

// open() = která obrazovka je otevřená, fight(zápas) spustí bitvu
export function createCup({ store, open, show, home, fight, party }) {
  let set = { size: 3, even: true, wins: 3 }, S = null, timer = 0, sure = '', quick = false; // S = { cup, me, kind, fresh, focus, call, seen }
  const save = () => { try { S?.kind === 'bots' && S.cup ? localStorage.setItem(KEY, JSON.stringify({ cup: S.cup, me: S.me })) : localStorage.removeItem(KEY); } catch {} };
  const saved = () => { try { const o = JSON.parse(localStorage.getItem(KEY)), cup = C.safeCup(o?.cup); return cup?.kind === 'bots' && cup.teams[o.me]?.me && cup.won === null && C.outOf(cup, o.me) === null ? { cup, me: o.me } : null; } catch { return null; } };
  const chips = (key, l, now) => `<div class="chips">${l.map(([v, n]) => `<button data-cset="${key}:${v}" class="${String(now) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const over = () => !S || S.cup.won !== null || (S.me !== null && C.outOf(S.cup, S.me) !== null);

  function setupHtml() {
    const old = saved();
    if (old) return `<p><b>Máš rozehraný turnaj</b></p><p class="small">${teamsText(old.cup.teams.length)}, ${C.roundName(old.cup, old.cup.rounds.length - 1)}.</p><button class="seal" data-cup="resume">Pokračovat v turnaji</button><button class="shout" data-cup="forget">${sure === 'forget' ? 'Opravdu opustit? Nic neztratíš' : 'Opustit ho a začít nový'}</button>`;
    return `${section(SEC.size, chips('size', [[3, '3 na 3'], [5, '5 na 5'], [10, '10 na 10'], [0, '🎲 Náhodně']], set.size))}
      ${section(SEC.maps, chips('even', [[1, '⚖️ Souměrné'], ['', '🏞 Různorodé']], set.even ? 1 : ''), set.even ? 'Obě strany mají stejný terén.' : 'Každá strana má jiný terén a jiný počet úkrytů.')}
      ${section('🏆 Kolik kol musíš vyhrát', chips('wins', C.ROUNDS.map(k => [k, `${k} (${teamsText(2 ** k)})`]), set.wins))}
      <section class="sec"><h3>${SEC.how}</h3><p class="small">Kdo prohraje, vypadne. Bitvy jsou domluvené, takže na průzkum bojiště je jen chvilka a hlášení bude málo. Paměťové otázky v turnaji nejsou, po bitvě se hodnotí jen Logika a body cti se v turnaji nezískávají ani neztrácejí.</p></section>
      <button class="seal" data-cup="start">Potvrdit a začít turnaj</button>`;
  }
  const status = () => {
    const { cup, me } = S, r = cup.rounds.length - 1, name = cup.won !== null ? 'konec' : C.roundName(cup, r);
    let t = '';
    if (cup.won !== null) t = cup.won === me ? '🏆 Vyhrál jsi celý turnaj!' : `Turnaj vyhrál ${S.kind === 'bots' ? 'tým ' : ''}${esc(cup.teams[cup.won].n)}.`;
    else if (S.kind === 'bots' && over()) t = '';
    else if (S.call) t = `<b>Teď hraješ ty:</b> proti ${S.kind === 'bots' ? 'týmu' : 'hráči'} ${esc(cup.teams[S.call.foe].n)}, ${S.call.s} na ${S.call.s}${S.kind === 'bots' ? `. <span id="cupWait">${waits()}</span>` : `. <span>${esc(S.note ?? '')}</span>`}`;
    else if (S.kind === 'bots') t = 'Hrají ostatní týmy…';
    else t = S.cut ? 'Spojení s party skončilo, další výsledky už se neukážou.' : S.note ?? '';
    const out = me === null ? null : C.outOf(cup, me);
    if (out !== null) { const R = cup.rounds[out], m = R.t === 'ko' && R.m.find(q => q.a === me || q.b === me); t = `Vypadl jsi: ${WHY[cup.away[me]] ?? C.roundName(cup, out)}${m && !cup.away[me] ? `, dál postoupil ${S.kind === 'bots' ? 'tým ' : ''}${esc(cup.teams[m.w].n)}` : ''}.${t && S.kind !== 'bots' ? ` ${t}` : ''}`; }
    const now = cup.rounds.at(-1), prev = cup.rounds.at(-2), away = Object.keys(cup.away).map(Number).filter(k => k !== me && now.in.includes(k)), cutShort = prev?.x?.length && prev.m.some(m => m.w === null) ? `<p class="small">Kolo „každý s každým“ skončilo dřív, ostatní postupují.</p>` : '', lost = [...(cutShort ? prev.x.filter(k => k !== me) : []), ...away];
    return `<p class="small">${cup.size ? SIZE[cup.size] : 'Náhodná velikost bitev'} · ${cup.even ? 'souměrné' : 'různorodé'} mapy · <b>${name}</b></p><p class="now">${t}</p>${cutShort}${lost.map(k => `<p class="small">${esc(cup.teams[k].n)} vypadl z turnaje: ${WHY[cup.away[k]]}.</p>`).join('')}${aboutRound(cup)}`;
  };
  const waits = () => `Začne za ${Math.max(0, Math.ceil(((S.goAt ?? Date.now()) - Date.now()) / 1000))} s.`;
  setInterval(() => { const el = S?.call && S.kind === 'bots' && document.getElementById('cupWait'); if (el) el.textContent = waits(); }, 500);
  function buttons() {
    const { cup, me } = S, done = over();
    if (S.kind === 'bots') return `${S.call ? '<button class="seal" data-cup="go">⚔️ Do boje</button>' : !done ? `<button class="shout" data-cup="fast">${quick ? '▶ Normální rychlost' : '⏩ Rychleji'}</button>` : ''}${done ? `<button class="seal" data-cup="quit" data-now="1">${cup.won === me ? 'Odejít do menu' : 'Odejít z turnaje'}</button>` : `<button class="shout" data-cup="quit">${sure === 'quit' ? 'Opravdu opustit? Nic neztratíš' : 'Opustit turnaj'}</button>`}`;
    return done || me === null || S.cut ? '<button class="seal" data-cup="menu">Odejít do menu</button>' : `<button class="shout" data-cup="quit">${sure === 'quit' ? 'Opravdu opustit? Tvůj tým vypadne' : 'Opustit turnaj'}</button>`;
  }
  const trophy = () => S?.pop ? `<div class="vitez"><div>${POHAR}<h2>Vítěz turnaje!</h2><p>${esc(S.cup.teams[S.cup.won].n)} vyhrál celý turnaj.</p><button class="seal" data-cup="${S.kind === 'bots' ? 'quit' : 'menu'}" data-now="1">Odejít do menu</button></div></div>` : '';
  const page = () => S ? `<div class="page cupage"><div class="mhead"><h2>🏆 Turnaj</h2></div><div id="cupTop">${status()}</div><div id="cupMap"></div><div id="cupBot">${buttons()}</div><div id="cupPop">${trophy()}</div></div>` : `<div class="page"><p>Turnaj už skončil.</p><button class="seal" data-go="home">Do menu</button></div>`;

  const box = () => document.getElementById('cupMap');
  function draw(jump = false) { // překreslí jen strom a texty, posun stromu zůstane
    const el = box(); if (!el || !S) return;
    const T = drawTree(S.cup, { me: S.me, fresh: S.fresh, focus: S.call ?? S.focus });
    el.innerHTML = T.html; document.getElementById('cupTop').innerHTML = status(); document.getElementById('cupBot').innerHTML = buttons(); document.getElementById('cupPop').innerHTML = trophy(); wire(el.closest('.cupage'));
    if (S.fresh || S.call || jump) el.scrollTo({ left: T.at.x - el.clientWidth / 2, top: T.at.y - el.clientHeight / 2, behavior: jump ? 'auto' : 'smooth' });
  }
  // --- proti botům: výsledky se odhalují zleva doprava, na řadě hráče začne jeho bitva ---
  function advance() {
    if (!S || S.kind !== 'bots' || open() !== 'strom') return;
    const { cup, me } = S; S.fresh = null; S.call = null;
    if (cup.won !== null || over()) { save(); if (cup.won === me && !S.pop) later(() => { if (open() === 'strom' && S) { S.pop = true; localStorage.removeItem(KEY); draw(); } }, 900); else localStorage.removeItem(KEY); return draw(); }
    const m = C.nextMatch(cup);
    if (m.a === me || m.b === me) { S.call = C.matchOf(cup, me); const ms = Math.max(quick ? 1500 : 3200, REST - Date.now() + S.since); S.goAt = Date.now() + ms; draw(); return later(go, ms); } // na stromu je hráč aspoň 10 sekund
    C.playBots(cup, m.r, m.i); S.fresh = { r: m.r, i: m.i }; save(); draw(); later(advance, quick ? 260 : 900);
  }
  function go() {
    const m = S?.call; if (!m || open() !== 'strom') return; clearTimeout(timer); S.call = null; const { cup, me } = S;
    fight({ kind: 'bots', size: m.s, even: cup.even, seed: C.seedOf(cup, m.r, m.i), foe: cup.teams[m.foe].n, title: `Turnaj: ${C.roundName(cup, m.r)}`, done: (win, mine, his) => { if (!S || S.cup !== cup) return; C.record(cup, m.r, m.i, win ? me : m.foe, m.a === me ? [mine, his] : [his, mine]); S.fresh = { r: m.r, i: m.i }; save(); }, leave: () => { S = null; save(); } });
  }
  function begin(o, kind) { S = { ...o, kind, fresh: null, call: null, pop: false }; save(); view(); }
  function view() { sure = ''; if (S) S.since = Date.now(); show('strom'); draw(true); if (S?.kind === 'bots') later(advance, S.fresh ? 1500 : 1300); }

  const acts = {
    start: () => { const { cup, me } = C.botCup({ ...set, name: store.profile().name || 'Tvůj tým' }); begin({ cup, me }, 'bots'); },
    resume: () => { const o = saved(); if (o) begin(o, 'bots'); else show('turnaj'); },
    forget: () => { if (sure !== 'forget') { sure = 'forget'; return show('turnaj'); } sure = ''; localStorage.removeItem(KEY); show('turnaj'); },
    go: () => go(), fast: () => { quick = !quick; draw(); },
    quit: b => { if (!b.dataset.now && sure !== 'quit') { sure = 'quit'; draw(); return setTimeout(() => { if (sure === 'quit') { sure = ''; draw(); } }, 3000); } clearTimeout(timer); sure = ''; const kind = S?.kind; S = null; save(); if (kind === 'players') party.quitCup(); home(); },
    menu: () => { clearTimeout(timer); S = null; home(); },
  };
  function wire(el) {
    if (!el) return;
    el.querySelectorAll('[data-cup]').forEach(b => b.onclick = () => acts[b.dataset.cup](b));
    el.querySelectorAll('[data-cset]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.cset.split(':'); set = { ...set, [k]: k === 'even' ? !!v : +v }; show('turnaj'); });
  }
  return {
    setup: () => setupHtml(), page, wire: root => { wire(root); if (S && box() && !box().firstChild) draw(true); },
    // po bitvě zpátky na strom
    back() { if (!S) return home(); view(); },
    get on() { return !!S; }, get kind() { return S?.kind; },
    // turnaj hráčů: stav drží party, tady se jen ukazuje
    watch(cup, me, note) { S = { cup, me, kind: 'players', fresh: null, call: null, focus: null, note, pop: false }; view(); },
    update(cup, note, call = null) {
      if (!S || S.kind !== 'players') return; const old = S.cup, fresh = cup.rounds.flatMap((R, r) => R.m.map((m, i) => ({ r, i, m }))).filter(q => q.m.w !== null && (old.rounds[q.r]?.m[q.i]?.w ?? null) === null).at(-1);
      const news = !!fresh || note !== S.note || JSON.stringify(call) !== JSON.stringify(S.call) || cup.rev !== old.rev; Object.assign(S, { cup, note, call }); if (fresh) S.fresh = { r: fresh.r, i: fresh.i };
      if (open() === 'strom' && news) draw(); if (cup.won !== null && cup.won === S.me && !S.pop && !S.cheer && open() === 'strom') { S.cheer = true; later(() => { if (S) { S.pop = true; if (open() === 'strom') draw(); } }, 1500); }
    },
    lost() { if (!S) return; S.cut = true; if (open() === 'strom') draw(); }, // party skončila nebo vypadlo spojení

  };
}
