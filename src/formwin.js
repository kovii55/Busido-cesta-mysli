// Okno formace: pohled shora na jeden oddíl, tažením se mění místa, ťuknutím se vybírá bojovník.
import { SHAPES, SQUADS, layout } from './formations.js';
import { NAMES, COLORS, ALLIES } from './plan.js';
import { WEAPONS } from './sim.js';
import { formationOf } from './planner.js';

const FRONT = ['tate', 'kanabo', 'odaci', 'katana', 'kusarigama', 'jari', 'naginata', 'nagae', 'wakizasi', 'suriken', 'jumi', 'teppo'];

export function openFormation(sim, d, body, done) {
  const mates = ALLIES.filter(id => sim.byId[id].hp > 0 && (d.assign[id] ?? sim.byId[id].squad) === d.squad), f = formationOf(sim, d);
  const s = { shape: f?.shape ?? 'wedge', order: [...(f?.order ?? (d.sel.length > 1 ? d.sel : mates))].filter(id => mates.includes(id)), spacing: f?.spacing ?? 1.7, slots: f?.slots, pick: null };
  const W = 320, H = 280;
  const spots = () => layout(s);
  const view = () => { // celá formace se vejde do okna, předek je nahoře
    const p = spots(), xs = p.map(q => -q.side), ys = p.map(q => q.back), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const u = Math.min(52, (W - 60) / Math.max(1, x1 - x0), (H - 84) / Math.max(1, y1 - y0));
    return { u, ox: W / 2 - (x0 + x1) / 2 * u, oy: 46 + (H - 84 - (y1 - y0) * u) / 2 - y0 * u };
  };
  function draw() {
    if (s.shape !== 'custom' && SHAPES[s.shape].min > s.order.length) s.shape = s.order.length > 2 ? 'wedge' : 'column';
    const v = view(), p = spots(), out = mates.filter(id => !s.order.includes(id));
    body.innerHTML = `${mates.length < ALLIES.length ? `<p class="small">Oddíl ${SQUADS[d.squad]}</p>` : ''}
      <svg id="fw" viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="14" text-anchor="middle" class="ft">▲ směr k nepříteli</text>
      ${p.map((q, i) => { const id = s.order[i], x = v.ox - q.side * v.u, y = v.oy + q.back * v.u; return `<g data-f="${id}" transform="translate(${x},${y})"><circle r="17" fill="${COLORS[id]}" class="${s.pick === id ? 'pick' : ''}"/><text y="5" text-anchor="middle" class="fl">${NAMES[id][0]}${i + 1}</text><text y="29" text-anchor="middle" class="fw">${WEAPONS[sim.byId[id].weapon].name}</text></g>`; }).join('')}</svg>
      <p class="small hint">${s.pick ? `${NAMES[s.pick]} – ${WEAPONS[sim.byId[s.pick].weapon].name}, ${s.order.indexOf(s.pick) + 1}. v pořadí` : 'Táhni bojovníka na jiného = vymění si místa. Táhni ho vedle = vlastní tvar.'}</p>
      ${s.pick ? `<div class="chips"><button data-do="lead">⤒ Do čela</button><button data-do="out" ${s.order.length < 3 ? 'disabled' : ''}>Vynechat z formace</button></div>` : ''}
      ${out.length ? `<div class="chips"><span class="small">Mimo:</span>${out.map(id => `<button data-in="${id}">+ ${NAMES[id]}</button>`).join('')}</div>` : ''}
      <div class="chips shapes">${Object.entries(SHAPES).filter(([k, q]) => k !== 'custom' ? q.min <= s.order.length : s.shape === 'custom').map(([k, q]) => `<button data-shape="${k}" class="${s.shape === k ? 'on' : ''}">${q.icon} ${q.name}</button>`).join('')}</div>
      <p class="small">${SHAPES[s.shape].info}</p>
      <label>Rozestupy <b id="gapv">${s.spacing.toFixed(1)} m</b><input id="gap" type="range" min="1.2" max="4" step="0.1" value="${s.spacing}"></label>
      <div class="chips"><button data-do="sort">Seřadit podle zbraní</button></div>
      <button class="seal" data-do="ok">Použít formaci</button>`;
    body.querySelectorAll('[data-shape]').forEach(b => b.onclick = () => { s.shape = b.dataset.shape; draw(); });
    body.querySelectorAll('[data-in]').forEach(b => b.onclick = () => { s.order.push(b.dataset.in); draw(); });
    body.querySelector('#gap').oninput = e => { s.spacing = +e.target.value; body.querySelector('#gapv').textContent = s.spacing.toFixed(1) + ' m'; };
    body.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
      const a = b.dataset.do;
      if (a === 'lead') s.order = [s.pick, ...s.order.filter(id => id !== s.pick)];
      if (a === 'out') { s.order = s.order.filter(id => id !== s.pick); s.pick = null; }
      if (a === 'sort') { const w = id => FRONT.indexOf(sim.byId[id].weapon); s.order.sort((x, y) => w(x) - w(y)); if (s.shape === 'custom') s.shape = 'wedge'; }
      if (a !== 'ok') return draw();
      d.formation = { shape: s.shape, order: [...s.order], spacing: +s.spacing.toFixed(1), slots: s.shape === 'custom' ? s.slots : undefined };
      for (const id of s.order.slice(1)) delete d.units[id];
      if (d.tail) { d.tail.ids = d.tail.ids.filter(id => !s.order.includes(id)); if (!d.tail.ids.length) d.tail = undefined; }
      d.sel = [...s.order]; d.used = false;
      d.msg = `Formace ${SHAPES[s.shape].name} (${s.order.length}). Teď ťukni, kam má jít.`;
      done();
    });
    drag(v, p);
  }
  function drag(v, p) {
    const svg = body.querySelector('#fw');
    const at = e => { const r = svg.getBoundingClientRect(), k = W / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    let hold = null;
    svg.onpointerdown = e => { const g = e.target.closest('[data-f]'); if (!g) return; svg.setPointerCapture(e.pointerId); hold = { g, id: g.dataset.f, from: at(e), moved: false }; svg.append(g); };
    svg.onpointermove = e => {
      if (!hold) return;
      const q = at(e);
      if (Math.hypot(q.x - hold.from.x, q.y - hold.from.y) > 7) hold.moved = true;
      if (hold.moved) hold.g.setAttribute('transform', `translate(${Math.max(16, Math.min(W - 16, q.x))},${Math.max(34, Math.min(H - 30, q.y))})`);
    };
    svg.onpointerup = e => {
      if (!hold) return;
      const { id, moved } = hold, q = at(e); hold = null;
      if (!moved) { s.pick = s.pick === id ? null : id; return draw(); }
      const side = -(Math.max(16, Math.min(W - 16, q.x)) - v.ox) / v.u, back = (Math.max(34, Math.min(H - 30, q.y)) - v.oy) / v.u;
      const over = s.order.findIndex((o, i) => o !== id && Math.hypot(p[i].side - side, p[i].back - back) * v.u < 20), i = s.order.indexOf(id);
      if (over >= 0) { [s.order[i], s.order[over]] = [s.order[over], s.order[i]]; if (s.shape === 'custom') { const a = s.order[i], b = s.order[over], t = s.slots[a]; s.slots = { ...s.slots, [a]: s.slots[b], [b]: t }; } }
      else {
        const round = x => Math.round(x * 4) / 4;
        s.slots = Object.fromEntries(s.order.map((o, k) => [o, { back: round(p[k].back), side: round(p[k].side) }]));
        s.slots[id] = { back: round(back), side: round(side) };
        s.shape = 'custom';
      }
      draw();
    };
    svg.onpointercancel = () => { hold = null; draw(); };
  }
  draw();
}
