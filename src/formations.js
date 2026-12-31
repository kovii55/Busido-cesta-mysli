// Tvary formací. Místa jsou v násobcích rozestupu vůči vedoucímu: back = za ním, side = vlevo od něj.
export const SHAPES = {
  column: { name: 'zástup', icon: '⋮', info: 'Jeden za druhým. Projde úzkými místy.' },
  line: { name: 'řada', icon: '⋯', info: 'Všichni vedle sebe, vedoucí uprostřed. Široké čelo.' },
  wedge: { name: 'klín', icon: '▲', info: 'Trojúhelník, čelo udeří první.' },
  arrow: { name: 'šíp', icon: '➤', info: 'Krátký klín a za ním zástup záloh. Prorazí střed.' },
  scales: { name: 'rybí šupiny', icon: '◭', info: 'Plný trojúhelník. Hustý a odolný útok.' },
  crane: { name: 'jeřábí křídla', icon: '⋎', info: 'Křídla jdou napřed a nepřítele sevřou.' },
  circle: { name: 'kruh', icon: '◯', info: 'Obrana na všechny strany proti přepadu.' },
  block: { name: 'čtverec', icon: '▦', info: 'Řady za sebou: vpředu štíty a kopí, vzadu střelci.' },
  double: { name: 'dvojstup', icon: '⁞⁞', info: 'Dva zástupy vedle sebe. Rychlý přesun.' },
  custom: { name: 'vlastní', icon: '✎', info: 'Tvar, který sis poskládal v okně formace.' },
};
// Oddílů je vždycky dost: každá formace má svůj a ostatní zůstávají volné
export const SQUADS = [...'ABCDEFGHIJKLMNOPQRSTUVWX'];
const TINTS = ['#f0d9a0', '#8fd3c4', '#f0a0b6', '#a9c4f5', '#cbe08a', '#e9b06a', '#cfa8ea'];
export const squadColor = k => TINTS[(k ?? 0) % TINTS.length];
export const shapeName = f => SHAPES[f.shape]?.name ?? f.shape;

// pořadí míst od středu ven: 0, +1, −1, +2, −2…
const outward = k => k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) : 0;

export function slotsFor(shape, n) {
  const out = [];
  const cols = Math.ceil(Math.sqrt(n)), wings = n >= 8 ? 3 : n >= 6 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const row = Math.ceil(k / 2), hand = k % 2 ? 1 : -1;
    let p = { back: k, side: 0 };
    if (!k && shape !== 'custom') p = { back: 0, side: 0 };
    else if (shape === 'line') p = { back: 0, side: outward(k) };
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

// Kolik míst má celý tvar, když v něm stojí n lidí. Míň lidí obsadí přední místa a zbytek zůstane volný.
export function fullSize(shape, n) {
  const odd = k => k + (k + 1) % 2;
  if (shape === 'column') return Math.max(4, n);
  if (['line', 'wedge', 'crane'].includes(shape)) return odd(Math.max(5, n));
  if (shape === 'scales') return n <= 6 ? 6 : Math.max(10, n);
  if (shape === 'block') { const k = Math.max(4, n), cols = Math.ceil(Math.sqrt(k)); return cols * Math.ceil(k / cols); }
  if (shape === 'double') { const k = Math.max(6, n); return k + k % 2; }
  if (shape === 'arrow') return Math.max(5, n);
  if (shape === 'circle') return n < 4 ? 6 : n;
  return n;
}
// Všechna místa tvaru v pořadí, v jakém se obsazují (kruh v malé sestavě odpředu do stran)
export function places(shape, cap, n = cap) {
  const all = slotsFor(shape, cap);
  if (shape === 'crane' && n > 1) { const k = Math.min(n, cap), t = k % 2 ? k - 2 : k - 1; [all[0], all[t]] = [all[t], all[0]]; } // první v pořadí stojí v čele křídla, ne vzadu ve středu
  return shape === 'circle' && n < 4 ? all.map((_, k) => all[(outward(k) + cap) % cap]) : all;
}

// Místa pro konkrétní pořadí vůči vedoucímu. f.slots = kdo si v okně formace vybral jiné místo:
// { jméno: { slot } } volné místo tvaru, { jméno: { back, side } } vlastní místo, $ = { shape, cap, few } původní tvar
export function layout(f, order = f.order) {
  const at = paper(f, order);
  return at.map(p => ({ back: p.back - at[0].back, side: p.side - at[0].side, ...(p.face !== undefined && f.shape !== 'custom' ? { face: p.face } : {}) }));
}
// Totéž, ale jak je to nakreslené v okně formace (bez posunu k vedoucímu)
export function paper(f, order = f.order) {
  const n = order.length, own = f.slots, m = own?.$, shape = m?.shape ?? (f.shape === 'custom' ? 'wedge' : f.shape);
  if (!own) return places(shape, fullSize(shape, n), n).slice(0, n);
  const cap = Math.max(m?.cap ?? 0, m ? n : fullSize(shape, n)), base = places(shape, cap, m?.few ? 3 : cap), taken = new Set(order.map(id => own[id]?.slot).filter(k => k !== undefined));
  let next = 0;
  return order.map(id => {
    const p = own[id];
    if (p && p.slot === undefined) return p;
    let k = p?.slot;
    if (k === undefined) { while (taken.has(next)) next++; taken.add(k = next); }
    return base[k] ?? { back: k, side: 0 };
  });
}
// Kdo je „v čele“ podle okna formace: 1. nejblíž přednímu okraji, 2. nejvíc ve středu zleva doprava, 3. jsou-li mezi nimi střelci i někdo nablízko,
// střelci vypadnou, a ze zbylých rozhodne náhoda. f.head = koho hráč do čela určil sám (platí mezi těmi, kdo stojí stejně vepředu). among = z koho se vybírá.
export function foremost(f, among, rnd = Math.random, shooter = () => false) {
  const all = [...new Set([...f.order, ...Object.keys(f.slots ?? {}).filter(id => id !== '$')])], at = paper(f, all), sides = at.map(p => p.side), mid = (Math.min(...sides) + Math.max(...sides)) / 2, pos = id => at[all.indexOf(id)];
  const best = (list, v) => { const m = Math.min(...list.map(v)); return list.filter(id => v(id) < m + 0.05); };
  let l = best(best(among, id => pos(id).back), id => Math.abs(pos(id).side - mid));
  if (l.includes(f.head)) return f.head;
  const near = l.filter(id => !shooter(id)); if (near.length) l = near;
  return l[Math.floor(rnd() * l.length)];
}
// Nová nebo upravená formace: vede ji ten, kdo je podle okna „v čele“. Místa ani čísla se tím nemění. Náhoda je pro stejnou sestavu vždy stejná, ať okno i bitva ukazují téhož.
export function crown(f, shooter, seed = 0) {
  if (!f?.order || f.order.length < 2 || f.chief) return f; // kdo zrovna zastupuje čelo, ten vede dál
  const ranks = numbers(f); let h = 7 + seed; for (const c of ranks.join() + f.shape) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const lead = foremost(f, f.order, () => (h % 97) / 97, shooter); if (lead === f.order[0]) return f;
  return { ...f, slots: freeze(f), rank: ranks, order: [lead, ...ranks.filter(id => id !== lead)] };
}

// Každý si zapamatuje své místo: když někdo padne, tvar se nemění, jen v něm zůstane mezera
export function freeze(f) {
  const own = f.slots, shape = own?.$?.shape ?? (f.shape === 'custom' ? 'wedge' : f.shape), n = f.order.length;
  const out = { ...own, $: own?.$ ?? { shape, cap: fullSize(shape, n), few: !own && n < 4 } }, taken = new Set(f.order.map(id => own?.[id]?.slot).filter(k => k !== undefined));
  let next = 0;
  for (const id of f.order) if (!out[id]) { while (taken.has(next)) next++; taken.add(next); out[id] = { slot: next }; }
  return out;
}

// Čísla členů: pořadí, které určil hráč. Kdo zrovna vede, na nich nic nemění; kdo odejde natrvalo nebo padne, po tom se ostatní posunou.
export const numbers = f => { const r = (f.rank ?? []).filter(id => f.order.includes(id)); return [...r, ...f.order.filter(id => !r.includes(id))]; };
// Formace bez těch, kdo z ní odešli natrvalo: nikdo další se nehne, jen se přečísluje. Odešlo-li čelo, vede ten, kdo je teď nejvíc vpředu.
export function without(f, gone, rnd, shooter) {
  const left = f.order.filter(id => !gone.includes(id)); if (left.length < 2) return null; if (left.length === f.order.length) return f;
  const slots = freeze(f), here = left.filter(id => id !== f.chief), lead = left.includes(f.order[0]) ? f.order[0] : foremost({ ...f, slots }, here.length ? here : left, rnd, shooter);
  return { ...f, slots, order: [lead, ...left.filter(id => id !== lead)], rank: numbers(f).filter(id => left.includes(id)), chief: left.includes(f.chief) ? f.chief : undefined };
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
