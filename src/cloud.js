// Účet hráče: přihlášení (e-mail a heslo, odkaz v e-mailu, Google, druhý krok) a ukládání postupu do účtu.
// Bez údajů ve firebase.js je všechno vypnuté a hra ukládá jen do zařízení.
import { onSaved, quietly } from './saves.js';

const VER = '13.5.1', CDN = `https://www.gstatic.com/firebasejs/${VER}/firebase-`, META = 'busido.ucet', MAIL = 'busido.ucet.email';
export const loadSdk = async () => { const [app, auth, db] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(/* @vite-ignore */ `${CDN}${m}.js`))); return { app, auth, db }; };

const SAY = {
  'auth/invalid-credential': 'E-mail nebo heslo nesedí.', 'auth/wrong-password': 'E-mail nebo heslo nesedí.', 'auth/user-not-found': 'E-mail nebo heslo nesedí.', 'auth/invalid-email': 'Tohle není platný e-mail.',
  'auth/email-already-in-use': 'Na tenhle e-mail už účet je. Přihlas se.', 'auth/weak-password': 'Heslo je moc slabé, dej aspoň 10 znaků.', 'auth/password-does-not-meet-requirements': 'Heslo je moc slabé.', 'auth/too-many-requests': 'Moc pokusů za sebou. Počkej pár minut, nebo si heslo obnov.',
  'auth/network-request-failed': 'Nejde se připojit k internetu.', 'auth/popup-closed-by-user': 'Přihlášení přes Google jsi zavřel.', 'auth/cancelled-popup-request': 'Přihlášení přes Google jsi zavřel.', 'auth/popup-blocked': 'Prohlížeč zablokoval okno Googlu. Povol vyskakovací okna.',
  'auth/invalid-verification-code': 'Kód nesedí. Zkontroluj, že je v telefonu správný čas.', 'auth/code-expired': 'Kód už vypršel, opiš nový.', 'auth/totp-challenge-timeout': 'Kód už vypršel, přihlas se znovu.', 'auth/user-disabled': 'Tenhle účet je zablokovaný.', 'auth/invalid-action-code': 'Odkaz už neplatí, nech si poslat nový.', 'auth/expired-action-code': 'Odkaz už neplatí, nech si poslat nový.',
  'auth/quota-exceeded': 'Dnes už se nedá poslat další e-mail. Přihlas se heslem, nebo to zkus zítra.', 'auth/unverified-email': 'Nejdřív potvrď svůj e-mail.', 'auth/requires-recent-login': 'Pro tuhle změnu se přihlas znovu.', 'auth/credential-already-in-use': 'Tenhle Google účet už patří k jinému hernímu účtu.', 'auth/provider-already-linked': 'Google už je připojený.',
  'auth/operation-not-allowed': 'Tenhle způsob přihlášení zatím není v úložišti hry zapnutý.', 'permission-denied': 'Účet nedovolil postup přečíst nebo uložit. Přihlas se e-mailem a heslem.', unavailable: 'Účet teď není dostupný, zkusím to později.', 'resource-exhausted': 'Úložiště je pro dnešek plné. Postup zůstává v zařízení a nahraje se později.',
};
export const explain = e => /failed to fetch|networkerror/i.test(e?.message ?? '') ? SAY['auth/network-request-failed'] : SAY[e?.code] ?? SAY[String(e?.code ?? '').replace(/^firestore\//, '')] ?? (e?.message ? `Nepovedlo se: ${String(e.message).replace(/^Firebase: /, '')}` : 'Nepovedlo se.');
// Heslo: délka je důležitější než zvláštní znaky
export function weak(pass, email = '') {
  if (pass.length < 10) return 'Heslo musí mít aspoň 10 znaků.';
  if (new Set(pass).size < 5) return 'Heslo se moc opakuje.';
  if (/^(\d+|heslo.*|password.*|qwert.*|busido.*|samuraj.*)$/i.test(pass)) return 'Tohle heslo by někdo snadno uhodl.';
  if (email && pass.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length > 3) return 'Heslo nemá obsahovat tvůj e-mail.';
  return null;
}

// store: { data() → text, load(text), fresh() → bool, reset(), brief(text) → krátký popis }
export function createCloud({ config, store, changed = () => {}, sdk = loadSdk, page = () => location.origin + location.pathname, emulate = null, delay = 4000, idle = () => true, leaving = async () => {}, wiping = async () => {} }) {
  let S = null, auth = null, db = null, timer = 0, busy = false, again = false, link = null;
  const st = { on: !!config, ready: false, user: null, sync: '', choice: null, second: null, google: true, note: '' };
  const meta = () => { try { return JSON.parse(localStorage.getItem(META)) ?? {}; } catch { return {}; } };
  const setMeta = m => { try { m ? localStorage.setItem(META, JSON.stringify({ ...meta(), ...m })) : localStorage.removeItem(META); } catch {} };
  const tell = () => changed(st), say = t => { st.sync = t; tell(); };
  const ref = () => S.db.doc(db, 'hraci', auth.currentUser.uid);
  const view = u => u && { email: u.email, verified: u.emailVerified, password: u.providerData.some(p => p.providerId === 'password'), google: u.providerData.some(p => p.providerId === 'google.com'), second: S.auth.multiFactor(u).enrolledFactors.length > 0 };

  let opening = null;
  const open = () => !config ? null : opening ??= start().catch(e => { opening = null; S = null; st.sync = 'Účet teď není dostupný, hra ukládá do zařízení a nahraje to později.'; tell(); console.warn(e); });
  async function start() {
    S = await sdk(); const app = S.app.initializeApp(config);
    auth = S.auth.getAuth(app); db = S.db.getFirestore(app); auth.languageCode = 'cs'; emulate?.(S, auth, db);
    if (S.auth.isSignInWithEmailLink(auth, location.href)) link = location.href;
    await new Promise(ok => { let first = true; S.auth.onAuthStateChanged(auth, async u => {
      st.user = view(u); st.ready = true; st.choice = null;
      if (u) { tell(); await meet().catch(e => { say(explain(e)); if (e.code !== 'permission-denied') timer = setTimeout(sync, 60000); }); }
      tell(); if (first) { first = false; ok(); }
    }); });
    if (link && !auth.currentUser) { let mail = ''; try { mail = localStorage.getItem(MAIL) ?? ''; } catch {} if (mail) await api.finishLink(mail).catch(e => { st.note = explain(e); tell(); }); else { st.askMail = true; tell(); } }
  }

  // --- postup ---
  const remote = async () => { const d = await S.db.getDoc(ref()); return d.exists() ? d.data() : null; };
  async function put(rev, google = st.google) { // zapíše jen tehdy, když mezitím nezapsal nikdo jiný
    const data = store.data(), next = await S.db.runTransaction(db, async t => {
      const d = await t.get(ref()), now = d.exists() ? d.data().rev : 0; if (now !== rev) throw Object.assign(new Error('novější'), { code: 'novejsi' });
      t.set(ref(), { data, rev: now + 1, at: S.db.serverTimestamp(), google }); return now + 1;
    });
    setMeta({ uid: auth.currentUser.uid, rev: next, dirty: store.data() !== data }); return next;
  }
  function take(r) { quietly(() => store.load(r.data)); setMeta({ uid: auth.currentUser.uid, rev: r.rev, dirty: false }); }
  async function meet() { // po přihlášení: který postup platí
    const r = await remote(), m = meta(), mine = m.uid === auth.currentUser.uid;
    if (r) st.google = r.google !== false;
    if (!r) { await put(0); return say('Postup je uložený v účtu.'); }
    if (mine && r.rev === m.rev) { if (m.dirty) await put(r.rev); return say('Postup je uložený v účtu.'); }
    if ((mine && !m.dirty) || (!mine && store.fresh()) || store.data() === r.data) { take(r); return say('Postup z účtu je načtený.'); }
    st.choice = { there: store.brief(r.data), here: store.brief(store.data()), r }; say('');
  }
  async function sync() {
    clearTimeout(timer); timer = 0;
    if (!auth?.currentUser || st.choice) return;
    if (busy) { again = true; return; }
    busy = true; st.sync = 'Ukládám do účtu…'; tell();
    try { if (meta().uid === auth.currentUser.uid) { await put(meta().rev ?? 0); st.sync = 'Postup je uložený v účtu.'; } else await meet(); }
    catch (e) { if (e.code === 'novejsi') await meet().catch(x => { st.sync = explain(x); }); else { st.sync = explain(e); timer = setTimeout(sync, 60000); } }
    busy = false; tell(); if (again) { again = false; sync(); }
  }
  onSaved(() => { if (!meta().uid) return; setMeta({ dirty: true }); clearTimeout(timer); timer = setTimeout(sync, delay); });
  globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) sync(); else if (document.visibilityState === 'visible' && st.user && !timer && !busy && !st.choice && idle()) meet().catch(() => {}); });
  globalThis.addEventListener?.('online', () => { if (!meta().uid) return; if (!S) open(); else if (meta().dirty) sync(); });

  // Přihlášení, které může chtít druhý krok
  async function enter(fn, then = null) { // then = co udělat, až bude přihlášení potvrzené (i druhým krokem)
    st.second = null; st.note = '';
    try { await fn(); return await then?.(); } catch (e) {
      if (e.code !== 'auth/multi-factor-auth-required') throw e;
      const res = S.auth.getMultiFactorResolver(auth, e), hint = res.hints.find(h => h.factorId === 'totp'); if (!hint) throw e;
      st.second = { res, hint, then }; tell(); return null;
    }
  }
  const user = () => auth.currentUser, again2 = async pass => st.user.password ? S.auth.reauthenticateWithCredential(user(), S.auth.EmailAuthProvider.credential(user().email, pass)) : S.auth.reauthenticateWithPopup(user(), new S.auth.GoogleAuthProvider());
  const refresh = async () => { await user()?.reload(); st.user = view(user()); tell(); };
  const api = {
    get state() { return st; }, open, sync, refresh,
    async register(email, pass) { const w = weak(pass, email); if (w) throw new Error(w); const c = await S.auth.createUserWithEmailAndPassword(auth, email, pass); await S.auth.sendEmailVerification(c.user, { url: page() }).catch(() => {}); st.note = 'Účet je založený. Na e-mail ti přišel odkaz k potvrzení adresy (podívej se i do spamu).'; tell(); },
    login: (email, pass) => enter(() => S.auth.signInWithEmailAndPassword(auth, email, pass)),
    google: () => enter(() => S.auth.signInWithPopup(auth, new S.auth.GoogleAuthProvider())),
    async secondStep(code) { const { res, hint, then } = st.second; await res.resolveSignIn(S.auth.TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.replace(/\s/g, ''))); st.second = null; await then?.(); tell(); },
    cancelSecond() { st.second = null; tell(); },
    async sendLink(email) { await S.auth.sendSignInLinkToEmail(auth, email, { url: page(), handleCodeInApp: true }); try { localStorage.setItem(MAIL, email); } catch {} st.note = 'Odkaz k přihlášení je na cestě. Otevři ho na tomhle zařízení.'; tell(); },
    async finishLink(email) { await enter(() => S.auth.signInWithEmailLink(auth, email, link)); link = null; st.askMail = false; try { localStorage.removeItem(MAIL); history.replaceState(null, '', page()); } catch {} },
    async forgot(email) { await S.auth.sendPasswordResetEmail(auth, email, { url: page() }).catch(e => { if (e.code !== 'auth/user-not-found') throw e; }); st.note = 'Jestli na ten e-mail účet je, přišel na něj odkaz ke změně hesla.'; tell(); },
    async verify() { await S.auth.sendEmailVerification(user(), { url: page() }); st.note = 'Odkaz k potvrzení je na cestě.'; tell(); },
    async setPassword(old, pass) { const w = weak(pass, user().email); if (w) throw new Error(w); const done = async () => { st.note = 'Heslo je nastavené.'; await refresh(); }; if (st.user.password) return enter(() => again2(old), async () => { await S.auth.updatePassword(user(), pass); await done(); }); await S.auth.linkWithCredential(user(), S.auth.EmailAuthProvider.credential(user().email, pass)); await done(); },
    async linkGoogle() { await S.auth.linkWithPopup(user(), new S.auth.GoogleAuthProvider()); st.note = 'Google je připojený.'; await refresh(); },
    // vypnuté přihlášení přes Google hlídají pravidla úložiště: s Googlem se pak k postupu nikdo nedostane
    async allowGoogle(on) { if (!on && !st.user.password) throw new Error('Nejdřív si nastav heslo, jinak by ses nepřihlásil.'); const old = st.google; st.google = on; try { await put(meta().rev ?? 0); } catch (e) { st.google = old; throw e; } st.note = on ? 'Přihlášení přes Google je zapnuté.' : 'Přihlášení přes Google je vypnuté, k postupu pustí jen heslo nebo odkaz v e-mailu.'; tell(); },
    async startSecond(pass) { if (!st.user.verified) throw new Error('Nejdřív potvrď svůj e-mail.'); if (!st.user.password) throw new Error('Nejdřív si nastav heslo.'); await again2(pass); const s = await S.auth.TotpMultiFactorGenerator.generateSecret(await S.auth.multiFactor(user()).getSession()); st.secret = { s, key: s.secretKey, url: s.generateQrCodeUrl(user().email, 'BUSIDO') }; tell(); },
    async confirmSecond(code) { await S.auth.multiFactor(user()).enroll(S.auth.TotpMultiFactorGenerator.assertionForEnrollment(st.secret.s, code.replace(/\s/g, '')), 'Aplikace s kódy'); st.secret = null; st.note = 'Dvoufázové ověření je zapnuté.'; await refresh(); },
    cancelSecret() { st.secret = null; tell(); },
    async stopSecond(pass) { await enter(() => again2(pass), async () => { const m = S.auth.multiFactor(user()); await m.unenroll(m.enrolledFactors[0]); st.note = 'Dvoufázové ověření je vypnuté.'; await refresh(); }); },
    async choose(what) { const c = st.choice; st.choice = null; if (what === 'ucet') take(c.r); else { await put(c.r.rev); } say('Postup je uložený v účtu.'); },
    // odhlášení: postup zůstane v účtu a v zařízení se začíná od nuly
    async logout() { while (busy) await new Promise(r => setTimeout(r, 100)); const own = meta().uid === user().uid; if (own && !st.choice && meta().dirty) { await sync(); if (meta().dirty) throw new Error('Postup se teď nepodařilo uložit do účtu. Připoj se k internetu a zkus to znovu, ať o nic nepřijdeš.'); } clearTimeout(timer); timer = 0; await leaving(); await S.auth.signOut(auth); if (own) { setMeta(null); quietly(() => store.reset()); } st.note = own ? 'Odhlášeno. Postup zůstal v účtu, tady začínáš od začátku.' : 'Odhlášeno.'; st.sync = ''; st.google = true; tell(); },
    async remove(pass) { await enter(() => again2(pass), async () => { clearTimeout(timer); timer = 0; await wiping(); await S.db.deleteDoc(ref()); await S.auth.deleteUser(user()); setMeta(null); st.note = 'Účet i postup v něm jsou smazané. V tomhle zařízení postup zůstal.'; st.sync = ''; tell(); }); },
    // přihlášení vypršelo a hráč se k účtu nechce vracet: v zařízení začne od nuly
    forget() { setMeta(null); quietly(() => store.reset()); st.note = ''; st.sync = ''; tell(); },
    get signed() { return !!config && !!(meta().uid || st.user); }, // postup v zařízení patří účtu (i bez internetu)
    kit: () => auth?.currentUser && st.user ? { S, db, uid: auth.currentUser.uid } : null, // pro přátele
    dismiss() { st.note = ''; },
  };
  return api;
}
