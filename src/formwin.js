// Okno formace: pohled shora na jeden oddíl, tažením se mění místa, ťuknutím se vybírá bojovník.
import { SHAPES, places, fullSize, numbers } from './formations.js';
import { NAMES, COLORS } from './plan.js';
import { WEAPONS } from './sim.js';
import { selFormation, makeFormation, headOf } from './planner.js';

const FRONT = ['tate', 'kanabo', 'odaci', 'katana', 'jari', 'naginata', 'nagae', 'wakizasi', 'kusarigama', 'suriken', 'jumi', 'teppo'];

const LONG = { jari: 1.7, nagae: 2.5, naginata: 1.4, katana: 0.85, wakizasi: 0.5, odaci: 1.35, kanabo: 0.95, kusarigama: 0.55, teppo: 0.95 };
const D = 180 / Math.PI;
const toLine = (o, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(o.x - a.x - dx * t, o.y - a.y - dy * t); };
let pen; // šířka textu změřená skutečným písmem
const nameWidth = t => { try { pen ??= document.createElement('canvas').getContext('2d'); pen.font = `bold 11px ${getComputedStyle(document.body).fontFamily}`; return pen.measureText(t).width; } catch { return t.length * 6.6; } };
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
  const s = { order: whole ? numbers(f) : [...mates], spacing: f?.spacing ?? 1.7, pick: null, free: null, head: whole ? f.head : undefined };
  // s.at[i] = kde stojí i-tý v pořadí: { slot } místo tvaru, { back, side } vlastní místo
  const shape = (k, slots) => {
    s.base = k; s.few = slots ? !!slots.$.few : s.order.length < 4; s.cap = slots?.$.cap ?? fullSize(k, s.order.length);
    s.slots = places(k, s.cap, s.few ? 3 : s.cap); s.free = null;
    s.at = s.order.map((id, i) => slots?.[id] ? { ...slots[id] } : { slot: i });
  };
  const known = whole && f.slots?.$ && f.order.every(id => f.slots[id]) ? f.slots : null;
  shape(known ? known.$.shape : f && f.shape !== 'custom' ? f.shape : 'wedge', known);
  const custom = () => s.at.some(p => p.slot === undefined), kind = () => custom() ? 'custom' : s.base;
  const frees = () => s.slots.map((_, k) => k).filter(k => !s.at.some(p => p.slot === k));
  // Tahle sestava jako formace; headOf z ní určí, kdo je v čele
  const made = () => ({ shape: kind(), order: [...s.order], head: s.head, spacing: +s.spacing.toFixed(1), slots: s.at.some((p, i) => p.slot !== i) ? { ...Object.fromEntries(s.order.map((id, i) => [id, { ...s.at[i] }])), $: { shape: s.base, cap: s.cap, few: s.few } } : undefined });
  const front = () => headOf(sim, made()).order[0];
  const W = 320, H = 330;
  const metres = q => ({ ...q, x: -q.side * s.spacing, y: q.back * s.spacing });
  const spots = () => s.at.map(p => metres(p.slot === undefined ? p : s.slots[p.slot])); // v metrech
  let v;
  const view = (p, k = 1) => { // celá formace i s těly se vejde do okna, předek je nahoře; k < 1 = zmenšit, ať zbude místo na názvy
    const xs = p.map(q => q.x), ys = p.map(q => q.y), x0 = Math.min(...xs) - 0.9, x1 = Math.max(...xs) + 0.9, y0 = Math.min(...ys) - 1.5, y1 = Math.max(...ys) + 1;
    const u = Math.min(44, (W - 12) / (x1 - x0), (H - 40) / (y1 - y0)) * k;
    return { u, ox: W / 2 - (x0 + x1) / 2 * u, oy: 20 + (H - 34) / 2 - (y0 + y1) / 2 * u };
  };
  const arm = id => WEAPONS[sim.byId[id].weapon].name;
  function labels(p, holes) { // název zbraně ke každému: co nejblíž, nikdy přes jiný název, postavu ani přes okraj
    for (const clear of [true, false]) for (const k of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) { // nejdřív tak, aby názvy nezakryly ani volná kolečka
      v = view([...p, ...holes], k);
      const gone = holes.map(q => ({ x: v.ox + q.x * v.u, y: v.oy + q.y * v.u })), hole = Math.max(7, v.u * 0.42);
      const at = p.map(q => ({ x: v.ox + q.x * v.u, y: v.oy + q.y * v.u })), R = Math.max(9, v.u * 0.5), taken = [], out = [];
      const order = at.map((_, i) => i).sort((i, j) => Math.abs(at[j].x - W / 2) - Math.abs(at[i].x - W / 2)); // krajní mají míň možností
      for (const i of order) {
        const w = nameWidth(arm(s.order[i])) / 2 + 2, h = 7; let best = null;
        for (let g = 0; g <= 120 && !best; g += 6) for (let a = 0; a < 16; a++) {
          const t = Math.PI / 2 + (a % 2 ? -1 : 1) * Math.ceil(a / 2) * Math.PI / 8, cx = at[i].x + Math.cos(t) * (R + w + g), cy = at[i].y + Math.sin(t) * (R + h + 1 + g); // od místa za zády nahoru
          const x = Math.abs(Math.cos(t)) < 0.01 ? at[i].x : cx, y = cy;
          if (x - w < 2 || x + w > W - 2 || y - h < 18 || y + h > H - 20) continue;
          if (at.some(o => Math.abs(o.x - x) < w + R * 0.8 && Math.abs(o.y - y) < h + R * 0.75)) continue;
          if (clear && gone.some(o => Math.abs(o.x - x) < w + hole * 0.8 && Math.abs(o.y - y) < h + hole * 0.7)) continue;
          if (taken.some(o => Math.abs(o.x - x) < o.w + w && Math.abs(o.y - y) < o.h + h)) continue;
          const spear = at.reduce((n, o, j) => { const l = ((LONG[sim.byId[s.order[j]].weapon] ?? 0) + 0.3) * v.u, sx = o.x + 0.36 * v.u; return n + (Math.abs(sx - x) < w && y + h > o.y - l && y - h < o.y ? 1 : 0); }, 0); // přes kopí jen v nouzi
          const line = at.reduce((n, o, j) => n + (j !== i && g > 6 && toLine(o, at[i], { x, y }) < R ? 1 : 0), 0);
          const cost = Math.hypot(x - at[i].x, y - at[i].y) + spear * 14 + line * 18;
          if (!best || cost < best.cost) best = { x, y, w, h, cost };
        }
        if (!best) break;
        taken.push(best); out[i] = { dx: best.x - at[i].x, dy: best.y - at[i].y, w: best.w, far: Math.hypot(Math.max(0, Math.abs(best.x - at[i].x) - best.w), best.y - at[i].y) > R + 13 };
      }
      if (taken.length === p.length) return out;
    }
    return p.map(() => ({ dx: 0, dy: 0, w: 0, far: false }));
  }
  function picture() {
    const p = spots(), empty = frees(), L = labels(p, empty.map(k => metres(s.slots[k])));
    const lead = front(); let near = null;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const g = Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y); if (!near || g < near.g) near = { g, a: p[i], b: p[j] }; }
    const X = q => v.ox + q.x * v.u, Y = q => v.oy + q.y * v.u;
    body.querySelector('#fw').innerHTML = `<text x="${W / 2}" y="13" text-anchor="middle" class="ft">▲ směr k nepříteli</text>
      ${near ? `<line x1="${X(near.a)}" y1="${Y(near.a)}" x2="${X(near.b)}" y2="${Y(near.b)}" class="gapl"/>` : ''}
      ${empty.map(k => { const q = metres(s.slots[k]); return `<g data-free="${k}" transform="translate(${X(q)},${Y(q)})"><circle r="${Math.max(13, v.u * 0.5)}" fill="transparent"/><circle r="${Math.max(7, v.u * 0.42)}" class="free${s.free === k ? ' pick' : ''}"/></g>`; }).join('')}
      ${p.map((q, i) => { const id = s.order[i], l = L[i], turn = q.face === undefined || q.face === null || custom() ? 0 : -q.face * D; return `<g data-f="${id}" transform="translate(${X(q)},${Y(q)})">${l.far ? `<line x1="0" y1="0" x2="${l.dx + (l.dx > l.w ? -l.w : l.dx < -l.w ? l.w : -l.dx)}" y2="${l.dy}" class="tie"/>` : ''}<circle r="${Math.max(15, v.u * 0.55)}" fill="transparent" class="hit${s.pick === id ? ' pick' : ''}"/>${id === lead ? `<circle r="${Math.max(12, v.u * 0.62)}" class="head"/>` : ''}<g transform="rotate(${turn}) scale(${v.u})">${bodyTop(id, sim.byId[id].weapon)}</g>${v.u < 25 ? `<circle r="7.5" fill="${COLORS[id]}" stroke="#1c130d"/>` : ''}<text y="${v.u < 25 ? 3 : 4}" text-anchor="middle" class="fl"${v.u < 25 ? ' style="font-size:9px"' : ''}>${NAMES[id][0]}${i + 1}</text><text x="${l.dx}" y="${l.dy + 4}" text-anchor="middle" class="fw-arm">${arm(id)}</text></g>`; }).join('')}
      <path d="M12 ${H - 12}h${v.u}M12 ${H - 16}v8M${12 + v.u} ${H - 16}v8" class="gapl solid"/><text x="${18 + v.u}" y="${H - 8}" class="ft">1 m</text>
      ${near ? `<text x="${W - 8}" y="${H - 8}" text-anchor="end" class="ft">nejblíž k sobě ${near.g.toFixed(1).replace('.', ',')} m</text>` : ''}`;
    return p;
  }
  function draw() {
    body.innerHTML = `<svg id="fw" viewBox="0 0 ${W} ${H}"></svg>
      <p class="small hint">${s.pick ? `${NAMES[s.pick]} – ${WEAPONS[sim.byId[s.pick].weapon].name}, ${s.order.indexOf(s.pick) + 1}. v pořadí` : s.free !== null ? 'Teď klikni na bojovníka, který má jít na označené volné místo.' : `Táhni na jiného = vymění si místa, vedle = vlastní místo.${frees().length ? ' Volné kolečko: klikni na něj, pak na bojovníka.' : ''}`}</p>
      <p class="small">Zlatý kroužek je ten v čele: <b>${NAMES[front()]}</b></p>
      ${s.pick ? '<div class="chips"><button data-do="lead">⤒ Do čela</button></div>' : ''}
      <div class="chips shapes">${Object.entries(SHAPES).filter(([k]) => k !== 'custom' || custom()).map(([k, q]) => `<button data-shape="${k}" class="${kind() === k ? 'on' : ''}">${q.icon} ${q.name}</button>`).join('')}</div>
      <p class="small">${SHAPES[kind()].info}</p>
      <label>Rozestupy <b id="gapv">${s.spacing.toFixed(1)} m</b><input id="gap" type="range" min="0.7" max="4" step="0.1" value="${s.spacing}"></label>
      <div class="chips"><button data-do="sort">Seřadit podle zbraní</button></div>
      <button class="seal" data-do="ok">Použít formaci</button>`;
    picture();
    body.querySelectorAll('[data-shape]').forEach(b => b.onclick = () => { if (b.dataset.shape !== 'custom') shape(b.dataset.shape); draw(); });
    body.querySelector('#gap').oninput = e => { s.spacing = +e.target.value; body.querySelector('#gapv').textContent = s.spacing.toFixed(1) + ' m'; picture(); };
    body.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
      const a = b.dataset.do;
      if (a === 'lead') { const i = s.order.indexOf(s.pick), j = s.order.indexOf(front()); s.head = s.pick; if (front() !== s.pick) [s.order[i], s.order[j]] = [s.order[j], s.order[i]]; } // vymění si místo s tím, kdo je v čele; stojí-li stejně vepředu, zůstane
      if (a === 'sort') { const w = id => FRONT.indexOf(sim.byId[id].weapon); const l = [...s.order].sort((x, y) => w(x) - w(y)); if (custom()) shape(s.base); s.head = undefined;
        const at = s.at.map((p, i) => [i, s.slots[p.slot]]).sort((x, y) => x[1].back - y[1].back || x[0] - y[0]); at.forEach(([i], k) => { s.order[i] = l[k]; }); } // na přední místa patří štíty a silné zbraně, dozadu střelci
      if (a !== 'ok') return draw();
      const later = makeFormation(sim, d, made());
      d.sel = [...s.order]; d.used = false;
      d.msg = `Formace ${SHAPES[kind()].name} (${s.order.length})${later ? ' vznikne, až dodělají, co mají teď' : ''}. Teď ťukni, kam má jít.`; if (later?.note) d.msg += ` ${later.note}`;
      done();
    });
    drag();
  }
  function drag() {
    const svg = body.querySelector('#fw'), X = x => Math.max(14, Math.min(W - 14, x)), Y = y => Math.max(28, Math.min(H - 26, y));
    const at = e => { const r = svg.getBoundingClientRect(), k = Math.max(W / r.width, H / r.height); return { x: (e.clientX - r.left - r.width / 2) * k + W / 2, y: (e.clientY - r.top - r.height / 2) * k + H / 2 }; };
    let hold = null;
    const settle = (i, k) => { s.at[i] = { slot: k }; s.pick = s.free = null; draw(); };
    svg.onclick = e => { // volné místo: kolečko a pak bojovník (nebo naopak)
      const h = e.target.closest('[data-free]'); if (!h) return;
      const k = +h.dataset.free;
      if (s.pick) return settle(s.order.indexOf(s.pick), k);
      s.free = s.free === k ? null : k; draw();
    };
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
      if (!moved) { if (s.free !== null) return settle(s.order.indexOf(id), s.free); s.pick = s.pick === id ? null : id; return draw(); }
      const mx = (X(q.x) - v.ox) / v.u, my = (Y(q.y) - v.oy) / v.u, i = s.order.indexOf(id);
      const over = s.order.findIndex((o, k) => o !== id && Math.hypot(p[k].x - mx, p[k].y - my) * v.u < 17);
      s.free = null;
      if (over >= 0) [s.order[i], s.order[over]] = [s.order[over], s.order[i]]; // vymění si místa
      else { const fine = x => Math.round(x * 100) / 100; s.at[i] = { back: fine(my / s.spacing), side: fine(-mx / s.spacing) }; } // vlastní místo, na volné místo tvaru se nikdy nepřichytí
      draw();
    };
    svg.onpointercancel = () => { hold = null; draw(); };
  }
  draw();
}
