// Průběh bitvy a její ovládání. Menu je v menu.js.
import { makeWorld } from './terrain.js';
import { makeSim, step, drift, applyPlan, setWeapon, applyEffect, anon, formationIn, WEAPONS } from './sim.js';
import * as memory from './memory.js';
import * as tutor from './tutor.js';
import * as lang from './lang.js';
import { parseOrder, norm } from './parser.js';
import { understand, tryOrder } from './understand.js';
import * as planner from './planner.js';
import { validatePlan, ALLIES, NAMES, COLORS } from './plan.js';
import { SHAPES, numbers } from './formations.js';
import { situation, fit, outcome, deeds, weaponGuide, terrain } from './logika.js';
import { loadSettings, saveSettings, callTacticalAI, cancelAI, testAI, ready, PROVIDERS } from './ai.js';
import { createView } from './render.js';
import { openFormation } from './formwin.js';
import { createMenu, campOf } from './menu.js';
import { createStory } from './storyui.js';
import * as story from './story.js';
import { createVoice, termsFor, polishPrompt, readPolish } from './voice.js';
import * as store from './profile.js';
import * as hold from './resume.js';
import { pack, receive, flow, tempo, weaponsOf, takeWeapons, stand, snapshot, adopt, rules, DROP, QUIET } from './duel.js';

await lang.start(); // zvolený jazyk se načte dřív, než je co vidět
lang.context.names = () => sim ? sim.world.features.map(f => f.name) : [];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const view = createView($('c'), $('labels'));
let sim, phase, planning = null, mode = 'text', drafts = {}, gearOpen = false, segment = 0,
  kind = 'team', slot = 0, shouts = 3, paid = false, stash = {}, quiz = [], waiting = null, review = null, // rytmus pauz a paměť
  lastPlan = null, cheated = false, busy = false, gen = 0, tale = null, forgo = false; // tale = bitva patří do příběhu, forgo = paměťové úlohy vzdané
const SEG = 5, VERSION = '4.9', SHOUTS = { 3: 3, 5: 4, 10: 5 }, DUEL_SEG = 7;
let duel = null; // spojení se soupeřem: { link, size, mine, theirs, peerT, until }

// --- začátek bitvy ---
let lesson = null, asked = 0; // tutoriál: kolo z lessons.js
let keep = null; // hlavička záznamu rozehrané bitvy; turnaje, souboje a tutoriál se neukládají
let bout = null; // zápas turnaje: { kind, size, even, seed, foe, title, done, leave }
async function newBattle(size = store.lastMode(), seed = Math.floor(Math.random() * 1e9), from = null, versus = null, match = null) {
  cancelAI();
  if (!versus) { dropDuel(); menu.party.recall(); menu.party.drop(); }
  const mine = ++gen;
  menu.hide(); saga.stop(); document.body.classList.remove('scene'); setBusy(false);
  lesson = match?.kind === 'lesson' ? match.lesson : null; if (lesson) match = null; asked = 0;
  tale = from; bout = match; forgo = !!(versus || match); // v souboji a v turnaji paměťové úlohy nejsou
  keep = versus || match || lesson ? null : { id: hold.newId(), v: VERSION, kind: 'bitva', size, seed, story: !!from }; if (keep) hold.save(keep, null); document.body.classList.toggle('bout', !!bout);
  sim = makeSim(makeWorld(seed, { size, duel: versus && (versus.link.host ? 'a' : 'b'), even: versus?.even ?? bout?.even ?? true, mirror: !versus && !!bout?.even }), { fixed: lesson?.size === 3 });
  if (tale) story.applyStory(sim, tale);
  if (bout && !versus) memory.arranged(sim, bout);
  if (versus) sim.startFacts = []; else if (lesson) tutor.arrange(sim, lesson); else memory.scout(sim); // hlášení bez AI jsou připravená vždycky
  if (versus) { Object.assign(versus, { mine: -1, theirs: -1, peerT: 0, again: false, wants: false, done: false, out: null, epoch: 0, back: 0, live: Date.now(), id: Math.random().toString(36).slice(2), until: Date.now() + 180000 }); sim.title = match ? match.title : 'Souboj hráčů'; sim.briefing = `${match ? `Hraješ proti hráči ${match.foe}.` : 'Proti tobě stojí živý člověk.'} ${versus.even ? 'Mapa je souměrná' : 'Mapa je různorodá: každá strana má jiný terén a jiný počet úkrytů'}, oba týmy začínají na stejných místech ze své strany a mají stejně životů.`; sim.intel = ['Zbraně soupeře uvidíš až v boji.', `První rozkaz dáš celému týmu. V pauzách velíš jen sobě, celému týmu můžeš zavelet ${SHOUTS[size]}× za bitvu.`, 'Průzkum ani paměťové otázky tu nejsou.', `Na první rozkaz jsou 3 minuty, na každou pauzu ${versus.time} sekund.`, versus.cup ? 'Zápas turnaje: AI hodnotí Logiku, body cti se nemění. Kdo odejde nebo mu spojení vypadne na víc než 10 sekund, prohrává.' : versus.rated ? 'Hodnocená bitva: počítají se body cti a Logika. Kdo odejde nebo mu spojení vypadne na víc než 10 sekund, prohrává.' : 'Přátelská bitva: nic se nepočítá ani nehodnotí.']; }
  kind = 'team'; slot = 0; shouts = SHOUTS[size]; paid = false; stash = {}; quiz = []; waiting = null; review = null; setQuiz(false);
  phase = 'scout'; segment = 0; lastPlan = null; cheated = false; freshDrafts();
  arena('velitel');
  $('sent').textContent = ''; $('card').classList.remove('closed');
  if (!versus && !lesson && loadSettings().provider !== 'offline') {
    renderCard();
    let ready = null; // rozehraná příběhová bitva má hlášení už připravená
    if (tale?.battle.scenario) try { ready = memory.readScenario(tale.battle.scenario, sim, sim.doctrine); } catch {}
    const sc = ready ?? await withAI(memory.scenarioPrompt(sim, store.recentIdeas(!!tale), tale && story.storyContext(tale)), j => memory.readScenario(j, sim, tale ? sim.doctrine : null), () => ({ spare: true }), 1);
    if (mine !== gen) return;
    if (sc.spare) sim.scoutNote = sc.why;
    else { memory.applyScenario(sim, sc); if (!ready) store.saveIdeas(sc.reports.map(r => r.text.slice(0, 70)), !!tale); if (tale && !ready) { tale.battle.scenario = sc; story.save(tale); } }
  }
  if (tale) story.carryIntel(sim, tale);
  phase = 'observe'; keepBattle();
  renderCard(); if (lesson) coach.start(lesson); else coach.stop();
}

// Postaví bojiště do obrazu a vyplní jména nahoře; oči = kdo se dívá
function arena(eyes) {
  view.setLook(store.lookOf(store.profile()));
  view.setWorld(sim); view.reset(); if (sim.size > 3) view.cam.want = 12;
  $('who').innerHTML = sim.lineup.map(id => `<button data-who="${id}">${NAMES[id]}</button>`).join('');
  document.querySelectorAll('[data-who]').forEach(b => b.onclick = () => follow(b.dataset.who, !!planning)); // jména nahoře jen říkají, čí očima se dívá kamera
  follow(eyes);
}

// --- rozehraná bitva: zavření hry ani výpadek ji neukončí ---
function keepBattle() {
  if (!keep || menu.open || ['scout', 'story', 'menu', 'gone', 'wait'].includes(phase)) return;
  hold.save(keep, { sim, phase, mode, segment, kind, slot, shouts, paid, stash, quiz, waiting: waiting?.loading ? null : waiting, lastPlan, cheated, forgo, drafts, eyes: view.cam.who, sent: $('sent').textContent });
}
let kept = 0;
setInterval(() => { if (keep && (phase === 'fight' || ++kept % 3 === 0)) keepBattle(); }, 2000);
document.addEventListener('visibilitychange', () => { if (document.hidden) keepBattle(); });
// Vrátí hráče přesně tam, kde bitvu opustil. Stav z jiné verze hry se nepoužije, stejná bitva začne znovu.
function goOn() {
  const h = hold.head(); if (h?.kind !== 'bitva') return false;
  const T = h.story ? story.load() : null, S = h.v === VERSION ? hold.load(h) : null, ok = S?.sim && S.drafts?.plan;
  if ((h.story && (!T || (!h.over && T.battle?.seed !== h.seed))) || (h.over && !ok)) { hold.clear(h.id); return false; }
  if (!ok) { newBattle(h.size, h.seed, T); return true; }
  dropDuel(); menu.party.recall(); menu.party.drop(); cancelAI(); gen++;
  menu.hide(); saga.stop(); coach.stop(); document.body.classList.remove('scene', 'bout'); setBusy(false);
  lesson = false; bout = null; tale = T; review = null; keep = h;
  ({ sim, phase, segment, kind, slot, shouts, paid, stash, quiz, waiting, lastPlan, cheated, forgo, drafts } = S); planning = null; planner.revive(drafts.plan);
  arena(sim.byId[S.eyes] ? S.eyes : 'velitel'); $('sent').textContent = S.sent ?? ''; $('card').classList.remove('closed'); view.drawPlan(sim);
  setQuiz(phase === 'pause' && kind === 'question' && !forgo);
  if (sim.over) finish(); // zbývalo už jen vyhodnocení
  else if (phase === 'order' || phase === 'pause') setMode(S.mode);
  else { if (phase === 'fight') { acc = -1.5; $('card').classList.add('closed'); } renderCard(); } // chvilka na rozkoukání, než boj poběží dál
  return true;
}

// ten, kdo velí, jde ve formaci, ale není v jejím čele
const inRanks = () => { const id = commander(), f = formationIn(sim, sim.byId[id].squad); return !!f && f.order.includes(id) && f.order[0] !== id && f.chief !== id; };
// Vzorové rozkazy se skládají podle míst, která na mapě opravdu jsou
function examples() {
  if (solo()) return [['Kryt', 'Schovám se za balvan.'], ['Útok', `${inRanks() ? 'Oddělím se od formace a zaútočím' : 'Zaútočím'} na nejbližšího nepřítele.`], ['Držet', 'Držím pozici.'], ['Oddělit se', 'Oddělím se od formace a obejdu je zleva.']];
  const of = t => sim.world.features.filter(f => f.type === t).sort((a, b) => a.x - b.x);
  const acc = f => f.name.replace('levá brána', 'levou bránu').replace('pravá brána', 'pravou bránu').replace('prostřední brána', 'prostřední bránu').replace(/^brána$/, 'bránu');
  const bridge = of('bridge')[0], gate = of('torii').at(-1);
  const spear = ALLIES.find(id => ['jari', 'naginata', 'nagae'].includes(sim.byId[id].weapon));
  if (sim.size > 3) return [
    ['Šupiny', 'Seřaďte se do rybích šupin a zaútočte.'],
    ['Jeřábí křídla', 'Utvořte jeřábí křídla a sevřete je.'],
    ['Dva oddíly', 'Rozdělte se na dva oddíly. Oddíl A se schová za balvany. Oddíl B je obejde zprava.'],
    ['Podle zbraní', 'Střelci se schovají za balvany, kopiníci drží pozici, šermíři je obejdou zleva.'],
    ...(bridge ? [['Přes most', `Všichni přejděte přes ${bridge.name} a zaútočte.`]] : [])];
  const list = [
    ['Balvany a formace', 'Všichni se schovejte za balvany na naší straně, a až nepřátelský střelec vystřelí, společně zaútočte ve formaci — ' + (spear ? 'ten s kopím' : 'Velitel') + ' první a ostatní dva hned za ním.'],
    ['Keř a obchvat', 'Takeda' + (spear === 'takeda' ? ' s kopím' : '') + ' ať se schová do keře a bodá každého, kdo se přiblíží, a my dva se od něj oddělíme a obejdeme je zleva.'],
  ];
  if (bridge) list.push(['Přes most', `Všichni přejděte přes ${bridge.name} a zaútočte.`]);
  if (gate) list.push(['Bránit bránu', `Takeda a Hattori braňte ${acc(gate)}.`]);
  return list;
}

// Kdo velí: Velitel, a když padne, další živý. V „klasické“ pauze velí jen sám sobě.
const commander = () => ALLIES.find(id => sim.byId[id].hp > 0);
const solo = () => phase === 'pause' && kind === 'solo';
const shoutButton = () => `<button id="shout" class="shout" ${shouts ? '' : 'disabled'}>📣 ${shouts ? `Zavelet celému týmu (zbývá ${shouts}×)` : 'Rozkazy celému týmu vyčerpány'}</button>`;
const loadout = () => sim.size > 3 ? `${sim.size} bojovníků` : ALLIES.map(id => `${NAMES[id]}: ${WEAPONS[sim.byId[id].weapon].name}`).join(' · ');
const weaponList = () => { const n = {}; for (const id of ALLIES) (n[sim.byId[id].weapon] ??= []).push(NAMES[id]); return Object.entries(n).map(([k, l]) => `${WEAPONS[k].name}: ${l.join(', ')}`).join(' · '); };

// „Do boje“ a „Pokračovat“ jde vidět a ťuknout, až když je karta sjetá úplně dolů: hráč cestou projde „Rozkazy“
const deep = () => { const c = $('cardBody'); c.classList.toggle('deep', c.scrollTop + c.clientHeight >= c.scrollHeight - 8); };
$('cardBody').addEventListener('scroll', deep, { passive: true }); $('cardBody').addEventListener('toggle', deep, true);
new ResizeObserver(deep).observe($('cardBody')); new MutationObserver(deep).observe($('cardBody'), { childList: true, subtree: true, characterData: true });
function renderCard() {
  document.body.classList.toggle('begun', !!keep && ['pause', 'fight'].includes(phase)); // po prvním rozkazu už se bojiště nemění
  if (voice.on) voice.stop(false);
  const c = $('cardBody');
  $('card').classList.toggle('planning', !!planning);
  if (phase === 'story') return saga.render(c, $('cardTitle'));
  if (phase === 'pause' && kind === 'question') return renderQuestion(c);
  if (planning && (phase === 'order' || phase === 'pause')) return renderPlanner(c);
  if (phase === 'scout') {
    $('cardTitle').textContent = 'Zvědové se vracejí…';
    c.innerHTML = '<p class="small">AI vymýšlí záměr nepřítele a hlášení zvědů pro tuhle bitvu.</p><button class="shout" id="nowait">Nečekat, začít hned</button>';
    $('nowait').onclick = cancelAI;
  } else if (phase === 'observe') {
    $('cardTitle').textContent = sim.title || 'Pozorování bojiště';
    c.innerHTML = `<p class="small">Verze ${VERSION} · ${tale ? 'příběh · ' : bout ? `${bout.title} · ` : ''}${sim.size} na ${sim.size} · ${sim.world.biome}. Rozhlédni se${duel ? '.' : ' a zapamatuj si, co vidíš.'}</p>${bout && !duel ? `<p><b>Soupeř: tým ${esc(bout.foe)}.</b> Zápas je domluvený, na průzkum byla jen chvilka.</p>` : ''}${sim.briefing ? `<p>${esc(sim.briefing)}</p>` : ''}
      <ul>${sim.intel.map(t => `<li>${esc(t).replace(/^([^:]{2,60}):(?= „)/, '<b>$1:</b>')}</li>`).join('')}</ul><p class="small"><b>Naše zbraně:</b> ${weaponList()}</p>
      ${sim.scoutNote ? `<details><summary class="small">Hlášení sestavila hra</summary><pre class="err">${esc(sim.scoutNote)}</pre></details>` : ''}
      <button class="seal" id="go">Vydat první rozkaz</button>`;
    $('go').onclick = () => { phase = 'order'; freshDrafts(); renderCard(); };
  } else if (phase === 'wait') {
    $('cardTitle').textContent = 'Čekám na soupeře';
    c.innerHTML = '<p>Tvůj rozkaz je hotový. Boj začne, jakmile ho dokončí i soupeř.</p>';
  } else if (phase === 'gone') {
    $('cardTitle').textContent = 'Souboj skončil';
    c.innerHTML = `<p>${esc(endNote)}</p><button class="seal" id="home">${menu.party.state && !menu.party.state.quick ? '👥 Zpět do party' : '⌂ Do menu'}</button>`;
    $('home').onclick = goHome;
  } else if (phase === 'order' || phase === 'pause') renderText(c);
  else if (phase === 'fight') {
    $('cardTitle').textContent = 'Boj';
    c.innerHTML = `<p class="small">Sleduj bojiště.</p>`;
  } else renderEnd(c);
}

// --- rozkaz: psaní i ťukání do mapy skládají jeden společný plán ---
const briefing = () => ['scout', 'observe', 'order'].includes(phase) || (phase === 'wait' && !segment);
function freshDrafts() {
  const cmd = sim && solo() ? commander() : null;
  drafts = { text: '', plan: planner.newDraft(cmd, cmd ? sim.byId[cmd].squad : 0), said: [], tapped: false }; mode = 'text'; planning = null; view.cam.plan = { zoom: sim?.size === 10 ? 1.2 : 1, x: 0, z: 0 };
}
function setMode(m) {
  mode = m; $('cardBody').scrollTop = 0;
  const d = drafts.plan;
  if (m !== 'text' && d.quiet !== (m === 'quiet')) planner.action(sim, d, 'quiet');
  planning = m === 'text' ? null : d;
  view.cam.mode = planning ? 'plan' : 'follow';
  $('top').classList.remove('on'); $('sent').textContent = '';
  if (planning) refreshPlan(); else { view.drawPlan(sim); renderCard(); }
}
function modeTabs() {
  return `<div class="chips tabs">${[['text', '✍️ Psát'], ['map', '👆 Klikat na mapě']].map(([k, n]) => `<button data-mode="${k}" class="${(mode === 'text') === (k === 'text') ? 'on' : ''}">${n}${k === 'text' && mode !== k && drafts.text.trim() ? ' •' : ''}</button>`).join('')}</div>`;
}
const gearList = () => phase !== 'order' ? '' : ALLIES.map(id => `<label>${NAMES[id]}<select data-w="${id}">${Object.entries(WEAPONS).map(([k, w]) => `<option value="${k}" ${sim.byId[id].weapon === k ? 'selected' : ''}>${w.name}</option>`).join('')}</select></label>`).join('');
const gearHtml = () => phase !== 'order' ? '' : `<details id="gearBox" ${gearOpen ? 'open' : ''}><summary>Výbava – ${loadout()}</summary>${gearList()}</details>`;
function bindShared(c) {
  c.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  c.querySelectorAll('[data-w]').forEach(s => s.onchange = () => { setWeapon(sim, s.dataset.w, s.value); renderCard(); });
  c.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    planner.action(sim, drafts.plan, b.dataset.act);
    if (b.dataset.act.startsWith('open:')) opened = true; else if (['reset', 'undo', 'fresh'].includes(b.dataset.act)) { drafts.tapped = !planner.isEmpty(drafts.plan); drafts.said = planner.saidIn(drafts.plan); } else drafts.tapped = true;
    if (planning) { mode = planning.quiet ? 'quiet' : 'map'; refreshPlan(); } else renderCard();
  });
  const secs = c.querySelector('#secs'), addSecs = c.querySelector('[data-secs]');
  if (secs) { // „Čekat [x] s“
    secs.onfocus = () => secs.select(); secs.oninput = () => { const n = planner.seconds(secs.value); if (n) drafts.plan.secs = n; };
    addSecs.onclick = () => { planner.action(sim, drafts.plan, `wait:after_seconds:${secs.value}`); drafts.tapped = true; refreshPlan(); };
    secs.onkeydown = e => { if (e.key === 'Enter') addSecs.click(); };
  }
  const shout = c.querySelector('#shout'), back = c.querySelector('#back');
  if (shout) shout.onclick = () => setKind('team');
  if (back) back.onclick = () => setKind('solo');
  const box = c.querySelector('#gearBox');
  if (box) box.ontoggle = () => gearOpen = box.open;
}
function setBusy(on) { busy = on; $('card').classList.toggle('busy', on); }
function refreshPlan() { renderCard(); view.drawRoutes(sim, planner.routes(sim, planning, briefing()), planning.sel, planner.reach(sim, planning)); }
// ovál kolem formací: při rozkazech podle rozepsaného plánu, jinak podle skutečnosti
const ovals = () => phase === 'order' || phase === 'pause' ? planner.ovals(sim, drafts.plan) : null;

function renderText(c) {
  const first = phase === 'order', d = drafts.plan, started = !planner.isEmpty(d);
  $('cardTitle').textContent = title();
  const log = first ? '' : `<ul class="small">${sim.log.filter(e => e.t > sim.t - SEG - 0.1).slice(-4).map(e => `<li>${esc(anon(sim, e.text))}</li>`).join('') || '<li>Zatím klid.</li>'}</ul>`;
  const plan = `${d.msg ? `<p class="small hint">${esc(d.msg)}</p>` : ''}${planner.ordersHtml(sim, d)}`; // stejná část „Rozkazy“ jako u klikání na mapě
  c.innerHTML = modeTabs() + gearHtml() + log + `<div class="say-box"><textarea id="order" rows="3" placeholder="${solo() ? `Co teď uděláš ty (${NAMES[commander()]})? Nebo nech prázdné.` : started ? 'Doplň nebo změň rozkaz…' : first ? 'Napiš rozkaz celému týmu…' : 'Uprav dosavadní rozkaz, nebo dej nový…'}"></textarea><button id="mic" title="Namluvit rozkaz" aria-label="Namluvit rozkaz">🎤</button></div><p class="small" id="micNote"></p>
    <div class="chips">${first ? '' : '<button data-act="skip">⏭ Přeskočit pokyn</button>'}${started ? '<button data-act="reset">🔄 Smazat změny</button>' : ''}${examples().map(([n], i) => `<button data-ex="${i}">${n}</button>`).join('')}</div>
    <p class="small">Místa: ${sim.world.features.filter(f => ['bridge', 'ford', 'torii', 'fort'].includes(f.type)).map(f => f.name).join(', ')}</p>
    <button id="add" class="shout">➕ Jen přidat do plánu a ukázat na mapě</button>${plan}<div id="err" class="err"></div>${extraButton()}<button class="seal go-on" id="send">${first ? 'Do boje' : 'Pokračovat'}</button>`; // pokračuje se až úplně dole, pod „Rozkazy“
  bindShared(c);
  $('order').value = drafts.text;
  $('order').oninput = () => drafts.text = $('order').value;
  $('mic').onclick = () => voice.toggle();
  c.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => $('order').value = drafts.text = lang.remember(examples()[b.dataset.ex][1]));
  $('send').onclick = confirm;
  $('add').onclick = async () => { if (!drafts.text.trim()) { tell('Nejdřív něco napiš.'); return; } if (await addText()) setMode(drafts.plan.quiet ? 'quiet' : 'map'); };
}

let lastMsg = '', opened = false; // právě se otevřelo okno pod hlavními možnostmi, nasune se do záběru
function renderPlanner(c) {
  const top = c.scrollTop;
  $('cardTitle').textContent = title() + (mode === 'quiet' ? ' – bez boje' : ' – mapa');
  c.innerHTML = modeTabs() + gearHtml() + planner.cardHtml(sim, planning) + `<div id="err" class="err"></div>` + extraButton() + planner.confirmHtml(phase === 'order');
  c.scrollTop = top;
  const win = c.querySelector('.drawer');
  if (win && opened) { const over = win.getBoundingClientRect().bottom - c.getBoundingClientRect().bottom + 6; if (over > 0) c.scrollTop += over; }
  opened = false;
  if (planning.msg !== lastMsg && /^❌|sám neskončí/.test(planning.msg)) c.querySelector('.hint')?.scrollIntoView({ block: 'nearest' }); // důležitou hlášku hráč uvidí, i když má kartu sjetou níž
  lastMsg = planning.msg;
  bindShared(c);
  c.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { planner.toggle(sim, planning, b.dataset.pick); refreshPlan(); });
  const all = c.querySelector('[data-all]'), form = c.querySelector('[data-form]');
  if (all) all.onclick = () => { planner.selectAll(sim, planning, true); refreshPlan(); };
  if (form) form.onclick = () => { if (planning.sel.length < 2) { planning.msg = 'Do formace vyber aspoň dva bojovníky.'; return refreshPlan(); } $('dlgTitle').textContent = 'Formace'; openFormation(sim, planning, $('dlgBody'), () => { drafts.tapped = true; $('dlg').close(); refreshPlan(); }); $('dlg').showModal(); };
  if ($('confirm')) $('confirm').onclick = confirm;
}

view.onTap = (x, y) => {
  if (!planning || busy) return;
  planner.tap(sim, planning, view.pick(sim, x, y, briefing(), planner.ovals(sim, planning), planning.sel.length > 0));
  drafts.tapped = true;
  refreshPlan();
};

// namluvení rozkazu do pole Psát
const battleWords = () => [...ALLIES.map(id => NAMES[id]), ...new Set(ALLIES.map(id => WEAPONS[sim.byId[id].weapon].name)), ...sim.world.features.filter(f => f.name).map(f => f.name)];
const voice = createVoice({
  get: () => $('order')?.value ?? '', set: t => { if (!$('order')) return; $('order').value = drafts.text = t; $('order').scrollTop = 1e6; },
  note: h => { if ($('micNote')) $('micNote').innerHTML = h; }, on: v => $('mic')?.classList.toggle('live', v),
  terms: () => termsFor(sim, ALLIES.map(id => NAMES[id]), Object.values(WEAPONS).map(w => w.name)), phrases: () => battleWords().slice(0, 80),
  polish: async text => { const s = loadSettings(); if (s.provider === 'offline') return null; const r = await callTacticalAI(s, polishPrompt(text, battleWords()), j => readPolish(j, text), 0); return readPolish(r.json, text); },
});

const interpret = text => understand({ sim, d: drafts.plan, text, only: solo() ? commander() : null, first: phase === 'order' });

// hláška pod „Rozkazy“: odkudkoli z karty na ni sjede, ať ji hráč nepřehlédne
function tell(text, html) { const e = $('err'); if (html) e.innerHTML = html; else e.textContent = text; e.scrollIntoView({ block: 'nearest' }); }
// Přidá napsaný text do společného plánu. Vrací true, když se povedlo a je co potvrdit.
async function addText() {
  voice.finish();
  const text = drafts.text.trim(), mine = gen, d = drafts.plan, pause = segment;
  if (!text) return true;
  if (busy) return false;
  if (phase !== 'order' && /^\s*(pokra[cč]ujte|pokra[cč]uj|beze zm[eě]ny)\W*$/i.test(text)) { drafts.text = ''; return true; }
  setBusy(true);
  if (loadSettings().provider !== 'offline') { tell('', '🧠 Plánuji… <button id="stop">Zrušit</button>'); $('stop').onclick = cancelAI; }
  const r = await interpret(text);
  if (mine !== gen || pause !== segment) return false;
  setBusy(false);
  if (!r.ok) {
    renderCard();
    tell((solo() ? `V téhle pauze velíš jen sobě (${NAMES[commander()]}). Ostatním můžeš zavelet tlačítkem 📣.\n` : '') + r.note.join('\n'));
    return false;
  }
  if (r.local.skip && !r.byAI) { d.sel = d.cmd ? [d.cmd] : []; planner.action(sim, d, 'skip'); }
  const idle = planner.waitsForNothing(sim, d, r.plan); // samotné „Čekat…“ se nemá za co připojit
  if (idle) { renderCard(); tell(idle); return false; }
  // AI vrací celý upravený seznam; čeština bez AI navazuje na to, co už v plánu z téhle pauzy je
  planner.mergePlan(sim, d, r.plan, { said: text, append: id => planner.joins(r.plan, id) && !/misto (toho|nich)/.test(norm(text)) || !r.byAI && (r.local.append || (!!d.units[id] && !/misto (toho|nich)/.test(norm(text)))) });
  lastPlan = { order: text, source: r.source, plan: r.plan, note: r.note, raw: r.raw };
  drafts.said.push(text); drafts.text = '';
  if (r.plan.scores?.logic) (drafts.logic ??= []).push(r.plan.scores.logic.value);
  const warn = [r.note.find(n => /^Takov/.test(n)), d.muted, planner.stuckNote(sim, d)].filter(Boolean).join(' ');
  d.msg = warn;
  if (d.muted && planner.isEmpty(d)) { drafts.said.pop(); drafts.text = text; renderCard(); tell(d.muted); return false; } // rozkaz by neudělal vůbec nic
  const ask = r.local.ask.filter(id => !d.units[id]?.some(s => s.peace));
  if (ask.length) { // „utečte“ bez místa: cíl hráč ukáže ťuknutím
    d.quiet = true; d.sel = ask; d.used = false; d.msg = 'Kam mají bez boje dojít? Ťukni na místo.';
    setMode('quiet');
    return false;
  }
  return true;
}

async function confirm() {
  if (busy) return;
  voice.finish();
  const typed = !!drafts.text.trim();
  if (typed && !await addText()) return;
  const d = drafts.plan;
  if (planner.isEmpty(d)) {
    if (phase !== 'order') return resume();
    if (planning) { d.msg = 'Nejdřív dej aspoň jeden pokyn.'; return refreshPlan(); }
    tell('Nejdřív napiš rozkaz, nebo ho naťukej na mapě.');
    return;
  }
  const text = [drafts.said.join(' '), drafts.tapped ? `[na mapě: ${planner.describeAll(sim, d).join('; ')}]` : ''].filter(Boolean).join(' ');
  const plan = validatePlan(planner.buildPlan(d), sim.world);
  if (!drafts.said.length) lastPlan = { order: text, source: 'mapa (přesně podle ťuknutí, bez AI)', plan, note: [] };
  const state = situation(sim), meant = drafts.said.length ? planner.describeAll(sim, d) : undefined;
  applyPlan(sim, plan);
  logOrder(text, state, meant);
  $('sent').textContent = drafts.said.length ? `📜 ${drafts.said.join(' / ')}${lastPlan.raw && lastPlan.plan.summary ? ` · 🧠 ${lastPlan.plan.summary}` : ''}` : '📍 Rozkaz z mapy';
  resume();
}

// --- rytmus pauz ---
const title = () => phase === 'order' ? 'První rozkaz' : `${segment}. pauza – ${kind === 'solo' ? `velí si jen ${NAMES[commander()]}` : kind === 'team' ? 'celý tým' : 'otázka'}`;
const extraButton = () => phase !== 'pause' ? '' : solo() ? shoutButton() : paid ? '' : `<button id="back" class="shout">↩ Zpět: jen za sebe</button>`;
// mezi vlastním a týmovým rozkazem se rozepsané neztrácí
function setKind(k) {
  stash[kind] = { drafts, mode };
  kind = k;
  if (stash[k]) ({ drafts, mode } = stash[k]); else freshDrafts();
  setMode(mode);
}
function logOrder(text, state, meant) { // state = co hráč při rozkazu věděl, meant = jak rozkaz hra pochopila
  sim.orders.push(text);
  (sim.orderLog ??= []).push({ seg: segment, kind: solo() ? 'jen sám sobě' : 'celému týmu', text, logic: drafts.logic?.at(-1), state, meant });
  if (phase === 'pause' && kind === 'team' && !paid) { shouts--; paid = true; }
}
function startPause() {
  phase = 'pause'; segment++; paid = false; stash = {}; sim.seg = segment;
  memory.remember(sim);
  kind = forgo || slot % 2 ? 'solo' : 'question'; // po vzdání úloh si v každé další pauze velí jen Velitel
  if (lesson?.rhythm === 'team') { kind = 'team'; paid = true; } // cvičení: hráč velí všem v každé pauze
  if (lesson?.rhythm === 'solo') kind = 'solo'; // bez otázek: velí jen Veliteli, týmu přes 📣
  if (duel) { kind = 'solo'; duel.until = Date.now() + duel.time * 1000; }
  freshDrafts(); $('card').classList.remove('closed'); $('cardBody').scrollTop = 0; view.drawPlan(sim);
  if (kind === 'question' && !forgo) { setQuiz(true); $('sent').textContent = ''; if (!waiting) prepareQuestion(); }
  renderCard(); keepBattle();
}
function resume() {
  if (phase === 'pause' && kind !== 'question' && !(sim.orderLog ?? []).some(o => o.seg === segment)) (sim.silent ??= []).push({ seg: segment, kind: solo() ? 'jen sám sobě' : 'celému týmu', state: situation(sim) }); // mohl velet a nevelel
  if (phase === 'pause' && !(kind === 'team' && paid)) slot++; // rozkaz celému týmu kolo jen posune
  freshDrafts(); if (view.cam.mode === 'plan') view.cam.mode = 'follow';
  if (duel) { // boj začne, až budou připravení oba
    phase = 'wait'; duel.mine = segment; duel.link.send({ k: 'ready', n: segment, w: weaponsOf(sim) });
    renderCard(); view.drawPlan(sim); if (duel.theirs >= segment) fight(); return;
  }
  fight();
}
function fight() {
  phase = 'fight'; if (duel) { duel.live = Date.now(); keepOpen(); } sim.seg = segment + 1; sim.segEnd = duel ? sim.segment0 = (sim.segment0 ?? 0) + DUEL_SEG : sim.t + SEG;
  renderCard(); $('card').classList.add('closed'); view.drawPlan(sim); keepBattle();
}

// --- paměťová otázka ---
function setQuiz(on) { document.body.classList.toggle('quiz', on); }
async function withAI(prompt, read, spare, temperature, keep) { // read ověří odpověď, spare zaskočí bez AI
  const s = loadSettings();
  if (s.provider === 'offline') return { ...spare(), why: 'AI není zapnutá (Nastavení v menu), zaskočila hra sama.' };
  try { let out; await callTacticalAI(s, prompt, json => { out = read(json); }, temperature, keep); return out; }
  catch (e) { return { ...spare(), why: 'AI neodpověděla, zaskočila hra sama.\n' + e.message }; }
}
async function prepareQuestion() {
  const mine = gen, b = memory.brief(sim, quiz);
  waiting = { loading: true };
  const q = (lesson && !asked++ && tutor.question(lesson, sim)) || await withAI(memory.questionPrompt(sim, quiz, b), j => memory.readQuestion(j, sim, b), () => memory.localQuestion(sim, quiz, b), 0.9);
  if (mine !== gen || forgo) return;
  waiting = q; // zavelí-li hráč místo odpovědi týmu, otázka počká na příští pauzu
  if (phase === 'pause' && kind === 'question') renderCard();
}
// Vzdání: otázky zmizí i ze známky, rozkazy a jejich rytmus zůstanou stejné
const quitButton = () => `<button id="quit" class="shout">🏳 Vzdát paměťové úlohy v téhle bitvě</button>`;
function bindQuit() {
  const b = $('quit');
  if (b) b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '🏳 Opravdu? Otázky už nebudou, v dalších pauzách si velí jen Velitel a bitva se do Paměti nezapočítá'; return; }
    forgo = true; quiz = []; waiting = null; setQuiz(false); setBusy(false); renderCard();
  };
}
function bindShout(paused) {
  const b = $('shout');
  b.onclick = () => { // dvojí ťuknutí: z otázky se do pole nekouká zadarmo
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `📣 Opravdu? ${paused ? 'Z' : 'Otázka se odloží a z'}bude ${shouts - 1}×`; return; }
    shouts--; paid = true; setQuiz(false); setKind('team');
  };
}
function renderQuestion(c) {
  $('cardTitle').textContent = title();
  if (forgo) {
    c.innerHTML = `<p class="small">Paměťové úlohy jsou vzdané. V dalších pauzách si velí jen Velitel.</p><button class="seal" id="on">Pokračovat</button>${shoutButton()}`;
    $('on').onclick = resume; bindShout(true); return;
  }
  if (!waiting) { waiting = { loading: true }; prepareQuestion(); }
  c.innerHTML = (waiting.loading ? '<p>Rádce přemýšlí nad otázkou…</p>' : `<p class="ask">${esc(waiting.question)}</p>
    <textarea id="answer" rows="3" placeholder="Odpověz vlastními slovy, co nejpřesněji…"></textarea>
    <button class="seal" id="reply">Odpovědět</button><button id="dunno" class="shout">Nevím</button>
    ${waiting.why ? `<details><summary class="small">Bez AI</summary><pre class="err">${esc(waiting.why)}</pre></details>` : ''}`) + shoutButton() + quitButton();
  if (!waiting.loading) {
    $('answer').value = drafts.answer ?? ''; $('answer').oninput = () => drafts.answer = $('answer').value;
    $('reply').onclick = () => { const a = $('answer').value.trim(); if (a) reply(a); else $('answer').focus(); };
    $('dunno').onclick = () => reply('');
  }
  bindShout(false); bindQuit();
}
async function reply(answer) {
  if (busy) return;
  const mine = gen, q = waiting;
  setBusy(true); $('reply').textContent = 'Rádce zvažuje odpověď…';
  const none = { type: 'none', who: [] };
  const g = !answer ? { score: 0, comment: 'Bez odpovědi.', effect: none }
    : q.local ? memory.localGrade(sim, q, answer)
    : await withAI(memory.gradePrompt(sim, q, answer), j => memory.readGrade(j, sim, q, answer), () => ({ score: null, comment: 'AI odpověď nestihla ohodnotit.', effect: none }));
  if (mine !== gen || forgo) return;
  quiz.push({ ...q, reply: answer || '(nevím)', score: g.score, comment: g.comment, effect: g.effect, seg: segment });
  applyEffect(sim, g.effect, [...new Set(q.facts.map(f => f.enemy).filter(Boolean))]);
  waiting = null; setBusy(false); setQuiz(false);
  $('sent').textContent = '📝 Odpověď zapsána. Jak byla dobrá, se dozvíš po bitvě.';
  resume();
}

// --- konec bitvy ---
// Podklad pro hodnocení: co hráč rozkazoval a jak to dopadlo
function battleBrief(B, end = '') {
  const alive = team => B.units.filter(u => u.team === team && u.hp > 0).length;
  return { vysledek: B.over === 'win' ? 'vítězství' : B.over ? 'porážka' : 'nedohráno', ...(end ? { konec: end } : {}), trvala: Math.round(B.t) + ' s', nasichPrezilo: `${alive('ally')} z ${B.size}`, nepratelPrezilo: `${alive('enemy')} z ${B.size}`, krajina: B.world.biome, naseZbrane: weaponList(), mista: terrain(B), zbrane: weaponGuide(B), bojovnici: deeds(B), rozkazy: fit((B.orderLog ?? []).map(o => ({ komu: o.kind, pauza: o.seg, text: o.text, ...(o.meant ? { pochopeno: o.meant } : {}), ...(o.state ? { situace: o.state } : {}), potom: outcome(B, o.seg), ...(Number.isFinite(o.logic) ? { prubeznaLogika: o.logic } : {}) }))), ...(B.silent?.length ? { pauzyBezRozkazu: fit(B.silent.map(q => ({ pauza: q.seg, mohlVelet: q.kind, situace: q.state, potom: outcome(B, q.seg) })), 4000) } : {}) };
}
// Známky od AI. Logiku hodnotí jedině AI: když neodpoví, zůstane bez známky a nikam se nepočítá, aby měli všichni stejná pravidla.
async function judge(Q, battle, marks = []) {
  const known = Q.filter(q => q.score !== null), logic = marks.length ? { score: Math.round(marks.reduce((a, b) => a + b, 0) / marks.length), comment: 'Průměr známek, které dala AI jednotlivým rozkazům.' } : null;
  if (!battle.rozkazy.length && !Q.length) return { ...memory.localReview(known), logic, asked: known };
  // otázku, kterou AI v boji nestihla ohodnotit, dostane ještě jednou tady; bez známky se nepočítá
  const res = await withAI(memory.reviewPrompt(Q.map(q => ({ ...q, score: q.score ?? 'zatím neohodnoceno' })), battle), j => { const r = memory.readReview(j, Q); if (!r.logic) throw new Error('Chybí známka za Logiku.'); return { ...r, full: true }; }, () => ({ ...memory.localReview(known), logic }), undefined, true);
  return { ...res, asked: res.full ? Q : known };
}
const halved = (v, top) => v === null || v === undefined ? null : top ? Math.round(v / 2) : v;
async function finish(again = false) {
  phase = 'end'; setQuiz(false); planning = null; $('card').classList.remove('closed');
  const D = duel, T = tale, K = keep; if (D) { D.done = true; D.out = null; if (!D.cup) store.openDuel(D.id, D.rated && !again && sim.over === 'loss' && !sim.draw ? openRec('Porážka v boji.') : null); } // prohra zůstane zapsaná, dokud se neuloží
  if (lesson) { if (sim.over === 'win') store.passLesson(lesson.id); return renderCard(); } // v tutoriálu se nic nepočítá
  if (D && !D.rated) { review = { friendly: true }; return renderCard(); }
  if (T && !again && !sim.told) { sim.told = true; story.battleDone(T, sim); story.save(T); }
  if (K && !again) { K.over = true; keepBattle(); } // zbývá jen známka; kdyby se hra zavřela, dopočítá se po návratu
  const Z = bout, share = t => sim.units.filter(u => u.team === t).reduce((a, u) => a + Math.max(0, u.hp), 0) / (sim.size * 100);
  if (Z && !again) Z.done(sim.over === 'win' && !sim.draw, share('ally'), share('enemy'), D?.cut); // výsledek je ve stromu hned, i kdyby hráč hodnocení nedočetl
  const mine = gen, B = sim, Q = quiz, top = cheated; review = null; renderCard();
  if (B.why && loadSettings().provider !== 'offline') for (let i = 0; i < 40 && !await online(); i++) await new Promise(f => setTimeout(f, 2500)); // prohrál výpadkem: známka od AI počká na internet
  const r = { ...await judge(Q, battleBrief(B, B.why ?? ''), (B.orderLog ?? []).map(o => o.logic).filter(Number.isFinite)), top };
  const saved = store.battles(), redo = again && B.saved === saved.length, before = redo ? saved.slice(0, -1) : saved, rank0 = store.rank(before), had = Object.keys(store.BADGES).filter(k => store.hasBadge(k, before));
  r.raw = memory.total(r); r.score = halved(r.raw, top); r.logicScore = halved(r.logic?.score, top);
  let list = saved; if (!again || redo) { list = store.saveBattle({ size: B.size, win: B.over === 'win', memory: r.score, logic: r.logicScore, top, ...(B.draw ? { draw: true } : {}), ...(T ? { story: true } : {}), ...(Z ? { cup: true } : {}) }, redo); B.saved = list.length; if (K) { hold.clear(K.id); if (keep === K) keep = null; } if (D) store.openDuel(D.id); }
  const now = store.rank(list); r.honor = Z ? null : { gain: list.at(-1).gain, ...now, fell: now.i < rank0.i };
  r.news = [...(now.i > rank0.i ? [`Nová hodnost: ${now.name}`] : []), ...Object.keys(store.BADGES).filter(k => !had.includes(k) && store.hasBadge(k, list)).map(k => `Odznak ${store.BADGES[k][0]} ${store.BADGES[k][1]}`)];
  if (mine !== gen) { if (menu.open && $('menu').className === 'home') menu.show('home'); return; } // odešel dřív, než známka přišla: uloží se i tak
  review = r;
  renderCard();
  if (T && !again) saga.prepare(T); // další scénka se chystá, zatímco si čteš hodnocení
}
function renderEnd(c) {
  $('cardTitle').textContent = sim.draw ? 'Remíza' : sim.over === 'win' ? 'Vítězství' : 'Porážka';
  if (lesson) {
    const L = lesson, next = tutor.after(L.id);
    c.innerHTML = `${tutor.farewell(L, sim.over === 'win')}${next ? `<button class="seal" id="next">Další kolo: ${next.name}</button>` : '<button class="seal" id="first">⚔️ Hrát Šarvátku 3 na 3</button>'}<button class="shout" id="again">Zopakovat kolo</button><button class="shout" id="home">🎓 Výběr kol tutoriálu</button>`;
    if (next) $('next').onclick = () => startLesson(next.id); else $('first').onclick = () => { store.savePick(3); menu.choose(3); newBattle(3); };
    $('again').onclick = () => startLesson(L.id); $('home').onclick = goHome; return;
  }
  const crew = !!menu.party.state?.other && !menu.party.state.quick; // v party se dál hraje jen spolu
  let out = '<p>Rádce vyhodnocuje bitvu…</p>';
  if (review?.friendly) out = '<p class="big">🤝 Přátelská bitva</p><p class="small">Nic se nezapočítalo, body cti ani hodnocení se nemění.</p>';
  else if (review) {
    const pen = v => review.top ? ` <span class="small">(před postihem ${v} %)</span>` : '';
    out = `${review.news.map(n => `<p class="news">🎉 ${esc(n)}</p>`).join('')}
      ${review.honor ? `<p class="big ${review.honor.gain < 0 ? 'down' : 'up'}">${review.honor.gain > 0 ? '+' : review.honor.gain < 0 ? '−' : '±'}${Math.abs(review.honor.gain)} cti</p><p class="small">${review.honor.fell ? '<b class="down">Klesáš na hodnost ' + review.honor.name + '.</b> ' : ''}${review.honor.name}, ${review.honor.points} bodů cti${review.honor.next ? `, do hodnosti ${review.honor.next} chybí ${review.honor.need}` : ''}.</p>` : ''}
      <p class="big">${review.score === null ? sim.net ? 'Paměť: v souboji hráčů se nepočítá' : bout ? 'Paměť: v turnaji se nepočítá' : forgo ? 'Paměť: úlohy vzdané, nepočítá se' : 'Paměť: bez otázky' : `Paměť: ${review.score} %${pen(review.raw)}`}</p><p class="big">${review.logic ? `Logika: ${review.logicScore} %${pen(review.logic.score)}` : 'Logika: bez známky'}</p>
      ${review.top ? '<p class="small">Pohled shora: −50 %.</p>' : ''}<p class="small">${review.logic ? esc(review.logic.comment) : (sim.orderLog ?? []).length ? 'Logiku hodnotí jen AI, ať je to pro všechny stejné. Teď ji ohodnotit nemohla, takže se do ničeho nepočítá.' : 'Nepadl žádný rozkaz, není co hodnotit.'}</p>${!review.logic && (sim.orderLog ?? []).length ? loadSettings().provider === 'offline' ? '<p class="small">AI zapneš v Nastavení (⚙).</p>' : '<button class="shout" id="judge">🧠 Zkusit hodnocení znovu</button>' : ''}${review.overall ? `<p class="small">${esc(review.overall)}</p>` : ''}
      ${review.asked.map((q, i) => { const g = review.grades[i]; return `<details><summary class="small">${i + 1}. otázka: <b>${g.score} %</b>${g.weight < 1 ? ` (váha ${g.weight})` : ''}</summary><div class="small"><p><b>${esc(q.question)}</b></p><p>Ty: ${esc(q.reply)}</p><p>Správně: ${esc(q.answer)}</p><p>${esc(g.comment)}</p>${q.effect.type !== 'none' ? `<p>V boji – ${esc(q.effect.who.map(id => NAMES[id]).join(', '))}: ${esc(memory.EFFECTS[q.effect.type])}.</p>` : ''}</div></details>`; }).join('')}
      ${review.why ? `<details><summary class="small">Bez AI</summary><pre class="err">${esc(review.why)}</pre></details>` : ''}`;
  }
  if (bout) { // turnaj: jen hodnocení a zpátky na strom
    if (sim.net) bout.ended ??= Date.now();
    c.innerHTML = `${sim.why ? `<p>${esc(sim.why)}</p>` : ''}<p class="small">${bout.title} · ${sim.t.toFixed(0)} s boje, z našich přežilo ${ALLIES.filter(id => sim.byId[id].hp > 0).length} z ${sim.size}. Body cti se v turnaji nemění.</p>${out}${sim.net ? '<p class="small" id="soon"></p>' : ''}<button class="seal" id="home">🏆 Zpět na strom turnaje</button>`;
    $('home').onclick = toTree; backSoon(); if ($('judge')) $('judge').onclick = () => finish(true); return;
  }
  c.innerHTML = `${sim.why ? `<p>${esc(sim.why)}</p>` : ''}<p class="small">${sim.t.toFixed(0)} s boje, z našich přežilo ${ALLIES.filter(id => sim.byId[id].hp > 0).length} z ${sim.size}.</p>${out}
    ${sim.net && !duel && !sim.why ? '<p class="small">Soupeř už z bitvy odešel.</p>' : ''}<button class="${sim.net ? 'shout' : 'seal'}" id="again" ${(sim.net && !duel) || (!duel && crew) ? 'hidden' : ''}>${duel ? duel.again ? 'Čekám, jestli soupeř přijme odvetu…' : duel.wants ? 'Soupeř chce odvetu. Přijmout' : 'Odveta' : tale ? 'Pokračovat v příběhu' : 'Nová bitva'}</button><button class="${sim.net || crew ? 'seal' : 'shout'}" id="home">${sim.net && menu.party.state && !menu.party.state.quick ? '👥 Zpět do party' : '⌂ Do menu'}</button>`;
  $('again').onclick = () => duel ? askAgain() : tale ? openStory() : newBattle(sim.size);
  $('home').onclick = goHome; if ($('judge')) $('judge').onclick = () => finish(true);
}

// --- okna a horní lišta ---
function showPlan() {
  $('dlgTitle').textContent = 'Plán AI';
  const p = lastPlan?.plan;
  $('dlgBody').innerHTML = !lastPlan ? '<p>Zatím žádný rozkaz.</p>' :
    `<p><b>Rozkaz:</b> ${esc(lastPlan.order)}</p><p><b>Vyložil:</b> ${esc(lastPlan.source)}</p>
     ${[...lastPlan.note, ...p.warnings].map(n => `<pre class="err">${esc(n)}</pre>`).join('')}
     ${p.scores ? `<p class="small"><b>Hodnocení rozkazu od AI</b>${[['Logika', p.scores.logic], ['Paměť', p.scores.memory]].filter(x => x[1]).map(([n, x]) => `<br>${n}: ${x.value} % – ${esc(x.why)}`).join('')}</p>` : ''}
     ${lastPlan.raw ? `<details><summary>Přesná odpověď modelu</summary><pre>${esc(lastPlan.raw)}</pre></details>` : ''}
     <pre>${esc(JSON.stringify({ summary: p.summary, formation: p.formation ?? undefined, oddily: p.squads, per: p.per, march: p.march, solo: p.solo?.length ? p.solo : undefined, tail: p.tail, units: p.units, seznamy: p.raw && Object.keys(p.raw).length ? p.raw : undefined }, null, 1))}</pre>`;
  $('dlg').showModal();
}

function showSettings() {
  const s = loadSettings(), on = id => ready(s, id);
  const inp = (k, label, type = 'text') => `<label>${label}<input data-k="${k}" type="${type}" value="${esc(s[k])}" autocomplete="off"></label>`;
  const box = ([id, p]) => `<details ${s.provider === id ? 'open' : ''}><summary><span data-dot="${id}">${on(id) ? '✅' : '▫️'}</span> <b>${p.name}</b></summary><p class="small">${p.info}${p.site ? ` <a href="${p.site}" target="_blank" rel="noopener">Získat klíč ↗</a>` : ''}</p>
    ${id === 'openai' ? inp('baseUrl', 'Base URL') + inp('oaModel', 'Model') : ''}${inp(p.key, 'API klíč', 'password')}${id === 'gemini' ? `<details><summary class="small">Modely</summary>${inp('model', 'Hlavní')}${inp('middle', 'Druhý')}${inp('fallback', 'Třetí')}${inp('endpoint', 'Vlastní adresa')}</details>` : ''}</details>`;
  $('dlgTitle').textContent = 'Nastavení AI';
  $('dlgBody').innerHTML = `<label>Hlavní AI<select data-k="provider">${[['offline', 'Vypnuto'], ...Object.entries(PROVIDERS).map(([k, p]) => [k, p.name])].map(([v, n]) => `<option value="${v}" ${s.provider === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="small">Když hlavní AI nestíhá nebo neodpovídá, hra se sama zeptá další, ke které máš klíč. Čím víc klíčů, tím spolehlivěji. Kdyby selhaly všechny, zaskočí hra sama, jen Logika zůstane bez známky: tu hodnotí vždycky AI.</p>
    ${Object.entries(PROVIDERS).map(box).join('')}
    <p class="small">Klíče zůstávají jen v tomhle prohlížeči, do zálohy se neukládají a každý jde jen ke své službě. Co napíšeš do rozkazů a odpovědí, vidí daná AI služba, tak tam nepiš nic osobního.</p>
    <button class="seal" id="test">Vyzkoušet všechny</button><pre id="testOut"></pre>`;
  const read = () => { $('dlgBody').querySelectorAll('[data-k]').forEach(e => s[e.dataset.k] = e.value.trim()); saveSettings(s); $('dlgBody').querySelectorAll('[data-dot]').forEach(e => e.textContent = on(e.dataset.dot) ? '✅' : '▫️'); return s; };
  $('dlgBody').onchange = e => {
    if (!e.target.dataset.k) return;
    read(); if (s.provider === 'offline' && e.target.type === 'password' && e.target.value) { s.provider = Object.keys(PROVIDERS).find(on) ?? 'offline'; $('dlgBody').querySelector('[data-k=provider]').value = s.provider; read(); } // první klíč AI rovnou zapne
  };
  $('test').onclick = async () => {
    const cfg = read(), out = $('testOut'), list = Object.keys(PROVIDERS).filter(id => ready(cfg, id)), res = {};
    if (!list.length) { out.textContent = 'Zatím není vyplněný žádný klíč.'; return; }
    const show = () => out.textContent = list.map(id => `${PROVIDERS[id].name}: ${res[id] ?? 'zkouším…'}`).join('\n\n') + (cfg.provider === 'offline' ? '\n\nHlavní AI je vypnutá, hra zatím žádnou nepoužívá.' : '');
    show();
    await Promise.all(list.map(async id => { try { const r = await testAI(cfg, id); res[id] = `✅ funguje (${r.model}, ${r.ms} ms)`; } catch (e) { res[id] = `❌ ${e.message}`; } show(); }));
  };
  $('dlg').showModal();
}

function follow(id, later = false) { // later = v plánu na mapě: kamera se tam vrátí až v boji
  view.cam.who = id; if (!later) { view.cam.mode = 'follow'; view.cam.free = false; $('top').classList.remove('on'); }
  document.querySelectorAll('[data-who]').forEach(o => o.classList.toggle('on', o.dataset.who === id));
}
$('top').onclick = () => {
  if (planning) return;
  const top = view.cam.mode !== 'top';
  view.cam.mode = top ? 'top' : 'follow'; view.cam.free = false; $('top').classList.toggle('on', top);
  if (top) cheated = true;
};
function showWeapons() {
  $('dlgTitle').textContent = 'Zbraně';
  $('dlgBody').innerHTML = Object.entries(WEAPONS).map(([k, w]) => {
    const has = ALLIES.filter(id => sim.byId[id].weapon === k).map(id => NAMES[id]).join(', ');
    return `<p class="weapon"><b>${w.name}</b>${has ? ` · <i>má ${has}</i>` : ''}<br>${w.info}<br><span>dosah ${w.range} m · zranění ${w.dmg} · ${w.ranged ? 'nabíjení' : 'prodleva'} ${w.cd} s</span></p>`;
  }).join('') + `<p class="small">${duel ? 'Každý bojovník má 100 životů.' : 'Každý bojovník má 100 životů. Zraněný má míň a v příběhu se to mění podle děje.'} ${sim.size > 3 ? 'Ve velkých bitvách se zbraně smějí opakovat.' : 'Každá zbraň je v týmu nejvýš jednou.'}</p>`;
  $('dlg').showModal();
}
// v rozjeté bitvě se nejdřív zeptá (druhým ťuknutím)
function sure(b, go) {
  if ((keep && b.id === 'house') || phase === 'end' || (!bout && (phase === 'observe' || phase === 'scout')) || phase === 'story' || phase === 'gone' || b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.t; return go(); }
  b.dataset.sure = 1; b.textContent = bout ? 'Opustit turnaj?' : atStake() ? 'Prohrát?' : 'Opravdu?';
  setTimeout(() => { delete b.dataset.sure; b.textContent = b.dataset.t; }, 2500);
}
function openStory() {
  keep = null;
  if (!saga.preparing) cancelAI(); gen++; setQuiz(false); setBusy(false); planning = null; phase = 'story'; tale = null; menu.hide(); view.cam.mode = 'lobby'; view.cam.turn = 0;
  document.body.classList.add('scene'); $('card').classList.remove('closed'); $('sent').textContent = '';
  saga.open();
}
// --- bitva proti hráči ---
function dropDuel(off = false) { if (duel) { duel.link.send({ k: 'bye', ...(off ? { r: 3 } : duel.done && sim?.net ? { r: sim.draw ? 2 : sim.over === 'win' ? 1 : 0 } : {}) }); /* r = jak to u mě skončilo, soupeř může být o chvilku pozadu; 3 = kolo turnaje už je rozhodnuté */ duel.link.close(); duel = null; } }
// link = kanál z party.js (zprávy už prošly hlídačem). Jeho zavřením končí bitva, party trvá dál.
function startDuel(link, { size, even, time, rated, cup }, seed) {
  if (duel) { duel.link.close(); duel = null; }
  if ($('dlg').open) $('dlg').close();
  const D = duel = { link, size, even, time, cup: !!cup, rated: rated !== false, quick: !!menu.party.state?.quick, heard: Date.now() };
  link.on = m => {
    if (duel !== D) return;
    D.heard = Date.now();
    if (phase !== 'fight' || (m.k === 's' && (m.g ?? 0) === D.epoch && (m.t > D.peerT || m.t >= sim.segEnd - 0.01)) || !['s', 'sync', 'snap'].includes(m.k)) alive(D);
    if (m.k === 'start') { if (!link.host && Number.isSafeInteger(m.seed) && phase === 'end' && D.again) newBattle(D.size, m.seed, null, D); } // odveta
    else if (m.k === 'bye' && m.r === 3); // hned se to dozví i ze stromu; kdyby ne, rozhodne výpadek spojení
    else if (m.k === 'bye') Number.isInteger(m.r) ? ended(D, m.r) : left(D, 'Soupeř odešel z bitvy.');
    else if (m.k === 'end') { if (D.out || Date.now() - D.back < 4000) conclude(D, true); else left(D, 'Soupeř bitvu ukončil.'); }
    else if (!sim?.net) return;
    else if (m.k === 'ready' && Number.isInteger(m.n)) { D.theirs = Math.max(D.theirs, m.n); if (m.n === 0) takeWeapons(sim, m.w); if (phase === 'wait' && D.theirs >= segment) fight(); }
    else if (m.k === 'sync') synced(D, m);
    else if (m.k === 'snap') restored(D, m);
    else if (m.k === 's' && Number.isFinite(m.t) && m.s === sim.world.seed && (m.g ?? 0) === D.epoch && !D.out?.solo) { if (D.out) resumed(D); caughtUp(D, m); D.peerT = Math.max(D.peerT, m.t); receive(sim, m); if (phase !== 'fight') flow(sim, true); if (sim.net.cheat && !sim.over) return lost(D, 'Soupeřova hra posílala nemožné údaje (nejspíš upravená hra). Souboj jsem ukončil a do pokroku se nepočítá.'); if (phase === 'end' && sim.draw) $('cardTitle').textContent = 'Remíza'; }
    else if (m.k === 'again') { D.wants = true; if (D.again) { if (link.host) deal(D); } else if (phase === 'end') renderCard(); }
  };
  link.gone = () => left(D, 'Soupeř odešel z party.');
  newBattle(size, seed, null, D, cup ? { ...cup, size, even, leave: () => menu.party.quitCup() } : null);
}
function deal(D) { const seed = Math.floor(Math.random() * 1e9); D.link.send({ k: 'start', size: D.size, even: D.even, time: D.time, rated: D.rated, seed }); newBattle(D.size, seed, null, D); }
function askAgain() { if (duel.again) return; duel.again = true; duel.link.send({ k: 'again' }); if (duel.wants && duel.link.host) deal(duel); else renderCard(); }
let endNote = '';
function lost(D, say, note = 'Soupeř odešel. Bitva skončila a nikam se nezapočítá.') { // souboj bez výsledku; say = podvod, končí i party
  if (duel !== D) return;
  if (D.cup && !D.done) return decide(D, true, say || `${note.split('.')[0]}. Zápas vyhráváš.`); // v turnaji musí někdo postoupit
  store.openDuel(D.id); D.link.close(); duel = null; endNote = note;
  if (say) { menu.party.expel(say); cancelAI(); gen++; planning = null; setBusy(false); phase = 'menu'; if ($('dlg').open) $('dlg').close(); return menu.show('duel', say); }
  if (menu.open) return;
  if (phase === 'end') return renderCard();
  cancelAI(); gen++; planning = null; setBusy(false); if ($('dlg').open) $('dlg').close();
  phase = 'gone'; $('card').classList.remove('closed'); renderCard();
}
// Jde o body: hodnocený souboj, ve kterém už se bojovalo
const atStake = () => !!duel && duel.rated && !duel.done && !!sim?.net && (sim.t > 0 || duel.cup);
function decide(D, win, why) { // hodnocený souboj skončil předčasně, ale má vítěze
  cancelAI(); gen++; planning = null; setBusy(false); if ($('dlg').open) $('dlg').close();
  sim.over = win ? 'win' : 'loss'; sim.draw = false; sim.why = why; D.wants = D.again = false; finish(); D.link.close(); duel = null; renderCard();
}
// Soupeř už bitvu dobojoval a odešel, u mě zbývalo pár okamžiků: platí společný výsledek. Jeho výhru uznám, jen když mi opravdu skoro nikdo nezbyl.
function ended(D, r) {
  if (duel !== D) return; if (D.done || !atStake()) return lost(D, undefined, 'Soupeř odešel z bitvy.');
  flow(sim, true); const mine = sim.units.filter(u => u.team === 'ally' && u.hp > 0), weak = mine.length <= 1 || mine.reduce((a, u) => a + u.hp, 0) <= 120;
  if (r === 0 || !weak) { if (r === 0) for (const u of sim.units) if (u.team === 'enemy') u.hp = 0; return decide(D, true, r === 0 ? undefined : 'Soupeř odešel z bitvy. Vyhráváš.'); }
  for (const u of mine) u.hp = 0; decide(D, false);
}
function left(D, text) { // soupeř odešel sám
  if (duel !== D) return;
  if (D.done || !atStake()) return lost(D, undefined, `${text} Bitva se nikam nezapočítá.`);
  decide(D, true, `${text} Vyhráváš.`);
}

// --- výpadek spojení: do 10 sekund se hraje dál, potom bitva končí ---
const alive = D => { if (!D.out) D.live = Date.now(); };
async function online() { // jsem na internetu já?
  if (navigator.onLine === false) return false;
  const c = new AbortController(), t = setTimeout(() => c.abort(), 2500);
  try { await fetch(`${location.pathname}?spojeni=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: c.signal }); return true; } catch { return false; } finally { clearTimeout(t); }
}
function dropout(D, at, mine) { D.out = { at, fault: mine ? true : null, solo: false, asked: 0, online: false }; }
async function probe(D, O) {
  O.asked = Date.now(); const ok = await online(); if (duel !== D || D.out !== O) return;
  if (O.fault === null) O.fault = !ok;
  if (ok && !O.online) { O.online = true; D.link.mend?.(O.fault); } else O.online = ok;
}
function watch() { // čtyřikrát za sekundu
  const D = duel; if (!D || !sim?.net || D.done || menu.open || !['observe', 'order', 'pause', 'wait', 'fight'].includes(phase)) return;
  const now = Date.now(); if (now - D.live > (phase === 'fight' ? QUIET : QUIET * 2) && !D.out) dropout(D, D.live, false);
  const O = D.out; if (!O) return;
  if (now - O.at > DROP) return conclude(D, O.fault === true);
  if ((O.fault === null || !O.online) && now - O.asked > 1000 && !O.busy) { O.busy = true; probe(D, O).finally(() => { O.busy = false; }); }
  if (O.online) D.link.mend?.(false);
  if (O.fault === false && !O.solo && phase === 'fight') { O.solo = true; stand(sim); }
  if (now - (O.sync ?? 0) > 500) { O.sync = now; sendSync(D); }
}
const sendSync = D => D.link.send({ k: 'sync', g: D.epoch, f: D.out?.fault ? 1 : 0, s: D.out?.solo ? 1 : 0, r: D.mine, ...(segment ? {} : { w: weaponsOf(sim) }) });
const caughtUp = (D, m) => { if (m.r === 0 && m.w && !segment && D.theirs < 0) takeWeapons(sim, m.w); if (Number.isInteger(m.r)) D.theirs = Math.max(D.theirs, m.r); if (phase === 'wait' && D.theirs >= segment) fight(); };
function resumed(D) { if (D.out) $('sent').textContent = '📡 Spojení obnoveno.'; D.out = null; D.live = D.back = Date.now(); D.peerT = sim.t; }
function synced(D, m) { // soupeř se po výpadku hlásí
  if (Number.isInteger(m.r) && m.r >= 0 && sim.t === 0 && m.w) takeWeapons(sim, m.w);
  if (rules({ f: D.out?.fault ? 1 : 0, s: D.out?.solo ? 1 : 0 }, { f: +!!m.f, s: +!!m.s }, D.link.host) || (m.g ?? 0) < D.epoch) {
    if (m.g === D.epoch) D.epoch++;
    D.link.send({ ...snapshot(sim), g: D.epoch, r: D.mine }); resumed(D); caughtUp(D, m);
  } else if (Date.now() - (D.said ?? 0) > 300) { D.said = Date.now(); sendSync(D); }
}
function restored(D, m) { // převezmu stav bitvy od toho, kdo hrál dál
  if (D.done || !(m.g > D.epoch)) return;
  if (!adopt(sim, m)) return lost(D, 'Soupeřova hra poslala po výpadku nemožný stav bitvy. Souboj jsem ukončil a do pokroku se nepočítá.');
  D.epoch = m.g; resumed(D); caughtUp(D, m);
}
function conclude(D, mine) { // výpadek trval moc dlouho
  if (duel !== D || D.done) return;
  D.link.send({ k: 'end' });
  const why = mine ? 'Spojení ti vypadlo na víc než 10 sekund.' : 'Soupeři vypadlo spojení na víc než 10 sekund.';
  if (!atStake()) return lost(D, undefined, `${why} ${D.rated ? 'Boj ještě nezačal, nic se nezapočítá.' : 'Bitva skončila a nic se nezapočítá.'}`);
  D.cut = true; decide(D, !mine, `${why} ${mine ? 'Souboj prohráváš.' : 'Vyhráváš.'}`);
}
const stallText = () => { const O = duel?.out; if (!O) return ''; const left = Math.max(0, Math.ceil((DROP - Date.now() + O.at) / 1000)); return O.fault ? `📡 Vypadlo ti spojení, připojuji tě zpátky (zbývá ${left} s). Tvoji bojovníci se zatím brání sami.` : O.fault === false ? `📡 Soupeři vypadlo spojení. Hraj dál, na návrat má ${left} s.` : '📡 Spojení vázne, zjišťuji proč…'; };
setInterval(watch, 250);
// rozehraný hodnocený souboj zůstane zapsaný: kdo hru zavře, tomu se po návratu započítá jako prohra
const openRec = end => ({ size: sim.size, top: cheated, battle: { ...battleBrief(sim, end), vysledek: 'porážka' }, marks: (sim.orderLog ?? []).map(o => o.logic).filter(Number.isFinite) });
function keepOpen() { if (duel?.cup) return; if (atStake() || (duel?.rated && phase === 'fight')) store.openDuel(duel.id, openRec('Hráč z rozehrané bitvy odešel.')); }
setInterval(() => { if (atStake() && phase !== 'end') keepOpen(); }, 2000);
const paying = new Set();
async function payOff(id, rec) {
  if (paying.has(id)) return; paying.add(id); store.openDuel(id, rec); const top = !!rec.top, r = await judge([], rec.battle, rec.marks ?? []);
  const l = store.saveBattle({ size: rec.size, win: false, memory: null, logic: halved(r.logic?.score, top), top }), b = l.at(-1);
  store.openDuel(id); paying.delete(id); if (!menu.open) return;
  if ($('menu').className === 'home') menu.show('home');
  $('dlgTitle').textContent = 'Nedohraný souboj'; $('dlgBody').innerHTML = `<p>Z hodnoceného souboje jsi odešel, počítá se jako prohra.</p><p class="big down">${b.gain > 0 ? '+' : b.gain < 0 ? '−' : '±'}${Math.abs(b.gain)} cti</p><p>${r.logic ? `Logika: ${b.logic} %. ${esc(r.logic.comment)}` : 'Logika: bez známky, AI ji teď ohodnotit nemohla.'}</p>`;
  if (!$('dlg').open) $('dlg').showModal();
}
const settleOld = () => { for (const [id, rec] of store.deadDuels()) payOff(id, rec); };
setInterval(() => { if (duel && sim?.net && !menu.open && (phase === 'fight' || sim.net.out.length)) sendState(); }, 80);
let beat = Date.now();
setInterval(() => { // tep spojení a hlídání času na rozkaz
  const nap = Date.now() - beat; beat = Date.now();
  if (!duel) return;
  if (nap > 3000 && !duel.out && !duel.done && sim?.net) dropout(duel, Date.now() - nap, true); // spala moje stránka (zamčený mobil), ne soupeř
  if (sim?.net && !menu.open) sendState();
  if (duel.done && Date.now() - duel.heard > 25000) return lost(duel);
  if (!['observe', 'order', 'pause'].includes(phase) || menu.open) return;
  const left = Math.ceil((duel.until - Date.now()) / 1000);
  $('timer').textContent = `rozkaz ${Math.max(0, left)} s`;
  if (left > 0 || busy) return;
  if ($('dlg').open) $('dlg').close();
  drafts.text = ''; if (phase === 'observe') { phase = 'order'; freshDrafts(); }
  const none = planner.isEmpty(drafts.plan);
  if (none) resume(); else confirm();
  $('sent').textContent = none ? '⏱ Čas na rozkaz vypršel, platí, co platilo.' : '⏱ Čas na rozkaz vypršel, odeslalo se, co bylo naťukané.';
}, 500);
function sendState() { if (duel.out?.solo) return; duel.link.send({ ...pack(sim), s: sim.world.seed, g: duel.epoch, r: duel.mine, ...(segment || duel.mine ? {} : { w: weaponsOf(sim) }) }); }
// Po zápase turnaje hráčů: na strom se vrací sám, jakmile je na řadě jeho další zápas, aby na něj nikdo nečekal
function backSoon() {
  if (!bout?.ended || phase !== 'end') return; const t = Date.now(), due = bout.due?.() ?? null; if (due !== null) bout.next ??= t;
  const left = Math.ceil(Math.min(45000 - t + bout.ended, bout.next ? 12000 - t + bout.next : Infinity) / 1000); if (left <= 0) return toTree();
  if ($('soon')) $('soon').textContent = bout.next ? `Jsi na řadě v dalším zápase. Na strom se vrátíš za ${left} s.` : `Na strom se vrátíš i sám za ${left} s.`;
}
setInterval(() => { backSoon(); if (bout?.stop && sim?.net && ['order', 'observe', 'pause', 'fight', 'wait', 'scout'].includes(phase) && bout.stop()) toTree(true); }, 500); // kolo skončilo dřív, tahle bitva už o ničem nerozhoduje
// Zpátky na strom turnaje; bitva už je zapsaná
function toTree(off = false) {
  if (duel) dropDuel(off === true); cancelAI(); gen++; bout = null; document.body.classList.remove('bout'); setQuiz(false); setBusy(false); planning = null; phase = 'menu'; if ($('dlg').open) $('dlg').close(); menu.cup.back();
}
const startLesson = id => { const L = tutor.lessonOf(id); L.says?.forEach(lang.remember); return newBattle(L.size, L.seed, null, null, { kind: 'lesson', lesson: L }); };
function goHome() {
  keepBattle(); keep = null; // rozehraná bitva počká v menu pod „Pokračovat v bitvě“
  coach.stop(); const school = lesson; lesson = null;
  if (bout && phase === 'end') return toTree();
  if (bout) { const Z = bout; bout = null; document.body.classList.remove('bout'); Z.leave(); } // odchod uprostřed zápasu = konec turnaje
  const was = !!sim?.net, quit = atStake() && !duel.cup ? { id: duel.id, rec: openRec('Hráč bitvu vzdal a odešel.') } : null;
  if (duel) store.openDuel(duel.id); dropDuel(); if (!saga.preparing) cancelAI(); saga.stop(); document.body.classList.remove('scene'); tale = null; gen++; setQuiz(false); setBusy(false); planning = null; phase = 'menu'; menu.show(school ? 'tutorial' : menu.party.state && was ? 'duel' : 'home'); // z kola tutoriálu zpátky na výběr kol
  if (quit) payOff(quit.id, quit.rec);
}
for (const [id, go] of [['house', goHome], ['terrain', () => duel ? goHome() : lesson ? startLesson(lesson.id) : !tale ? newBattle(sim.size) : tale.battle ? newBattle(tale.battle.size, tale.battle.seed, tale) : openStory()]]) { $(id).dataset.t = $(id).textContent; $(id).onclick = () => sure($(id), go); }
$('arms').onclick = showWeapons;
// celá obrazovka: v Chromu schová horní řádek; ve hře přidané na plochu už žádný není
const root = document.documentElement, canFull = !!root.requestFullscreen && !matchMedia('(display-mode: fullscreen)').matches;
const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
document.body.classList.toggle('nofull', !canFull);
$('full').onclick = toggleFull;
addEventListener('contextmenu', e => { if (!e.target.closest?.('input,textarea,pre,.err,.code,#copied')) e.preventDefault(); });
$('zin').onclick = () => view.zoom(0.75);
$('zout').onclick = () => view.zoom(1.33);
$('zc').onclick = () => view.reset();
$('fold').onclick = () => $('card').classList.toggle('closed');
$('brain').onclick = showPlan;
$('gear').onclick = showSettings;
$('dlgClose').onclick = () => $('dlg').close();

const css = document.createElement('style');
css.textContent = Object.entries(COLORS).map(([id, c]) => `.label.tag.u-${id}{background:${c}}button.u-${id}{border-color:${c}}`).join('');
document.head.append(css);

const menu = createMenu({ root: $('menu'), view, showSettings, start: size => newBattle(size), full: () => toggleFull(), version: VERSION, closing: () => { keepBattle(); keepOpen(); duel = null; }, goOn, startDuel, startCup: m => newBattle(m.size, m.seed, null, null, m),  startLesson: id => startLesson(id), startStory: openStory,
  scene(seed) { sim = makeSim(makeWorld(seed)); view.setLook(store.lookOf(store.profile())); view.setWorld(sim); view.cam.who = 'velitel'; } });
const saga = createStory({ view: Object.assign(view, { sim: () => sim }), withAI, aiOn: () => loadSettings().provider !== 'offline', home: goHome, redraw: () => { if (phase === 'story') { renderCard(); const n = $('nowait'); if (n) n.onclick = cancelAI; } },
  show(theme) { sim = makeSim(makeWorld(campOf(theme))); view.setLook(store.lookOf(store.profile())); view.setWorld(sim); view.cam.who = 'velitel'; $('who').innerHTML = ''; },
  battle: s => newBattle(s.battle.size, s.battle.seed, s) });

const coach = tutor.createTutor({ done: id => store.passLesson(id), state: () => ({ phase, kind, mode, n: segment, text: drafts.text ?? '', gear: gearOpen, dlg: $('dlg').open, arms: $('dlg').open && $('dlgTitle').textContent === 'Zbraně', plan: drafts.plan, sim, cam: view.cam, menu: menu.open }) });
let last = performance.now(), acc = 0, stalled = 0, quizDrawn = false, odd = false;
function loop(now) {
  requestAnimationFrame(loop);
  if (menu.open) { // menu: bez výpočtu bitvy, poloviční počet snímků a za plnými stránkami vůbec nic
    odd = !odd;
    if (odd || !menu.live) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    view.frame(sim, dt, true, null, menu.area());
    return;
  }
  if (duel && phase === 'fight' && now - last > QUIET && !duel.out && !duel.done) dropout(duel, Date.now() - (now - last), true); // hra byla na pozadí
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (phase === 'fight' && (duel || !$('dlg').open)) {
    // proti hráči: obě hry běží spolu. Kdo je napřed, zpomalí; když od soupeře nic nechodí, bitva počká a napíše proč.
    const pace = duel?.out?.solo ? 1 : duel?.out?.fault ? 0 : duel && sim.units.some(u => u.team === 'enemy' && u.hp > 0) ? tempo(sim.t - duel.peerT) : 1;
    stalled = pace < 0.2 ? stalled + dt : 0;
    acc += dt * pace;
    while (acc >= 0.05 && phase === 'fight') {
      if (duel && !duel.out?.solo) flow(sim);
      step(sim); acc -= 0.05;
      if (sim.over) finish();
      else if (sim.t >= sim.segEnd) startPause();
    }
  }
  else { stalled = 0; if (duel && sim?.net && !sim.over) drift(sim, dt); }
  const stallNow = stallText() || (stalled > 0.8 ? '⏳ Čeká se na soupeře…' : ''); $('stall').classList.toggle('on', !!stallNow); if (stallNow) $('stall').textContent = stallNow;
  if (!duel || phase === 'fight' || phase === 'wait') $('timer').textContent = phase === 'fight' ? Math.max(0, sim.segEnd - sim.t).toFixed(1) + 's' : '';
  if (sim.byId[view.cam.who].hp <= 0 && view.cam.mode === 'follow') { // padlého nesledujeme
    const next = ALLIES.find(id => sim.byId[id].hp > 0);
    if (next) follow(next);
  }
  const quizOn = document.body.classList.contains('quiz');
  if (!quizOn || !quizDrawn) view.frame(sim, dt, briefing(), planning && { sel: planning.sel, order: planning.march?.order ?? (f => f && numbers(f))(planner.formationOf(sim, planning)) },
    { marks: phase === 'order' || phase === 'pause' ? drafts.plan.marks : [], top: phase === 'story' ? 0 : $('hud').offsetHeight, bottom: $('card').getBoundingClientRect().top }, ovals());
  quizDrawn = quizOn; // při otázce obraz stojí (a je zamlžený)
}
window.busido = { lang, get sim() { return sim; }, zkus: (text, o) => tryOrder(sim.world, text, o) };
// #mapa=123 otevře konkrétní bojiště, #mapa=123&tym=10 i s velikostí týmu
const seed = +(/mapa=(\d+)/.exec(location.hash)?.[1] ?? 0), size = +(/tym=(\d+)/.exec(location.hash)?.[1] ?? 0);
const party = /party=([A-Za-z0-9]{6})/.exec(location.hash)?.[1];
const back = !party && !/[?&]oobCode=/.test(location.search) && hold.head(); // rozehraná hra má přednost
if (back?.kind === 'bitva' && goOn()); else if (back?.kind === 'mini' && !seed) { phase = 'menu'; menu.show('home'); menu.goOn(); }
else if (seed) newBattle([3, 5, 10].includes(size) ? size : 3, seed); else if (party) { phase = 'menu'; menu.join(party); } else { phase = 'menu'; menu.show('home'); }
settleOld(); setTimeout(settleOld, 20000); // souboje, ze kterých hráč odešel zavřením hry
if (menu.cloud.signed || /[?&]oobCode=/.test(location.search)) menu.cloud.open();
if (/[?&]oobCode=/.test(location.search) && menu.open) menu.show('data'); // přihlášení odkazem z e-mailu
requestAnimationFrame(loop);
