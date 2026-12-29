// Diktování: slova se ukazují se zpožděním, opravují se podle bitvy a nic se nezdvojí ani neztratí
import { createVoice, createSteady, fixWords, termsFor, readPolish } from '../src/voice.js';
import { NAMES } from '../src/plan.js';
import { WEAPONS } from '../src/sim.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; console.log(k, ...x); };
const terms = termsFor(null, Object.values(NAMES), Object.values(WEAPONS).map(w => w.name));
for (const [a, b] of [['hatory a takedo schovejte se', 'Hattori a Takedo schovejte se'], ['ať hatori běží za takedou', 'ať Hattori běží za Takedou'], ['tady je most a tamhle brána', 'tady je most a tamhle brána'], ['všichni se schovejte za balvany na naší straně a potom zaútočte ve formaci klín', 'všichni se schovejte za balvany na naší straně a potom zaútočte ve formaci klín'], ['ten s nagynatou půjde první', 'ten s naginatou půjde první'], ['vezmi kusarygamu', 'vezmi kusarigamu'], ['hodina hodiny taková kanál katastrofa sandál oblohou', 'hodina hodiny taková kanál katastrofa sandál oblohou'], ['uesugy drží pozici', 'Uesugi drží pozici']]) if (fixWords(a, terms) !== b) bad('slova', a, '→', fixWords(a, terms));
{ const s = createSteady(700); if (s.feed(['Všichni', 'zaútočte'], 0, 0) !== 0) bad('hned'); if (s.ready(0, 699) !== 0 || s.ready(0, 700) !== 2) bad('zpozdeni'); if (s.feed(['Všichni', 'zatočte', 'doleva'], 0, 800) !== 1) bad('zmena'); if (s.feed(['Všichni', 'zatočte', 'doleva'], 3, 810) !== 3) bad('potvrzene'); }
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run(android, script, polish) {
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: android ? 'Android Chrome' : 'Windows Chrome' }, configurable: true });
  let text = 'Velitel jde první.', note = '', on = false, recs = []; const history = [];
  class Rec { constructor() { recs.push(this); } start() { this.live = true; } abort() { this.live = false; } }
  const io = { get: () => text, set: t => { text = t; history.push(t); }, note: t => note = t, on: v => on = v, terms: () => terms, phrases: () => [], polish };
  const v = createVoice(io, { Recognition: Rec, delay: 60 }), say = (...l) => recs.at(-1).onresult({ results: l.map(([t, f, c = 0.9]) => Object.assign([{ transcript: t, confidence: c }], { isFinal: !!f })) });
  v.start(); await script({ say, recs, v, get text() { return text; }, get note() { return note; }, set text(t) { text = t; } }); return { text, history, note, on, recs };
}
let r = await run(false, async q => { q.say(['hatory']); if (q.text !== 'Velitel jde první.') bad('ukazal-hned', q.text); if (!q.note.includes('hatory')) bad('nahled', q.note); await wait(230); if (q.text !== 'Velitel jde první. Hattori') bad('po-chvili', q.text); q.say(['hatory schová']); q.say(['hatory schovej se za most']); await wait(230); q.say(['hatory schovej se za most', true], ['a potom']); await q.v.stop(); });
if (r.text !== 'Velitel jde první. Hattori schovej se za most a potom' || r.on) bad('pc', r.text); if (r.history.some(t => /schová\b/.test(t))) bad('preslech-videt', r.history);
r = await run(true, async q => { q.say(['všichni', true, 0], ['všichni útok', true, 0.9]); await wait(200); q.recs.at(-1).onend(); if (q.recs.length !== 2) bad('obnova', q.recs.length); q.say(['teď']); await wait(200); await q.v.stop(); });
if (r.text !== 'Velitel jde první. Všichni útok teď') bad('android', r.text);
r = await run(false, async q => { q.say(['zautočte', true]); await q.v.stop(); }, async t => t.replace('Zautočte', 'Zaútočte.')); if (r.text !== 'Velitel jde první. Zaútočte.') bad('ai', r.text);
r = await run(false, async q => { q.say(['zautočte', true]); const s = q.v.stop(); q.text = 'něco jiného'; await s; }, async t => { await wait(50); return 'přepsáno'; }); if (r.text !== 'něco jiného') bad('prepsal-hrace', r.text);
r = await run(false, async q => { q.recs.at(-1).onerror({ error: 'not-allowed' }); }); if (!/Povol/.test(r.note) || r.on) bad('zakaz', r.note);
r = await run(false, async q => { q.say(['útok']); q.v.stop(false); q.recs.at(-1).onresult({ results: [] }); }); if (r.text !== 'Velitel jde první.') bad('odchod', r.text);
{ let n = ''; createVoice({ note: t => n = t, on() {}, get: () => '' }, { Recognition: null }).start(); if (!/Chrom/.test(n)) bad('nepodporovano', n); }
for (const [j, ok] of [[{ text: 'Hattori se schová za most.' }, true], [{ text: 'Ano' }, false], [{}, false], [{ text: 'a '.repeat(40) }, false]]) { let good = true; try { readPolish(j, 'hatory se schová za most'); } catch { good = false; } if (good !== ok) bad('oprava', j); }
console.log('Selhání:', fail);
