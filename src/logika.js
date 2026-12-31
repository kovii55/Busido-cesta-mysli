// Podklady pro hodnocení Logiky: co hráč při každém rozkazu věděl, kdo měl jakou zbraň, kde stál a jak to potom dopadlo.
import { WEAPONS, nearestPlace, formationIn, markNo } from './sim.js';
import { SHAPES } from './formations.js';
import { ALLIES, NAMES } from './plan.js';

const place = (sim, p) => { const f = nearestPlace(sim, p, 5); return `${f?.name ? `u místa „${f.name}“, ` : ''}${p.z > 3 ? 'naše strana' : p.z < -3 ? 'strana nepřítele' : 'střed'}${p.x < -7 ? ' vlevo' : p.x > 7 ? ' vpravo' : ''}`; };
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const living = sim => ALLIES.map(id => sim.byId[id]).filter(u => u.hp > 0);

// Stav ve chvíli rozkazu, jen to, co hráč mohl vědět
export function situation(sim) {
  const us = living(sim), known = Object.entries(sim.seen ?? {}).filter(([id]) => sim.byId[id].hp > 0 && !sim.byId[id].lurk);
  const forms = [...new Set(us.map(u => u.squad))].map(k => formationIn(sim, k)).filter(Boolean);
  return {
    cas: Math.round(sim.t),
    nasi: us.map(u => `${NAMES[u.id]}: ${WEAPONS[u.weapon].name}, životy ${Math.round(u.hp)}, ${place(sim, u)}`),
    znamiNepratele: known.map(([id, s]) => `nepřítel ${markNo(sim, id)}: ${s.armed ? WEAPONS[sim.byId[id].weapon].name : 'neznámá zbraň'}, ${place(sim, s)}, od nejbližšího z našich ${Math.round(Math.min(...us.map(u => gap(u, s))))} m${sim.t - s.t > 4 ? `, viděn před ${Math.round(sim.t - s.t)} s` : ''}`),
    ...(forms.length ? { formace: forms.map(f => `${SHAPES[f.shape]?.name ?? f.shape}: ${f.order.map((id, i) => `${NAMES[id]} (${WEAPONS[sim.byId[id].weapon].name}${i ? '' : ', v čele'})`).join(', ')}`) } : {}),
  };
}
const sum = l => l.reduce((a, e) => a + (e.dmg ?? 0), 0);
// Co se stalo od rozkazu do další pauzy
export function outcome(sim, seg) {
  const l = sim.events.filter(e => e.type === 'hit' && e.seg === seg + 1), ours = id => ALLIES.includes(id), our = l.filter(e => ours(e.src)), their = l.filter(e => ours(e.tgt)), fell = their.filter(e => e.dead).map(e => NAMES[e.tgt]);
  return l.length ? `způsobeno ${sum(our)}, utrženo ${sum(their)}${our.some(e => e.dead) ? `, padlo nepřátel ${our.filter(e => e.dead).length}` : ''}${fell.length ? `, padl: ${fell.join(', ')}` : ''}` : 'bez zásahů';
}
// Jak kdo se svou zbraní bojoval
export function deeds(sim) {
  return ALLIES.map(id => sim.byId[id]).filter(Boolean).map(u => { const hits = sim.events.filter(e => e.type === 'hit'), got = hits.filter(e => e.tgt === u.id), near = got.filter(e => !WEAPONS[e.weapon]?.ranged), end = got.find(e => e.dead); return `${NAMES[u.id]}, ${WEAPONS[u.weapon].name}: způsobil ${sum(hits.filter(e => e.src === u.id))}, dostal ${sum(got)}${near.length && got.length ? ` (nablízko ${sum(near)})` : ''}${end ? `, padl v ${Math.round(end.t)}. s` : ''}`; });
}
// Síla a slabina zbraní, které na bojišti opravdu jsou (nepřátelské jen ty, které hráč viděl)
export function weaponGuide(sim) {
  const have = new Set([...ALLIES.map(id => sim.byId[id]?.weapon), ...Object.entries(sim.seen ?? {}).filter(([, s]) => s.armed).map(([id]) => sim.byId[id].weapon)].filter(Boolean));
  return [...have].map(k => { const w = WEAPONS[k]; return `${w.name}: ${w.ranged ? 'střelec, ' : ''}dosah ${w.range} m, rána ${w.dmg} jednou za ${w.cd} s. ${w.info}`; });
}
// Dlouhá bitva velkého týmu: menší AI by takové zadání nevzaly, proto prostřední rozkazy zůstanou bez výčtu našich lidí
export function fit(list, max = 9000) {
  const out = list.map(o => ({ ...o })), long = () => JSON.stringify(out).length > max;
  for (const key of ['nasi', 'formace', 'znamiNepratele']) for (let i = 1; i < out.length - 1 && long(); i++) if (out[i].situace?.[key]) { const { [key]: _, ...rest } = out[i].situace; out[i].situace = rest; }
  return out;
}
export const terrain = sim => [...new Set(sim.world.features.filter(f => f.name).map(f => f.name))].slice(0, 18).join(', ');

// Pravidla známky, stejná pro jednotlivé rozkazy i pro závěr
export const LOGIC_RULES = `Logiku posuzuj podle toho, co hráč v té chvíli věděl:
  1. ZBRANĚ: dostal každý úkol, na který se jeho zbraň hodí? Střelci mají stát dál, mít výhled a krytí a nemají jít na tělo; dlouhé zbraně a štít patří dopředu; rychlé a krátké na obchvat nebo přepad; pomalé těžké zbraně potřebují krytí. Ber v úvahu i známé zbraně nepřítele (proti střelcům kryt nebo rychlé sblížení, proti dlouhým zbraním nejít po jednom).
  2. TERÉN: využil balvany, porosty, mosty, brody, tvrze a výšky, nebo aspoň nešel zbytečně přes otevřené pole pod palbou?
  3. SOUHRA: drží tým pohromadě, je pořadí ve formaci rozumné (kdo je v čele), reaguje rozkaz na to, co se právě stalo?
  4. PŘIMĚŘENOST: málo rozkazů nebo příliš jednoduchý rozkaz („všichni útok“, pauza bez rozkazu) je chyba jen tehdy, když situace chtěla víc: přesila, střelec na ráně, zraněný vpředu, různé zbraně se stejným úkolem, nepřítel v zádech. Pak známku sraž o 15 až 40 a napiš, co chybělo. Když jednoduchý rozkaz k situaci opravdu stačil, nic nesrážej. Stejně tak nedávej body navíc za délku.
  Stupnice: 85–100 využívá sílu zbraní i terénu a odpovídá situaci; 60–84 rozumné s menší chybou; 35–59 moc jednoduché nebo zbraně použité napůl špatně; 0–34 jde proti zbraním a situaci, nebo skoro nevelel, i když měl.`;
