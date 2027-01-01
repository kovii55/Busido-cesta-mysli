// Party, přátelé, žebříček a chat v menu. Vše se překresluje jen ve vlastních rámečcích, aby nezmizel rozepsaný text.
import { TIMES } from './party.js';
import { cleanCode } from './net.js';
import { showTag } from './social.js';
import { explain } from './cloud.js';
import { section, SEC } from './cupui.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NAME = { 3: 'Šarvátka 3 na 3', 5: 'Střet 5 na 5', 10: 'Velká bitva 10 na 10' };
export const describe = c => c.q === 'cup' ? `Turnaj hráčů, bitvy ${c.size ? NAME[c.size].split(' ').slice(-3).join(' ') : 'náhodně velké'}, ${c.even ? 'souměrné' : 'různorodé'} mapy` : `${NAME[c.size]}, ${c.even ? 'souměrná' : 'různorodá'} mapa, ${TIMES[c.time]} tempo (${c.time} s na rozkaz), ${c.rated ? 'hodnocená' : 'přátelská'}`;
const SHOUTS = { 3: 3, 5: 4, 10: 5 };
// Všechno, na čem se dva hráči domlouvají, přehledně pod sebou
const cupRows = (c, n) => [['Hra', `🏆 Turnaj hráčů, hraje vás ${n}`], ['Bitvy', c.size ? NAME[c.size] : '🎲 Každá náhodně velká'], ['Mapy', c.even ? '⚖️ Souměrné: obě strany mají stejný terén' : '🏞 Různorodé: každá strana má jiný terén a jiný počet úkrytů'], ['Vyřazování', 'kdo prohraje, vypadne; při lichém počtu hraje každý s každým a vypadne nejhorší. Když někdo vypadne dřív, kolo hned končí'], ['Čas na rozkaz', '90 s v každé pauze, na první rozkaz 3 minuty'], ['Hodnocení', 'jen Logika od AI, body cti se nemění'], ['Z turnaje vypadne', 'i ten, kdo je v boji déle než 10 s bez spojení, nenastoupí k zápasu do 30 s, nebo odejde']];
export const details = (c, n = 2) => `<table class="terms">${(c.q === 'cup' ? cupRows(c, n) : [['Bitva', NAME[c.size]], ['Mapa', c.even ? '⚖️ Souměrná: obě strany mají stejný terén' : '🏞 Různorodá: každá strana má jiný terén a jiný počet úkrytů'], ['Čas na rozkaz', `${c.time} s v každé pauze (${TIMES[c.time]}), na první rozkaz 3 minuty`], ['Rozkazy týmu', `první a pak nejvýš ${SHOUTS[c.size]}× za bitvu`], ['Hodnocení', c.rated ? '🏆 S body cti a Logikou, kterou hodnotí AI' : '🤝 Přátelská: žádné body, žádné hodnocení'], ['Výpadek přes 10 s', c.rated ? 'kdo ho způsobí nebo odejde, prohrává' : 'bitva prostě skončí']]).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
const STATE = { menu: '🟢 v menu', bitva: '⚔️ v bitvě', party: '👥 v party', pryc: '⚪ není ve hře' };

const ground = even => even ? 'Obě strany mají stejný terén.' : 'Každá strana má jiný terén a jiný počet úkrytů.', marks = rated => rated ? 'Hodnocená bitva mění body cti a AI hodnotí Logiku.' : 'Přátelská bitva se nikam nezapočítá.';
const RATED = [[1, '🏆 S hodnocením a body cti'], ['', '🤝 Přátelská, bez hodnocení']];
export function createPeople({ party, social, cloud, store, open, show, redraw, view, pick, watch, mine = () => false }) {
  let say = '', tab = 'pratele', sure = '', chat = false, quick = { size: 3, even: true, rated: true }, text = '', busy = false;
  const me = () => { const c = store.card(); return { name: c.jmeno || 'Velitel', points: c.body }; };
  const invite = () => `${location.origin}${location.pathname}#party=${party.state.code}`;
  const who = p => `<div class="man"><b>${esc(p.name)}</b><small>${store.rankName(p.points)} · ${p.points}</small></div>`;
  const chips = (key, l, now) => `<div class="chips">${l.map(([v, n]) => `<button data-set="${key}:${v}" class="${String(now) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  const signed = () => social.state.on, home = () => { const p = party.state; return !p || (!!p.code && !p.quick && ['on', 'wait'].includes(p.state) && party.size < party.MAX); };

  function talk() {
    const p = party.state; if (!p || p.quick || (!p.other && !p.chat.length)) return '';
    return '<div class="talk"><div class="lines"></div><div class="write"><input id="chatText" maxlength="200" placeholder="Napiš zprávu…" autocomplete="off" enterkeyhint="send"><button data-pp="say" title="Odeslat">➤</button></div></div>';
  }
  function lines(box) { // nová zpráva překreslí jen řádky, takže klávesnice zůstane otevřená
    const el = box?.querySelector('.lines'), p = party.state; if (!el || !p) return;
    const h = p.chat.map(m => m.sys ? `<p class="sys">${esc(m.sys)}</p>` : `<p class="${m.me ? 'mine' : ''}"><b>${m.me ? 'Ty' : `<span data-raw>${esc(m.from)}</span>`}:</b> <span data-raw>${esc(m.x)}</span></p>`).join('') || '<p class="sys">Napiš něco do chatu.</p>';
    if (el.dataset.h === h) return; el.dataset.h = h; el.innerHTML = h; el.scrollTop = 1e6;
  }
  const by = id => esc(party.man(id)?.name ?? 'Hráč');
  const longCup = n => n === 3 ? '<p class="small">⚠️ Turnaj s tímto počtem hráčů může být neobvykle dlouhý.</p>' : n === 5 ? '<p class="small">⚠️ Turnaj s tímto počtem hráčů může být neobvykle hodně dlouhý.</p>' : '';
  const cupWhy = () => `Turnaj hráčů může hrát 3 až 6 hráčů, nebo 8. Počítají se jen ti, kdo mají dohranou svou hru. Teď jich je: ${party.ready}.`;
  function terms() { // domluva na bitvě nebo turnaji
    const p = party.state, all = party.size, Q = party.cup.state, on = Q && Q.cup.won === null, held = p.men.filter(m => m.held), names = l => l.map(m => esc(m.name)).join(', ');
    const tree = Q ? `<button class="${on ? 'seal' : 'shout'}" data-pp="tree">🏆 ${on ? party.cup.plays() ? 'Zpět na strom turnaje' : 'Pozorovat strom turnaje' : 'Ukázat strom posledního turnaje'}</button>` : '';
    if (on && party.cup.plays()) return `<p>Hraješ turnaj.</p>${tree}`;
    if (p.offer) { const f = p.offer, cup = f.cond.q === 'cup'; return f.mine ? `<p><b>Tvůj návrh:</b></p>${details(f.cond, f.n)}<p class="small">${cup ? `Přijali ${f.yes.length} z ${f.to.length}. Turnaj začne, až přijmou všichni.` : f.to.length > 1 ? 'Hraje s tebou ten, kdo návrh přijme první…' : `Čekám, jestli ho ${by(f.to[0])} přijme…`}</p><button class="shout" data-pp="recall">Vzít návrh zpět</button>`
      : `<p><b>${by(f.by)} navrhuje:</b></p>${details(f.cond, f.n)}${cup ? longCup(f.n) : ''}${!cup && f.n > 2 ? '<p class="small">Hraje ten, kdo návrh přijme první.</p>' : ''}<div class="pair"><button class="seal" data-pp="yes">Přijmout</button><button class="shout" data-pp="no">Odmítnout</button></div>`; }
    if (p.agreed) return `<p>${p.agreed.cond.q === 'cup' ? 'Přijato. Turnaj začne, až přijmou i ostatní…' : 'Domluveno, bitva začíná…'}</p>`;
    if (mine()) return `<p>Máš nedohranou svou hru. S party můžeš hrát, až ji dohraješ.</p><button class="shout" data-go="home">⌂ Zpět k nedohrané hře</button>${tree}`;
    const wait = held.length ? `<p class="small">Svou hru ještě dohrává: ${names(held)}.</p>` : '';
    if (p.pen?.by === p.id) {
      const c = p.pen.cond, cup = c.q === 'cup', free = party.ready - 1, ok = party.canCup(); // proti hráči, nebo turnaj: to už je vybrané režimem v menu
      if (cup) return `<p><b>🏆 Turnaj hráčů</b></p>${section(SEC.size, chips('size', [[3, '3 na 3'], [5, '5 na 5'], [10, '10 na 10'], [0, '🎲 Náhodně']], c.size))}${section(SEC.maps, chips('even', [[1, '⚖️ Souměrné mapy'], ['', '🏞 Různorodé mapy']], c.even ? 1 : ''), ground(c.even))}
        <section class="sec"><h3>${SEC.how}</h3><p class="small">${ok ? `Hraje vás ${party.ready} a všichni musí souhlasit. Strom a počet kol se zařídí podle počtu hráčů. Body cti se v turnaji nemění.` : `<b>${cupWhy()}</b>`}</p>${ok && party.ready === 3 ? '<p class="small">Nejdřív hraje každý s každým, nejhorší vypadne a zbylí dva hrají finále.</p>' : ok && party.ready === 5 ? '<p class="small">Nejdřív hraje každý s každým, nejhorší vypadne a zbylí čtyři hrají semifinále.</p>' : ''}${ok ? longCup(party.ready) : ''}</section>${wait}<button class="seal" data-pp="propose" ${ok ? '' : 'disabled'}>Navrhnout turnaj</button><button class="shout" data-pp="drop">Nechat výběr na ostatních</button>`;
      return `<p><b>🤝 Bitva proti hráči</b></p>${section(SEC.size, chips('size', [[3, '3 na 3'], [5, '5 na 5'], [10, '10 na 10']], c.size))}${section(SEC.map, chips('even', [[1, '⚖️ Souměrná mapa'], ['', '🏞 Různorodá mapa']], c.even ? 1 : ''), ground(c.even))}${section(SEC.time, chips('time', Object.entries(TIMES).map(([v, t]) => [v, `⏳ ${t} (${v} s)`]), c.time), 'Platí na rozkaz v každé pauze.')}${section(SEC.rated, chips('rated', RATED, c.rated ? 1 : ''), marks(c.rated))}
      ${free > 1 ? '<p class="small">Hraje s tebou ten, kdo návrh přijme první.</p>' : ''}${wait}<button class="seal" data-pp="propose" ${free > 0 ? '' : 'disabled'}>Navrhnout bitvu</button><button class="shout" data-pp="drop">Nechat výběr na ${all > 2 ? 'ostatních' : 'druhém'}</button>`;
    }
    if (p.pen && !party.canTake()) return `<p>${by(p.pen.by)} vybírá: ${describe(p.pen.cond)}…</p>${tree}`;
    if (!party.canTake()) return `<p class="small">${all > 2 ? 'Nikdo z ostatních teď hrát nemůže. Až se někdo vrátí do menu, můžete se domluvit.' : p.other.held ? `${esc(p.other.name)} má nedohranou svou hru. Až ji dohraje, můžete se domluvit.` : `${esc(p.other.name)} je teď v bitvě. Až se vrátí do menu, můžete se domluvit.`}</p>${tree}`;
    return `${on ? tree : ''}<button class="seal" data-pp="take">Vybrat ${pick() === 'cupnet' ? 'turnaj' : 'bitvu'}</button><p class="small">Kdo začne první, ten vybírá podmínky. Ostatní je přijmou, nebo odmítnou.</p>${wait}${on ? '' : tree}`;
  }
  const nameless = () => store.card().jmeno ? '' : '<p class="small">Ostatní tě uvidí jen jako „Velitel“.</p><button class="shout" data-go="editor">✏️ Nastavit si jméno</button>';
  const codeBox = p => p.code ? `<p class="code">${p.code}</p><div class="chips mids"><button data-pp="copy">📋 Zkopírovat pozvánku</button></div><p class="small" id="copied"></p>` : '';
  function friendRows(l, full = false) {
    return l.map(f => `<div class="friend"><div><b>${esc(f.name)}</b><small>${store.rankName(f.points)} · ${f.points} · ${STATE[f.state]}</small></div>${f.state !== 'pryc' && home() ? social.state.invited?.uid === f.uid && !social.state.invited.no ? '<button disabled>Pozváno</button>' : `<button data-call="${f.uid}">Pozvat</button>` : ''}${full ? `<button data-del="${f.uid}" title="Odebrat z přátel">${sure === f.uid ? 'Opravdu?' : '✕'}</button>` : ''}</div>`).join('');
  }
  function partyPage() {
    const p = party.state, news = party.note || say, top = news ? `<p class="hint">${esc(news)}</p>` : '';
    if (!p) return `${top}<button class="seal" data-pp="create">Založit party</button><p class="small">Dostaneš kód, který pošleš kamarádům, nebo pozveš někoho z přátel. Vejde se až ${party.MAX} hráčů.</p>${nameless()}
      <h3>Mám kód</h3><div class="chips"><input id="code" maxlength="8" placeholder="KÓD" autocomplete="off" autocapitalize="characters"><button data-pp="join">Připojit se</button></div>
      <h3>Přátelé</h3>${signed() ? friendRows(social.friends().filter(f => f.state !== 'pryc').slice(0, 6)) || '<p class="small">Nikdo z přátel teď není ve hře.</p>' : ''}<button class="shout" data-go="friends">👥 Přátelé a žebříček</button>
      <h3>Náhodný soupeř</h3>${section(SEC.size, chips('qsize', [[3, '3 na 3'], [5, '5 na 5'], [10, '10 na 10']], quick.size))}${section(SEC.map, chips('qeven', [[1, '⚖️ Souměrná mapa'], ['', '🏞 Různorodá mapa']], quick.even ? 1 : ''), ground(quick.even))}${section(SEC.rated, chips('qrated', RATED, quick.rated ? 1 : ''), marks(quick.rated))}<button class="shout" data-pp="random" ${mine() ? 'disabled' : ''}>Najít soupeře</button>${mine() ? '<p class="small">Nejdřív dohraj svou rozehranou hru.</p>' : ''}<p class="small">Bitva začne hned, jak se někdo najde. Mapu určí ten, kdo hledal dřív.</p>
      <p class="small">Hraje se přes prostředníka, takže se dá spojit z každé sítě a adresu tvého zařízení (IP) nikdo z hráčů nezjistí.</p>`;
    if (p.quick) return `${top}<p>${p.state === 'search' ? `Hledám soupeře na ${p.cond.size} na ${p.cond.size}…` : 'Soupeř nalezen, připravuji bojiště…'}</p><p class="small">Najdu jen toho, kdo hledá ve stejnou chvíli stejně velkou bitvu. Nech hru otevřenou.</p><button class="shout" data-pp="leave">Zrušit</button>`;
    const wait = { opening: 'Zakládám party…', joining: 'Připojuji se k party…', hello: 'Spojuji se…', back: 'Spojení vypadlo, zkouším to znovu…', wait: '' }[p.state];
    const leave = '<button class="shout leave" data-pp="leave">🚪 Odejít z party</button>';
    if (!p.other) return `${top}${wait ? `<p>${wait}</p>` : `<p>Pošli kamarádům kód a nech hru otevřenou. Do party se vejde až ${party.MAX} hráčů:</p>${codeBox(p)}${signed() ? `<h3>Pozvat přítele</h3>${friendRows(social.friends().filter(f => f.state !== 'pryc')) || '<p class="small">Nikdo z přátel teď není ve hře.</p>'}` : ''}${talk()}`}${leave}`;
    const add = signed() ? p.men.filter(m => m.tag && !social.knows(m.tag)).map(m => `<button class="shout" data-friend="${m.tag}">➕ Přidat do přátel: ${esc(m.name)}</button>`).join('') : '';
    const self = { ...me(), name: `${p.name ?? me().name} (ty)` }, list = p.men.length < 2 ? `<div class="duo">${who(self)}<span>⚔️</span>${who(p.other)}</div>` : `<div class="crew">${who(self)}${p.men.map(m => who({ ...m, name: `${m.held ? '⏳ ' : m.busy ? '⚔️ ' : ''}${m.name}` })).join('')}</div>`;
    const call = party.size < party.MAX && signed() ? friendRows(social.friends().filter(f => f.state !== 'pryc' && f.state !== 'party').slice(0, 5)) : '';
    return `${top}${list}<div class="stat">${terms()}</div><h3>Chat</h3>${talk()}<p class="small">Kód party: <b>${p.code}</b> · ${party.size} z ${party.MAX} hráčů</p><div class="chips"><button data-pp="copy">📋 Zkopírovat pozvánku</button></div><p class="small" id="copied"></p>${call ? `<h3>Pozvat přítele</h3>${call}` : ''}${add}${leave}`;
  }
  function friendsPage() {
    const s = social.state, tabs = `<div class="chips"><button data-ftab="pratele" class="${tab === 'pratele' ? 'on' : ''}">Přátelé</button><button data-ftab="zebricek" class="${tab === 'zebricek' ? 'on' : ''}">🏆 Žebříček</button></div>`, top = `${say ? `<p class="hint">${esc(say)}</p>` : ''}${s.error ? `<p class="hint">${esc(s.error)}</p>` : ''}`;
    const out = !cloud.state.on ? '<p class="small">Účty se připravují.</p>' : cloud.signed && !cloud.state.ready ? '<p class="small">Připojuji se k účtu…</p>' : '<p>Přátelé patří k účtu. Založ si ho, nebo se přihlas.</p><button class="seal" data-go="data">Otevřít účet</button><p class="small">Bez účtu můžeš hrát s kamarádem přes kód party.</p>';
    if (tab === 'zebricek') { const l = social.ranking(); return `${tabs}${top}<table class="rank">${l.map((f, i) => `<tr class="${f.me ? 'me' : ''}"><td>${['🥇', '🥈', '🥉'][i] ?? i + 1 + '.'}</td><td><b>${esc(f.name)}</b><br><small>${store.rankName(f.points)}</small></td><td><b>${f.points}</b><br><small>cti</small></td><td>${f.wins}/${f.battles}<br><small>výhry</small></td></tr>`).join('')}</table>${l.length < 2 ? s.on ? '<p class="small">Až přidáš přátele, uvidíš tu, kdo je výš.</p>' : out : '<p class="small">Řadí se podle bodů cti.</p>'}`; }
    if (!s.on) return tabs + top + (s.error ? '<button class="shout" data-pp="retry">Zkusit znovu</button>' : out);
    const asks = social.asks(), sent = social.sent(), l = social.friends();
    return `${tabs}${top}<p>Tvůj kód hráče: <b class="tag">${showTag(s.tag) || '…'}</b> <button data-pp="copyTag" class="tiny">📋</button></p><p class="small" id="copied"></p>${nameless()}
      <div class="chips"><input id="tag" maxlength="12" placeholder="#KÓD HRÁČE" autocomplete="off" autocapitalize="characters"><button data-pp="add" ${busy ? 'disabled' : ''}>Přidat</button></div>
      ${asks.length ? `<h3>Žádosti</h3>${asks.map(f => `<div class="friend"><div><b>${esc(f.name)}</b><small>${showTag(f.tag)}</small></div><button data-yes="${f.uid}">Přijmout</button><button data-del="${f.uid}" data-now="1">✕</button></div>`).join('')}` : ''}
      <h3>Přátelé${l.length ? ` (${l.length})` : ''}</h3>${friendRows(l, true) || '<p class="small">Zatím nikdo. Vyměňte si s kamarádem kódy hráče.</p>'}
      ${sent.length ? `<h3>Čeká na přijetí</h3>${sent.map(f => `<div class="friend"><div><b>${esc(f.name)}</b><small>${showTag(f.tag)}</small></div><button data-del="${f.uid}" data-now="1">Zrušit</button></div>`).join('')}` : ''}`;
  }
  function status(cup = pick() === 'cupnet') {
    const p = party.state, o = p?.other; if (!p || p.quick) return cup ? 'Jen v party, pro 3 až 6 hráčů, nebo 8' : 'S přítelem, přes kód, nebo náhodný soupeř';
    if (party.cup.plays()) return 'Turnaj právě běží'; const many = p.men.length > 1 ? `${party.size} hráčů v party` : null;
    return !o ? p.state === 'wait' ? `Kód ${p.code}, čeká se na ostatní` : 'Spojuji se…' : p.offer ? p.offer.mine ? 'Čeká se na odpověď na tvůj návrh' : `${by(p.offer.by)} má pro tebe návrh` : mine() ? 'Hrát s nimi můžeš, až dohraješ svou hru' : p.pen && p.pen.by !== p.id ? `${by(p.pen.by)} vybírá…` : many ?? `${esc(o.name)}: ${o.held ? 'dohrává svou hru' : o.busy ? 'je v bitvě' : 'domluvte si bitvu'}`;
  }
  function bar() { // na domovské obrazovce, když jsem v party
    const p = party.state; if (!p || p.quick) return party.note ? `<p class="hint mid">${esc(party.note)}</p>` : '';
    const o = p.other;
    return `<div class="party">${['duel', 'cupnet'].includes(pick()) ? '' : `<button class="mode tale" data-go="duel"><span class="ico">👥</span><span><b>Party${o ? `: ${p.men.map(m => esc(m.name)).join(', ')}` : ''}</b><small>${status()}</small></span><em>▸</em></button>`}${chat ? talk() : ''}<div class="pair">${o || p.chat.length ? `<button data-pp="chat" class="${chat ? 'on' : ''}">💬 Chat${p.unread && !chat ? ` <i class="dot">${p.unread}</i>` : ''}</button>` : ''}${p.code ? `<button data-pp="copy" title="Zkopírovat pozvánku">📋 ${p.code}</button>` : ''}<button data-pp="leave">🚪 Odejít</button></div><p class="small mid" id="copied"></p></div>`;
  }
  // Zpráva nad menu: pozvánka od přítele nebo návrh bitvy
  const news = document.createElement('div'); news.id = 'zprava'; document.body.append(news);
  function banner() {
    const p = party.state, f = p?.offer && !p.offer.mine && open() !== 'duel' ? p.offer : null, c = !f && signed() ? social.calls()[0] : null;
    const html = open() === null ? '' : f ? `<p><b>${by(f.by)}</b> navrhuje:</p>${details(f.cond, f.n)}${f.cond.q === 'cup' ? longCup(f.n) : ''}${f.cond.q === 'duel' && f.n > 2 ? '<p class="small">Hraje ten, kdo návrh přijme první.</p>' : ''}<div class="pair"><button class="seal" data-pp="yes">Přijmout</button><button class="shout" data-pp="no">Odmítnout</button></div>`
      : c ? `<p><b>${esc(c.name)}</b> tě zve do party.</p><div class="pair"><button class="seal" data-come="${c.uid}">Přidat se</button><button class="shout" data-nope="${c.uid}">Odmítnout</button></div>` : '';
    if (news.dataset.h !== html) { news.dataset.h = html; news.innerHTML = html; news.classList.toggle('on', !!html); wire(news); }
  }
  async function run(fn) { say = ''; busy = true; try { const t = await fn(); if (typeof t === 'string') say = t; } catch (e) { say = explain(e); } busy = false; refresh(); }
  const val = (box, id) => box.querySelector('#' + id)?.value ?? '';
  async function copy(box, t) { const el = box.querySelector('#copied'); try { await navigator.clipboard.writeText(t); if (el) el.textContent = 'Zkopírováno.'; } catch { if (el) el.textContent = t; } }
  function wire(box) {
    const on = (q, fn) => box.querySelectorAll(q).forEach(b => b.onclick = () => fn(b)), acts = {
      create: () => { say = ''; party.create(); }, join: () => { say = ''; party.join(val(box, 'code')); }, random: () => party.random(quick), leave: () => { social.uninvite(); say = ''; chat = false; party.leave(); }, copy: () => copy(box, invite()), copyTag: () => copy(box, showTag(social.state.tag)),
      take: () => party.take(pick() === 'cupnet' ? 'cup' : 'duel'), tree: () => watch(), propose: () => party.propose(), drop: () => party.drop(), recall: () => party.recall(), yes: () => party.answer(true), no: () => party.answer(false), retry: () => social.start(),
      say: () => { const i = box.querySelector('#chatText'); if (party.say(i.value)) { text = ''; const n = root()?.querySelector('#chatText'); if (n) { n.value = ''; n.focus(); } lines(root()); } }, chat: () => { chat = !chat; if (chat) party.seen(); refresh(); },
      add: () => { const i = box.querySelector('#tag'); run(async () => { const t = await social.add(i.value); const n = root()?.querySelector('#tag'); if (n) n.value = ''; return t; }); },
    };
    on('[data-pp]', b => acts[b.dataset.pp]());
    on('[data-set]', b => { const i = b.dataset.set.indexOf(':'), k = b.dataset.set.slice(0, i), v = b.dataset.set.slice(i + 1); if (k[0] === 'q') { quick = k === 'qsize' ? { ...quick, size: +v } : k === 'qrated' ? { ...quick, rated: !!v } : { ...quick, even: !!v }; refresh(); } else party.set({ [k]: ['even', 'rated'].includes(k) ? !!v : +v }); });
    on('[data-friend]', b => run(() => social.add(b.dataset.friend)));
    on('[data-ftab]', b => { tab = b.dataset.ftab; say = ''; refresh(); });
    on('[data-yes]', b => run(() => social.accept(b.dataset.yes)));
    on('[data-del]', b => { const u = b.dataset.del; if (!b.dataset.now && sure !== u) { sure = u; return refresh(); } sure = ''; run(() => social.remove(u)); });
    on('[data-call]', b => { party.clearNote(); party.create(code => run(() => social.invite(b.dataset.call, code))); if (open() === 'friends') show('duel'); });
    on('[data-come]', b => { const c = social.calls().find(q => q.uid === b.dataset.come); if (!c) return banner(); social.reply(c.uid, true).catch(() => {}); say = ''; party.join(c.code); show('duel'); });
    on('[data-nope]', b => { social.reply(b.dataset.nope, false).catch(() => {}); banner(); });
    const i = box.querySelector('#chatText'); if (i) { i.value = text; i.oninput = () => text = i.value; i.onfocus = () => setTimeout(() => i.scrollIntoView({ block: 'nearest' }), 350); i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); acts.say(); } }; }
    const c = box.querySelector('#code'); if (c) c.onkeydown = e => { if (e.key === 'Enter') acts.join(); };
    const t = box.querySelector('#tag'); if (t) t.onkeydown = e => { if (e.key === 'Enter') acts.add(); };
  }
  const root = () => document.getElementById('lide'), html = { duel: partyPage, friends: friendsPage, home: bar };
  function refresh() { // rozepsaná pole a kurzor zůstanou
    const sub = document.getElementById('modeSub'); if (sub && ['duel', 'cupnet'].includes(pick())) sub.innerHTML = status();
    banner(); const box = root(), make = html[open()]; if (!box || !make) return;
    if (open() === 'duel' || (chat && open() === 'home')) party.seen();
    const next = make(); if (box.dataset.h === next && box.firstChild) return lines(box); box.dataset.h = next;
    const old = Object.fromEntries([...box.querySelectorAll('input')].map(i => [i.id, i.value])), at = document.activeElement?.id;
    box.innerHTML = next; wire(box); redraw(box); lines(box);
    for (const i of box.querySelectorAll('input')) if (i.id !== 'chatText' && old[i.id]) i.value = old[i.id];
    if (at && old[at] !== undefined) box.querySelector('#' + at)?.focus();
  }
  return {
    tell(t) { say = t; refresh(); },
    status,
    slot: () => '<div id="lide"></div>', refresh,
    draw() { const b = root(); if (b) delete b.dataset.h; refresh(); },
    leave() { say = ''; sure = ''; party.clearNote(); },
    party(what) { // něco se v party změnilo
      if (what === 'prisel') { social.uninvite(); chat = true; } if (what === 'konec' || what === 'odesel') chat = chat && !!party.state;
      if (open() !== null) view.setGuest(party.state?.other && !party.state.quick ? store.safeLook(party.state.other.look) : null); social.poke(); refresh();
    },
    social(what) { if (what === 'odmitl') say = `Hráč ${social.state.invited?.name ?? ''} pozvánku odmítl.`; refresh(); },
    asks: () => signed() ? social.asks().length : 0, cleanCode,
  };
}
