// Průzkum: pořadí a lidé se střídají a nespolehlivý svědek není nikde označený
import { makeWorld } from '../src/terrain.js';
import { makeSim } from '../src/sim.js';
import { scout, readScenario, pool } from '../src/memory.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 3) console.log(k, ...x); }, who = {}, liar = {}, place = {};
const giveaway = /zr[aá]dc|lh[aá][rř]|nespolehliv|tvrdí|Jenže|podvod/i;
for (let seed = 1; seed <= 300; seed++) {
  const sim = makeSim(makeWorld(seed, { size: [3, 5, 10][seed % 3] })), l = scout(sim);
  if (l.length < 4) bad('málo hlášení', seed, l.length);
  if (l.some(t => giveaway.test(t))) bad('prozrazení', seed, l.find(t => giveaway.test(t)));
  who[l[0].split(' ')[0]] = 1 + (who[l[0].split(' ')[0]] ?? 0);
  const i = sim.startFacts.findIndex(f => f.tag === 'falešná stopa');
  if (i >= 0) { liar[l[i].split(' ')[0]] = 1 + (liar[l[i].split(' ')[0]] ?? 0); place[i] = 1 + (place[i] ?? 0); if (sim.startFacts[i].heard !== l[i]) bad('nesedí', seed); if (seed < 9) console.log('  např.:', l[i]); }
}
// totéž od AI: označený zrádce se přejmenuje, věta o něm zmizí, pořadí se promíchá
const sim = makeSim(makeWorld(5, { size: 5 })), ids = pool(sim).map(i => i.id).filter(i => !/lecka|fama|jmeno/.test(i)), fama = pool(sim).find(i => i.id.startsWith('fama:')).id, first = {};
for (let k = 0; k < 200; k++) {
  const sc = readScenario({ title: 'x', briefing: 'y', doctrine: 'vlny', ambush: null, reports: [{ who: 'Zvěd', text: 'Slyšel u brodu tiché cinknutí.', items: [ids[0]] }, { who: 'Ostřílený voják', text: 'Našel zlomený šíp u cesty.', items: [ids[1]] }, { who: 'Mnich', text: 'Cítil kouř z ohniště.', items: [ids[2]] }, { who: 'Zrádce', text: 'U keře se prý někdo skrývá, viděl tam stín. Je to nespolehlivý člověk.', items: [fama], reliable: false }] }, sim);
  first[sc.reports[0].who] = 1; if (sc.reports.some(q => /zrádc|nespolehliv/i.test(q.who + q.text))) bad('AI prozrazení', JSON.stringify(sc.reports)); if (sc.reports.length !== 4) bad('AI ztratila hlášení');
}
if (Object.keys(first).length < 4) bad('AI pořadí', Object.keys(first).join());
if (Object.keys(who).length < 12) bad('první mluví pořád stejní');
console.log('první:', Object.keys(who).length, 'různých; nespolehlivý:', Object.keys(liar).length, 'různých, na místech', JSON.stringify(place), 'Selhání:', fail);
