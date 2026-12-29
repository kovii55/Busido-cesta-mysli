// AI vrstva bez sítě: oprava JSON, záložní model, opakování, prompt, první úder v klínu, reakce
import { makeWorld } from '../src/terrain.js';
import { makeSim, applyPlan, step, WEAPONS } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import { extractAndRepairJson as fix, callTacticalAI, buildPrompt, defaults, runners, setPatience, cancelAI, saveSettings } from '../src/ai.js';

const ids = ['velitel', 'hattori', 'takeda'], fail = {};
const bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3 && x.length) console.log(k, ...x); };

const broken = {
  markdown: '```json\n{"units":{"takeda":{"steps":[{"type":"engage"}]}}}\n```',
  okolni_text: 'Jasně, {tady} je plán:\n{"units":{},"formation":"none"}\nHodně štěstí }',
  carky: '{"units":{"takeda":{"steps":[{"type":"engage",},],},},}',
  zalomeni: '{"summary":"první\nřádek","units":{}}',
  useknute: '{"units":{"takeda":{"steps":[{"type":"engage","target":"near',
  komentar: '{"units":{} // hotovo\n}',
  uvozovky: '{"summary":"řekl \\"běž\\", }","units":{}}',
};
for (const [k, t] of Object.entries(broken)) try { if (!fix(t).units) bad(k); } catch (e) { bad(k, e.message); }
if (fix(broken.uvozovky).summary !== 'řekl "běž", }') bad('retezec');
try { fix('nic'); bad('prazdne'); } catch {}

// podvržená síť
const calls = [];
let script;
globalThis.fetch = async (url, o) => { calls.push({ url, body: JSON.parse(o.body) }); const r = script.shift(); if (r instanceof Error) throw r; return { ok: r[0] < 400, status: r[0], statusText: '', text: async () => typeof r[1] === 'string' ? r[1] : JSON.stringify(r[1]) }; };
const good = t => [200, { candidates: [{ content: { parts: [{ text: 'přemýšlím', thought: true }, { text: t }] } }] }];
const s = { ...defaults, provider: 'gemini', geminiKey: 'TEST', middle: '' };
const plan = '{"units":{"takeda":{"steps":[{"type":"engage"}]}}}';
script = [good(plan)]; let r = await callTacticalAI(s, 'x');
if (r.model !== 'gemini-flash-lite-latest' || calls[0].body.generationConfig.responseMimeType !== 'application/json' || calls[0].body.generationConfig.responseSchema) bad('hlavni');
script = [[429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for model' } }], good('```json\n' + plan + '\n```')]; r = await callTacticalAI(s, 'x');
if (r.model !== 'gemma-4-31b-it' || calls.at(-1).body.generationConfig.responseMimeType || !r.errors[0].includes('429') || !r.errors[0].includes('Quota exceeded')) bad('zaloha', r);
script = [good(plan)]; r = await callTacticalAI(s, 'x'); if (r.model !== 'gemma-4-31b-it' || !r.errors[0].includes('odpočívá')) bad('odpocinek', r);
const now = Date.now; Date.now = () => now() + 60000; // odpočinek vypršel
script = [[503, 'busy'], good(plan)]; r = await callTacticalAI(s, 'x'); if (r.model !== 'gemma-4-31b-it' || r.errors.length !== 1) bad('opakovani', r); saveSettings({});
script = [[503, 'busy'], [503, 'busy'], good(plan)]; r = await callTacticalAI(s, 'x'); if (r.model !== 'gemini-flash-lite-latest' || r.errors.length !== 2) bad('druhe-kolo', r); saveSettings({});
script = [good('nevím'), good(plan)]; r = await callTacticalAI(s, 'x'); if (r.model !== 'gemini-flash-lite-latest' || !JSON.stringify(calls.at(-1).body).includes('Oprav pouze')) bad('oprava');
script = [good('nevím'), good('pořád nic'), good(plan)]; r = await callTacticalAI(s, 'x'); if (r.model !== 'gemma-4-31b-it') bad('spatny-json');
script = [good('{"units":{}}'), good('{"units":{}}'), good(plan)]; r = await callTacticalAI(s, 'x', j => { if (!Object.keys(j.units).length) throw new Error('prázdný'); }); if (r.model !== 'gemma-4-31b-it') bad('prazdny-plan');
script = [[400, { error: { message: 'A' } }], [404, { error: { message: 'B' } }]];
try { await callTacticalAI(s, 'x'); bad('chyby'); } catch (e) { if (!/400[\s\S]*A[\s\S]*404[\s\S]*B/.test(e.message)) bad('chyby', e.message); }

// víc AI najednou: pořadí, klíč jen ke své službě, přepnutí při přetížení i při pomalé odpovědi
{
  saveSettings({});
  const m = { ...s, middle: 'gemini-flash-latest', routerKey: 'R', groqKey: 'G' }, chat = t => [200, { choices: [{ message: { content: t } }] }];
  if (runners(m)[0].id !== 'gemini' || runners(m)[1].id !== 'openrouter' || runners(m)[2].id !== 'groq') bad('poradi', runners(m));
  if (runners({ ...defaults, provider: 'gemini', groqKey: 'G' })[0].id !== 'groq' || runners({ ...defaults, groqKey: 'G' }).length) bad('bez-hlavni');
  const log = [], real = globalThis.fetch; let plan2;
  globalThis.fetch = (url, o) => new Promise((ok, no) => { const host = new URL(url).host, [wait, res] = plan2[host] ?? [0, [503, 'x']]; log.push({ host, auth: o.headers.Authorization, url, body: JSON.parse(o.body) }); const t = setTimeout(() => ok({ ok: res[0] < 400, status: res[0], statusText: '', text: async () => typeof res[1] === 'string' ? res[1] : JSON.stringify(res[1]) }), wait); o.signal.addEventListener('abort', () => { clearTimeout(t); log.push({ aborted: host }); no(new Error('aborted')); }); });
  const G = 'generativelanguage.googleapis.com', O = 'openrouter.ai', Q = 'api.groq.com';
  plan2 = { [G]: [5, [503, 'high demand']], [O]: [5, chat(plan)] }; let t0 = performance.now(); r = await callTacticalAI(m, 'x');
  if (r.provider !== 'OpenRouter' || performance.now() - t0 > 300) bad('prepnuti', r);
  if (log.some(l => l.host === G && l.auth) || log.find(l => l.host === O).auth !== 'Bearer R' || log.some(l => l.host !== G && l.url?.includes('TEST'))) bad('klic-jinam', log);
  saveSettings({}); log.length = 0; setPatience(1); // Gemini mlčí: po chvíli odpoví záloha a Gemini se odpojí
  plan2 = { [G]: [5000, good(plan)], [O]: [5000, chat(plan)], [Q]: [20, chat(plan)] }; t0 = performance.now(); r = await callTacticalAI(m, 'x');
  if (r.provider !== 'Groq' || performance.now() - t0 > 900 || log.filter(l => l.aborted).length !== 2) bad('pomala', r, log);
  if (log.find(l => l.host === Q).body.reasoning_effort !== 'low') bad('groq-telo');
  plan2 = { [G]: [100, good(plan)] }; saveSettings({}); r = await callTacticalAI(m, 'x'); if (r.provider !== 'Google Gemini' || log.filter(l => l.host).length !== 4) bad('hlavni-ma-prednost', r);
  plan2 = { [G]: [5000, good(plan)], [O]: [5000, chat(plan)], [Q]: [5000, chat(plan)] }; setTimeout(cancelAI, 100); t0 = performance.now(); try { await callTacticalAI(m, 'x'); bad('zruseni'); } catch (e) { if (!e.message.includes('Zrušeno') || performance.now() - t0 > 300) bad('zruseni', e.message); }
  t0 = performance.now(); try { await callTacticalAI(m, 'x'); bad('trpelivost'); } catch { if (performance.now() - t0 > 2300) bad('trpelivost', performance.now() - t0); }
  setPatience(25); saveSettings({}); globalThis.fetch = real;
}

// různé tvary odpovědi
const w1 = makeWorld(5);
for (const raw of [{ plans: [{ unit: 'Takeda', stepQueue: [{ action: 'engage' }] }] }, { plans: { Takeda: [{ type: 'engage' }] } }, { units: { takeda: { steps: [{ type: 'engage' }] } } }])
  if (validatePlan(raw, w1).units.takeda?.steps[0].type !== 'engage') bad('tvary', JSON.stringify(raw));

let rare = 0, first = 0, fights = 0, leadHits = 0;
for (let seed = 1; seed <= 200; seed++) {
  const sim = makeSim(makeWorld(seed));
  const text = buildPrompt(sim, 'Test');
  if (/undefined|NaN/.test(text)) bad('prompt');
  const hidden = sim.units.filter(u => u.team === 'enemy' && !sim.glimpsed.includes(u.id));
  if (hidden.some(e => text.includes(`"${e.id}"`))) bad('prozrazuje');
  // klín: první úder patří čelu, pokud nikoho z ostatních nezranili dřív
  const order = [ids[seed % 3], ids[(seed + 1) % 3], ids[(seed + 2) % 3]];
  applyPlan(sim, validatePlan({ units: { [order[0]]: { steps: [{ type: 'engage', target: 'nearest' }] } }, formation: { shape: 'wedge', order } }, sim.world));
  const [lead, ...rest] = order.map(id => sim.byId[id]);
  for (let t = 0; t < 60 && !sim.over; t += 0.05) {
    step(sim);
    const early = rest.find(u => u.atk >= 0 && !WEAPONS[u.weapon].ranged); // střelci smějí pálit kdykoli
    if (lead.atk >= 0 || early) {
      fights++;
      if (lead.atk >= 0 && (!early || lead.atk <= early.atk)) first++;
      else if (early.hitT < 0 && lead.hp > 0 && ++rare > 3) bad('klin-prvni', seed, early.id, early.status); // výjimka: čelo zmotané řetězem nebo dlouho bité
      break;
    }
  }
  // reakce: po výstřelu zvedne štít a potom se vrátí k plánu
  const s2 = makeSim(makeWorld(seed));
  applyPlan(s2, validatePlan({ units: { velitel: { steps: [{ type: 'move_to', point: { x: 0, z: 12 } }, { type: 'hold_position' }], reactions: [{ when: { event: 'enemy_fires' }, do: { type: 'shield_wall' } }] } } }, s2.world));
  let up = false;
  for (let t = 0; t < 40; t += 0.05) { step(s2); if (s2.byId.velitel.hp <= 0) break; if (s2.byId.velitel.status === 'Štítová hradba') up = true; }
  if (s2.lastEnemyShot > 0 && s2.byId.velitel.hp > 0 && (!up || s2.byId.velitel.queue[s2.byId.velitel.step]?.type !== 'hold_position')) bad('reakce', seed);
}
console.log(`Klín: čelo udeřilo první v ${first} z ${fights} bitev (jinak se člen bránil po zásahu) · délka promptu ${buildPrompt(makeSim(w1), 'Test').length} znaků`);
console.log('Selhání:', fail);
