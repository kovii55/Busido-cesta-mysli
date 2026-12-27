// Průběh bitvy a UI.
import { makeWorld } from './terrain.js';
import { makeSim, step, applyPlan, setWeapon, applyEffect, anon, WEAPONS } from './sim.js';
import * as memory from './memory.js';
import { parseOrder, parseFormation, norm } from './parser.js';
import * as planner from './planner.js';
import { validatePlan, ALLIES, NAMES } from './plan.js';
import { loadSettings, saveSettings, callTacticalAI, buildPrompt } from './ai.js';
import { createView } from './render.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const view = createView($('c'), $('labels'));
let sim, phase, planning = null, mode = 'text', drafts = {}, gearOpen = false, segment = 0,
  kind = 'team', slot = 0, shouts = 3, paid = false, stash = {}, quiz = [], waiting = null, review = null, // rytmus pauz a paměť
  lastPlan = null, cheated = false, busy = false, gen = 0;
const SEG = 5;

function newBattle(seed = Math.floor(Math.random() * 1e9)) {
  gen++; setBusy(false); freshDrafts();
  sim = makeSim(makeWorld(seed));
  memory.scout(sim);
  kind = 'team'; slot = 0; shouts = 3; paid = false; stash = {}; quiz = []; waiting = null; review = null; setQuiz(false);
  phase = 'observe'; segment = 0; freshDrafts(); lastPlan = null; cheated = false;
  view.setWorld(sim); view.reset(); view.cam.mode = 'follow'; $('top').classList.remove('on');
  $('sent').textContent = '';
  renderCard();
}

// Vzorové rozkazy se skládají podle míst, která na mapě opravdu jsou
function examples() {
  if (solo()) return [['Kryt', 'Schovám se za balvan.'], ['Útok', 'Zaútočím na nejbližšího nepřítele.'], ['Držet', 'Držím pozici.'], ['Oddělit se', 'Oddělím se od formace a obejdu je zleva.']];
  const of = t => sim.world.features.filter(f => f.type === t).sort((a, b) => a.x - b.x);
  const acc = f => f.name.replace('levá brána', 'levou bránu').replace('pravá brána', 'pravou bránu').replace('prostřední brána', 'prostřední bránu').replace(/^brána$/, 'bránu');
  const bridge = of('bridge')[0], gate = of('torii').at(-1);
  const spear = ALLIES.find(id => ['jari', 'naginata'].includes(sim.byId[id].weapon));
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

const loadout = () => ALLIES.map(id => `${NAMES[id]}: ${WEAPONS[sim.byId[id].weapon].name}`).join(' · ');

function renderCard() {
  const c = $('cardBody');
  $('card').classList.toggle('planning', !!planning);
  if (phase === 'pause' && kind === 'question') return renderQuestion(c);
  if (planning && (phase === 'order' || phase === 'pause')) return renderPlanner(c);
  const orderBox = label => `<textarea id="order" rows="3" placeholder="${label}"></textarea>
    <div class="chips">${examples().map(([n], i) => `<button data-ex="${i}">${n}</button>`).join('')}</div>
    <p class="small">Místa: ${sim.world.features.filter(f => ['bridge', 'ford', 'torii'].includes(f.type)).map(f => f.name).join(', ')}</p>`;
  if (phase === 'observe') {
    $('cardTitle').textContent = 'Pozorování bojiště';
    c.innerHTML = `<p class="small">Verze 1.1 · ${sim.world.biome}. Rozhlédni se a zapamatuj si, co vidíš.</p><p class="small"><b>Tvoje zbraně:</b> ${loadout()}</p><ul>${sim.intel.map(t => `<li>${t}</li>`).join('')}</ul>
      <button class="seal" id="go">Vydat první rozkaz</button>`;
    $('go').onclick = () => { phase = 'order'; renderCard(); };
  } else if (phase === 'order' || phase === 'pause') {
    const first = phase === 'order';
    $('cardTitle').textContent = title();
    const log = first ? '' : `<ul class="small">${sim.log.filter(e => e.t > sim.t - SEG - 0.1).slice(-4).map(e => `<li>${esc(anon(sim, e.text))}</li>`).join('') || '<li>Zatím klid.</li>'}</ul>`;
    const standing = first ? '' : `<p class="small"><b>Platí:</b> ${ALLIES.filter(id => sim.byId[id].hp > 0).map(id => `${NAMES[id]} – ${esc(anon(sim, sim.byId[id].status))}`).join(' · ')}</p>`;
    c.innerHTML = modeTabs() + gearHtml() + log + standing + orderBox(solo() ? `Co teď uděláš ty (${NAMES[commander()]})? Nebo nech prázdné.` : 'Napiš rozkaz celému týmu…') +
      `<div id="err" class="err"></div><button class="seal" id="send">${first ? 'Do boje' : 'Pokračovat'}</button>${extraButton()}`;
    bindShared(c);
    $('order').value = drafts.text;
    $('order').oninput = () => drafts.text = $('order').value;
    c.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => $('order').value = drafts.text = examples()[b.dataset.ex][1]);
    $('send').onclick = send;
  } else if (phase === 'fight') {
    $('cardTitle').textContent = 'Boj';
    c.innerHTML = `<p class="small">Sleduj bojiště.</p>`;
  } else {
    renderEnd(c);
    $('again').onclick = () => newBattle();
  }
}

// --- rozkazy ťukáním do mapy ---
const briefing = () => phase === 'observe' || phase === 'order';
// Každý režim má vlastní rozpracovaný rozkaz; platí jen ten, ve kterém hráč potvrdí.
function freshDrafts() { drafts = { text: '', map: planner.newDraft(solo() ? commander() : null), quiet: null }; mode = 'text'; planning = null; view.cam.plan = { zoom: 1, x: 0, z: 0 }; }
function setMode(m) {
  mode = m;
  planning = m === 'text' ? null : m === 'map' ? drafts.map : drafts.quiet ??= planner.quietDraft(sim, solo() ? commander() : null);
  view.cam.mode = planning ? 'plan' : 'follow';
  $('top').classList.remove('on'); $('sent').textContent = '';
  if (planning) refreshPlan(); else { view.drawPlan(sim); renderCard(); }
}
function modeTabs() {
  const has = { text: !!drafts.text.trim(), map: !planner.isEmpty(drafts.map), quiet: !!drafts.quiet && !planner.isEmpty(drafts.quiet) };
  return `<div class="chips tabs">${[['text', '✍️ Psát'], ['map', '👆 Klikat na mapě'], ['quiet', '🏃 Bez boje na místo…']].map(([k, n]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${n}${has[k] && mode !== k ? ' •' : ''}</button>`).join('')}</div>`;
}
const gearHtml = () => phase !== 'order' ? '' : `<details id="gearBox" ${gearOpen ? 'open' : ''}><summary>Výbava – ${loadout()}</summary>${ALLIES.map(id => `<label>${NAMES[id]}<select data-w="${id}">${Object.entries(WEAPONS).map(([k, w]) => `<option value="${k}" ${sim.byId[id].weapon === k ? 'selected' : ''}>${w.name}</option>`).join('')}</select></label>`).join('')}</details>`;
function bindShared(c) {
  c.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  c.querySelectorAll('[data-w]').forEach(s => s.onchange = () => { setWeapon(sim, s.dataset.w, s.value); renderCard(); });
  const shout = c.querySelector('#shout'), back = c.querySelector('#back');
  if (shout) shout.onclick = () => setKind('team');
  if (back) back.onclick = () => setKind('solo');
  const box = c.querySelector('#gearBox');
  if (box) box.ontoggle = () => gearOpen = box.open;
}
function setBusy(on) { busy = on; $('card').classList.toggle('busy', on); }
function refreshPlan() { renderCard(); view.drawRoutes(sim, planner.routes(sim, planning, briefing()), planning.sel, planner.formationCircle(sim, planning)); }

function renderPlanner(c) {
  const first = phase === 'order', top = c.scrollTop;
  $('cardTitle').textContent = title() + (planning.only ? ' – bez boje' : ' – mapa');
  c.innerHTML = modeTabs() + gearHtml() + planner.cardHtml(sim, planning, first) + extraButton();
  c.scrollTop = top;
  bindShared(c);
  c.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { planner.toggle(sim, planning, b.dataset.pick); refreshPlan(); });
  const all = c.querySelector('[data-all]');
  if (all) all.onclick = () => { planner.selectAll(sim, planning); refreshPlan(); };
  c.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { planner.action(sim, planning, b.dataset.act); refreshPlan(); });
  $('confirm').onclick = confirmPlan;
}

function confirmPlan() {
  if (planner.isEmpty(planning)) {
    if (phase === 'order') { planning.msg = 'Nejdřív dej aspoň jeden pokyn.'; return refreshPlan(); }
    return resume();
  }
  const text = planner.describe(sim, planning).join('; ');
  const plan = validatePlan(planner.buildPlan(planning), sim.world);
  lastPlan = { order: text, source: 'mapa (přesně podle ťuknutí, bez AI)', plan, note: [] };
  applyPlan(sim, plan);
  logOrder('Z mapy: ' + text);
  $('sent').textContent = '📍 Rozkaz z mapy';
  resume();
}

view.onTap = (x, y) => {
  if (!planning) return;
  planner.tap(sim, planning, view.pick(sim, x, y, briefing(), planner.formationCircle(sim, planning)));
  refreshPlan();
};

async function send() {
  if (busy) return;
  const text = $('order').value.trim(), first = phase === 'order', mine = gen;
  if (!text) {
    if (first) { $('err').textContent = 'Nejdřív napiš rozkaz.'; return; }
    return resume();
  }
  if (!first && /^\s*(pokra[cč]ujte|pokra[cč]uj|beze zm[eě]ny)\W*$/i.test(text)) return resume();
  setBusy(true); $('send').disabled = true; $('send').textContent = 'Plánuji…';
  const s = loadSettings(), only = solo() ? commander() : null;
  let plan, raw, source = 'offline parser', note = [];
  if (s.provider !== 'offline') {
    try {
      const res = await callTacticalAI(s, buildPrompt(sim, text, first ? 'initial_team_order' : only ? 'commander_only' : 'team_order', only), json => {
        const p = justFor(validatePlan(json, sim.world), only);
        if (!Object.keys(p.units).length && !p.formation && !p.tail) throw new Error('AI vrátila prázdný plán: ' + JSON.stringify(json));
      });
      plan = justFor(validatePlan(res.json, sim.world), only); raw = res.raw;
      source = `${res.model}, ${res.ms} ms`; note = res.errors;
    } catch (e) { plan = null; note = ['AI selhala, použit offline parser.', e.message]; }
  }
  if (mine !== gen) return;
  const local = parseOrder(text, sim, only);
  if (!plan) { plan = validatePlan(local, sim.world); note.push(...local.notes); }
  else for (const id of local.quiet) { // „bez boje“ hlídáme i po AI
    const u = plan.units[id];
    if (!u || u.steps.some(s => s.peace)) continue;
    u.steps = u.steps.filter(s => !['engage', 'aim_and_fire', 'ambush_in_bush'].includes(s.type)).map(s => ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'].includes(s.type) ? { ...s, peace: true } : s);
  }
  if (only) plan.solo = [only]; else if (local.solo.length) plan.solo = local.solo;
  setBusy(false);
  // pořadí, které hráč výslovně napsal („druhý“, „třetí“), má přednost před tím, co odhadne AI
  const spear = ALLIES.find(id => sim.byId[id].hp > 0 && ['jari', 'naginata'].includes(sim.byId[id].weapon));
  const said = parseFormation(norm(text), ALLIES.filter(id => sim.byId[id].hp > 0), spear);
  if (!only && said && said !== 'none' && said.explicit && plan.formation !== 'none') {
    const key = local.quiet.length ? 'march' : 'formation';
    plan[key] = { shape: said.shapeGiven ? said.shape : plan[key]?.shape ?? said.shape, order: said.order, spacing: said.spacing ?? plan[key]?.spacing };
    if (key === 'march') plan.formation = null;
  }
  lastPlan = { order: text, source, plan, note, raw };
  $('sent').textContent = `📜 ${text}${raw && plan.summary ? ` · 🧠 ${plan.summary}` : ''}`;
  const warn = note.filter(n => n.startsWith('Takových') || n.startsWith('Takové'));
  if (warn.length) $('sent').textContent += ` · ${warn[0]}`;
  const ask = local.ask.filter(id => !plan.units[id]?.steps.some(s => s.peace));
  if (ask.length) { // „utečte“ bez místa: cíl hráč ukáže ťuknutím
    const d = planner.newDraft(only);
    d.units = Object.fromEntries(Object.entries(plan.units).map(([id, u]) => [id, u.steps]));
    d.formation = plan.formation ?? undefined; d.march = plan.march?.order?.length ? plan.march : undefined;
    d.quiet = true; d.sel = ask; d.msg = 'Kam mají bez boje dojít? Ťukni na místo.';
    d.only = true; drafts.quiet = d;
    return setMode('quiet');
  }
  if (!Object.keys(plan.units).length && !plan.formation && !plan.tail) { renderCard(); $('err').textContent = (only ? `V téhle pauze velíš jen sobě (${NAMES[only]}). Ostatním můžeš zavelet tlačítkem 📣.\n` : '') + note.join('\n'); return; }
  applyPlan(sim, plan);
  logOrder(text);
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
function logOrder(text) {
  sim.orders.push(text);
  (sim.orderLog ??= []).push({ seg: segment, kind: solo() ? 'jen sám sobě' : 'celému týmu', text });
  if (phase === 'pause' && kind === 'team' && !paid) { shouts--; paid = true; }
}
function justFor(plan, only) {
  if (!only) return plan;
  return { ...plan, units: plan.units[only] ? { [only]: plan.units[only] } : {}, formation: null, march: undefined, tail: undefined };
}
function startPause() {
  phase = 'pause'; segment++; paid = false; stash = {}; sim.seg = segment;
  memory.remember(sim);
  kind = slot % 2 ? 'solo' : 'question';
  freshDrafts(); $('card').classList.remove('closed'); view.drawPlan(sim);
  if (kind === 'question') { setQuiz(true); $('sent').textContent = ''; if (!waiting) prepareQuestion(); }
  renderCard();
}

// --- paměťová otázka ---
function setQuiz(on) { document.body.classList.toggle('quiz', on); }
async function withAI(prompt, read, spare, temperature) { // read ověří odpověď, spare zaskočí bez AI
  const s = loadSettings();
  if (s.provider === 'offline') return { ...spare(), why: 'AI není zapnutá (⚙), otázku sestavila a ohodnotí hra sama.' };
  try { let out; await callTacticalAI(s, prompt, json => { out = read(json); }, temperature); return out; }
  catch (e) { return { ...spare(), why: 'AI neodpověděla, zaskočila hra sama.\n' + e.message }; }
}
async function prepareQuestion() {
  const mine = gen, b = memory.brief(sim, quiz);
  waiting = { loading: true };
  const q = await withAI(memory.questionPrompt(sim, quiz, b), j => memory.readQuestion(j, sim, b), () => memory.localQuestion(sim, quiz, b), 0.9);
  if (mine !== gen) return;
  waiting = q; // zavelí-li hráč místo odpovědi týmu, otázka počká na příští pauzu
  if (phase === 'pause' && kind === 'question') renderCard();
}
function renderQuestion(c) {
  $('cardTitle').textContent = title();
  const text = drafts.answer ?? '';
  c.innerHTML = waiting.loading ? '<p>Rádce přemýšlí nad otázkou…</p>' : `<p class="ask">${esc(waiting.question)}</p>
    <textarea id="answer" rows="3" placeholder="Odpověz vlastními slovy, co nejpřesněji…"></textarea>
    <button class="seal" id="reply">Odpovědět</button><button id="dunno" class="shout">Nevím</button>
    ${waiting.why ? `<details><summary class="small">Bez AI</summary><pre class="err">${esc(waiting.why)}</pre></details>` : ''}`;
  c.innerHTML += shoutButton();
  if (!waiting.loading) {
    $('answer').value = text; $('answer').oninput = () => drafts.answer = $('answer').value;
    $('reply').onclick = () => { const a = $('answer').value.trim(); if (a) reply(a); else $('answer').focus(); };
    $('dunno').onclick = () => reply('');
  }
  const b = $('shout');
  b.onclick = () => { // dvojí ťuknutí: z otázky se do pole nekouká zadarmo
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `📣 Opravdu? Otázka se odloží a zbude ${shouts - 1}×`; return; }
    shouts--; paid = true; setQuiz(false); setKind('team');
  };
}
async function reply(answer) {
  if (busy) return;
  const mine = gen, q = waiting;
  setBusy(true); $('reply').textContent = 'Rádce zvažuje odpověď…';
  const g = !answer ? { score: 0, comment: 'Bez odpovědi.', effect: { type: 'none', who: [] } }
    : q.local ? memory.localGrade(sim, q, answer)
    : await withAI(memory.gradePrompt(sim, q, answer), j => memory.readGrade(j, sim, q, answer), () => ({ score: null, comment: 'AI odpověď nestihla ohodnotit.', effect: { type: 'none', who: [] } }));
  if (mine !== gen) return;
  quiz.push({ ...q, reply: answer || '(nevím)', score: g.score, comment: g.comment, effect: g.effect, seg: segment });
  applyEffect(sim, g.effect, [...new Set(q.facts.map(f => f.enemy).filter(Boolean))]);
  waiting = null; setBusy(false); setQuiz(false);
  $('sent').textContent = '📝 Odpověď zapsána. Jak byla dobrá, se dozvíš po bitvě.';
  resume();
}

// --- konec bitvy ---
async function finish() {
  phase = 'end'; setQuiz(false); planning = null; $('card').classList.remove('closed');
  const mine = gen;
  renderCard();
  if (!quiz.length) return;
  const known = quiz.filter(q => q.score !== null), spare = () => memory.localReview(known);
  // otázku, kterou AI v boji nestihla ohodnotit, dostane ještě jednou tady; bez známky se nepočítá
  const all = quiz.map(q => ({ ...q, score: q.score ?? 'zatím neohodnoceno' }));
  const local = quiz.every(q => q.local);
  const res = local ? spare() : await withAI(memory.reviewPrompt(all), j => ({ ...memory.readReview(j, quiz), full: true }), spare);
  if (mine !== gen) return;
  review = { ...res, asked: res.full ? quiz : known };
  const raw = memory.total(review);
  if (raw !== null) { review.raw = raw; review.score = cheated ? Math.round(raw / 2) : raw; review.history = saveScore(review.score); }
  renderCard();
}
function saveScore(score) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('busido.pamet') || '[]'); list.push({ d: new Date().toISOString().slice(0, 10), score, n: quiz.length }); localStorage.setItem('busido.pamet', JSON.stringify(list.slice(-500))); } catch {}
  return list;
}
function renderEnd(c) {
  $('cardTitle').textContent = sim.over === 'win' ? 'Vítězství' : 'Porážka';
  let mem = '<p class="small">Tentokrát nepadla žádná paměťová otázka.</p>';
  if (quiz.length && !review) mem = '<p>Rádce vyhodnocuje tvoji paměť…</p>';
  else if (review) {
    const h = review.history ?? [];
    mem = `${review.score === undefined ? '<p>Paměť se nepodařilo ohodnotit.</p>' : `<p class="big">Paměť: ${review.score} %</p>${cheated ? `<p class="small">Před postihem ${review.raw} %, pohled shora −50 %.</p>` : ''}`}
      ${review.overall ? `<p class="small">${esc(review.overall)}</p>` : ''}
      ${review.asked.map((q, i) => { const g = review.grades[i]; return `<details><summary class="small">${i + 1}. otázka: <b>${g.score} %</b>${g.weight < 1 ? ` (váha ${g.weight})` : ''}</summary><div class="small"><p><b>${esc(q.question)}</b></p><p>Ty: ${esc(q.reply)}</p><p>Správně: ${esc(q.answer)}</p><p>${esc(g.comment)}</p>${q.effect.type !== 'none' ? `<p>V boji – ${esc(q.effect.who.map(id => NAMES[id]).join(', '))}: ${esc(memory.EFFECTS[q.effect.type])}.</p>` : ''}</div></details>`; }).join('')}
      ${h.length > 1 ? `<p class="small">Průměr paměti: ${Math.round(h.reduce((a, x) => a + x.score, 0) / h.length)} % (z ${h.length} bitev)</p>` : ''}
      ${review.why ? `<details><summary class="small">Bez AI</summary><pre class="err">${esc(review.why)}</pre></details>` : ''}`;
  }
  c.innerHTML = `<p class="small">${sim.t.toFixed(0)} s boje.</p>${mem}
    <button class="seal" id="again">Nová bitva</button>`;
}

function resume() {
  if (phase === 'pause' && !(kind === 'team' && paid)) slot++; // rozkaz celému týmu kolo jen posune
  freshDrafts(); if (view.cam.mode === 'plan') view.cam.mode = 'follow'; phase = 'fight'; sim.seg = segment + 1; sim.segEnd = sim.t + SEG; renderCard(); $('card').classList.add('closed'); view.drawPlan(sim); }

function showPlan() {
  $('dlgTitle').textContent = 'Plán AI';
  $('dlgBody').innerHTML = !lastPlan ? '<p>Zatím žádný rozkaz.</p>' :
    `<p><b>Rozkaz:</b> ${esc(lastPlan.order)}</p><p><b>Vyložil:</b> ${esc(lastPlan.source)}</p>
     ${[...lastPlan.note, ...lastPlan.plan.warnings].map(n => `<pre class="err">${esc(n)}</pre>`).join('')}
     ${lastPlan.plan.scores ? `<p class="small"><b>Hodnocení AI (zatím se nezapočítává)</b>${[['Logika', lastPlan.plan.scores.logic], ['Paměť', lastPlan.plan.scores.memory]].filter(x => x[1]).map(([n, x]) => `<br>${n}: ${x.value} % – ${esc(x.why)}`).join('')}</p>` : ''}
     ${lastPlan.raw ? `<details><summary>Přesná odpověď modelu</summary><pre>${esc(lastPlan.raw)}</pre></details>` : ''}
     <pre>${esc(JSON.stringify({ summary: lastPlan.plan.summary, formation: lastPlan.plan.formation ?? undefined, march: lastPlan.plan.march, solo: lastPlan.plan.solo?.length ? lastPlan.plan.solo : undefined, tail: lastPlan.plan.tail, units: lastPlan.plan.units }, null, 1))}</pre>`;
  $('dlg').showModal();
}

function showSettings() {
  const s = loadSettings();
  const inp = (k, label, type = 'text') => `<label>${label}<input data-k="${k}" type="${type}" value="${esc(s[k])}" autocomplete="off"></label>`;
  $('dlgTitle').textContent = 'Nastavení AI';
  $('dlgBody').innerHTML = `<label>Poskytovatel<select data-k="provider">${[['offline', 'Offline parser'], ['gemini', 'Google AI Studio'], ['openai', 'OpenAI kompatibilní']].map(([v, n]) => `<option value="${v}" ${s.provider === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    ${inp('geminiKey', 'Google API klíč', 'password')}${inp('model', 'Model')}${inp('fallback', 'Záložní model')}${inp('endpoint', 'Vlastní endpoint')}
    <details><summary>Jiné API</summary>${inp('baseUrl', 'Base URL')}${inp('oaModel', 'Model')}${inp('oaKey', 'API klíč', 'password')}</details>
    <button class="seal" id="test">Test spojení</button><pre id="testOut"></pre>`;
  const read = () => { $('dlgBody').querySelectorAll('[data-k]').forEach(e => s[e.dataset.k] = e.value.trim()); saveSettings(s); return s; };
  $('dlgBody').onchange = read;
  $('test').onclick = async () => {
    const cfg = read(), out = $('testOut');
    if (cfg.provider === 'offline') { out.textContent = 'Offline parser nepotřebuje spojení.'; return; }
    out.textContent = 'Zkouším…';
    try { const r = await callTacticalAI(cfg, 'Odpověz pouze JSON objektem {"ok":true}.'); out.textContent = `OK: ${r.model}, ${r.ms} ms\n${r.errors.join('\n')}`; }
    catch (e) { out.textContent = e.message + (e.message.includes('fetch') ? '\n\nProhlížeč nebo stránka blokuje síťové volání (typicky náhled). Spusť hru z GitHub Pages nebo ze staženého souboru.' : ''); }
  };
  $('dlg').showModal();
}

function follow(id) {
  view.cam.who = id; view.cam.mode = 'follow'; view.cam.free = false; $('top').classList.remove('on');
  document.querySelectorAll('[data-who]').forEach(o => o.classList.toggle('on', o.dataset.who === id));
}
document.querySelectorAll('[data-who]').forEach(b => b.onclick = () => {
  if (planning) { planner.toggle(sim, planning, b.dataset.who); return refreshPlan(); }
  follow(b.dataset.who);
});
$('top').onclick = () => {
  if (planning) return;
  const top = view.cam.mode !== 'top';
  view.cam.mode = top ? 'top' : 'follow'; view.cam.free = false; $('top').classList.toggle('on', top);
  if (top) cheated = true;
};
function showWeapons() {
  $('dlgTitle').textContent = 'Zbraně';
  $('dlgBody').innerHTML = Object.entries(WEAPONS).map(([k, w]) => {
    const who = ALLIES.filter(id => sim.byId[id].weapon === k).map(id => NAMES[id]).join(', ');
    return `<p class="weapon"><b>${w.name}</b>${who ? ` · <i>má ${who}</i>` : ''}<br>${w.info}<br><span>dosah ${w.range} m · zranění ${w.dmg} · ${w.ranged ? 'nabíjení' : 'prodleva'} ${w.cd} s</span></p>`;
  }).join('') + '<p class="small">Každý bojovník má 100 životů. Každá zbraň je v týmu nejvýš jednou.</p>';
  $('dlg').showModal();
}
$('arms').onclick = showWeapons;
$('zin').onclick = () => view.zoom(0.75);
$('zout').onclick = () => view.zoom(1.33);
$('zc').onclick = () => view.reset();
$('fold').onclick = () => $('card').classList.toggle('closed');
$('brain').onclick = showPlan;
$('gear').onclick = showSettings;
$('terrain').onclick = () => newBattle();
$('dlgClose').onclick = () => $('dlg').close();

let last = performance.now(), acc = 0, quizDrawn = false;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (phase === 'fight' && !$('dlg').open) {
    acc += dt;
    while (acc >= 0.05 && phase === 'fight') {
      step(sim); acc -= 0.05;
      if (sim.over) finish();
      else if (sim.t >= sim.segEnd) startPause();
    }
  }
  $('timer').textContent = phase === 'fight' ? Math.max(0, sim.segEnd - sim.t).toFixed(1) + 's' : '';
  if (sim.byId[view.cam.who].hp <= 0 && view.cam.mode === 'follow') { // padlého nesledujeme
    const next = ALLIES.find(id => sim.byId[id].hp > 0);
    if (next) follow(next);
  }
  if (!document.body.classList.contains('quiz') || !quizDrawn) view.frame(sim, dt, briefing(), planning && { sel: planning.sel, order: planning.march?.order ?? planner.formationOf(sim, planning)?.order },
    { top: $('hud').offsetHeight, bottom: $('card').getBoundingClientRect().top });
  quizDrawn = document.body.classList.contains('quiz'); // při otázce obraz stojí (a je zamlžený)
  requestAnimationFrame(loop);
}
newBattle(+(/mapa=(\d+)/.exec(location.hash)?.[1] ?? 0) || undefined); // #mapa=123 otevře konkrétní bojiště
requestAnimationFrame(loop);
