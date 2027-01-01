// Tutoriál: několik kol (lessons.js). Rádce sleduje, co hráč dělá, a další krok ukáže, až je ten předchozí hotový. Funguje celý bez AI.
import { setDoctrine, setClan } from './sim.js';
import { nearestFree } from './nav.js';
import { LESSONS, SECTIONS, QUESTIONS, lessonOf, after, watch } from './lessons.js';
import { section } from './cupui.js';
export { LESSONS, lessonOf, after };

const TIPS = { question: 'Odpověz z hlavy. Když nevíš, dej „Nevím“, nic horšího než nula se nestane.', solo: 'V téhle pauze velíš jen sobě. Nechceš nic měnit? Dej „Pokračovat“.', team: 'Velíš celému týmu. Označ lidi, vyber pokyny a potvrď je. Nebo nech všechno, jak je.' };

// Bojiště kola: pevné zbraně a nepřátelé, slabší rány a hlášení, na která se hra zeptá
export function arrange(sim, L) {
  const foes = sim.units.filter(u => u.team === 'enemy'); setDoctrine(sim, 'vlny'); setClan(sim, 'Akagi');
  L.foes.forEach(([x, z, weapon, hp, go], i) => Object.assign(foes[i], nearestFree(sim.grid, x, z), { weapon, hp, hp0: hp, lurk: false, hidden: false, crouch: false, go, via: null }));
  sim.units.filter(u => u.team === 'ally').forEach((u, i) => { u.weapon = L.ours[i]; u.hp = u.hp0 = 100; });
  sim.easy = L.easy; sim.glimpsed = []; sim.seen = {}; sim.startFacts = [];
  sim.title = `Tutoriál: ${L.name}`; sim.briefing = `${L.brief} Nic se nezapočítává a odejít můžeš kdykoli tlačítkem ⌂.`; sim.intel = [...L.intel];
}
export const question = L => { const q = QUESTIONS[L.ask === true ? L.id : L.ask]; return q ? { ...q, kind: 'hlášení', weight: 1, local: true, factIds: [], facts: [{ enemy: 'e_gun', tag: 'střelec', value: 3 }] } : null; };

// done = kolo splněné: provedl ho výkladem do konce, nebo vyhrál
export function createTutor({ state, done }) {
  const box = document.createElement('div'); box.id = 'coach'; document.body.append(box); let i = -1, on = false, lit = null, seen = '', from = null, free = false, L = null, arms = false, shown = -1;
  const light = e => { if (lit === e) return; lit?.classList.remove('lit'); lit = e; e?.classList.add('lit'); };
  function show(text, next = false, n = '') {
    const html = text ? `<div class="face">🎓</div><div><p>${text}</p><div class="chips">${next ? '<button data-coach="next">Dál ▸</button>' : ''}<button data-coach="off">${free ? 'Skrýt rádce' : 'Přeskočit výklad'}</button>${n ? `<small>${n}</small>` : ''}</div></div>` : '';
    if (seen === html) return; seen = html; box.innerHTML = html; box.classList.toggle('on', !!html);
    box.querySelectorAll('[data-coach]').forEach(b => b.onclick = () => b.dataset.coach === 'next' ? go() : quit());
  }
  function go() { i++; if (i >= L.steps.length && !free) { free = true; done(L.id); } tick(); }
  function quit() { on = false; light(null); show(''); }
  function tick() {
    if (!on) return; const s = state();
    if (!s.sim || s.menu || s.phase === 'end') { light(null); show(''); return; }
    if (s.arms) arms = true; if (s.dlg) { light(null); return show(''); } // přes otevřené okno nic nepřekáží
    s.arms = arms; watch(s); const c = s.cam; from ??= { yaw: c.yaw, want: c.want, tap: false }; s.looked = from.tap || Math.abs(c.yaw - from.yaw) > 0.25 || Math.abs(c.want - from.want) > 0.5;
    if (!free) {
      const p = L.steps[i]; if (p.done?.(s) && (p.when(s) || shown === i)) return go();
      // hráč už je dál, než rádce čekal (třeba dal rozkaz rovnou): vynechá, co už neplatí
      if (!p.when(s)) { const k = L.steps.findIndex((q, j) => j > i && q.when(s) && !q.done?.(s)); if (k > 0) { i = k; return tick(); } if (s.n > 2) return go(); light(null); return show(''); }
      shown = i;
      light(p.at?.() ?? null); return show(typeof p.t === 'function' ? p.t(s) : p.t, p.next, `${i + 1} / ${L.steps.length}`);
    }
    light(null); show(s.phase !== 'pause' ? '' : s.kind === 'question' ? TIPS.question : s.kind === 'solo' ? TIPS.solo : TIPS.team);
  }
  document.addEventListener('click', e => { if (from && e.target.closest?.('[data-who]')) from.tap = true; });
  setInterval(tick, 200);
  return { start(lesson) { L = lesson; i = 0; on = true; free = false; arms = false; shown = -1; from = null; seen = null; tick(); }, stop() { on = false; light(null); show(''); }, get on() { return on; }, get step() { return free ? -1 : i; }, get finished() { return free; } };
}

// Výběr kol: sekce od základů po velení, hrát jde kterékoli
export function menuHtml(passed) {
  const next = LESSONS.find(l => !passed[l.id]) ?? null;
  return `<p class="small">Každé kolo je krátká bitva, ve které ti rádce ukáže něco nového. Navazují na sebe, ale hrát můžeš kterékoli a kdykoli odejít. Nic se nezapočítává.</p>${SECTIONS.map(([k, name]) => section(name, LESSONS.filter(l => l.sec === k).map(l => `<button class="big-mode${l === next ? ' on' : ''}" data-lesson="${l.id}"><span class="ico">${passed[l.id] ? '✅' : `${LESSONS.indexOf(l) + 1}.`}</span><span><b>${l.name}</b><small>${l.about}</small></span><em>${l.size} na ${l.size}</em></button>`).join(''))).join('')}`;
}
// Co se hráč dozví po kole
export const farewell = (L, win) => `<p>${win ? 'Výborně, vyhráli jste!' : 'Tentokrát to nevyšlo, ale na to je cvičení. Zkus to klidně znovu.'}</p><p class="small"><b>Co si zapamatovat:</b></p><ul class="small">${L.end.map(t => `<li>${t}</li>`).join('')}</ul>`;
