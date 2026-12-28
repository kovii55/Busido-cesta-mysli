// Paměť: hlášení, fakta, otázky, hodnocení a jejich dopad v boji
import { makeWorld } from '../src/terrain.js';
import { makeSim, step, applyPlan, applyEffect, canSee } from '../src/sim.js';
import { validatePlan } from '../src/plan.js';
import * as M from '../src/memory.js';

const ids = ['velitel', 'hattori', 'takeda'], fail = {};
const bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4 && x.length) console.log(k, ...x); };
let spies = 0, full = 0, asked = 0, stunned = 0, passes = 0, ready = 0;
for (let seed = 1; seed <= 200; seed++) {
  const sim = makeSim(makeWorld(seed)); M.scout(sim);
  if (seed <= 3) console.log(sim.intel.map(t => ' • ' + t).join('\n') + '\n');
  if (sim.intel.some(t => /undefined|NaN|null/.test(t))) bad('hlaseni', sim.intel);
  const spy = sim.units.find(u => u.lurk);
  if (spy) {
    spies++;
    if (!spy.hidden || sim.glimpsed.includes(spy.id)) bad('spion-videt', seed);
    // projde kolem: bez varování je zaskočen, ve střehu udeří první nebo ho aspoň uvidí včas
    for (const alert of [false, true]) {
      const s = makeSim(makeWorld(seed)), e = s.byId[spy.id], v = s.byId.velitel;
      s.units.forEach(u => { if (u !== e && u !== v) u.hp = u.team === 'enemy' ? 100 : 0; if (u.team === 'enemy' && u !== e) { u.cooldown = 1e9; u.x = -19; u.z = -19; } });
      if (alert) applyEffect(s, { type: 'alert', who: ids }, [e.id]);
      applyPlan(s, validatePlan({ units: { velitel: { steps: [{ type: 'move_to', point: { x: e.x, z: e.z } }] } } }, s.world));
      const seenEarly = canSee(s, v, e);
      if (seenEarly) bad('vidi-hned', seed);
      let hitBy = null;
      for (let t = 0; t < 40 && !hitBy; t += 0.05) { s.units.forEach(u => { if (u.team === 'enemy' && u !== e) { u.x = -19; u.z = -19; u.cooldown = 1e9; } }); step(s); if (v.stun > s.t && !hitBy && v.hp === 100) { if (alert) bad('zaskocen-ve-strehu', seed); } if (v.hp < 100) hitBy = 'e'; if (e.hp < e.hp0) hitBy = 'v'; }
      if (hitBy) { if (alert) { if (hitBy === 'v') ready++; } else { passes++; if (v.stun > 0 && hitBy === 'e') stunned++; else if (hitBy === 'v') bad('uderil-bez-varovani', seed); } }
    }
  }
  // celá bitva s otázkami
  applyPlan(sim, validatePlan({ units: Object.fromEntries(ids.map(id => [id, { steps: [{ type: 'engage', target: 'nearest' }] }])) }, sim.world));
  sim.orderLog = [{ seg: 0, kind: 'celému týmu', text: 'Zaútočte' }];
  const quiz = [];
  for (let seg = 1; seg <= 6 && !sim.over; seg++) {
    sim.seg = seg; for (let t = 0; t < 5; t += 0.05) step(sim);
    M.remember(sim);
    const b = M.brief(sim, quiz), list = b.all;
    if (new Set(list.map(f => f.id)).size !== list.length) { const c = {}; list.forEach(f => (c[f.id] ??= []).push(f.text)); const d = Object.values(c).filter(x => new Set(x).size > 1); if (d.length) bad('id', d); }
    if (list.some(f => /undefined|NaN|null|Kurogane/.test(f.text + (f.q ?? '')))) bad('fakt', list.find(f => /undefined|NaN|null|Kurogane/.test(f.text + (f.q ?? ''))));
    const p = M.questionPrompt(sim, quiz, b); if (/undefined|NaN/.test(p)) bad('prompt');
    const q = M.localQuestion(sim, quiz, b);
    if (quiz.some(o => o.question === q.question)) bad('opakovani', seed, seg, q.question);
    const g = M.localGrade(sim, q, q.answer); asked++; if (g.score >= 60) full++;
    if (M.localGrade(sim, q, 'nevím').effect.type !== 'none') bad('nevim');
    if (!/váha|weight/.test(M.gradePrompt(sim, q, 'x') + p)) bad('prompt2');
    quiz.push({ ...q, reply: 'x', score: g.score, comment: g.comment, effect: g.effect });
  }
}
// čtení odpovědí AI
const sim = makeSim(makeWorld(7)); M.scout(sim); const b = M.brief(sim, []), spy = b.all.find(f => f.tag === 'léčka'), gun = b.all.find(f => f.tag === 'střelec');
const throws = f => { try { f(); return false; } catch { return true; } };
if (!throws(() => M.readQuestion({ question: 'Kde byla ta věc přesně?', answer: 'x', factIds: ['F0'] }, sim, b))) bad('vymysleny-fakt');
if (!throws(() => M.readQuestion({ question: 'Kde stál Džiró, když zavolal?', answer: 'x', factIds: [gun.id] }, sim, b))) bad('jmeno');
const q = M.readQuestion({ question: 'Z které strany zněla zbraň a jaká?', answer: 'x', factIds: [gun.id], points: [{ what: 'strana', share: 1 }], weight: 9 }, sim, b);
if (q.weight !== 1) bad('vaha');
if (M.readGrade({ score: 90, effect: { type: 'alert', who: ['Takeda'] } }, sim, q, 'vlevo').effect.type !== 'none') bad('streh-bez-lecky');
if (M.readGrade({ score: 90, effect: { type: 'ready', who: ['Takeda'] } }, sim, q, 'vlevo').effect.who.join() !== 'takeda') bad('koho');
if (M.readGrade({ score: 90, effect: { type: 'misled' } }, sim, q, 'vlevo').effect.type !== 'none') bad('zmateni');
if (!throws(() => M.readGrade({ comment: 'x' }, sim, q, 'v'))) bad('bez-znamky');
if (M.total({ grades: [{ score: 100, weight: 1 }, { score: 0, weight: 0.5 }] }) !== 67) bad('prumer');
// scénář od AI
{
  const s = makeSim(makeWorld(12, { size: 5 })), items = M.pool(s), bush = items.find(i => i.id.startsWith('lecka:'));
  const rep = (id, text = 'Něco se tam pohnulo u řeky.') => ({ who: 'Mnich', text, items: [id] });
  const good = { title: 'T', briefing: 'B', doctrine: 'kleste', ambush: bush.bush, reports: [rep(bush.id), rep('strelec'), rep('pocet'), rep('plan')] };
  M.applyScenario(s, M.readScenario(good, s));
  if (!s.units.find(u => u.lurk) || s.doctrine !== 'kleste' || s.intel.length !== 4 || M.facts(s).filter(f => f.tag === 'léčka').length !== 1) bad('scenar');
  for (const broken of [{ ...good, doctrine: 'x' }, { ...good, reports: good.reports.slice(1) }, { ...good, ambush: null }, { ...good, reports: [] }]) if (!throws(() => M.readScenario(broken, s))) bad('scenar-kontrola');
  if (/undefined|NaN/.test(M.scenarioPrompt(s))) bad('scenar-prompt');
  M.applyScenario(s, M.readScenario({ ...good, ambush: null, reports: [rep('strelec'), rep('pocet'), rep('plan'), rep('strelec')] }, s));
  if (s.units.some(u => u.lurk)) bad('scenar-bez-lecky');
}
const seenTexts = new Set(); let total = 0, land = 0;
for (let seed = 300; seed < 340; seed++) { const s = makeSim(makeWorld(seed)); for (const t of M.scout(s)) { total++; seenTexts.add(t.replace(/^\S+( zpěvák)? /, '')); } const q = [M.localQuestion(s, [], M.brief(s, []))]; const q2 = M.localQuestion(s, q, M.brief(s, q)); if ([...q, q2].some(x => x.facts.some(f => f.tag === 'terén'))) land++; }
if (land !== 40) bad('teren-otazky', land);
console.log(`Hlášení: ${seenTexts.size} různých ze ${total} ve 40 bitvách`);
console.log(`Léčka v ${spies} z 200 bitev · bez varování zaskočen ${stunned}/${passes}, ve střehu udeřil první ${ready} · správná odpověď uznána ${full}/${asked}`);
console.log('Selhání:', fail);
