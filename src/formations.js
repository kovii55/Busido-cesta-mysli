// Tvary formací. Místa jsou v násobcích rozestupu vůči vedoucímu: back = za ním, side = vlevo od něj.
export const SHAPES = {
  column: { name: 'zástup', icon: '⋮', min: 2, info: 'Jeden za druhým. Projde úzkými místy.' },
  line: { name: 'řada', icon: '⋯', min: 2, info: 'Všichni vedle sebe, všichni útočí naráz.' },
  wedge: { name: 'klín', icon: '▲', min: 2, info: 'Trojúhelník, čelo udeří první.' },
  arrow: { name: 'šíp', icon: '➤', min: 5, info: 'Krátký klín a za ním zástup záloh. Prorazí střed.' },
  scales: { name: 'rybí šupiny', icon: '◭', min: 4, info: 'Plný trojúhelník. Hustý a odolný útok.' },
  crane: { name: 'jeřábí křídla', icon: '⋎', min: 4, info: 'Křídla jdou napřed a nepřítele sevřou.' },
  circle: { name: 'kruh', icon: '◯', min: 4, info: 'Obrana na všechny strany proti přepadu.' },
  block: { name: 'čtverec', icon: '▦', min: 4, info: 'Řady za sebou: vpředu štíty a kopí, vzadu střelci.' },
  double: { name: 'dvojstup', icon: '⁞⁞', min: 4, info: 'Dva zástupy vedle sebe. Rychlý přesun.' },
  custom: { name: 'vlastní', icon: '✎', min: 2, info: 'Tvar, který sis poskládal v okně formace.' },
};
// Oddílů je vždycky dost: každá formace má svůj a ostatní zůstávají volné
export const SQUADS = [...'ABCDEFGHIJKLMNOPQRSTUVWX'];
const TINTS = ['#f0d9a0', '#8fd3c4', '#f0a0b6', '#a9c4f5', '#cbe08a', '#e9b06a', '#cfa8ea'];
export const squadColor = k => TINTS[(k ?? 0) % TINTS.length];
export const shapeName = f => SHAPES[f.shape]?.name ?? f.shape;
export const leadsFirst = shape => ['wedge', 'arrow', 'scales'].includes(shape);

// pořadí míst od středu ven: 0, +1, −1, +2, −2…
const outward = k => k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) : 0;

export function slotsFor(shape, n) {
  const out = [];
  const cols = Math.ceil(Math.sqrt(n)), wings = n >= 8 ? 3 : n >= 6 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const row = Math.ceil(k / 2), hand = k % 2 ? 1 : -1;
    let p = { back: k, side: 0 };
    if (!k && shape !== 'custom') p = { back: 0, side: 0 };
    else if (shape === 'line') p = { back: 0, side: n <= 3 ? -k : outward(k) };
    else if (shape === 'wedge') p = { back: row, side: hand * row * 0.9 };
    else if (shape === 'arrow') p = k <= wings * 2 ? { back: row, side: hand * row * 0.95 } : { back: k - wings * 2, side: 0 };
    else if (shape === 'scales') { let r = 0, c = k; while (c > r) { c -= r + 1; r++; } p = { back: r * 0.9, side: r / 2 - c }; }
    else if (shape === 'crane') p = { back: -row * 0.75, side: hand * row };
    else if (shape === 'circle') { const R = Math.max(0.9, n / 6.283), a = k / n * 6.283; p = { back: R - R * Math.cos(a), side: R * Math.sin(a), face: a }; }
    else if (shape === 'block') { const r = Math.floor(k / cols); p = { back: r, side: outward(k % cols) }; }
    else if (shape === 'double') p = { back: Math.floor(k / 2), side: k % 2 ? -1 : 0 };
    out.push(p);
  }
  return out;
}

// Místa pro konkrétní pořadí; vlastní tvar je uložený podle jmen
export function layout(f, order = f.order) {
  const base = slotsFor(f.shape === 'custom' ? 'wedge' : f.shape, order.length);
  if (f.shape !== 'custom' || !f.slots) return base;
  const o = f.slots[order[0]] ?? { back: 0, side: 0 };
  return order.map((id, i) => f.slots[id] ? { back: f.slots[id].back - o.back, side: f.slots[id].side - o.side } : base[i]);
}

// Ovál kolem skupiny (vždy obsáhne všechny): střed, osy, natočení
export function oval(list, margin = 1.5) {
  if (!list.length) return null;
  const n = list.length, x = list.reduce((a, u) => a + u.x, 0) / n, z = list.reduce((a, u) => a + u.z, 0) / n;
  let xx = 0, zz = 0, xz = 0;
  for (const u of list) { xx += (u.x - x) ** 2; zz += (u.z - z) ** 2; xz += (u.x - x) * (u.z - z); }
  const turn = Math.atan2(2 * xz, xx - zz) / 2, c = Math.cos(turn), q = Math.sin(turn);
  const own = list.map(u => [(u.x - x) * c + (u.z - z) * q, (u.z - z) * c - (u.x - x) * q]);
  let a = Math.max(0.5, ...own.map(p => Math.abs(p[0]))), b = Math.max(0.5, ...own.map(p => Math.abs(p[1])));
  const k = Math.max(1, ...own.map(p => Math.hypot(p[0] / a, p[1] / b)));
  return { x, z, a: a * k + margin, b: b * k + margin, turn };
}
export const inOval = (o, p) => { const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = p.x - o.x, dz = p.z - o.z; return Math.hypot((dx * c + dz * q) / o.a, (dz * c - dx * q) / o.b) <= 1; };
