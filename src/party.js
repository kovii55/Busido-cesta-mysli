// Party pro 2 až 8 hráčů. Každý má vlastní kanál s každým, takže party i turnaj běží dál, i když kdokoli odejde.
// Kam vlastní kanál zrovna nevede, tam zprávu předá někdo jiný z party. Kdo začne první vybírat bitvu, ten vybírá, ostatní jen přijmou nebo odmítnou.
import { openRoom, meet, newCode, cleanCode } from './net.js';
import { createGuard } from './duel.js';
import { createCupNet } from './cupnet.js';

export const TIMES = { 60: 'rychlé', 90: 'běžné', 180: 'klidné' }; // vteřiny na rozkaz v pauze
export const MAX = 8;
const SIZES = [3, 5, 10], IDLE = 60000, SILENT = 45000, GRACE = 12000;
export const cond = (m = {}) => ({ size: SIZES.includes(m.size) ? m.size : 3, even: m.even !== false, time: TIMES[m.time] ? +m.time : 90, rated: m.rated !== false }); // rated = počítá se čest a Logika
export const cupCond = (m = {}) => ({ size: SIZES.includes(m.size) ? m.size : 0, even: m.even !== false }); // 0 = náhodná velikost
const terms = m => m.q === 'cup' ? { q: 'cup', ...cupCond(m) } : { q: 'duel', ...cond(m) };
export const tidyText = t => String(t ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const isId = v => typeof v === 'string' && /^[A-Z0-9]{12}$/.test(v);

// me() → { name, points, tag, look }, busy() = jsem v bitvě, held() = mám nedohranou svou hru, begin(kanál, podmínky, semínko), changed(co), watching() = mám otevřený strom turnaje
export function createParty({ version, me, busy, held = () => false, begin, changed, watching = () => false, net = { openRoom, meet, newCode }, now = () => Date.now() }) {
  let P = null, note = '', seq = 0, lastSaid = 0, search = null, beat = 0;
  const tell = (what = '') => changed(what);
  const blank = o => ({ code: '', id: net.newCode() + net.newCode(), o: 0, token: net.newCode() + net.newCode(), quick: false, state: 'opening', men: [], other: null, chat: [], unread: 0, pen: null, cond: { q: 'duel', ...cond() }, offer: null, agreed: null, game: null, door: null, nest: null, dials: {}, tries: 0, get host() { return !!this.door; }, ...o });
  const man = id => P?.men.find(m => m.id === id), linked = m => m?.links.some(l => l.open), sort = () => { P.men.sort((a, b) => a.o - b.o); P.other = P.men[0] ?? null; label(); };
  // Dva stejní „Velitelé“ se musí poznat: další v pořadí dostanou číslo, u všech stejné
  function label() { const seen = {}; P.name = tidyText(me().name).slice(0, 18) || 'Velitel'; for (const m of [P, ...P.men].sort((a, b) => a.o - b.o)) { const base = m === P ? P.name : m.raw ?? m.name; if (!base) continue; const n = seen[base] = (seen[base] ?? 0) + 1; m.name = n > 1 ? `${base.slice(0, 15)} ${n}` : base; } }
  const line = text => { P.chat.push({ sys: text }); P.chat = P.chat.slice(-60); };

  // --- posílání: přímo, nebo přes někoho, kdo na něj vidí ---
  function post(id, m) {
    const to = man(id), l = to?.links.findLast(q => q.open); if (l) return l.send(m), true;
    const by = P?.men.find(q => q.id !== id && linked(q) && q.near.includes(id)) ?? P?.men.find(q => q.id !== id && linked(q)); if (!by) return false;
    by.links.findLast(q => q.open).send({ k: 'via', to: id, fr: P.id, m }); return true;
  }
  const cast = m => { for (const q of P?.men ?? []) post(q.id, m); };
  const state = () => busy() ? 1 : held() ? 2 : 0; // 1 = bojuje, 2 = má nedohranou svou hru, 0 = může hrát
  const hi = () => { const m = me(); return { k: 'hi', v: version, i: P.id, o: P.o, n: String(m.name).slice(0, 18), p: Math.round(m.points) || 0, t: m.tag || undefined, l: m.look, w: state(), ...(P.quick ? { r: P.token } : {}) }; };
  const clear = () => Object.assign(P, { pen: null, offer: null, agreed: null });

  function end(why = '') { // party u mě končí
    const p = P; if (!p) return; P = null; search?.stop(); search = null; note = why; cup.stop();
    p.game?.gone(); for (const m of p.men) for (const l of m.links) l.close(); for (const d of Object.values(p.dials)) d.stop?.(); p.door?.stop(); p.nest?.stop(); tell('konec');
  }
  function remove(m, text) { // hráč odešel nebo vypadl; ostatní pokračují
    if (!P?.men.includes(m)) return; P.men = P.men.filter(q => q !== m); sort(); P.dials[m.id]?.stop?.(); delete P.dials[m.id]; for (const l of m.links) l.close();
    const g = P.game?.foe === m.id ? P.game : null; if (g) P.game = null;
    if (P.pen?.by === m.id) P.pen = null; if (P.offer && !P.offer.mine && P.offer.by === m.id) P.offer = null; if (P.agreed?.by === m.id) P.agreed = null; refuse(m.id);
    if (!text.startsWith('odešel')) P.split = now() + 180000; // nejspíš výpadek: chvíli se po něm ještě budeme dívat
    const t = `Hráč ${m.name} ${text}`; g?.gone(); if (!P) return; if (!P.quick) line(t);
    if (P.quick) return end(t);
    if (P.men.length) return keeper(), tell('odesel');
    note = t; if (text.startsWith('odešel')) { P.state = 'wait'; keeper(); return tell('odesel'); }
    back(); tell('odesel'); // zmizeli všichni naráz: nejspíš vypadl internet mně
  }
  // Komu jsem návrh poslal a kdo ho nechce (nebo odešel). Turnaj bez jednoho nejde, na bitvu stačí kdokoli další.
  function refuse(id) {
    const f = P?.offer; if (!f?.mine || !f.to.includes(id)) return false; f.to = f.to.filter(x => x !== id); if (f.cond.q === 'duel' && f.to.length) return false;
    withdraw(f); return true;
  }
  function withdraw(f, z) { for (const id of f.to) post(id, { k: 'off', id: f.id, ...(z ? { z } : {}) }); if (P) P.offer = null; }
  // Vrátit se do party na stejný kód. Když tam nikdo není, držím ho dál sám; tři minuty ještě občas zkusím ostatní najít.
  function back() { if (!P) return; P.state = 'back'; P.tries = 0; P.seek = { t: 0, until: now() + 180000 }; tell(); }
  function seek() {
    const k = P?.seek; if (!k || search || P.men.length || !['back', 'wait'].includes(P.state)) return;
    if (now() > k.until + (P.state === 'wait' ? 420000 : 0)) { P.seek = null; if (P.state === 'back') end('Spojení s party vypadlo.'); return; }
    if (globalThis.navigator?.onLine === false || now() - k.t < (P.state === 'back' ? 2500 : 12000)) return; k.t = now(); enter();
  }

  // --- spojení ---
  function attach(link, known = null) { // nový kanál; komu patří, řekne jeho pozdrav
    const mine = P, guard = createGuard(); let who = known;
    link.on = m => {
      if (P !== mine) return; const g = guard(m, now()), q = who && man(who);
      if (g === 'cut') { link.close(); if (q) { q.links = q.links.filter(l => l !== link); if (!linked(q)) remove(q, 'byl odpojen, jeho hra posílala nesmyslná data.'); } return; }
      if (g !== 'ok') return;
      if (m.k === 'full') { link.close(); return P.men.length || P.seek ? undefined : end('Party je plná.'); }
      if (m.k === 'hi') { if (who && m.i !== who) return; const id = greet(m, link); if (id) who = id; return; }
      if (!q) return;
      if (m.k === 'via') { if (m.to === P.id) { if (m.fr !== who && isId(m.fr)) take(m.fr, m.m); } else if (m.fr === who) { const t = man(m.to); if (linked(t)) t.links.findLast(l => l.open).send(m); } return; }
      take(who, m);
    };
    link.gone = () => { const q = who && P === mine && man(who); if (!q) { if (P === mine && !P.men.length && P.state === 'hello') lostHello(); return; } q.links = q.links.filter(l => l !== link); if (!linked(q)) { q.lost ??= now(); if (P.game?.foe !== q.id) mend(q); } };
    if (!link.quiet) link.send(hi());
  }
  function lostHello() { if (P.quick) end('Spojení se přerušilo.'); else if (P.door) { P.state = 'wait'; tell(); } else if (!P.seek) back(); }
  function take(id, m) { // zpráva od člena, ať přišla přímo nebo přes někoho
    if (!m || typeof m !== 'object') return; if (m.k === 'hi') return void greet(m, null);
    const q = man(id); if (!q) return; q.heard = now(); read(q, m);
  }
  function greet(m, link) {
    if (m.v !== version) { const t = 'Nemáte stejnou verzi hry. Obnovte všichni stránku.'; link?.close(); if (P.quick || !P.door) return void end(t); note = t; P.state = P.men.length ? 'on' : 'wait'; return void tell(); }
    if (m.i === P.id) { link?.close(); if (P.state === 'back' && P.door && !P.men.length) { P.state = 'wait'; tell(); } return; } // na kódu jsem našel sám sebe
    if (!isId(m.i)) return void link?.close();
    let q = man(m.i); const first = !q, atDoor = link?.door || link?.visit; // pro koho si dojdu sám, toho vítám, jako by přišel za mnou
    if (first) {
      if (P.men.length >= (P.quick ? 1 : MAX - 1)) { link?.send({ k: 'full' }); return void link?.close(); }
      if (!link && !Number.isInteger(m.o)) return;
      q = { id: m.i, o: 0, links: [], near: [], busy: false, heard: now() }; const top = Math.max(P.o, ...P.men.map(x => x.o));
      q.o = atDoor ? top + 1 : Number.isInteger(m.o) ? m.o : top + 1; if (P.quick) q.o = link.host ? 1 : 0;
      P.men.push(q);
    } else if (!atDoor && Number.isInteger(m.o)) q.o = m.o;
    Object.assign(q, { raw: tidyText(m.n).slice(0, 18) || 'Velitel', points: Math.max(0, Math.min(1e6, Math.round(m.p) || 0)), tag: /^[A-HJ-NP-Z2-9]{8}$/.test(m.t ?? '') ? m.t : '', look: m.l && typeof m.l === 'object' ? m.l : null, busy: m.w === 1 || m.w === 2, held: m.w === 2, heard: now() });
    const fresh = !!link && !q.links.includes(link);
    if (fresh) { for (const l of q.links) if (!l.open) l.close(); q.links.push(link); q.lost = null; }
    if (P.quick && link && !link.host && typeof m.r === 'string') P.token = m.r;
    if (P.quick && link) P.o = link.host ? 0 : 1;
    sort();
    if (fresh) link.send(hi()); else if (first) post(q.id, hi()); // první pozdrav se mohl ztratit, než se kanál otevřel na obou stranách
    if (atDoor && (fresh || m.o !== q.o)) link.send({ k: 'crew', r: P.token, o: q.o, m: P.men.filter(x => x !== q).map(x => [x.id, x.o]), i: P.id, h: P.o }); // nový dostane seznam ostatních a sám se s nimi spojí
    if (P.seek && !atDoor) { P.seek = null; P.door?.stop(); P.door = null; } // kód mezitím převzal někdo jiný
    if (link?.visit) q.door = true;
    if (first) {
      P.state = 'on'; note = ''; P.tries = 0;
      if (!P.quick) line(`Hráč ${q.name} je v party.`); else if (link.host) start(q, P.cond);
      cup.joined(q); tell('prisel');
    } else tell();
    return q.id;
  }
  function crew(q, m) { // seznam členů od toho, u koho jsem se přihlásil
    if (typeof m.r !== 'string' || !Array.isArray(m.m)) return; if (!q.links.some(l => l.visit)) { P.token = m.r; if (Number.isInteger(m.o)) P.o = m.o; if (Number.isInteger(m.h)) q.o = m.h; sort(); cast(hi()); } nest();
    for (const x of m.m.slice(0, MAX)) reach(q, Array.isArray(x) ? x[0] : null);
    keeper(); tell();
  }
  const reach = (q, id) => { if (!isId(id) || id === P.id || man(id) || P.men.length >= MAX - 1) return; q.links.findLast(l => l.open)?.send({ k: 'via', to: id, fr: P.id, m: hi() }); dial(id); }; // spojit se s někým, koho vidí q
  // každý má vlastní zadní vrátka, na kterých ho ostatní členové najdou; cizí bez klíče party neprojde
  function nest() {
    if (P.nest) return; const mine = P;
    mine.nest = net.openRoom({ code: mine.id, many: true, again: m => typeof m?.r === 'string' && m.r === mine.token, say() {}, fail() { if (P === mine) mine.nest = null; }, guest: (l, ok) => { if (P !== mine || !ok) return l.close(); attach(l); } });
  }
  function dial(id, wait = 12000) {
    const mine = P; if (mine.dials[id]) return;
    const drop = () => { if (mine.dials[id] === d) delete mine.dials[id]; }, d = mine.dials[id] = { at: now(), stop() {} };
    const s = net.meet({ mode: 'join', code: id, meta: { r: mine.token }, wait, say() {}, fail: drop, ready: l => { drop(); if (P !== mine) return l.close(); attach(l, man(id) ? id : null); } }); d.stop = () => s.stop?.();
  }
  function mend(q, fresh = false) { // spojení navazuje vždycky ten, kdo přišel později; druhý jen obnoví svoje vrátka
    if (!P || linked(q)) return; if (P.o > q.o) dial(q.id, 5000); else if (fresh) P.nest?.renew?.();
  }
  // Kód party drží nejstarší přítomný člen; když odejde, převezme ho další
  function keeper() {
    if (!P || P.quick || P.door || P.opening || !P.code || ['joining', 'hello'].includes(P.state) || P.men.some(m => m.o < P.o || m.door)) return; if (now() - (P.doorT ?? -9e9) < 5000) return;
    const mine = P; mine.opening = true; mine.doorT = now();
    const room = net.openRoom({ code: mine.code, many: true, say: () => { mine.opening = false; if (P !== mine) return room.stop(); mine.door = room; if (['opening', 'back'].includes(mine.state)) { mine.state = mine.men.length ? 'on' : 'wait'; } mine.made?.(mine.code); mine.made = null; tell(); },
      guest: l => { if (P !== mine) return l.close(); l.door = true; l.quiet = mine.men.length >= MAX - 1; /* plno: pozdravím, až když to je některý z nás */ if (!mine.men.length) mine.state = 'hello'; attach(l); tell(); },
      fail: t => { mine.opening = false; if (P !== mine) return; if (mine.state !== 'opening') return t === null ? visit() : undefined; if (mine.men.length) return; if (t === null && ++mine.tries < 4) { mine.code = net.newCode(); mine.doorT = null; return keeper(); } end(t ?? 'Party se nepovedlo založit, zkus to znovu.'); } });
  }
  // Náš kód drží někdo, koho nevidíme: nejspíš kamarád, kterému na chvíli vypadl internet a sedí tam sám. Dojdeme si pro něj.
  function visit() {
    const mine = P; if (search || mine.quick) return;
    search = net.meet({ mode: 'join', code: mine.code, say() {}, fail() { search = null; }, ready: l => { search = null; if (P !== mine) return l.close(); l.visit = true; attach(l); } });
  }
  function enter() { // připojit se na kód
    const mine = P;
    search = net.meet({ mode: 'join', code: mine.code, say() {}, fail: t => { search = null; if (P !== mine) return; if (!mine.seek) return end(t); if (++mine.tries >= 3 && mine.state === 'back') { if (mine.door) { mine.state = 'wait'; tell(); } else keeper(); } }, ready: l => { search = null; if (P !== mine) return l.close(); if (!mine.seek) mine.state = 'hello'; attach(l); tell(); } });
  }

  // --- bitvy ---
  function channel(q) { // spojení, jak ho vidí jedna bitva: jeho zavření party neukončí
    const mine = P, ch = { host: mine.o < q.o, foe: q.id, on: () => {}, gone: () => {}, send: m => { if (P === mine && mine.game === ch) post(q.id, m); }, mend: fresh => { if (P === mine && mine.game === ch) mend(q, fresh); },
      close() { if (P !== mine || mine.game !== ch) return; mine.game = null; if (mine.quick) return end(); if (man(q.id) && !linked(q)) { q.lost = now(); mend(q); } cast(hi()); tell(); } };
    return mine.game = ch;
  }
  function start(q, c) { const seed = Math.floor(Math.random() * 1e9); post(q.id, { k: 'start', ...c, seed }); go(q, c, seed); }
  function go(q, c, seed) { clear(); P.cond = { ...P.cond, ...c }; const { q: _, ...rest } = c; begin(channel(q), rest, seed); tell(); }
  const cup = createCupNet({ now, newCode: () => net.newCode(), id: () => P?.id, o: () => P?.o ?? 0, men: () => P?.men ?? [], man, name: () => P?.name ?? 'Velitel', cast: m => cast(m), post, free: () => !!P && !P.game && !busy(), watching, tell, cutOff: () => !P || !['on', 'wait'].includes(P.state) || globalThis.navigator?.onLine === false,
    begin: (q, c, seed) => { clear(); begin(channel(q), c, seed); tell(); } });

  const penned = () => P.pen && now() - P.pen.t <= IDLE ? P.pen : null;
  function read(q, m) {
    const k = m.k;
    if (k === 'crew') return crew(q, m);
    if (k === 'leave') { cup.left(q.id); return remove(q, 'odešel z party.'); }
    if (k === 'tep') { const h = m.w === 2, b = m.w === 1 || h, d = m.d === 1; q.near = Array.isArray(m.c) ? m.c.filter(isId).slice(0, MAX) : []; if (!P.quick && Number.isInteger(m.o) && m.o !== q.o) { q.o = m.o; sort(); tell(); } if (b !== q.busy || h !== q.held || d !== q.door) { q.busy = b; q.held = h; q.door = d; tell(); } return; }
    if (k === 'msg') { const x = tidyText(m.x); if (!x || P.quick) return; P.chat.push({ from: q.name, x }); P.chat = P.chat.slice(-60); P.unread++; return tell('chat'); }
    if (k === 'cup' || k === 'cupr' || k === 'cupg' || k === 'cupx') return P.quick ? undefined : cup.read(q, m);
    if (k === 'start') { // jen na podmínky, na kterých jsme se dohodli
      if (P.game) return P.game.foe === q.id ? P.game.on(m) : undefined; const c = terms(m); if (c.q !== 'duel' || !Number.isSafeInteger(m.seed)) return;
      if (P.quick ? P.o === 0 : !(P.agreed?.by === q.id && JSON.stringify(P.agreed.cond) === JSON.stringify(c))) return; return go(q, c, m.seed);
    }
    if (['pen', 'offer', 'yes', 'no', 'off'].includes(k)) {
      if (P.quick) return;
      if (k === 'pen') {
        if (!m.on) { if (P.pen?.by === q.id) { P.pen = null; tell(); } return; }
        const have = penned(); if (have && have.by !== q.id && (have.by === P.id ? P.o : man(have.by)?.o ?? 99) < q.o) return; // naráz: přednost má ten, kdo je v party déle
        P.pen = { by: q.id, t: now(), cond: terms(m) }; P.cond = P.pen.cond; return tell();
      }
      if (k === 'offer') { if (!Number.isInteger(m.id)) return; if (P.pen?.by === q.id) P.pen = null; if (P.offer || P.agreed || P.game || busy() || held()) return post(q.id, { k: 'no', id: m.id, z: 1 }); if (P.pen?.by === P.id) { P.pen = null; cast({ k: 'pen', on: false }); } P.offer = { mine: false, by: q.id, id: m.id, cond: terms(m), n: Number.isInteger(m.n) ? Math.max(2, Math.min(MAX, m.n)) : P.men.length + 1 }; return tell('nabidka'); }
      const f = P.offer;
      if (k === 'off') {
        const open = f && !f.mine && f.by === q.id && f.id === m.id, sure = P.agreed?.by === q.id && P.agreed.id === m.id; if (open) P.offer = null; if (sure) P.agreed = null;
        if (open || sure) { if (m.z === 1) line('Bitvu už přijal někdo jiný.'); tell(); } return;
      }
      if (!f?.mine || f.id !== m.id || !f.to.includes(q.id)) { if (k === 'yes') post(q.id, { k: 'off', id: m.id, z: 1 }); return; } // návrh už neplatí
      if (k === 'no') { line(m.z ? `Hráč ${q.name} teď nemůže.` : `Hráč ${q.name} návrh odmítl.`); refuse(q.id); return tell('odmitl'); }
      if (f.cond.q === 'cup') { if (!f.yes.includes(q.id)) f.yes.push(q.id); if (f.to.every(id => f.yes.includes(id))) { P.offer = null; cup.create(f.cond, f.to); } return tell(); }
      f.to = f.to.filter(id => id !== q.id); withdraw(f, 1); // hraje ten, kdo přijal první
      return start(q, f.cond);
    }
    if (P.game?.foe === q.id) P.game.on(m); // zprávy bitvy
  }

  // Kdo může hrát: není v bitvě, nemá nedohranou svou hru a není ve hře v turnaji
  const free = () => P?.men.filter(m => !m.busy && !cup.active(m.id)) ?? [], able = () => !!P && !busy() && !held() && !cup.plays();
  const enough = n => n === 3 || n === 5 || (n >= 4 && n % 2 === 0); // turnaj: sudý počet od čtyř, výjimkou jsou tři a pět; lichý počet začíná kolem každý s každým
  const api = {
    get state() { return P; }, get able() { return able(); }, get ready() { return free().length + (able() ? 1 : 0); }, get note() { return note; }, clearNote() { note = ''; }, cup, man, MAX,
    get size() { return P ? P.men.length + 1 : 0; },
    create(done) { if (P) return done?.(P.code); note = ''; P = blank({ code: net.newCode(), made: done }); keeper(); nest(); tell(); },
    join(code) { code = cleanCode(code); if (code.length !== 6) { note = 'Kód má šest znaků.'; return tell(); } if (P?.code === code) return; if (P) api.leave(); note = ''; P = blank({ code, state: 'joining', o: 999 }); tell(); enter(); },
    random(c) {
      if (held()) return;
      if (P) api.leave(); note = ''; P = blank({ quick: true, state: 'search', cond: { q: 'duel', ...cond(c) } }); const mine = P; tell();
      search = net.meet({ mode: 'random', size: `${mine.cond.size}${mine.cond.rated ? '' : '-pratelsky'}`, say() {}, fail: t => P === mine && end(t), ready: l => { search = null; if (P !== mine) return l.close(); nest(); attach(l); } });
    },
    leave() { if (!P) return; cast({ k: 'leave' }); end(); },
    say(text) { const x = tidyText(text); if (!x || !P?.men.length || P.quick || now() - lastSaid < 300) return false; lastSaid = now(); cast({ k: 'msg', x }); P.chat.push({ me: true, x }); P.chat = P.chat.slice(-60); tell('chat'); return true; },
    seen() { if (P?.unread) P.unread = 0; },
    // výběr podmínek
    canTake: () => able() && !!P?.men.length && P.state === 'on' && !P.quick && !P.offer && !P.agreed && !P.game && !penned() && free().length > 0,
    canCup: () => able() && P.men.length > 0 && !P.quick && enough(api.ready) && !cup.running(), // počítají se jen ti, kdo mají dohráno
    take(q = 'duel') { if (!api.canTake() || (q === 'cup' && !api.canCup())) return; P.cond = terms({ ...P.cond, q }); if (q === 'cup') P.cond = { q, ...cupCond(P.cond) }; P.pen = { by: P.id, t: now(), cond: P.cond }; sendPen(); tell(); },
    set(c) { if (P?.pen?.by !== P?.id || (c.q === 'cup' && !api.canCup())) return; P.cond = P.pen.cond = terms({ ...P.pen.cond, ...c }); P.pen.t = now(); sendPen(); tell(); },
    drop() { if (!P?.pen || P.pen.by !== P.id) return; P.pen = null; cast({ k: 'pen', on: false }); tell(); },
    propose() { // návrh dostanou všichni, kdo teď můžou hrát
      const p = P?.pen, to = free().map(m => m.id); if (!p || p.by !== P.id || !able() || !to.length || (p.cond.q === 'cup' && !api.canCup())) return;
      P.pen = null; cast({ k: 'pen', on: false }); P.offer = { mine: true, by: P.id, id: ++seq * 100 + P.o, cond: p.cond, to, yes: [], n: to.length + 1 }; for (const id of to) post(id, { k: 'offer', id: P.offer.id, n: P.offer.n, ...p.cond }); tell();
    },
    recall() { if (!P?.offer?.mine) return; withdraw(P.offer); tell(); },
    answer(yes) { const f = P?.offer; if (!f || f.mine) return; if (held()) yes = false; post(f.by, { k: yes ? 'yes' : 'no', id: f.id }); P.offer = null; if (yes) P.agreed = { by: f.by, id: f.id, cond: f.cond, t: now() }; else line('Návrh jsi odmítl.'); tell(); },
    quitCup() { cup.quit(); },
    // soupeřova hra v bitvě podvádí: ve dvou party končí, ve více se s ním jen nehraje
    expel(why) { if (!P) return; if (P.quick || P.men.length < 2) { cast({ k: 'leave' }); end(why); } else { line(why); tell(); } },
    tick() { // dvakrát za vteřinu
      if (!P) return; beat++; const t = now();
      if (P.agreed && t - P.agreed.t > 20000 && P.agreed.cond.q === 'duel') { P.agreed = null; tell(); }
      if (P.agreed?.cond.q === 'cup' && (cup.running() || t - P.agreed.t > IDLE * 3)) { P.agreed = null; tell(); }
      for (const q of [...P.men]) {
        if (P?.game?.foe === q.id) continue; // o výpadku v bitvě rozhoduje bitva
        if (!linked(q)) { if (t - q.heard > GRACE && t - (q.lost ?? q.heard) > GRACE) { remove(q, 'ztratil spojení.'); if (!P) return; continue; } if (beat % 4 === 0) mend(q, true); }
        else if (t - q.heard > SILENT) { remove(q, 'se odmlčel.'); if (!P) return; continue; }
      }
      const pulse = { k: 'tep', w: state(), o: P.o, d: P.door ? 1 : 0, c: P.men.filter(linked).map(q => q.id) }; for (const q of P.men) if (linked(q) || beat % 3 === 0) post(q.id, pulse);
      if (!P.quick && beat % 8 === 0) for (const q of [...P.men]) for (const id of q.near) reach(q, id); // party se po výpadku mohla rozdělit: koho vidí ostatní, toho najdu taky
      if (P.door && P.men.some(m => m.door && (m.o < P.o || (m.o === P.o && m.id < P.id)))) { P.door.stop(); P.door = null; } // po spojení dvou půlek stačí jedny dveře
      if (P.door && P.men.length && P.split > t && t - (P.visitT ?? 0) > 10000) { P.visitT = t; visit(); }
      if (P.state === 'hello' && !P.men.length) { P.hung ??= t; if (t - P.hung > 15000) { P.hung = null; lostHello(); } } else P.hung = null; // pozdrav se ztratil
      if (P.state !== 'back') keeper(); seek(); if (P) cup.tick();
    },
  };
  const sendPen = () => cast({ k: 'pen', on: true, ...P.pen.cond });
  return api;
}
