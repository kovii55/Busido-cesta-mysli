// Okno formace: pohled shora na jeden oddíl, tažením se mění místa, ťuknutím se vybírá bojovník.
import { SHAPES, layout } from './formations.js';
import { NAMES, COLORS } from './plan.js';
import { WEAPONS } from './sim.js';
import { selFormation, setFormation, snap } from './planner.js';

const FRONT = ['tate', 'kanabo', 'odaci', 'katana', 'kusarigama', 'jari', 'naginata', 'nagae', 'wakizasi', 'suriken', 'jumi', 'teppo'];

const LONG = { jari: 1.7, nagae: 2.5, naginata: 1.4, katana: 0.85, wakizasi: 0.5, odaci: 1.35, kanabo: 0.95, kusarigama: 0.55, teppo: 0.95 };
const D = 180 / Math.PI;
// Postava shora ve skutečné velikosti (metry), předkem nahoru
function bodyTop(id, weapon) {
  const c = COLORS[id], len = LONG[weapon];
  const arms = weapon === 'tate' ? '<rect x="-.48" y="-.55" width=".96" height=".12" rx=".03" fill="#6b4a2c" stroke="#1c130d" stroke-width=".03"/>'
    : weapon === 'jumi' ? '<path d="M-.75-.35Q0-.95.75-.35" fill="none" stroke="#3b2618" stroke-width=".07"/><path d="M-.75-.35L.75-.35" stroke="#cfd3d6" stroke-width=".02"/>'
    : weapon === 'suriken' ? '<circle cx=".36" cy="-.42" r=".1" fill="#cfd3d6" stroke="#1c130d" stroke-width=".03"/>'
    : `<path d="M.36-.1V${-0.3 - len}" stroke="${['jari', 'nagae', 'naginata', 'teppo'].includes(weapon) ? '#8a5f3c' : '#cfd3d6'}" stroke-width=".07"/><path d="M.36${-0.1 - len}V${-0.3 - len}" stroke="#e8ecef" stroke-width=".09"/>`;
  return `${arms}<ellipse cx="-.38" cy="-.16" rx=".09" ry=".22" fill="#7d2429"/><ellipse cx=".38" cy="-.16" rx=".09" ry=".22" fill="#7d2429"/><rect x="-.5" y="-.17" width="1" height=".34" rx=".15" fill="#7d2429" stroke="#1c130d" stroke-width=".03"/><circle r=".3" fill="${c}" stroke="#1c130d" stroke-width=".04"/>`;
}

// V okně jsou vždy jen právě označení bojovníci
export function openFormation(sim, d, body, done) {
  const mates = d.sel.filter(id => sim.byId[id].hp > 0), f = selFormation(sim, d), whole = !!f && mates.length === f.order.length && mates.every(id => f.order.includes(id));
  const s = { shape: f?.shape ?? 'wedge', order: whole ? [...f.order] : [...mates], spacing: f?.spacing ?? 1.7, slots: whole ? f.slots : undefined, pick: null };
  if (s.shape === 'custom' && !s.slots) s.shape = 'wedge';
  const W = 320, H = 300;
  const spots = () => layout(s).map(q => ({ ...q, x: -q.side * s.spacing, y: q.back * s.spacing })); // v metrech
  let v;
  const view = p => { // celá formace i s těly se vejde do okna, předek je nahoře
    const xs = p.map(q => q.x), ys = p.map(q => q.y), x0 = Math.min(...xs) - 0.9, x1 = Math.max(...xs) + 0.9, y0 = Math.min(...ys) - 1.5, y1 = Math.max(...ys) + 1;
    const u = Math.min(44, (W - 12) / (x1 - x0), (H - 40) / (y1 - y0));
    return { u, ox: W / 2 - (x0 + x1) / 2 * u, oy: 20 + (H - 34) / 2 - (y0 + y1) / 2 * u };
  };
  function picture() {
    const p = spots(); v = view(p);
    let near = null;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const g = Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y); if (!near || g < near.g) near = { g, a: p[i], b: p[j] }; }
    const X = q => v.ox + q.x * v.u, Y = q => v.oy + q.y * v.u;
    body.querySelector('#fw').innerHTML = `<text x="${W / 2}" y="13" text-anchor="middle" class="ft">▲ směr k nepříteli</text>
      ${near ? `<line x1="${X(near.a)}" y1="${Y(near.a)}" x2="${X(near.b)}" y2="${Y(near.b)}" class="gapl"/>` : ''}
      ${p.map((q, i) => { const id = s.order[i], turn = q.face === undefined || q.face === null ? 0 : -q.face * D; return `<g data-f="${id}" transform="translate(${X(q)},${Y(q)})"><circle r="${Math.max(15, v.u * 0.55)}" fill="transparent" class="hit${s.pick === id ? ' pick' : ''}"/><g transform="rotate(${turn}) scale(${v.u})">${bodyTop(id, sim.byId[id].weapon)}</g><text y="4" text-anchor="middle" class="fl">${NAMES[id][0]}${i + 1}</text></g>`; }).join('')}
      <path d="M12 ${H - 12}h${v.u}M12 ${H - 16}v8M${12 + v.u} ${H - 16}v8" class="gapl solid"/><text x="${18 + v.u}" y="${H - 8}" class="ft">1 m</text>
      ${near ? `<text x="${W - 8}" y="${H - 8}" text-anchor="end" class="ft">nejblíž k sobě ${near.g.toFixed(1).replace('.', ',')} m</text>` : ''}`;
    return p;
  }
  function draw() {
    if (s.shape !== 'custom' && SHAPES[s.shape].min > s.order.length) s.shape = s.order.length > 2 ? 'wedge' : 'column';
    body.innerHTML = `<svg id="fw" viewBox="0 0 ${W} ${H}"></svg>
      <p class="small hint">${s.pick ? `${NAMES[s.pick]} – ${WEAPONS[sim.byId[s.pick].weapon].name}, ${s.order.indexOf(s.pick) + 1}. v pořadí` : 'Táhni bojovníka na jiného = vymění si místa. Táhni ho vedle = vlastní tvar.'}</p>
      ${s.pick ? '<div class="chips"><button data-do="lead">⤒ Do čela</button></div>' : ''}
      <div class="chips shapes">${Object.entries(SHAPES).filter(([k, q]) => k !== 'custom' ? q.min <= s.order.length : s.shape === 'custom').map(([k, q]) => `<button data-shape="${k}" class="${s.shape === k ? 'on' : ''}">${q.icon} ${q.name}</button>`).join('')}</div>
      <p class="small">${SHAPES[s.shape].info}</p>
      <label>Rozestupy <b id="gapv">${s.spacing.toFixed(1)} m</b><input id="gap" type="range" min="0.7" max="4" step="0.1" value="${s.spacing}"></label>
      <div class="chips"><button data-do="sort">Seřadit podle zbraní</button></div>
      <button class="seal" data-do="ok">Použít formaci</button>`;
    picture();
    body.querySelectorAll('[data-shape]').forEach(b => b.onclick = () => { s.shape = b.dataset.shape; draw(); });
    body.querySelector('#gap').oninput = e => { s.spacing = +e.target.value; body.querySelector('#gapv').textContent = s.spacing.toFixed(1) + ' m'; picture(); };
    body.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
      const a = b.dataset.do;
      if (a === 'lead') s.order = [s.pick, ...s.order.filter(id => id !== s.pick)];
      if (a === 'sort') { const w = id => FRONT.indexOf(sim.byId[id].weapon); s.order.sort((x, y) => w(x) - w(y)); if (s.shape === 'custom') s.shape = 'wedge'; }
      if (a !== 'ok') return draw();
      snap(d);
      const later = setFormation(sim, d, { shape: s.shape, order: [...s.order], spacing: +s.spacing.toFixed(1), slots: s.shape === 'custom' ? s.slots : undefined });
      d.sel = [...s.order]; d.used = false;
      d.msg = `Formace ${SHAPES[s.shape].name} (${s.order.length})${later ? ' vznikne, až dodělají, co mají teď' : ''}. Teď ťukni, kam má jít.`;
      done();
    });
    drag();
  }
  function drag() {
    const svg = body.querySelector('#fw'), X = x => Math.max(14, Math.min(W - 14, x)), Y = y => Math.max(28, Math.min(H - 26, y));
    const at = e => { const r = svg.getBoundingClientRect(), k = Math.max(W / r.width, H / r.height); return { x: (e.clientX - r.left - r.width / 2) * k + W / 2, y: (e.clientY - r.top - r.height / 2) * k + H / 2 }; };
    let hold = null;
    svg.onpointerdown = e => { const g = e.target.closest('[data-f]'); if (!g) return; svg.setPointerCapture(e.pointerId); hold = { g, id: g.dataset.f, from: at(e), moved: false }; svg.append(g); };
    svg.onpointermove = e => {
      if (!hold) return;
      const q = at(e);
      if (Math.hypot(q.x - hold.from.x, q.y - hold.from.y) > 7) hold.moved = true;
      if (hold.moved) hold.g.setAttribute('transform', `translate(${X(q.x)},${Y(q.y)})`);
    };
    svg.onpointerup = e => {
      if (!hold) return;
      const { id, moved } = hold, q = at(e), p = spots(); hold = null;
      if (!moved) { s.pick = s.pick === id ? null : id; return draw(); }
      const mx = (X(q.x) - v.ox) / v.u, my = (Y(q.y) - v.oy) / v.u, i = s.order.indexOf(id);
      const over = s.order.findIndex((o, k) => o !== id && Math.hypot(p[k].x - mx, p[k].y - my) * v.u < 17);
      if (over >= 0) { [s.order[i], s.order[over]] = [s.order[over], s.order[i]]; if (s.shape === 'custom') { const a = s.order[i], b = s.order[over], t = s.slots[a]; s.slots = { ...s.slots, [a]: s.slots[b], [b]: t }; } }
      else {
        const round = x => Math.round(x * 4) / 4;
        s.slots = Object.fromEntries(s.order.map((o, k) => [o, { back: round(p[k].back), side: round(p[k].side) }]));
        s.slots[id] = { back: round(my / s.spacing), side: round(-mx / s.spacing) };
        s.shape = 'custom';
      }
      draw();
    };
    svg.onpointercancel = () => { hold = null; draw(); };
  }
  draw();
}
