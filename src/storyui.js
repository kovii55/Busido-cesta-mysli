// Přehrání scénky: titulky, stopy a rozhodnutí v kartě, obraz řídí stage.js.
import * as story from './story.js';
import { directPrompt, readDirection } from './direct.js';
import { setPatience } from './ai.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const LOOKS = 2; // kolik stop se stihne prohlédnout

// deps: view, show(theme) připraví krajinu, withAI, aiOn(), battle(state), home()
export function createStory({ view, show, withAI, aiOn, battle, home, redraw }) {
  let s = null, part = 'load', line = 0, why = '', chosen = null, seen = null, own = '', note = '', run = 0, busy = false;
  const speak = () => view.stage.beat(line, s.scene.lines[line].who);
  const left = () => s.scene.clues.map((_, i) => i).filter(i => !s.found.includes(i));
  function goto(p) {
    part = p; note = '';
    if (p === 'talk') { line = 0; speak(); }
    if (p === 'clues') { if (!s.scene.clues.length || s.found.length >= LOOKS) return goto('choice'); view.stage.back(); view.stage.showClues(left()); }
    if (p === 'choice') { view.stage.showClues([]); view.stage.back(); if (!s.scene.decision) return goto('end'); }
    if (p === 'end' && s.scene.ending) { s.step = 'done'; s.ending = s.scene.ending; story.save(s); }
    redraw();
  }
  // Scénku tvoří AI nadvakrát: scenárista napíše děj a repliky, režisér k nim kulisy, pohyb, gesta a kameru.
  let making = null, step = '';
  function make(state) {
    return making ??= (async () => {
      setPatience(70);
      try {
        step = 'Scenárista píše, co se stane…'; redraw();
        const r = await withAI(story.scenePrompt(state), j => story.readScene(j, state), () => story.localScene(state), 0.95), reasons = [r.why].filter(Boolean);
        const scene = story.readScene(r, state);
        if (!r.why) { // vlastní scénka od AI dostane i vlastní režii
          step = 'Režisér staví kulisy a rozestavuje herce…'; redraw();
          const d = await withAI(directPrompt(scene), j => readDirection(j, scene, true), () => ({ spare: true }), 0.8);
          if (d.spare) reasons.push('Děj napsala AI, režii hra.\n' + d.why); else { scene.dir = d; scene.directed = true; }
        }
        return { scene, why: reasons.join('\n\n') };
      } finally { setPatience(25); making = null; }
    })();
  }
  // po bitvě se další scénka chystá na pozadí, aby hráč nečekal
  function prepare(state) {
    if (!aiOn() || state.step !== 'scene' || state.scene) return;
    make(state).then(({ scene, why: w }) => { const now = story.load(); if (now && now.step === 'scene' && now.node === state.node && !now.scene && !w) { now.scene = scene; now.found = []; story.save(now); } }).catch(() => {});
  }
  async function open() {
    const mine = ++run;
    s = story.load() ?? story.fresh(); chosen = null; seen = null; own = ''; why = ''; busy = false;
    if (s.step === 'done') { s = story.fresh(); }
    if (s.step === 'battle') { battle(s); return; }
    if (!s.scene) {
      part = 'load'; redraw();
      const r = await make(s);
      if (mine !== run) return;
      why = r.why; s.scene = r.scene; s.found = [];
      story.save(s);
    }
    show(s.scene.theme); view.playScene(view.sim(), s.scene);
    goto('talk');
  }
  async function choose(o) {
    if (busy) return;
    if (typeof o === 'string') {
      busy = true; note = 'Přemýšlím, co z toho bude…'; redraw();
      const mine = run, r = await withAI(story.ownPrompt(s, o), j => story.readOwn(j, s), () => ({ failed: true }), 0.4);
      if (mine !== run) return;
      busy = false;
      if (r.failed) { note = 'AI vlastní rozhodnutí nevyhodnotila. Zkus to znovu, nebo vyber jednu z voleb.\n' + (r.why ?? ''); return redraw(); }
      o = r;
    }
    const before = JSON.parse(JSON.stringify(s.allies)), honor = s.honor;
    story.decide(s, o); story.save(s); chosen = { o, before, honor }; part = 'after'; view.stage.bow('takeda'); view.stage.bow('hattori'); redraw();
  }
  const change = (n, a, b) => a === b ? '' : `<span class="${b > a ? 'up' : 'down'}">${n} ${b > a ? '▲' : '▼'}</span>`;

  function render(c, title) {
    const S = s.scene;
    title.textContent = part === 'load' ? 'Příběh pokračuje…' : S.title;
    const skip = '<button class="shout" id="skip">⏭ Přeskočit rozhovor</button>';
    if (part === 'load') { c.innerHTML = `<p class="small">${esc(story.heading(s))}. ${esc(step || 'AI připravuje další scénku.')}</p><button class="shout" id="nowait">Nečekat, použít připravenou</button>`; return; }
    if (part === 'talk') {
      const l = S.lines[line], name = story.nameOf(S, l.who);
      c.innerHTML = `<div class="say${name ? '' : ' tale'}">${name ? `<b>${esc(name)}</b>` : ''}<p>${esc(l.text)}</p></div><button class="seal" id="next">${line < S.lines.length - 1 ? 'Dál ▸' : S.decision ? 'Rozhlédnout se ▸' : 'Konec ▸'}</button>
        <div class="chips two">${line ? '<button id="prev">◂ Zpět</button>' : aiOn() ? '<button id="redo">🎬 Vymyslet jinou scénku</button>' : ''}${S.lines.length - line > 2 ? skip.replace('shout', '') : ''}</div>${why ? `<details><summary class="small">Část scénky připravila hra</summary><pre class="err">${esc(why)}</pre></details>` : ''}`;
      c.querySelector('#next').onclick = () => { if (line < S.lines.length - 1) { line++; speak(); redraw(); } else goto(S.decision ? 'clues' : 'end'); };
      const p = c.querySelector('#prev'), k = c.querySelector('#skip');
      const again = c.querySelector('#redo');
      if (again) again.onclick = () => { s.scene = null; s.found = []; story.save(s); view.endScene(); open(); };
      if (p) p.onclick = () => { line--; speak(); redraw(); };
      if (k) k.onclick = () => { view.stage.skip(); goto(S.decision ? 'clues' : 'end'); };
    } else if (part === 'clues') {
      const rest = LOOKS - s.found.length;
      c.innerHTML = seen !== null ? `<div class="say"><b>${esc(S.clues[seen].name)}</b><p>${esc(S.clues[seen].text)}</p></div><button class="seal" id="ok">Zapamatovat ▸</button>`
        : `<p>Než se rozhodneš, stihneš si prohlédnout ${rest === 1 ? 'ještě jednu věc' : S.clues.length > 2 ? `${rest} věci ze ${S.clues.length}` : 'obě věci'}. Co najdeš, využiješ v bitvě.</p>${left().map(i => `<button class="opt" data-clue="${i}">🔍 ${esc(S.clues[i].name)}</button>`).join('')}<button class="shout" id="enough">Stačí, rozhodnout se ▸</button>`;
      c.querySelectorAll('[data-clue]').forEach(b => b.onclick = () => { seen = +b.dataset.clue; s.found.push(seen); story.save(s); view.stage.inspect(seen); redraw(); });
      const ok = c.querySelector('#ok'), en = c.querySelector('#enough');
      if (ok) ok.onclick = () => { seen = null; goto('clues'); };
      if (en) en.onclick = () => goto('choice');
    } else if (part === 'choice') {
      c.innerHTML = `<p class="ask">${esc(S.decision.question)}</p>${S.decision.options.map((o, i) => `<button class="opt" data-opt="${i}">${esc(o.label)}</button>`).join('')}
        ${aiOn() ? `<textarea id="own" rows="2" placeholder="Nebo napiš vlastní rozhodnutí…"></textarea><button class="shout" id="mine">Rozhodnout po svém</button>` : ''}${note ? `<p class="small err">${esc(note)}</p>` : ''}
        <details><summary class="small">Připomenout rozhovor</summary><div class="small">${S.lines.map(l => `<p>${story.nameOf(S, l.who) ? `<b>${esc(story.nameOf(S, l.who))}:</b> ` : ''}${esc(l.text)}</p>`).join('')}</div></details>`;
      c.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => choose(S.decision.options[+b.dataset.opt]));
      const t = c.querySelector('#own');
      if (t) { t.value = own; t.oninput = () => own = t.value; c.querySelector('#mine').onclick = () => { if (own.trim().length > 3) choose(own.trim()); else t.focus(); }; }
    } else if (part === 'after') {
      const { o, before, honor } = chosen;
      c.innerHTML = `<div class="say"><b>${esc(o.label)}</b><p>${esc(o.text)}</p></div><p class="small">${[change('Čest', honor, s.honor), change('Hattori', before.hattori.trust, s.allies.hattori.trust), change('Takeda', before.takeda.trust, s.allies.takeda.trust)].filter(Boolean).join(' · ')}</p>
        <p class="small">${esc(story.TWISTS[s.battle.twist])}${s.intel.length ? ` Máš ${s.intel.length === 1 ? 'jednu stopu' : s.intel.length + ' stopy'}.` : ''}</p><button class="seal" id="fight">Do bitvy ${s.battle.size} na ${s.battle.size}</button>`;
      c.querySelector('#fight').onclick = () => battle(s);
    } else {
      c.innerHTML = `<p>Tažení skončilo: ${s.wins} ${s.wins === 1 ? 'vítězství' : 'vítězství'}, ${s.losses} ${s.losses === 1 ? 'porážka' : s.losses > 1 && s.losses < 5 ? 'porážky' : 'porážek'}. Čest ${story.honorWord(s.honor)}, styl ${story.styleOf(s)}.</p><details open><summary class="small">Co se stalo</summary><ul class="small">${s.log.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details><button class="seal" id="done">Do menu</button>`;
      c.querySelector('#done').onclick = home;
    }
  }
  return { open, prepare, render, get preparing() { return !!making; }, stop() { run++; view.endScene(); }, get part() { return part; } };
}
