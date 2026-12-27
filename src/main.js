// Průběh bitvy a UI.
import { makeWorld } from './terrain.js';
import { makeSim, step, applyPlan, setWeapon, WEAPONS } from './sim.js';
import { parseOrder, parseFormation, norm } from './parser.js';
import * as planner from './planner.js';
import { validatePlan, ALLIES, NAMES } from './plan.js';
import { loadSettings, saveSettings, callTacticalAI, buildPrompt } from './ai.js';
import { createView } from './render.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const view = createView($('c'), $('labels'));
let sim, phase, planning = null, mode = 'text', drafts = {}, gearOpen = false, segment = 0, lastPlan = null, cheated = false, busy = false, gen = 0;
const SEG = 5;

function newBattle(seed = Math.floor(Math.random() * 1e9)) {
  gen++; setBusy(false); freshDrafts();
  sim = makeSim(makeWorld(seed));
  sim.intel = intel();
  phase = 'observe'; segment = 0; lastPlan = null; cheated = false;
  view.setWorld(sim); view.reset(); view.cam.mode = 'follow'; $('top').classList.remove('on');
  $('sent').textContent = '';
  renderCard();
}

function intel() {
  const gun = sim.units.find(u => u.team === 'enemy' && WEAPONS[u.weapon].ranged);
  const where = gun.x < -4 ? 'od nás vlevo' : gun.x > 4 ? 'od nás vpravo' : 'zhruba uprostřed';
  const seen = sim.glimpsed.length;
  return [`Zvěd zaslechl ${gun.weapon === 'teppo' ? 'doutnák muškety' : 'drnčení tětivy'} – nepřátelský střelec je prý ${where}.`,
    `${['Zatím jsme nezahlédli nikoho.', 'Zahlédli jsme jednu postavu.', 'Zahlédli jsme dvě postavy.'][seen]} Kolik je nepřátel a čím bojují, nevíme jistě.`,
    sim.doctrine === 'prepad' ? 'V keřích na severu se něco pohnulo.' : sim.doctrine === 'obchvat' ? 'Jeden z nich se prý rád toulá po křídle.' : 'Vypadá to, že se drží zpátky a čekají.'];
}

// Vzorové rozkazy se skládají podle míst, která na mapě opravdu jsou
function examples() {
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

const loadout = () => ALLIES.map(id => `${NAMES[id]}: ${WEAPONS[sim.byId[id].weapon].name}`).join(' · ');

function renderCard() {
  const c = $('cardBody');
  $('card').classList.toggle('planning', !!planning);
  if (planning && (phase === 'order' || phase === 'pause')) return renderPlanner(c);
  const orderBox = label => `<textarea id="order" rows="3" placeholder="${label}"></textarea>
    <div class="chips">${examples().map(([n], i) => `<button data-ex="${i}">${n}</button>`).join('')}</div>
    <p class="small">Místa: ${sim.world.features.filter(f => ['bridge', 'ford', 'torii'].includes(f.type)).map(f => f.name).join(', ')}</p>`;
  if (phase === 'observe') {
    $('cardTitle').textContent = 'Pozorování bojiště';
    c.innerHTML = `<p class="small">Verze 1.0 · ${sim.world.biome}. Rozhlédni se a zapamatuj si, co vidíš.</p><p class="small"><b>Tvoje zbraně:</b> ${loadout()}</p><ul>${sim.intel.map(t => `<li>${t}</li>`).join('')}</ul>
      <button class="seal" id="go">Vydat první rozkaz</button>`;
    $('go').onclick = () => { phase = 'order'; renderCard(); };
  } else if (phase === 'order' || phase === 'pause') {
    const first = phase === 'order';
    $('cardTitle').textContent = first ? 'První rozkaz' : `${segment}. pauza`;
    const log = first ? '' : `<ul class="small">${sim.log.slice(-4).map(e => `<li>${esc(e.text)}</li>`).join('') || '<li>Zatím klid.</li>'}</ul>`;
    const standing = first ? '' : `<p class="small"><b>Platí:</b> ${ALLIES.filter(id => sim.byId[id].hp > 0).map(id => `${NAMES[id]} – ${esc(sim.byId[id].status)}`).join(' · ')}</p>`;
    c.innerHTML = modeTabs() + gearHtml() + log + standing + orderBox(first ? 'Napiš rozkaz celému týmu…' : 'Nový rozkaz (nebo nech prázdné a pokračuj)') +
      `<div id="err" class="err"></div><button class="seal" id="send">${first ? 'Do boje' : 'Pokračovat'}</button>`;
    bindShared(c);
    $('order').value = drafts.text;
    $('order').oninput = () => drafts.text = $('order').value;
    c.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => $('order').value = drafts.text = examples()[b.dataset.ex][1]);
    $('send').onclick = send;
  } else if (phase === 'fight') {
    $('cardTitle').textContent = 'Boj';
    c.innerHTML = `<p class="small">Sleduj bojiště.</p>`;
  } else {
    $('cardTitle').textContent = sim.over === 'win' ? 'Vítězství' : 'Porážka';
    c.innerHTML = `<p class="small">${sim.t.toFixed(0)} s boje.${cheated ? ' Použil jsi pohled shora (−50 % bodů, až bude zapnuté bodování).' : ''}</p>
      <ul class="small">${sim.log.slice(-5).map(e => `<li>${esc(e.text)}</li>`).join('')}</ul><button class="seal" id="again">Nová bitva</button>`;
    $('again').onclick = () => newBattle();
  }
}

// --- rozkazy ťukáním do mapy ---
const briefing = () => phase === 'observe' || phase === 'order';
// Každý režim má vlastní rozpracovaný rozkaz; platí jen ten, ve kterém hráč potvrdí.
function freshDrafts() { drafts = { text: '', map: planner.newDraft(), quiet: null }; mode = 'text'; planning = null; view.cam.plan = { zoom: 1, x: 0, z: 0 }; }
function setMode(m) {
  mode = m;
  planning = m === 'text' ? null : m === 'map' ? drafts.map : drafts.quiet ??= planner.quietDraft(sim);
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
  const box = c.querySelector('#gearBox');
  if (box) box.ontoggle = () => gearOpen = box.open;
}
function setBusy(on) { busy = on; $('card').classList.toggle('busy', on); }
function refreshPlan() { renderCard(); view.drawRoutes(sim, planner.routes(sim, planning, briefing()), planning.sel, planner.formationCircle(sim, planning)); }

function renderPlanner(c) {
  const first = phase === 'order', top = c.scrollTop;
  $('cardTitle').textContent = (first ? 'První rozkaz' : `${segment}. pauza`) + (planning.only ? ' – bez boje' : ' – mapa');
  c.innerHTML = modeTabs() + gearHtml() + planner.cardHtml(sim, planning, first);
  c.scrollTop = top;
  bindShared(c);
  c.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { planner.toggle(sim, planning, b.dataset.pick); refreshPlan(); });
  c.querySelector('[data-all]').onclick = () => { planner.selectAll(sim, planning); refreshPlan(); };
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
  (sim.orders ??= []).push('Z mapy: ' + text);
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
  const s = loadSettings();
  let plan, raw, source = 'offline parser', note = [];
  if (s.provider !== 'offline') {
    try {
      const res = await callTacticalAI(s, buildPrompt(sim, text, first ? 'initial_team_order' : 'team_order'), json => {
        const p = validatePlan(json, sim.world);
        if (!Object.keys(p.units).length && !p.formation && !p.tail) throw new Error('AI vrátila prázdný plán: ' + JSON.stringify(json));
      });
      plan = validatePlan(res.json, sim.world); raw = res.raw;
      source = `${res.model}, ${res.ms} ms`; note = res.errors;
    } catch (e) { plan = null; note = ['AI selhala, použit offline parser.', e.message]; }
  }
  if (mine !== gen) return;
  const local = parseOrder(text, sim);
  if (!plan) { plan = validatePlan(local, sim.world); note.push(...local.notes); }
  else for (const id of local.quiet) { // „bez boje“ hlídáme i po AI
    const u = plan.units[id];
    if (!u || u.steps.some(s => s.peace)) continue;
    u.steps = u.steps.filter(s => !['engage', 'aim_and_fire', 'ambush_in_bush'].includes(s.type)).map(s => ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'].includes(s.type) ? { ...s, peace: true } : s);
  }
  if (local.solo.length) plan.solo = local.solo;
  setBusy(false);
  // pořadí, které hráč výslovně napsal („druhý“, „třetí“), má přednost před tím, co odhadne AI
  const spear = ALLIES.find(id => sim.byId[id].hp > 0 && ['jari', 'naginata'].includes(sim.byId[id].weapon));
  const said = parseFormation(norm(text), ALLIES.filter(id => sim.byId[id].hp > 0), spear);
  if (said && said !== 'none' && said.explicit && plan.formation !== 'none') {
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
    const d = planner.newDraft();
    d.units = Object.fromEntries(Object.entries(plan.units).map(([id, u]) => [id, u.steps]));
    d.formation = plan.formation ?? undefined; d.march = plan.march?.order?.length ? plan.march : undefined;
    d.quiet = true; d.sel = ask; d.msg = 'Kam mají bez boje dojít? Ťukni na místo.';
    d.only = true; drafts.quiet = d;
    return setMode('quiet');
  }
  if (!Object.keys(plan.units).length && !plan.formation && !plan.tail) { renderCard(); $('err').textContent = note.join('\n'); return; }
  applyPlan(sim, plan);
  (sim.orders ??= []).push(text);
  resume();
}

function resume() { freshDrafts(); if (view.cam.mode === 'plan') view.cam.mode = 'follow'; phase = 'fight'; sim.segEnd = sim.t + SEG; renderCard(); $('card').classList.add('closed'); view.drawPlan(sim); }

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

let last = performance.now(), acc = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (phase === 'fight' && !$('dlg').open) {
    acc += dt;
    while (acc >= 0.05 && phase === 'fight') {
      step(sim); acc -= 0.05;
      if (sim.over) { phase = 'end'; renderCard(); $('card').classList.remove('closed'); }
      else if (sim.t >= sim.segEnd) { phase = 'pause'; segment++; renderCard(); $('card').classList.remove('closed'); view.drawPlan(sim); }
    }
  }
  $('timer').textContent = phase === 'fight' ? Math.max(0, sim.segEnd - sim.t).toFixed(1) + 's' : '';
  if (sim.byId[view.cam.who].hp <= 0 && view.cam.mode === 'follow') { // padlého nesledujeme
    const next = ALLIES.find(id => sim.byId[id].hp > 0);
    if (next) follow(next);
  }
  view.frame(sim, dt, briefing(), planning && { sel: planning.sel, order: planning.march?.order ?? planner.formationOf(sim, planning)?.order },
    { top: $('hud').offsetHeight, bottom: $('card').getBoundingClientRect().top });
  requestAnimationFrame(loop);
}
newBattle(+(/mapa=(\d+)/.exec(location.hash)?.[1] ?? 0) || undefined); // #mapa=123 otevře konkrétní bojiště
requestAnimationFrame(loop);
