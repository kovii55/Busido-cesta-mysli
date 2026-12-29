// Přátelé: žádosti, vizitky, pozvánky a hlavně pravidla – co kdo smí vidět a měnit
import { fakeFire } from './fakefire.mjs';
import { createSocial, cleanTag, pairOf } from '../src/social.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); }, wait = (ms = 15) => new Promise(r => setTimeout(r, ms));
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
let clock = Date.now(); const F = fakeFire({ now: () => clock + 7000 }), ids = { a: 'uidA', b: 'uidB', c: 'uidC' }; // server má hodiny o 7 s napřed
const mk = (k, name, points) => { const me = { on: true, where: 'menu', what: [] }; me.db = F.as(ids[k]); me.s = createSocial({ kit: () => me.on ? { S: { db: me.db }, db: {}, uid: ids[k] } : null, card: () => ({ jmeno: name, body: points, vyhry: 3, bitvy: 5 }), where: () => me.where, changed: w => me.what.push(w), now: () => clock }); return me; };
const no = async (k, fn) => { try { await fn(); bad(k); } catch (e) { return e; } };
const A = mk('a', 'Karel', 250), B = mk('b', 'Eva', 900), C = mk('c', '', 0);
for (const p of [A, B, C]) await p.s.start(); await wait(); if (![A, B, C].every(p => /^[A-HJ-NP-Z2-9]{8}$/.test(p.s.state.tag) && !p.s.state.error)) bad('start', A.s.state, C.s.state);
if (F.denied.length) bad('odmitnuto-pri-startu', F.denied);
// než si potvrdí přátelství, nic o sobě nevidí
await no('cizi-vizitka', () => A.db.getDoc('vizitky/uidB'));
await no('vlastni-kod', () => A.s.add(A.s.state.tag)); await no('neznamy', () => A.s.add('ZZZZZZZZ')); await no('kratky', () => A.s.add('abc'));
if (await A.s.add('#' + B.s.state.tag.slice(0, 4) + ' ' + B.s.state.tag.slice(4).toLowerCase()) !== 'Žádost je odeslaná.') bad('zadost'); await wait();
if (B.s.asks()[0]?.name !== 'Karel' || A.s.sent()[0]?.name !== 'Eva' || A.s.friends().length) bad('zadosti', B.s.asks(), A.s.sent()); await no('dvakrat', () => A.s.add(B.s.state.tag));
await no('sam-si-prijmu', () => A.db.updateDoc('pratele/' + pairOf('uidA', 'uidB'), { stav: 'ano' })); await no('pozvat-nepritele', () => A.s.invite('uidB', 'ABC234'));
await B.s.accept('uidA'); await wait(); if (A.s.friends()[0]?.points !== 900 || A.s.friends()[0].state !== 'menu' || B.s.friends().length !== 1) bad('pratele', A.s.friends());
if (A.s.ranking().map(f => f.name).join() !== 'Eva,Karel' || !A.s.ranking()[1].me) bad('zebricek', A.s.ranking());
// stav a odmlčení
B.where = 'bitva'; clock += 1000; B.s.poke(); await wait(1600); if (A.s.friends()[0].state !== 'bitva') bad('stav', A.s.friends()[0]); clock += 300000; if (A.s.friends()[0].state !== 'pryc') bad('odmlcel'); B.where = 'menu'; B.s.poke(); await wait(1600); if (A.s.friends()[0].state !== 'menu') bad('vratil-se');
// pozvánky
await A.s.invite('uidB', 'ABC234'); await wait(); if (B.s.calls()[0]?.code !== 'ABC234' || B.s.calls()[0].name !== 'Karel') bad('pozvanka', B.s.calls()); await no('cizi-pozvanka', () => C.db.getDoc('pozvanky/uidB_uidA')); await no('podvrh-pozvanky', () => C.db.setDoc('pozvanky/uidB_uidC', { komu: 'uidB', od: 'uidC', parta: 'ABC234', ne: false, at: C.db.serverTimestamp() }));
await B.s.reply('uidA', false); await wait(); if (!A.s.state.invited?.no || !A.what.includes('odmitl') || F.docs['pozvanky/uidB_uidA']) bad('odmitnuti', A.s.state.invited, F.docs['pozvanky/uidB_uidA']);
await A.s.invite('uidB', 'ABC235'); await wait(); await B.s.reply('uidA', true); await wait(); if (F.docs['pozvanky/uidB_uidA'] || A.s.state.invited.no) bad('prijeti'); A.s.uninvite();
await A.s.invite('uidB', 'ABC236'); await wait(); clock += 200000; if (B.s.calls().length) bad('stara-pozvanka'); A.s.uninvite(); await wait(); if (F.docs['pozvanky/uidB_uidA']) bad('zruseni');
// vzájemná žádost = rovnou přátelé
await C.s.add(A.s.state.tag); await wait(); if (await A.s.add(C.s.state.tag) !== 'Jste přátelé.') bad('vzajemna'); await wait(); if (A.s.friends().length !== 2 || !C.s.friends().some(f => f.name === 'Karel') || !A.s.friends().some(f => f.name === 'Velitel')) bad('dva', A.s.friends());
// podvody proti pravidlům
const v = (o = {}) => ({ jmeno: 'X', kod: C.s.state.tag, body: 5, vyhry: 1, bitvy: 2, stav: 'menu', at: C.db.serverTimestamp(), ...o });
for (const [k, fn] of Object.entries({ cizi: () => C.db.setDoc('vizitky/uidA', v()), body: () => C.db.setDoc('vizitky/uidC', v({ body: 1e9 })), jmeno: () => C.db.setDoc('vizitky/uidC', v({ jmeno: 'x'.repeat(50) })), navic: () => C.db.setDoc('vizitky/uidC', v({ zprava: 'x' })), vyhry: () => C.db.setDoc('vizitky/uidC', v({ vyhry: 9 })), postup: () => C.db.getDoc('hraci/uidA'), kod: () => C.db.setDoc('kody/ABCDEFGH', { uid: 'uidA' }), kodPrepsat: () => C.db.setDoc('kody/' + A.s.state.tag, { uid: 'uidC' }), pratelstvi: () => C.db.setDoc('pratele/uidA_uidB', { kdo: ['uidA', 'uidB'], od: 'uidC', stav: 'ceka', at: C.db.serverTimestamp() }), rovnouAno: () => C.db.setDoc('pratele/uidB_uidC', { kdo: ['uidB', 'uidC'], od: 'uidC', stav: 'ano', at: C.db.serverTimestamp() }), smazatCizi: () => C.db.deleteDoc('pratele/uidA_uidB'), jina: () => C.db.setDoc('neco/x', { a: 1 }), host: () => F.as(null).getDoc('kody/' + A.s.state.tag) })) await no('podvod-' + k, fn);
await C.db.setDoc('hraci/uidC', { data: '{}', rev: 1, at: C.db.serverTimestamp(), google: false }); await no('google', () => F.as('uidC', 'google.com').getDoc('hraci/uidC')); await no('preskok', () => C.db.setDoc('hraci/uidC', { data: '{}', rev: 5, at: C.db.serverTimestamp(), google: false }));
await A.s.remove('uidB'); await wait(); if (A.s.friends().length !== 1 || B.s.friends().length) bad('odebrani'); await no('po-odebrani', () => B.db.getDoc('vizitky/uidA'));
await C.s.off(); if (C.s.state.on || A.s.friends()[0].state !== 'pryc') bad('odhlaseni', A.s.friends()[0]);
await A.s.wipe(); if (Object.keys(F.docs).some(k => /uidA/.test(k + JSON.stringify(F.docs[k])))) bad('smazani-uctu', Object.keys(F.docs));
{ const G = { ...F, x: 1 }; void G; const old = mk('b', 'Stará pravidla', 1); old.db = fakeFire({ rules: () => false }).as('uidB'); await old.s.start(); if (old.s.state.on || !/pravidla/.test(old.s.state.error)) bad('bez-pravidel', old.s.state); }
if (cleanTag('#ab cd-ef23') !== 'ABCDEF23') bad('kod');
console.log('Selhání:', fail); process.exit(0);
