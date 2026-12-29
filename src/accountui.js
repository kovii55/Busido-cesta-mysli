// Účet v Nastavení: registrace, přihlášení, zabezpečení, odhlášení. Překresluje jen vlastní rámeček a rozepsaná pole nechává.
import { explain } from './cloud.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createAccount({ cloud, redraw }) {
  let pane = 'login', say = '', busy = false, sure = '', box = null;
  const field = (id, name, type, auto, more = '') => `<label>${name}<input id="${id}" type="${type}" autocomplete="${auto}" ${more}></label>`;
  const code = '<label>Kód z aplikace<input id="aCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>';
  const btn = (act, text, cls = 'shout') => `<button class="${cls}" data-acc="${act}" ${busy ? 'disabled' : ''}>${text}</button>`;
  const line = t => t ? `<p class="small">${esc(t)}</p>` : '';
  function html() {
    const s = cloud.state;
    if (!s.on) return '<p class="small">Účty se připravují. Zatím se postup ukládá jen v tomhle prohlížeči.</p>';
    const top = `${say ? `<p class="hint">${esc(say)}</p>` : ''}${s.note ? `<p class="hint">${esc(s.note)}</p>` : ''}`;
    if (!s.ready) return top + (s.sync ? line(s.sync) + btn('open', 'Zkusit znovu') : '<p class="small">Připojuji se k účtu…</p>');
    if (s.second) return `${top}<p>Účet má dvoufázové ověření. Opiš šestimístný kód z aplikace.</p>${code}${btn('second', 'Potvrdit', 'seal')}${btn('secondNo', 'Zpět')}`;
    if (!s.user) {
      if (s.askMail) return `${top}<p>Přihlašuješ se odkazem z e-mailu. Napiš e-mail, na který přišel.</p>${field('aMail', 'E-mail', 'email', 'email')}${btn('finish', 'Přihlásit', 'seal')}`;
      const lost = cloud.signed ? `<p class="small">Přihlášení skončilo. Přihlas se znovu, postup v zařízení patří k účtu.</p>${btn('forget', sure === 'forget' ? 'Opravdu? Co není v účtu, zmizí' : 'Nepřihlašovat, začít tu od nuly')}` : '';
      const tabs = `<div class="chips"><button data-pane="login" class="${pane === 'login' ? 'on' : ''}">Přihlásit</button><button data-pane="new" class="${pane === 'new' ? 'on' : ''}">Nový účet</button></div>`;
      return top + tabs + (pane === 'new'
        ? `<p class="small">S účtem máš postup na všech zařízeních. Dosavadní postup se do něj přenese. Heslo ať má aspoň 10 znaků a nikde jinde ho nepoužívej.</p>${field('aMail', 'E-mail', 'email', 'username')}${field('aNew', 'Heslo', 'password', 'new-password')}${field('aNew2', 'Heslo znovu', 'password', 'new-password')}${btn('register', 'Založit účet', 'seal')}`
        : `${field('aMail', 'E-mail', 'email', 'username')}${field('aPass', 'Heslo', 'password', 'current-password')}${btn('login', 'Přihlásit', 'seal')}${btn('link', 'Poslat odkaz k přihlášení na e-mail')}${btn('forgot', 'Zapomenuté heslo')}`) + btn('google', 'Pokračovat přes Google') + lost;
    }
    const u = s.user, c = s.choice;
    if (c) return `${top}<p>V účtu i v tomhle zařízení je jiný postup. Který si chceš nechat? Druhý zmizí.</p><button class="mode" data-acc="there"><span><b>Z účtu</b><small>${esc(c.there)}</small></span></button><button class="mode" data-acc="here"><span><b>${sure === 'here' ? 'Opravdu přepsat účet?' : 'Z tohohle zařízení'}</b><small>${esc(c.here)}</small></span></button>`;
    if (s.secret) return `${top}<p>V aplikaci s kódy (třeba Google Authenticator) přidej účet a opiš tenhle klíč:</p><p class="code key">${esc(s.secret.key.replace(/(.{4})/g, '$1 '))}</p><p class="small"><a href="${esc(s.secret.url)}">Na telefonu ji otevři rovnou tady.</a> Klíč si schovej na bezpečné místo: bez něj a bez telefonu se do účtu nedostaneš.</p>${code}${btn('secondOn', 'Zapnout', 'seal')}${btn('secretNo', 'Zpět')}`;
    if (pane === 'pass') return `${top}${u.password ? field('aPass', 'Dosavadní heslo', 'password', 'current-password') : ''}${field('aNew', 'Nové heslo', 'password', 'new-password')}${field('aNew2', 'Nové heslo znovu', 'password', 'new-password')}${btn('password', 'Uložit heslo', 'seal')}${btn('back', 'Zpět')}`;
    if (['two', 'twoOff', 'remove'].includes(pane)) return `${top}<p>${pane === 'remove' ? 'Smaže se účet i postup v něm. Nejde to vrátit. V tomhle zařízení postup zůstane.' : pane === 'two' ? 'Při přihlášení se pak hra zeptá i na kód z telefonu.' : 'K přihlášení pak bude stačit heslo.'}</p>${u.password ? field('aPass', 'Heslo', 'password', 'current-password') : ''}${btn(pane, pane === 'remove' ? sure === 'remove' ? 'Opravdu smazat účet?' : 'Smazat účet' : pane === 'two' ? 'Pokračovat' : 'Vypnout ověření', 'seal')}${btn('back', 'Zpět')}`;
    return `${top}<p><b>${esc(u.email)}</b></p><p class="small">${esc(s.sync)}</p>
      ${u.verified ? '' : `<p class="small">E-mail ještě není potvrzený. Bez toho nejde obnovit účet spolehlivě ani zapnout dvoufázové ověření.</p>${btn('verify', 'Poslat potvrzení znovu')}${btn('check', 'Už jsem ho potvrdil')}`}
      <div class="stat"><p><b>Jak se jde přihlásit</b></p><p class="small">${u.password ? '✅ e-mail a heslo' : '▫️ heslo není nastavené'}<br>✅ odkaz poslaný na e-mail<br>${u.google && s.google ? '✅ Google' : '▫️ Google'}<br>${u.second ? '✅ druhý krok: kód z aplikace' : '▫️ druhý krok není zapnutý'}</p></div>
      ${btn('pass', u.password ? 'Změnit heslo' : 'Nastavit heslo')}${u.google ? btn('googleSet', s.google ? 'Vypnout přihlášení přes Google' : 'Zapnout přihlášení přes Google') : btn('googleAdd', 'Připojit Google')}
      ${u.second ? btn('goTwoOff', 'Vypnout dvoufázové ověření') : btn('goTwo', 'Zapnout dvoufázové ověření')}${btn('logout', sure === 'logout' ? 'Opravdu odhlásit? Tady začneš od nuly' : 'Odhlásit')}${btn('goRemove', 'Smazat účet')}`;
  }
  const val = id => box?.querySelector('#' + id)?.value ?? '';
  const mail = () => { const m = val('aMail').trim(); if (!/^\S+@\S+\.\S+$/.test(m)) throw new Error('Napiš svůj e-mail.'); return m; };
  const fresh = () => { if (val('aNew') !== val('aNew2')) throw new Error('Hesla se neshodují.'); return val('aNew'); };
  const twice = k => { if (sure === k) { sure = ''; return true; } sure = k; return false; };
  const to = p => { pane = p; }, home = async p => { await p; pane = 'login'; };
  const acts = {
    open: () => cloud.open(), login: () => cloud.login(mail(), val('aPass')), register: () => home(cloud.register(mail(), fresh())), google: () => cloud.google(), link: () => cloud.sendLink(mail()), forgot: () => cloud.forgot(mail()), finish: () => cloud.finishLink(mail()),
    second: () => home(cloud.secondStep(val('aCode'))), secondNo: () => cloud.cancelSecond(), there: () => cloud.choose('ucet'), here: () => twice('here') && cloud.choose('zarizeni'), forget: () => twice('forget') && cloud.forget(),
    verify: () => cloud.verify(), check: async () => { await cloud.refresh(); if (!cloud.state.user.verified) throw new Error('E-mail zatím potvrzený není. Klikni na odkaz ve zprávě, podívej se i do spamu.'); },
    pass: () => to('pass'), password: () => home(cloud.setPassword(val('aPass'), fresh())), back: () => to('login'), googleAdd: () => cloud.linkGoogle(), googleSet: () => cloud.allowGoogle(!cloud.state.google),
    goTwo: () => { if (!cloud.state.user.verified) throw new Error('Nejdřív potvrď svůj e-mail.'); if (!cloud.state.user.password) throw new Error('Nejdřív si nastav heslo.'); to('two'); }, two: () => home(cloud.startSecond(val('aPass'))), secondOn: () => cloud.confirmSecond(val('aCode')), secretNo: () => cloud.cancelSecret(),
    goTwoOff: () => to('twoOff'), twoOff: () => home(cloud.stopSecond(val('aPass'))), goRemove: () => to('remove'), remove: () => twice('remove') && home(cloud.remove(val('aPass'))), logout: () => twice('logout') && cloud.logout(),
  };
  function draw() {
    if (!box?.isConnected) return;
    const old = Object.fromEntries([...box.querySelectorAll('input')].map(i => [i.id, i.value])), at = document.activeElement?.id;
    box.innerHTML = html();
    for (const i of box.querySelectorAll('input')) if (old[i.id]) i.value = old[i.id];
    if (at && old[at] !== undefined) box.querySelector('#' + at)?.focus();
    box.querySelectorAll('[data-pane]').forEach(b => b.onclick = () => { pane = b.dataset.pane; say = ''; cloud.dismiss(); draw(); });
    box.querySelectorAll('[data-acc]').forEach(b => b.onclick = async () => {
      if (busy) return; const act = b.dataset.acc; if (sure !== act) sure = '';
      const signed = cloud.signed; say = ''; cloud.dismiss(); busy = true;
      try { const p = acts[act](); draw(); await p; } catch (e) { say = explain(e); }
      busy = false; if (signed !== cloud.signed) redraw(); else draw();
    });
    box.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') box.querySelector('.seal[data-acc]')?.click(); });
  }
  return { attach(el) { box = el; if (cloud.state.on && !cloud.state.ready) cloud.open(); draw(); }, draw, leave() { say = ''; sure = ''; pane = 'login'; cloud.dismiss(); } };
}
