// Party dvou hráčů: drží spojení mezi bitvami, chat a domluvu na podmínkách. Kdo začne první vybírat, ten vybírá, druhý jen přijme nebo odmítne.
import { openRoom, meet, newCode, cleanCode } from './net.js';
import { createGuard } from './duel.js';

export const TIMES = { 60: 'rychlé', 90: 'běžné', 180: 'klidné' }; // vteřiny na rozkaz v pauze
const SIZES = [3, 5, 10], IDLE = 60000, SILENT = 45000;
export const cond = (m = {}) => ({ size: SIZES.includes(m.size) ? m.size : 3, even: m.even !== false, time: TIMES[m.time] ? +m.time : 90, rated: m.rated !== false }); // rated = počítá se čest a Logika
export const tidyText = t => String(t ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

// me() → { name, points, tag, look }, busy() = jsem v bitvě, begin(kanál, podmínky, semínko), changed(co)
export function createParty({ version, me, busy, begin, changed, net = { openRoom, meet, newCode }, now = () => Date.now() }) {
  let P = null, note = '', seq = 0, lastSaid = 0, search = null;
  const tell = (what = '') => changed(what), blank = o => ({ code: '', host: false, link: null, other: null, chat: [], unread: 0, pen: null, penT: 0, cond: cond(), offer: null, agreed: null, game: null, quick: false, state: 'opening', heard: now(), tries: 0, token: net.newCode() + net.newCode(), ...o });
  const send = m => P?.link?.send(m), hello = () => { const m = me(); send({ k: 'hi', v: version, n: String(m.name).slice(0, 18), p: Math.round(m.points) || 0, t: m.tag || undefined, l: m.look, w: busy() ? 1 : 0, r: P?.link?.host ? P.token : undefined }); };
  const clear = () => Object.assign(P, { pen: null, offer: null, agreed: null });

  function end(why = '') { // party u mě končí
    const p = P; if (!p) return; P = null; search?.stop(); search = null; note = why;
    p.game?.gone(); p.link?.close(); p.room?.stop(); tell('konec');
  }
  function parted(text) { // druhý odešel nebo vypadl
    const g = P.game; P.game = null; P.link = null; const who = P.other && `Hráč ${P.other.name}`; P.other = null; clear();
    g?.gone();
    if (!P) return;
    if (P.host && !P.quick) { P.state = 'wait'; note = who ? `${who} ${text}` : ''; if (who) P.chat.push({ sys: `${who} ${text}` }); tell('odesel'); } else end(who ? `${who} ${text}` : 'Party skončila.');
  }
  function attach(link) { const mine = P; mine.state = 'hello'; clear(); mine.tries = 0; bind(link); hello(); tell(); }
  function swap(link) { // týž hráč po výpadku: bitva i party pokračují na novém kanálu
    const old = P.link; bind(link); if (old && old !== link) { old.on = old.gone = () => {}; old.close(); }
  }
  function bind(link) {
    const mine = P, guard = createGuard(); mine.link = link; mine.heard = now();
    link.on = m => {
      if (P !== mine || mine.link !== link) return;
      const g = guard(m); if (g === 'cut') { link.close(); return parted('byl odpojen, jeho hra posílala nesmyslná data.'); } if (g !== 'ok') return;
      mine.heard = now(); read(m);
    };
    link.gone = () => { if (P !== mine || mine.link !== link || mine.game) return; dropped(); }; // během bitvy o výpadku rozhoduje bitva
  }
  function dropped() { if (P.host || P.quick) return parted('ztratil spojení.'); retry(); }
  let mending = null; // zadní vrátka: připojivší se hráč naváže kanál znovu, zakladatel jen drží kód otevřený
  function mend(fresh) {
    const mine = P, code = mine?.back ?? mine?.code; if (!mine?.game) return;
    if (mine.link?.host) { if (fresh) mine.room?.renew?.(); return; }
    if (mending || !code || !mine.token) return;
    mending = net.meet({ mode: 'join', code, meta: { r: mine.token }, wait: 4000, say() {}, fail: () => { mending = null; }, ready: link => { mending = null; if (P !== mine || !mine.game) return link.close(); swap(link); } });
  }
  function retry() { // hostovi party vypadlo spojení: zkusí se vrátit na stejný kód
    const g = P.game; P.game = null; P.link = null; P.other = null; clear(); g?.gone(); if (!P) return;
    if (++P.tries > 3) return end('Spojení s party vypadlo.');
    P.state = 'back'; tell(); const mine = P; setTimeout(() => { if (P === mine && mine.state === 'back') connect(); }, 1500 * P.tries);
  }
  function connect() {
    const mine = P;
    search = net.meet({ mode: 'join', code: mine.code, say() {}, fail: t => { if (P !== mine) return; if (mine.state === 'back') retry(); else end(t); }, ready: link => { search = null; if (P !== mine) return link.close(); attach(link); } });
  }
  function channel() { // spojení, jak ho vidí jedna bitva: jeho zavření party neukončí
    const mine = P, ch = { host: mine.link.host, on: () => {}, gone: () => {}, send: m => { if (P === mine && mine.game === ch) send(m); }, mend: fresh => { if (P === mine && mine.game === ch) mend(fresh); }, close() { if (P !== mine || mine.game !== ch) return; mine.game = null; mending?.stop(); mending = null; if (mine.quick) end(); else if (!mine.link?.open) dropped(); else { hello(); tell(); } } };
    return mine.game = ch;
  }
  function deal() { const c = P.agreed; if (!c || !P.link?.host) return; const seed = Math.floor(Math.random() * 1e9); if (P.quick && !P.room) { P.back = net.newCode(); P.room = net.openRoom({ code: P.back, say() {}, fail() {}, again: fits, guest: l => guest(l, true) }); } send({ k: 'start', ...c, seed, c: P.back }); go(c, seed); }
  const fits = m => !!P && typeof m?.r === 'string' && m.r === P.token;
  const guest = (l, back) => { if (P?.game && back) swap(l); else l.close(); };
  function go(c, seed) { clear(); P.cond = c; begin(channel(), c, seed); tell(); }
  function read(m) {
    const o = P.other, k = m.k;
    if (k === 'full') { const l = P.link; P.link = null; l.close(); return end('Party je plná, hrají v ní už dva.'); }
    if (k === 'hi') {
      if (m.v !== version) { const l = P.link; if (o === null) hello(); P.link = null; l.close(); const t = 'Každý máte jinou verzi hry. Obnovte oba stránku.'; if (P.host && !P.quick) { P.state = 'wait'; note = t; return tell(); } return end(t); }
      if (!P.link.host && typeof m.r === 'string') P.token = m.r; // klíč, kterým se po výpadku prokážu
      const first = !o; P.other = { name: tidyText(m.n).slice(0, 18) || 'Velitel', points: Math.max(0, Math.min(1e6, Math.round(m.p) || 0)), tag: /^[A-HJ-NP-Z2-9]{8}$/.test(m.t ?? '') ? m.t : '', look: m.l && typeof m.l === 'object' ? m.l : null, busy: m.w === 1 };
      if (first) { hello(); P.state = 'on'; note = ''; if (!P.quick) P.chat.push({ sys: `Hráč ${P.other.name} je v party.` }); if (P.quick && P.link.host) { P.agreed = P.cond; deal(); } tell('prisel'); } else tell();
      return;
    }
    if (!o) return;
    if (k === 'leave') { const l = P.link; P.link = null; l.close(); return parted('odešel z party.'); }
    if (k === 'tep') { const b = m.w === 1; if (b !== o.busy) { o.busy = b; tell(); } return; }
    if (k === 'msg') { const x = tidyText(m.x); if (!x || P.quick) return; P.chat.push({ from: o.name, x }); P.chat = P.chat.slice(-60); P.unread++; return tell('chat'); }
    if (k === 'start') { // jen na podmínky, na kterých jsme se dohodli
      const c = cond(m); if (P.game) return P.game.on(m);
      if (P.link.host || !Number.isSafeInteger(m.seed) || (!P.quick && (!P.agreed || JSON.stringify(P.agreed) !== JSON.stringify(c)))) return;
      P.back = typeof m.c === 'string' ? cleanCode(m.c) : undefined; return go(c, m.seed);
    }
    if (['pen', 'offer', 'yes', 'no', 'off'].includes(k)) {
      if (P.quick) return;
      if (k === 'pen') { if (!m.on) { if (P.pen === 'other') { P.pen = null; tell(); } return; } if (P.pen === 'me' && P.link.host && now() - P.penT < IDLE) return; if (P.offer) return; P.pen = 'other'; P.penT = now(); P.cond = cond(m); return tell(); }
      if (k === 'offer') { if (!Number.isInteger(m.id)) return; if (P.offer?.mine && P.link.host) return; if (P.agreed) return; P.pen = null; P.offer = { mine: false, id: m.id, cond: cond(m) }; return tell('nabidka'); }
      if (!P.offer || P.offer.id !== m.id) return;
      if (k === 'off') { if (!P.offer.mine) { P.offer = null; tell(); } return; }
      if (!P.offer.mine) return;
      if (k === 'no') { P.offer = null; P.chat.push({ sys: `Hráč ${o.name} návrh odmítl.` }); return tell('odmitl'); }
      P.agreed = P.offer.cond; P.offer = null; if (P.link.host) deal(); else tell(); return;
    }
    P.game?.on(m); // zprávy bitvy
  }
  const api = {
    get state() { return P; }, get note() { return note; }, clearNote() { note = ''; },
    create(done) {
      if (P) return done?.(P.code);
      note = ''; P = blank({ host: true, code: net.newCode() }); const mine = P; let tries = 0;
      const open = () => { mine.room = net.openRoom({ code: mine.code, say: () => { if (P !== mine) return; if (mine.state === 'opening') { mine.state = 'wait'; done?.(mine.code); tell(); } }, again: fits, guest: (l, back) => { if (P !== mine) return l.close(); if (!mine.game) return attach(l); if (back) return swap(l); l.send({ k: 'full' }); l.close(); }, // rozehranou bitvu cizí nenaruší
        fail: t => { if (P !== mine) return; if (t === null && ++tries < 4) { mine.code = net.newCode(); return open(); } end(t ?? 'Party se nepovedlo založit, zkus to znovu.'); } }); };
      open(); tell();
    },
    join(code) { code = cleanCode(code); if (code.length !== 6) { note = 'Kód má šest znaků.'; return tell(); } if (P?.code === code) return; if (P) api.leave(); note = ''; P = blank({ code, state: 'joining' }); tell(); connect(); },
    random(c) {
      if (P) api.leave(); note = ''; P = blank({ quick: true, state: 'search', cond: cond(c) }); const mine = P; tell();
      search = net.meet({ mode: 'random', size: `${mine.cond.size}${mine.cond.rated ? '' : '-pratelsky'}`, say() {}, fail: t => P === mine && end(t), ready: link => { search = null; if (P !== mine) return link.close(); attach(link); } });
    },
    leave() { if (!P) return; send({ k: 'leave' }); end(); },
    say(text) { const x = tidyText(text); if (!x || !P?.other || P.quick || now() - lastSaid < 300) return false; lastSaid = now(); send({ k: 'msg', x }); P.chat.push({ me: true, x }); P.chat = P.chat.slice(-60); tell('chat'); return true; },
    seen() { if (P?.unread) { P.unread = 0; } },
    // výběr podmínek
    canTake: () => !!P?.other && P.state === 'on' && !P.offer && !P.agreed && !P.game && !P.other.busy && (P.pen === null || (P.pen === 'other' && now() - P.penT > IDLE)),
    take() { if (!api.canTake()) return; P.pen = 'me'; P.penT = now(); send({ k: 'pen', on: true, ...P.cond }); tell(); },
    set(c) { if (P?.pen !== 'me') return; P.cond = cond({ ...P.cond, ...c }); P.penT = now(); send({ k: 'pen', on: true, ...P.cond }); tell(); },
    drop() { if (P?.pen !== 'me') return; P.pen = null; send({ k: 'pen', on: false }); tell(); },
    propose() { if (P?.pen !== 'me' || P.other?.busy) return; P.pen = null; P.offer = { mine: true, id: ++seq * 2 + (P.link.host ? 1 : 0), cond: P.cond }; send({ k: 'offer', id: P.offer.id, ...P.cond }); tell(); },
    recall() { if (!P?.offer?.mine) return; send({ k: 'off', id: P.offer.id }); P.offer = null; tell(); },
    answer(yes) { const f = P?.offer; if (!f || f.mine) return; send({ k: yes ? 'yes' : 'no', id: f.id }); P.offer = null; if (yes) { P.agreed = f.cond; if (P.link.host) return deal(); } else P.chat.push({ sys: 'Návrh jsi odmítl.' }); tell(); },
    // soupeřova hra v bitvě podvádí: s takovým hráčem party nepokračuje
    expel(why) { send({ k: 'leave' }); end(why); },
    tick() { // dvakrát za vteřinu
      if (!P?.link || (P.game && !P.link.open)) return;
      if (now() - P.heard > SILENT && !P.game) { const l = P.link; P.link = null; l.close(); return P.host || P.quick ? parted('se odmlčel.') : retry(); }
      if (P.other) send({ k: 'tep', w: busy() ? 1 : 0 }); else hello();
    },
  };
  return api;
}
