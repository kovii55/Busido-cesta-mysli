// Účet: přihlášení, dvě zařízení, střet postupů, odhlášení, druhý krok. Firebase je tu nahrazený malou napodobeninou s pravidly z firestore.rules.
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); };
const { createCloud, weak } = await import('../src/cloud.js');
const store = await import('../src/profile.js'), { onSaved } = await import('../src/saves.js');
const err = code => Object.assign(new Error(code), { code });
const server = { users: {}, docs: {}, n: 0, offline: false, writes: 0 };
// jedno zařízení = vlastní localStorage a vlastní přihlášení; moduly hry jsou společné, proto se zařízení přepínají
let disk = {};
globalThis.localStorage = { getItem: k => disk[k] ?? null, setItem: (k, v) => { disk[k] = String(v); }, removeItem: k => { delete disk[k]; } };
globalThis.location = { href: 'https://hra.test/', origin: 'https://hra.test', pathname: '/' };
function sdk(dev) {
  const wrap = u => u && { uid: u.uid, get email() { return u.email; }, get emailVerified() { return u.verified; }, get providerData() { return u.by.map(p => ({ providerId: p })); }, u, reload: async () => {} };
  const set = async (u, by) => { dev.by = by; dev.auth.currentUser = wrap(u); await dev.fn?.(dev.auth.currentUser); };
  const net = () => { if (server.offline) throw err('auth/network-request-failed'); };
  const check = (a, mail, pass) => { net(); const u = Object.values(server.users).find(u => u.email === mail); if (!u || u.pass !== pass) throw err('auth/invalid-credential'); return u; };
  const gate = (u, by, go) => { if (u.totp) throw Object.assign(err('auth/multi-factor-auth-required'), { u, by, go }); return go(); };
  const may = (write, next) => { const me = dev.auth.currentUser, d = server.docs[me.uid]; if (server.offline || server.docsDown) throw err('unavailable'); if (d && !d.google && dev.by === 'google.com') throw err('permission-denied'); if (write && (next.rev !== (d?.rev ?? 0) + 1 || next.data.length > 9e5)) throw err('permission-denied'); };
  class Google {}
  return async () => ({
    app: { initializeApp: () => ({}) },
    auth: {
      getAuth: () => dev.auth = { currentUser: null }, isSignInWithEmailLink: (a, l) => /oobCode/.test(l), onAuthStateChanged: (a, fn) => { dev.fn = fn; fn(a.currentUser); }, multiFactor: u => ({ enrolledFactors: u.u.totp ? [{ uid: 't', factorId: 'totp' }] : [], getSession: async () => ({}), enroll: async a => { if (a.code !== '123456') throw err('auth/invalid-verification-code'); u.u.totp = true; }, unenroll: async () => { u.u.totp = false; } }),
      createUserWithEmailAndPassword: async (a, email, pass) => { net(); if (Object.values(server.users).some(u => u.email === email)) throw err('auth/email-already-in-use'); const u = server.users['u' + ++server.n] = { uid: 'u' + server.n, email, pass, verified: false, by: ['password'] }; await set(u, 'password'); return { user: a.currentUser }; },
      sendEmailVerification: async u => { u.u.mailed = true; }, signInWithEmailAndPassword: async (a, m, p) => { const u = check(a, m, p); return gate(u, 'password', () => set(u, 'password')); },
      signInWithPopup: async () => { const u = Object.values(server.users).find(u => u.by.includes('google.com')); return gate(u, 'google.com', () => set(u, 'google.com')); }, GoogleAuthProvider: Google, linkWithPopup: async u => { u.u.by.push('google.com'); },
      signInWithEmailLink: async (a, m) => { const u = Object.values(server.users).find(u => u.email === m); if (!u) throw err('auth/invalid-email'); u.verified = true; return gate(u, 'password', () => set(u, 'password')); }, sendSignInLinkToEmail: async () => {}, sendPasswordResetEmail: async () => { throw err('auth/user-not-found'); },
      getMultiFactorResolver: (a, e) => ({ hints: [{ uid: 't', factorId: 'totp' }], resolveSignIn: async x => { if (x.code !== '123456') throw err('auth/invalid-verification-code'); await e.go(); } }),
      TotpMultiFactorGenerator: { assertionForSignIn: (id, code) => ({ code }), generateSecret: async () => ({ secretKey: 'ABCD', generateQrCodeUrl: () => 'otpauth://x' }), assertionForEnrollment: (s, code) => ({ code }) },
      EmailAuthProvider: { credential: (m, p) => ({ m, p }) }, reauthenticateWithCredential: async (u, c) => { const x = check(null, c.m, c.p); return gate(x, 'password', async () => {}); }, updatePassword: async (u, p) => { u.u.pass = p; }, linkWithCredential: async (u, c) => { u.u.pass = c.p; u.u.by.push('password'); },
      signOut: async a => { a.currentUser = null; await dev.fn(null); }, deleteUser: async u => { delete server.users[u.uid]; dev.auth.currentUser = null; await dev.fn(null); },
    },
    db: {
      getFirestore: () => ({}), doc: (d, c, id) => id, serverTimestamp: () => 0, deleteDoc: async id => { may(); delete server.docs[id]; }, getDoc: async id => { may(); const d = server.docs[id]; return { exists: () => !!d, data: () => d }; },
      runTransaction: async (d, fn) => { let next = null; const out = await fn({ get: async id => { may(); const x = server.docs[id]; return { exists: () => !!x, data: () => x }; }, set: (id, v) => { next = [id, v]; } }); may(true, next[1]); server.docs[next[0]] = next[1]; server.writes++; return out; },
    },
  });
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const make = () => { const d = { disk: {} }; d.cloud = createCloud({ config: {}, delay: 20, sdk: sdk(d), store: { data: store.packed, load: store.unpack, fresh: store.isFresh, reset: store.resetAll, brief: store.brief } }); return d; };
const on = d => { disk = d.disk; }, win = () => store.saveBattle({ size: 3, win: true, memory: 80, logic: 80, top: false }), count = () => store.battles().length, no = async (k, p) => { try { await p; bad(k); } catch (e) { return e; } };
// saved() slyší všechna zařízení najednou; to druhé má v tu chvíli cizí disk, proto se pouští jen po jednom
const A = make(); on(A); win(); win(); await A.cloud.open(); if (A.cloud.signed) bad('host');
await no('slabe', A.cloud.register('jan@x.cz', 'kratke')); for (const p of ['1234567890', 'aaaaaaaaaaa', 'heslo12345678', 'jannovak-super']) if (!weak(p, 'jannovak@x.cz')) bad('slabe-heslo', p); if (weak('modrý balvan u mostu')) bad('dobre-heslo');
await A.cloud.register('jan@x.cz', 'modry balvan 7'); if (!A.cloud.signed || server.docs.u1?.rev !== 1 || JSON.parse(server.docs.u1.data).bitvy.length !== 2) bad('registrace', server.docs);
if (/"geminiKey|busido\.ai/.test(server.docs.u1.data)) bad('klic');
win(); await wait(60); if (JSON.parse(server.docs.u1.data).bitvy.length !== 3 || server.docs.u1.rev !== 2) bad('ukladani', server.docs.u1.rev);
await A.cloud.sync(); server.offline = true; win(); await wait(60); if (!/Nejde|dostupn/.test(A.cloud.state.sync)) bad('offline', A.cloud.state.sync); await no('odhlaseni-offline', A.cloud.logout()); if (count() !== 4) bad('offline-ztrata'); server.offline = false; await A.cloud.sync(); if (JSON.parse(server.docs.u1.data).bitvy.length !== 4) bad('po-pripojeni');
await A.cloud.logout(); if (count() !== 0 || A.cloud.signed || server.users.u1 === undefined || !server.docs.u1) bad('odhlaseni', count());
if (server.docs.u1.rev !== 4) bad('odhlaseni-prepsalo', server.docs.u1.rev);
await no('spatne-heslo', A.cloud.login('jan@x.cz', 'neco jineho')); await A.cloud.login('jan@x.cz', 'modry balvan 7'); if (count() !== 4) bad('nacteni', count());
await A.cloud.logout(); win(); await A.cloud.login('jan@x.cz', 'modry balvan 7'); if (!A.cloud.state.choice) bad('stret'); if (count() !== 1) bad('stret-prepsal'); await A.cloud.choose('ucet'); if (count() !== 4 || server.docs.u1.rev !== 4) bad('volba-ucet', count());
await A.cloud.logout(); win(); await A.cloud.login('jan@x.cz', 'modry balvan 7'); await A.cloud.choose('zarizeni'); if (JSON.parse(server.docs.u1.data).bitvy.length !== 1) bad('volba-zarizeni');
{ // jiné zařízení mezitím uložilo novější postup
  const d = server.docs.u1, j = JSON.parse(d.data); j.bitvy.push({ ...j.bitvy[0] }); server.docs.u1 = { ...d, data: JSON.stringify(j), rev: d.rev + 1 }; win(); win(); await wait(60); if (!A.cloud.state.choice) bad('novejsi-jinde'); if (JSON.parse(server.docs.u1.data).bitvy.length !== 2) bad('prepsal-novejsi'); await A.cloud.choose('ucet'); if (count() !== 2) bad('novejsi-nacteni'); }
// druhý krok
await no('bez-potvrzeni', A.cloud.startSecond('modry balvan 7')); server.users.u1.verified = true; await A.cloud.refresh(); await A.cloud.startSecond('modry balvan 7'); await no('spatny-kod', A.cloud.confirmSecond('000000')); await A.cloud.confirmSecond('123 456'); if (!A.cloud.state.user.second) bad('druhy-krok');
await A.cloud.logout(); await A.cloud.login('jan@x.cz', 'modry balvan 7'); if (!A.cloud.state.second || A.cloud.state.user || count()) bad('ptat-kod'); await no('kod', A.cloud.secondStep('111111')); await A.cloud.secondStep('123456'); if (!A.cloud.state.user || count() !== 2) bad('po-kodu');
await A.cloud.setPassword('modry balvan 7', 'cerveny most 88'); if (server.users.u1.pass !== 'modry balvan 7') bad('heslo-bez-kodu'); await A.cloud.secondStep('123456'); if (server.users.u1.pass !== 'cerveny most 88') bad('zmena-hesla');
await A.cloud.stopSecond('cerveny most 88'); await A.cloud.secondStep('123456'); if (A.cloud.state.user.second) bad('vypnout-krok');
// Google a jeho vypnutí
{ // první uložení po přihlášení nevyjde: postup hosta zůstane i po odhlášení
  await A.cloud.logout(); win(); server.docsDown = true; await A.cloud.login('jan@x.cz', 'cerveny most 88'); if (!A.cloud.signed) bad('prihlasen'); await A.cloud.logout(); if (count() !== 1) bad('ztrata-hosta', count()); server.docsDown = false; disk = {}; await A.cloud.login('jan@x.cz', 'cerveny most 88'); }
await A.cloud.linkGoogle(); await A.cloud.allowGoogle(false); await A.cloud.logout(); await A.cloud.google(); if (!/nedovolil/.test(A.cloud.state.sync) || count()) bad('google-vypnuty', A.cloud.state.sync, count()); win(); await wait(60); if (JSON.parse(server.docs.u1.data).bitvy.length !== 2) bad('google-prepsal');
disk = {}; await A.cloud.login('jan@x.cz', 'cerveny most 88'); if (count() !== 2 || A.cloud.state.google) bad('heslem', count()); await A.cloud.forgot('nikdo@x.cz');
await A.cloud.logout(); await A.cloud.register('druhy@x.cz', 'uplne jine heslo'); if (count() !== 0 || !server.docs.u2) bad('druhy-ucet'); win(); await wait(60); await A.cloud.remove('uplne jine heslo'); if (server.docs.u2 || server.users.u2 || A.cloud.signed || count() !== 1) bad('smazani');
{ let t = null; try { store.unpack('{"x":1}'); } catch (e) { t = e; } if (!t || count() !== 1) bad('poskozeny'); }
store.resetAll(); if (!store.isFresh()) bad('od-nuly');
console.log('Zápisů:', server.writes, 'Selhání:', fail); process.exit(0);
