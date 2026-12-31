// Jazyky: úplnost slovníků, místa na doplnění, skutečné texty z bitev, rozkazy a odpovědi v cizím jazyce, dodatek pro AI
import { readFileSync } from 'fs';
import * as L from '../src/lang.js';
import { collect } from '../nastroje/texty.mjs';
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan } from '../src/sim.js';
import * as M from '../src/memory.js';
import * as P from '../src/planner.js';
import { validatePlan } from '../src/plan.js';
import { parseOrder } from '../src/parser.js';
import { understand } from '../src/understand.js';
import { callTacticalAI } from '../src/ai.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 6) console.log(k, ...x); }, json = f => JSON.parse(readFileSync(f, 'utf8'));
const dict = Object.fromEntries(['en', 'sk', 'de'].map(c => [c, json(`jazyky/${c}.json`)])), skip = new Set(json('nastroje/neprekladat.json'));

for (const [s, f] of collect('src/')) if (!skip.has(s)) for (const c in dict) if (!(s in dict[c])) bad('chybí překlad', c, f, s);
for (const c in dict) { if (Object.keys(dict[c]).length !== Object.keys(dict.en).length) bad('jiný počet textů', c); for (const [cs, to] of Object.entries(dict[c])) { if (L.holes(cs) !== L.holes(to)) bad('jiná místa na doplnění', c, cs, to); if (/[<>]/.test(to)) bad('značka v překladu', c, to); } }

// texty, které hra skládá za běhu
const ORD = ['Takeda do keře a bodá, já s Hattorim v klínu bez boje na most a pak útok.', 'Všichni za balvany, až vystřelí, zaútočte v klínu.', 'Hattori vystřel do levého keře. Takeda chrání Hattoriho. Velitel obchvat zleva a počkej 3 sekundy.', 'Jeřábí křídla a útok, drž místo u brodu', 'Rozdělte se na dva oddíly. Oddíl A se schová za balvany. Oddíl B je obejde zprava.'];
const seen = new Set(), add = l => { for (const x of [].concat(l ?? [])) if (typeof x === 'string' && x) seen.add(x); };
for (let seed = 1; seed <= (+process.env.N || 14); seed++) { const size = [3, 5, 10][seed % 3], w = makeWorld(seed * 131, { size }), sim = makeSim(w), quiz = []; add(w.features.map(f => f.name)); add(w.biome); M.scout(sim); add(sim.intel);
  for (let k = 0; k < 5 && !sim.over; k++) { sim.segment = k; if (k % 2 === 0) { const r = parseOrder(ORD[(seed + k) % 5], sim), d = P.newDraft(); add(r.notes); P.mergePlan(sim, d, validatePlan(r, w)); add(P.describeAll(sim, d)); add(d.msg); applyPlan(sim, validatePlan(P.buildPlan(d), w)); }
    for (let t = 0; t < 100 && !sim.over; t++) { step(sim); if (t % 9 === 0) add(sim.units.map(u => u.status)); } M.remember(sim); add(sim.log.map(e => e.text)); add(M.facts(sim).map(f => f.text));
    const b = M.brief(sim, quiz), q = M.localQuestion(sim, quiz, b); quiz.push(q); add([q.question, q.answer, M.localGrade(sim, q, 'vlevo').comment]); } }
for (const c in dict) { L.useDict(dict[c], c); let ms = Date.now(); for (const s of seen) { const t = L.tr(s); if (/[ěřů]/i.test(t) || (c !== 'sk' && /[áýčšžíé]/i.test(t))) bad('zůstala čeština', c, s, '→', t); } ms = Date.now() - ms; if (ms / seen.size > 3) bad('pomalé', c, ms / seen.size); }
L.useDict(dict.en, 'en'); for (const [s, t] of [['2,5 m', '2.5 m'], ['Karel', 'Karel'], ['', ''], ['Everyone attack', 'Everyone attack'], ['Kovář: „Jeden z nich má luk. Stojí vlevo.“', 'Blacksmith: “One of them has a bow. He stands on the left.”']]) if (L.tr(s) !== t) bad('ukázka', s, L.tr(s));

// rozkazy: hotový příklad funguje i bez AI, cizí věta bez AI nic neudělá a řekne proč
const w = makeWorld(5), off = { provider: 'offline' }, ex = 'Oddělím se od formace a obejdu je zleva.';
for (const c in dict) { L.useDict(dict[c], c); const s = makeSim(w), t = L.remember('Držím pozici.'); if (L.original(t) !== 'Držím pozici.') bad('příklad se nevrátil do češtiny', c, t);
  const r = await understand({ sim: s, d: P.newDraft(), text: t, only: 'velitel', s: off }); if (!r.ok || r.plan.units.velitel.steps[0].type !== 'hold_position') bad('příklad neplatí', c, r.note);
  if (c === 'sk') { const q = await understand({ sim: s, d: P.newDraft(), text: 'Všetci zaútočte v kline.', s: off }); if (!q.ok) bad('slovenština bez AI', q.note); }
  else { const q = await understand({ sim: s, d: P.newDraft(), text: 'Everyone cross the most and attack', s: off }); if (q.ok || !/jen česky/.test(q.note[0])) bad('cizí věta bez AI', c, q.ok, q.note); } }

// AI: dostane jazyk hráče a její útok se nesmaže jen proto, že v rozkazu není české „zaútočte“
const calls = [], real = globalThis.fetch, G = { provider: 'gemini', geminiKey: 'x', model: 'm', middle: '', fallback: '' };
globalThis.fetch = async (u, o) => { calls.push(JSON.parse(o.body).contents[0].parts[0].text); return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'All attack', units: { velitel: { steps: [{ type: 'move_to', point: { x: 0, z: 0 } }, { type: 'engage', target: 'nearest' }] } } }) }] } }] }) }; };
L.useDict(dict.en, 'en'); L.context.names = () => ['levý most']; { const r = await understand({ sim: makeSim(w), d: P.newDraft(), text: 'Charge the closest one', s: G }); if (!r.byAI || !r.plan.units.velitel.steps.some(q => q.type === 'engage')) bad('AI plán v cizím jazyce', r.note, JSON.stringify(r.plan.units)); }
if (!/JAZYK HRÁČE: .*English/.test(calls[0]) || !/"levý most":"left bridge"/.test(calls[0]) || !/"Velitel":"Commander"/.test(calls[0])) bad('AI neví, v jakém jazyce psát', calls[0].slice(-400));
await callTacticalAI(G, 'x', () => {}, 0, false, true); if (/JAZYK/.test(calls.at(-1))) bad('dodatek i u překladu');
L.useDict({}, 'cs'); await callTacticalAI(G, 'x'); if (/JAZYK/.test(calls.at(-1))) bad('dodatek i česky'); if (L.tr('Útok') !== 'Útok') bad('čeština se mění'); globalThis.fetch = real;

// odpovědi na paměť bez AI v cizím jazyce
{ L.useDict(dict.en, 'en'); const s = makeSim(w); M.scout(s); s.segment = 1; const q = { points: [{ label: 'strana', yes: /vlevo/ }, { label: 'vlevo: balvan', yes: /balvan/ }], facts: [] };
  const a = M.localGrade(s, { ...q, points: [{ label: '„levý most“', yes: /\bmost/ }] }, 'at the left bridge'), b = M.localGrade(s, { ...q, points: [{ label: '„levý most“', yes: /\bmost/ }] }, 'near the bush'); if (a.score !== 100 || b.score) bad('odpověď anglicky', a, b); L.useDict({}, 'cs'); }
console.log('textů', seen.size, 'Selhání:', fail); if (Object.keys(fail).length) process.exitCode = 1;
