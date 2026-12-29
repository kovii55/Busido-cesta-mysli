// Hlavní menu: domů, výběr režimu, pokrok, editor Velitele, minihry a data.
import * as store from './profile.js';
import { NAMES } from './plan.js';
import * as story from './story.js';
import * as mini from './mini.js';
import { createMini } from './miniui.js';
import { newCode, cleanCode } from './net.js';
import { createCloud } from './cloud.js';
import { createAccount } from './accountui.js';
import { FIREBASE } from './firebase.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const MODES = {
  3: ['Šarvátka', '3 na 3', 'Rychlá bitva tří samurajů. Každá zbraň jen jednou.', '⚔️'],
  5: ['Střet', '5 na 5', 'Nové formace, oddíly a víc krytů.', '🏹'],
  10: ['Velká bitva', '10 na 10', 'Všechny formace, tři oddíly a vlny nepřátel.', '🏯'],
};
const SCENES = { ryze: 3, sakura: 4, podzim: 5, bambus: 21, zima: 25 }; // místa, kde má tábor volný výhled

export const campOf = theme => SCENES[theme] ?? 3;

export function createMenu({ root, view, start, startStory, showSettings, scene, meet, startDuel, full }) {
  let net = { state: 'idle' }, call = null, even = true; // hledání soupeře
  let screen = null, size = store.lastMode(), tab = 'helmet', sure = false, note = '', buying = '';
  const earned = () => Object.entries(store.BADGES).filter(([k]) => store.hasBadge(k)).map(([, b]) => `${b[0]} ${b[1]}`);
  const games = createMini({ root, back: () => api.show('mini'), badges: earned, today: () => store.dayOf() });
  // Účet: postup se nahrává sám, v menu se po změně jen překreslí
  let was = '';
  const cloud = createCloud({ config: FIREBASE, store: { data: store.packed, load: store.unpack, fresh: store.isFresh, reset: store.resetAll, brief: store.brief }, idle: () => api.open, changed: st => {
    account.draw(); const now = [st.user?.email, !!st.choice, store.packed()].join('|'); if (now === was) return; was = now;
    if (!api.open) return; view.setLook(store.lookOf(store.profile())); if (['home', 'stats', 'data'].includes(screen)) draw();
  } });
  const account = createAccount({ cloud, redraw: () => api.open && draw() });
  const api = {
    cloud,
    get open() { return screen !== null; },
    get live() { return ['home', 'modes', 'editor'].includes(screen); }, // jen tady je za menu vidět 3D
    area() { const t = root.querySelector('.mtop'), b = root.querySelector('.mbot'); return { top: t?.getBoundingClientRect().bottom ?? 0, bottom: b?.getBoundingClientRect().top ?? innerHeight }; },
    join(code) { api.show('duel'); seek('join', cleanCode(code)); },
    show(s, say) {
      if (s !== 'duel') hang(); else if (say !== undefined || net.state !== 'idle') { hang(); net.say = say; }
      if (screen === null) { const keys = Object.keys(SCENES); scene(SCENES[keys[new Date().getDate() % keys.length]]); }
      if (buying) { buying = ''; view.setLook(store.lookOf(store.profile())); }
      games.stop(); screen = s; sure = false; document.body.classList.add('menu');
      view.cam.mode = s === 'editor' ? 'editor' : 'lobby'; view.cam.turn = s === 'editor' ? 0.35 : 0; view.cam.weapon = store.profile().weapon;
      draw();
    },
    hide() { games.stop(); call = null; net = { state: 'idle' }; screen = null; root.innerHTML = ''; document.body.classList.remove('menu'); view.cam.weapon = null; view.cam.mode = 'follow'; },
  };
  function hang() { call?.stop(); call = null; net = { state: 'idle' }; }
  function seek(mode, code) {
    hang(); net = { state: mode, code };
    call = meet({ mode, code, size, say: what => { net.what = what; draw(); }, fail: t => { hang(); net.say = t; draw(); }, ready: link => { call = null; net = { state: 'met' }; draw(); startDuel(link, size, even); } });
    draw();
  }
  const invite = () => `${location.origin}${location.pathname}#party=${net.code}`;
  const back = title => `<div class="mhead"><button data-go="home">‹ Zpět</button><h2>${title}</h2></div>`;
  const pct = v => v === null || v === undefined ? '–' : Math.round(v) + ' %';

  const tale = () => { const s = story.load(), on = s && s.step !== 'done'; return `<button class="mode tale" data-go="story"><span class="ico">📜</span><span><b>${on ? 'Pokračovat v příběhu' : 'Začít příběh'}</b><small>${on ? story.heading(s) : 'Rozhodnutí, stopy a bitvy, které z nich plynou'}</small></span><em>▸</em></button>`; };
  const pages = {
    duel() {
      const st = net.state, chips = `<div class="chips">${Object.entries(MODES).map(([k, m]) => `<button data-dsize="${k}" class="${+k === size ? 'on' : ''}">${m[1]}</button>`).join('')}</div>`;
      const body = st === 'host' ? `<h3>Tvoje párty (${MODES[size][1]}, ${even ? 'souměrná' : 'různorodá'} mapa)</h3><p>${net.what === 'host' ? 'Pošli kamarádovi tenhle kód a nech hru otevřenou:' : 'Zakládám párty…'}</p>${net.what === 'host' ? `<p class="code">${net.code}</p><button class="shout" data-copy>📋 Zkopírovat odkaz s pozvánkou</button><p class="small" id="copied"></p>` : ''}<button class="shout" data-hang>Zrušit</button>`
        : st === 'join' ? `<p>Připojuji se k párty <b>${esc(net.code)}</b>…</p><button class="shout" data-hang>Zrušit</button>`
        : st === 'random' ? `<p>Hledám soupeře na ${MODES[size][1]}…</p><p class="small">Najdu jen toho, kdo má tohle hledání otevřené ve stejnou chvíli a stejně velkou bitvu. Nech hru otevřenou.</p><button class="shout" data-hang>Zrušit</button>`
        : st === 'met' ? '<p>Soupeř nalezen, připravuji bojiště…</p>'
        : `${net.say ? `<p class="hint">${esc(net.say)}</p>` : ''}${chips}<div class="chips"><button data-even="1" class="${even ? 'on' : ''}">⚖️ Souměrná mapa</button><button data-even="" class="${even ? '' : 'on'}">🏞 Různorodá mapa</button></div>
          <p class="small">${even ? 'Obě strany mají přesně stejný terén, nikdo nemá výhodu.' : 'Každá strana má jiný terén a jiný počet úkrytů, někdy i tvrz. Jedna strana může mít trochu výhodu.'}</p><button class="seal" data-host>Založit párty</button>
          <p class="small">Máš kód od kamaráda? Velikost bitvy i mapu určí on.</p><div class="chips"><input id="code" maxlength="8" placeholder="KÓD" autocomplete="off" autocapitalize="characters"><button data-join>Připojit se</button></div>
          <button class="seal" data-random>Náhodný soupeř</button>
          <p class="small">Mapu určí ten, kdo začal hledat dřív.</p>
          <p class="small">Hraje se přímo mezi oběma zařízeními, takže se dozvědí svoji IP adresu. Jméno ani zprávy se neposílají.</p>`;
      return `<div class="page">${back('Proti hráči')}${body}</div>`;
    },
    story() {
      const s = story.load(), on = s && s.step !== 'done', f = s ?? story.fresh();
      return `<div class="page">${back('Příběh')}<h3>${on || s ? esc(story.heading(f)) : 'Tažení proti klanu Kurogane'}</h3>
        <p class="small">${on ? f.step === 'battle' ? `Čeká tě bitva „${esc(f.battle.title)}“ (${f.battle.size} na ${f.battle.size}).` : 'Čeká tě další scénka.' : 'Šest scének, šest bitev a tři různé konce. Porážkou příběh nekončí, jen se změní.'}</p>
        <button class="seal play" data-story>${on ? 'POKRAČOVAT' : 'ZAČÍT'}</button>
        ${s ? `<div class="stat"><p><b>Čest</b> ${Math.round(f.honor)} – ${story.honorWord(f.honor)}</p><div class="bar"><i style="width:${f.honor}%"></i></div><p class="small">Pověst: ${story.styleOf(f)} · výhry ${f.wins}, prohry ${f.losses}</p></div>
        <div class="stat">${['hattori', 'takeda'].map(id => `<p><b>${NAMES[id]}</b> <span class="small">${story.trustWord(f.allies[id].trust)}${f.allies[id].hurt ? ', raněný (−10 životů)' : ''}</span></p><div class="bar"><i style="width:${f.allies[id].trust}%"></i></div>`).join('')}</div>
        ${f.log.length ? `<h3>Co se stalo</h3><ul class="small">${f.log.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<button class="shout" data-restart>${sure ? 'Opravdu smazat rozehraný příběh?' : 'Začít příběh od začátku'}</button>` : ''}</div>`;
    },
    home() {
      const p = store.profile(), r = store.rank(), [n, vs, , icon] = MODES[size];
      return `<div class="mtop"><button class="fullbtn" data-full title="Celá obrazovka">⛶</button><h1>BUŠIDÓ</h1><p class="sub">Cesta mysli</p>
          <div class="who"><b>${esc(p.name || NAMES.velitel)}</b><span>${r.name} · ${r.points}</span></div>
          <div class="bar"><i style="width:${Math.round(r.part * 100)}%"></i></div><p class="small">${store.todayLine()}</p></div>
        <div class="mbot">${cloud.state.choice ? '<button class="mode tale" data-go="data"><span class="ico">⚠️</span><span><b>Vyber postup</b><small>V účtu a v zařízení je jiný</small></span><em>▸</em></button>' : ''}${tale()}<button class="mode" data-go="modes"><span class="ico">${icon}</span><span><b>${n}</b><small>${vs}</small></span><em>změnit ▸</em></button>
          <button class="seal play" data-play>HRÁT</button>
          <div class="grid"><button data-go="stats">📈<span>Pokrok</span></button><button data-go="editor">🎎<span>Velitel</span></button><button data-go="mini">🧩<span>Minihry</span></button><button data-go="data">⚙️<span>Nastavení</span></button></div></div>`;
    },
    modes() {
      return `<div class="sheet mbot">${back('Vyber režim')}${Object.entries(MODES).map(([k, [n, vs, t, i]]) => `<button class="big-mode${+k === size ? ' on' : ''}" data-size="${k}"><span class="ico">${i}</span><span><b>${n} · ${vs}</b><small>${t}</small></span></button>`).join('')}
        <button class="big-mode" data-go="duel"><span class="ico">🤝</span><span><b>Proti hráči</b><small>S kamarádem přes kód, nebo náhodný soupeř.</small></span></button>
        <button class="big-mode" data-go="story"><span class="ico">📜</span><span><b>Příběh</b><small>Větvené tažení se scénkami mezi bitvami.</small></span></button>
        <button class="big-mode" data-go="mini"><span class="ico">🧩</span><span><b>Minihry</b><small>Krátký trénink paměti, logiky a znalostí s odměnami.</small></span></button></div>`;
    },
    stats() {
      const l = store.battles(), r = store.rank(l), recent = store.recentBattles(l);
      const line = v => { // vývoj průměru, 0–100 %
        if (v.length < 2) return '<p class="small">Křivka se ukáže po druhé bitvě.</p>';
        const x = i => 26 + i / (v.length - 1) * 262, y = q => 74 - q * 0.64;
        return `<svg viewBox="0 0 300 82" role="img" aria-label="Vývoj průměru">${[0, 50, 100].map(q => `<line x1="26" x2="288" y1="${y(q)}" y2="${y(q)}" class="gl"/><text x="21" y="${y(q) + 3}" text-anchor="end" class="ax">${q}</text>`).join('')}<polyline points="${v.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(' ')}" class="ln"/><circle cx="${x(v.length - 1)}" cy="${y(v.at(-1))}" r="3.5" class="pt"/></svg>`;
      };
      const bars = g => {
        const d = [...g.days.slice(-9), ...(g.today === null ? [] : [{ d: 'dnes', avg: g.today }])];
        if (!d.length) return '<p class="small">Zatím žádný výsledek v řadě.</p>';
        const w = Math.min(30, 270 / d.length - 6), step = Math.min(44, 280 / d.length);
        return `<svg viewBox="0 0 300 92" role="img" aria-label="Denní průměry">${d.map((q, i) => { const h = Math.max(2, q.avg * 0.58), x = 10 + i * step; return `<rect x="${x}" y="${74 - h}" width="${w}" height="${h}" rx="3" class="${q.d === 'dnes' ? 'now' : 'day'}"/><text x="${x + w / 2}" y="${70 - h}" text-anchor="middle" class="ax">${Math.round(q.avg)}</text><text x="${x + w / 2}" y="87" text-anchor="middle" class="ax">${q.d === 'dnes' ? 'dnes' : +q.d.slice(8) + '. ' + +q.d.slice(5, 7) + '.'}</text>`; }).join('')}</svg>`;
      };
      const box = ([k, n]) => { const g = store.improvement(k, l); return `<div class="stat"><b>${n}</b> <span class="num">${pct(g.avg)}</span> <span class="small">z ${g.n} ${g.n === 1 ? 'bitvy' : 'bitev'}</span>${line(g.line)}</div>`; };
      const prog = ([k, n]) => { const g = store.progress(k, l); const how = g.value === null ? 'Dnes ještě nemáš výsledek.' : g.days.length ? `${pct(g.today)} dnes × součet předchozích dnů ${Math.round(g.sum)} %` : 'První den řady. Od zítřka se dnešní průměr začne násobit.'; return `<div class="stat"><b>${n}</b> <span class="num">${pct(g.value)}</span><p class="small">${how}</p>${bars(g)}</div>`; };
      return `<div class="page">${back('Pokrok')}
        <h3>${r.name}</h3><div class="bar"><i style="width:${Math.round(r.part * 100)}%"></i></div><p class="small">${r.next ? `Máš ${r.points} bodů cti, do hodnosti ${r.next} chybí ${r.need}.` : `Nejvyšší hodnost, ${r.points} bodů cti.`}</p>
        <p class="small">Výhra čest přidá, prohra ubere, a když jí ubude moc, hodnost klesne. Čím vyšší hodnost, tím méně dá výhra a tím víc bolí prohra. Lepší Paměť a Logika zvyšují zisk a zmírňují ztrátu. Ašigaru o nic nepřichází. Odemčený vzhled ti zůstane.</p>
        <h3>Zlepšení</h3><p class="small">Průměr všech bitev od posledního vynulování.</p>${store.CATS.map(box).join('')}<button class="shout" data-reset>${sure ? 'Opravdu začít počítat od nuly?' : 'Vynulovat zlepšení'}</button>
        <h3>Postup</h3><p class="small">Dnešní průměr násobený součtem průměrů z předchozích dnů, dokud řada není přerušená.</p>${store.CATS.map(prog).join('')}
        <h3>Minihry</h3><div class="stat">${Object.entries(mini.GAMES).map(([k, g]) => { const m = mini.load(); return `<p>${g.icon} <b>${g.name}</b> <span class="small">úroveň ${mini.levelOf(m, k)}, ${m.rounds[k] ? `nejlíp ${m.best[k]} %, odehraných kol ${m.rounds[k]}` : 'zatím nehráno'}</span></p>`; }).join('')}</div>
        <h3>Odznaky</h3><div class="badges">${Object.entries(store.BADGES).map(([k, [i, n, t]]) => `<div class="${store.hasBadge(k, l) ? '' : 'off'}"><span>${i}</span><b>${n}</b><small>${t}</small></div>`).join('')}</div>
        <h3>Poslední bitvy</h3>${recent.length ? `<table>${recent.slice(-12).reverse().map(b => `<tr><td>${+b.d.slice(8)}. ${+b.d.slice(5, 7)}.</td><td>${b.story ? '📜 ' : ''}${b.size} na ${b.size}</td><td>${b.win === null ? '' : b.win ? 'výhra' : 'prohra'}</td><td>P ${pct(b.memory)}</td><td>L ${pct(b.logic)}</td><td>${b.top ? '−50 %' : ''}</td></tr>`).join('')}</table>` : '<p class="small">Zatím žádná. Seznam se vyprázdní, když den vynecháš.</p>'}</div>`;
    },
    editor() {
      const p = store.profile(), l = store.battles(), part = store.PARTS[tab];
      return `<div class="mtop slim">${back('Velitel')}</div><div class="mbot sheet"><p class="small">Otáčej postavou tažením prstu. 🪙 ${mini.load().mon} mon z miniher.</p>
        <label>Jméno<input id="nm" maxlength="18" value="${esc(p.name)}" placeholder="Velitel"></label>
        <div class="chips tabs2">${Object.entries(store.PARTS).map(([k, q]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${q.name}</button>`).join('')}</div>
        <div class="opts">${Object.entries(part.of).map(([k, [n, color, need]]) => { const lock = store.lockOf(need, l, tab, k), price = lock ? store.priceOf(need) : 0; return `<button ${price ? `data-buy="${k}"` : `data-opt="${k}"`} class="${p[tab] === k ? 'on' : ''}" ${lock && !price ? 'disabled' : ''}>${color ? `<i style="background:${color}"></i>` : ''}${n}${price ? `<small>${buying === tab + k ? mini.load().mon >= price ? `Koupit za ${price} mon?` : `Chybí ti ${price - mini.load().mon} mon` : `🪙 ${price} mon`}</small>` : lock ? `<small>🔒 ${lock}</small>` : ''}</button>`; }).join('')}</div>
        ${note ? `<p class="small">${esc(note)}</p>` : ''}</div>`;
    },
    mini() {
      return `<div class="page">${back('Minihry')}${games.overview()}</div>`;
    },
    data() {
      return `<div class="page">${back('Nastavení')}<h3>Umělá inteligence</h3><p class="small">Vymýšlí hlášení zvědů a záměr nepřítele, rozumí rozkazům, ptá se na paměť a hodnotí. Bez ní hra funguje, ale jednodušeji.</p><button class="seal" data-ai>Nastavení AI a test spojení</button>
        <h3>Celá obrazovka</h3><p class="small">Tlačítko ⛶ schová řádek prohlížeče. Natrvalo: v Chromu otevři nabídku ⋮ a dej „Přidat na plochu“ (Instalovat). Hra se pak spouští z plochy jako aplikace.</p>
        <h3>Účet</h3><div id="ucet"></div>
        ${cloud.signed ? '' : `<h3>Záloha postupu</h3><p class="small">Výsledky, odznaky, příběh a vzhled Velitele jsou uložené jen v tomhle prohlížeči. API klíč v záloze není.</p>
        <button class="shout" data-export>⬇ Uložit zálohu (JSON)</button><button class="shout" data-import>⬆ Nahrát zálohu</button><input type="file" id="file" accept=".json,application/json" hidden><p class="small" id="dataNote">${esc(note)}</p>
        <h3>Začít od nuly</h3><p class="small">Smaže výsledky, hodnost, odznaky, příběh, minihry i vzhled Velitele. Nastavení AI zůstane.</p><button class="shout" data-wipe>${sure ? 'Opravdu smazat všechno? Nejde to vrátit' : 'Smazat celý postup'}</button>`}</div>`;
    },
  };

  function draw() {
    const old = root.querySelector('.opts, .page, .sheet')?.scrollTop ?? 0;
    root.innerHTML = pages[screen](); root.className = screen;
    const box = root.querySelector('.opts, .page, .sheet'); if (box && root.dataset.last === screen) box.scrollTop = old;
    root.dataset.last = screen;
    const on = (q, fn) => root.querySelectorAll(q).forEach(b => b.onclick = () => fn(b));
    on('[data-go]', b => { note = ''; account.leave(); api.show(b.dataset.go); });
    on('[data-mini]', b => games.start(b.dataset.mini));
    on('[data-play]', () => start(size)); on('[data-story]', startStory);
    on('[data-restart]', () => { if (!sure) { sure = true; return draw(); } sure = false; story.save(null); draw(); });
    on('[data-size]', b => { size = +b.dataset.size; store.saveMode(size); api.show('home'); });
    on('[data-reset]', () => { if (!sure) { sure = true; return draw(); } sure = false; store.resetImprovement(); draw(); });
    on('[data-buy]', b => { // první ťuknutí ukáže na postavě, jak to vypadá, druhé koupí
      const k = b.dataset.buy, price = store.priceOf(store.PARTS[tab].of[k][2]);
      if (buying !== tab + k) { buying = tab + k; view.setLook(store.lookOf({ ...store.profile(), [tab]: k })); return draw(); }
      if (!mini.buy(store.goods(tab, k), price)) return;
      buying = ''; const p = store.profile(); p[tab] = k; store.saveProfile(p); view.setLook(store.lookOf(p)); draw();
    });
    on('[data-tab]', b => { buying = ''; view.setLook(store.lookOf(store.profile())); tab = b.dataset.tab; view.cam.turn = ['back', 'mon', 'monColor'].includes(tab) ? Math.PI + 0.35 : 0.35; draw(); });
    on('[data-opt]', b => { buying = ''; const p = store.profile(); p[tab] = b.dataset.opt; store.saveProfile(p); view.cam.weapon = p.weapon; view.setLook(store.lookOf(p)); draw(); });
    const acc = root.querySelector('#ucet'); if (acc) account.attach(acc);
    on('[data-wipe]', () => { if (!sure) { sure = true; return draw(); } sure = false; if (cloud.signed) return; store.resetAll(); note = 'Postup je smazaný, začínáš od nuly.'; view.setLook(store.lookOf(store.profile())); draw(); });
    on('[data-ai]', showSettings); on('[data-full]', full);
    on('[data-dsize]', b => { size = +b.dataset.dsize; draw(); });
    on('[data-even]', b => { even = !!b.dataset.even; draw(); });
    on('[data-host]', () => seek('host', newCode())); on('[data-random]', () => seek('random'));
    on('[data-hang]', () => { hang(); draw(); });
    on('[data-join]', () => { const c = cleanCode(root.querySelector('#code').value); if (c.length === 6) seek('join', c); else { net.say = 'Kód má šest znaků.'; draw(); } });
    on('[data-copy]', async () => { try { await navigator.clipboard.writeText(invite()); root.querySelector('#copied').textContent = 'Zkopírováno. Pošli odkaz kamarádovi.'; } catch { root.querySelector('#copied').textContent = invite(); } });
    on('[data-export]', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.exportData()], { type: 'application/json' })); a.download = `busido-zaloha-${store.dayOf()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      root.querySelector('#dataNote').textContent = 'Záloha uložena mezi stažené soubory.';
    });
    on('[data-import]', () => root.querySelector('#file').click());
    const file = root.querySelector('#file'), nm = root.querySelector('#nm');
    if (file) file.onchange = async () => {
      if (!file.files[0]) return;
      try { const n = store.importData(await file.files[0].text()); note = `Nahráno: ${n} bitev. Původní postup v tomhle prohlížeči byl nahrazen.`; view.setLook(store.lookOf(store.profile())); } catch (e) { note = e.message; }
      draw();
    };
    if (nm) nm.oninput = () => { const p = store.profile(); p.name = nm.value.trim(); store.saveProfile(p); };
  }
  return api;
}
