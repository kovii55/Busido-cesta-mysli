// Tutoriál: vedená první bitva. Rádce sleduje, co hráč dělá, a další krok ukáže, až je ten předchozí hotový. Funguje celý bez AI.
import { setDoctrine, setClan } from './sim.js';
import { nearestFree } from './nav.js';
import { formationOf } from './planner.js';

export const SEED = 252; // přehledná krajina bez řeky a tvrzí
const steps = d => Object.values(d.units).flat();
const has = (d, t) => steps(d).some(s => s.type === t);
const see = q => { const e = document.querySelector(q); return e && e.getClientRects().length ? e : null; };

// Co rádce říká. at = co se má rozsvítit, done = kdy je krok hotový, next = jde přejít i tlačítkem Dál
const PLAN = [
  { t: 'Vítej! Jsi Velitel a vedeš tři samuraje. V boji nikoho neovládáš přímo, jen dáváš rozkazy. Já jsem rádce a provedu tě první bitvou.', next: true, when: s => s.phase === 'observe' },
  { t: 'Rozhlédni se. Táhni prstem nebo myší po bojišti, přibližuj tlačítky + a −. Nahoře ťukni na jméno a kamera půjde za tím bojovníkem. Rozkazy se tam nedávají, je to jen pohled.', at: () => see('#who'), next: true, when: s => s.phase === 'observe', done: s => s.looked },
  { t: 'Dole je hlášení tvých lidí. Zapamatuj si, co hlásí. V boji už to neuvidíš a hra se tě na to zeptá. Pak ťukni na „Vydat první rozkaz“.', at: () => see('#go'), done: s => s.phase !== 'observe' },
  { t: 'Rozkaz můžeš napsat běžnou větou, namluvit, nebo naklikat. Teď ho naklikáme: ťukni na „Klikat na mapě“.', at: () => see('[data-mode="map"]'), when: s => s.phase === 'order', done: s => s.mode === 'map' },
  { t: 'Nejdřív označ, komu rozkaz dáváš: ťuknutím na mapě, nebo na jména tady dole. Teď ťukni na „Všichni“.', at: () => see('[data-all]'), when: s => s.phase === 'order', done: s => s.plan.sel.length === 3 },
  { t: 'Pohromadě jste silnější. Otevři „Formace“ a vyber Klín. Čelo udeří první a ostatní mu hned pomůžou.', at: () => see('[data-act="wedge"]') ?? see('[data-act="open:form"]'), when: s => s.phase === 'order', done: s => !!formationOf(s.sim, s.plan) },
  { t: 'Teď cesta. Ťukni na mapu kousek před své lidi, směrem k nepříteli.', when: s => s.phase === 'order', done: s => steps(s.plan).some(q => ['move_to', 'take_cover', 'hide_in_bush'].includes(q.type)) },
  { t: 'Pokyny se plní popořadě. Otevři „Čekat“ a vyber „dokud nebude nepřítel skoro na dosah“. Čekání patří k pokynu před sebou, potom se jde na další.', at: () => see('[data-act="wait:enemy_near"]') ?? see('[data-act="open:wait"]'), when: s => s.phase === 'order', done: s => has(s.plan, 'wait_until') },
  { t: 'A nakonec přidej „⚔ Útok“.', at: () => see('[data-act="attack"]'), when: s => s.phase === 'order', done: s => has(s.plan, 'engage') },
  { t: 'V části „Rozkazy“ vidíš celou řadu. Když se spleteš, pomůže „↶ Zpět“. Je to v pořádku? Tak do boje!', at: () => see('#confirm') ?? see('#send'), when: s => s.phase === 'order', done: s => s.phase === 'fight' },
  { t: 'Boj běží po pěti sekundách, pak se zastaví. Nad bojovníky vidíš životy a co zrovna dělají. Formace se nejdřív seřadí, teprve potom vyrazí.', when: s => s.phase === 'fight', done: s => s.phase !== 'fight' },
  { t: 'Paměťová otázka! Bojiště je v mlze, takže odpověz z hlavy. Za správnou odpověď dostanou tvoji lidé v boji výhodu.', at: () => see('#answer'), when: s => s.phase === 'pause' && s.kind === 'question', done: s => s.phase !== 'pause' },
  { t: 'Rozkazy platí dál, dokud je nezměníš. Otázky a pauzy, ve kterých velíš jen sobě, se střídají.', when: s => s.phase === 'fight', done: s => s.phase !== 'fight' },
  { t: 'V téhle pauze velíš jen sobě. Nechceš nic měnit? Dej „Pokračovat“. Celému týmu můžeš zavelet tlačítkem 📣, ale jen třikrát za bitvu.', at: () => see('#send') ?? see('#confirm'), when: s => s.phase === 'pause' && s.kind !== 'question', done: s => s.phase !== 'pause' },
  { t: 'Teď už to zvládneš sám. Dohraj bitvu podle sebe, v dalších pauzách ti jen připomenu, co se dá dělat.', next: true, when: s => ['fight', 'pause'].includes(s.phase) },
];
const TIPS = { question: 'Odpověz z hlavy. Když nevíš, dej „Nevím“, nic horšího než nula se nestane.', solo: 'Zkus „Psát“: napiš třeba „Zaútočím na nejbližšího nepřítele“, nebo ťukni na hotový příklad.', team: 'Velíš celému týmu. Označ lidi, vyber pokyny a potvrď je.' };

// Bojiště tutoriálu: pevné rozestavení, slabší soupeř a hlášení, na která se hra zeptá
export function arrange(sim) {
  const put = (u, x, z, weapon, hp) => Object.assign(u, nearestFree(sim.grid, x, z), { weapon, hp, hp0: hp, lurk: false, hidden: false, crouch: false }), foes = sim.units.filter(u => u.team === 'enemy');
  put(foes[0], -7, -14, 'jumi', 55); put(foes[1], 2, -15, 'tate', 80); put(foes[2], 8, -15, 'wakizasi', 80); setClan(sim, 'Akagi'); setDoctrine(sim, 'vlny');
  ['katana', 'jumi', 'jari'].forEach((w, i) => { sim.units.filter(u => u.team === 'ally')[i].weapon = w; });
  sim.easy = 0.55;
  sim.glimpsed = []; sim.seen = {}; sim.title = 'Tutoriál: první bitva'; sim.briefing = 'Cvičný boj proti slabšímu oddílu. Nic se nezapočítává, takže si v klidu všechno vyzkoušej.';
  sim.intel = ['Takeda: „Napočítal jsem tři nepřátele.“', 'Hattori: „Jeden z nich má luk. Stojí vlevo.“'];
  sim.startFacts = [];
}
// Odpověď se pozná ve všech vestavěných jazycích
export const question = sim => ({ question: 'Kolik nepřátel napočítal Takeda? A na které straně stojí podle Hattoriho jejich lučištník?', answer: 'Tři nepřátelé, lučištník stojí vlevo.', kind: 'hlášení', weight: 1, local: true, factIds: [], facts: [{ enemy: 'e_gun', tag: 'střelec', value: 3 }],
  points: [{ label: 'počet nepřátel', yes: /3|\b(tri|traja|troj|trem|three|drei|tres|trois|tre|trzy|trzech)/ }, { label: 'strana', yes: /vlev|\blev|vlav|\blav|left|link|izquierd|gauche|sinistr|esquerd/ }] });

export function createTutor({ state, stop }) {
  const box = document.createElement('div'); box.id = 'coach'; document.body.append(box); let i = -1, on = false, lit = null, seen = '', from = null, free = false;
  const light = e => { if (lit === e) return; lit?.classList.remove('lit'); lit = e; e?.classList.add('lit'); };
  function show(text, next = false, n = '') {
    const html = text ? `<div class="face">🎓</div><div><p>${text}</p><div class="chips">${next ? '<button data-coach="next">Dál ▸</button>' : ''}<button data-coach="off">${free ? 'Skrýt rádce' : 'Přeskočit výklad'}</button>${n ? `<small>${n}</small>` : ''}</div></div>` : '';
    if (seen === html) return; seen = html; box.innerHTML = html; box.classList.toggle('on', !!html);
    box.querySelectorAll('[data-coach]').forEach(b => b.onclick = () => b.dataset.coach === 'next' ? go() : quit());
  }
  function go() { i++; if (i >= PLAN.length) free = true; tick(); }
  function quit() { on = false; light(null); show(''); stop?.(); }
  function tick() {
    if (!on) return; const s = state();
    if (!s.sim || s.menu || s.phase === 'end') { light(null); show(''); return; }
    const c = s.cam; from ??= { yaw: c.yaw, who: c.who, want: c.want }; s.looked = Math.abs(c.yaw - from.yaw) > 0.25 || c.who !== from.who || Math.abs(c.want - from.want) > 0.5;
    if (!free) {
      const p = PLAN[i]; if (p.done?.(s)) return go();
      // hráč už je dál, než rádce čekal (třeba dal rozkaz rovnou): vynechá, co už neplatí
      if (p.when && !p.when(s)) { const k = PLAN.findIndex((q, j) => j > i && q.when?.(s) && !q.done?.(s)); if (k > 0 && !(s.phase === 'wait')) { i = k; return tick(); } light(null); return show(''); }
      light(p.at?.() ?? null); return show(p.t, p.next, `${i + 1} / ${PLAN.length}`);
    }
    light(null); show(s.phase !== 'pause' ? '' : s.kind === 'question' ? TIPS.question : s.kind === 'solo' ? TIPS.solo : TIPS.team);
  }
  setInterval(tick, 200);
  return { start() { i = 0; on = true; free = false; from = null; seen = null; tick(); }, stop() { on = false; light(null); show(''); }, get on() { return on; } };
}
// Co se hráč dozví po bitvě
export const farewell = win => `<p>${win ? 'Výborně, první vítězství je tvoje!' : 'Tentokrát to nevyšlo, ale na to je cvičení. Zkus to klidně znovu.'}</p>
  <ul class="small"><li>Po opravdové bitvě dostaneš známku za Paměť a za Logiku a podle výsledku body cti.</li><li>Logiku hodnotí jen AI. Zapneš ji v Nastavení (⚙), klíč ke Gemini je zdarma. AI pak rozumí i volně psaným rozkazům a vymýšlí otázky.</li><li>Střelci mají radši odstup, kopí dosáhne nejdál a štít zepředu chrání. Popis zbraní je nahoře pod 🗡.</li><li>Bitvu nemusíš dohrát najednou. Když hru zavřeš nebo ti vypadne, vrátí tě přesně na stejné místo. Dokud nedohraješ, nic jiného ale začít nejde.</li><li>S kamarády hraješ v režimech Proti hráči a Turnaj hráčů. Paměť si procvičíš i v Minihrách.</li></ul>`;
