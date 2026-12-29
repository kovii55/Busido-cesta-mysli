// Vyvýšené tvrze: kamenný sokl, na který se chodí po schodech, nahoře hradba. Zbořená je nižší a má druhý výstup po suti.
// Vše je zarovnané na mřížku cest (stěny vedou středy buněk), takže průchodnost je přesná.
export const FORTS = { tower: { H: 1.7, guard: 0.45 }, broken: { H: 1.15, guard: 0.28 } }; // guard = kolik střel zdola zachytí hradba
const STEP = 3; // délka schodiště v metrech

export function placeForts({ r, size, world, features, base, trees }) {
  const forts = [], want = size === 3 ? (r() < 0.6 ? 1 : 0) : size === 5 ? (r() < 0.75 ? 1 : 0) : r() < 0.35 ? 2 : 1;
  const wet = (x, z, pad) => world.river && Math.abs(z - world.riverZ(x)) < world.river.w + pad;
  let side = r() < 0.7 ? 1 : -1, first = r() < 0.5 ? 'tower' : 'broken';
  for (let i = 0; i < 900 && forts.length < want; i++) {
    const kind = i < 600 ? first : first === 'tower' ? 'broken' : 'tower', w = size > 5 ? 5 : 4, d = 3;
    const x0 = Math.floor(-16 + r() * 28) + 0.5, zc = side > 0 ? 3 + r() * 5 : -13 + r() * 8, z0 = Math.floor(zc) - 1.5;
    const f = { kind, x0, x1: x0 + w + 1, z0, z1: z0 + d + 1, home: side, ...FORTS[kind] };
    if (f.x1 > 17.5 || f.z0 < -17.5 || f.z1 > 11.5) continue;
    const at = x0 + 1 + Math.floor(r() * (w - 1)), stairs = [{ dir: side > 0 ? 's' : 'n', a: at - 1, b: at + 2 }]; // vchod z naší (u nepřítele z jeho) strany
    if (kind === 'broken' || size > 5) stairs.push({ dir: r() < 0.5 ? 'e' : 'w', a: f.z0 + (kind === 'broken' ? 0 : 1), b: f.z0 + (kind === 'broken' ? 0 : 1) + 3, rubble: kind === 'broken' });
    f.stairs = stairs;
    const zone = [[f.x0, f.x1, f.z0, f.z1], ...stairs.map(s => stairBox(f, s, 1))];
    const hits = (x, z, pad) => zone.some(([a, b, c, e]) => Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - e)) < pad);
    // tvrz je sama krytem, takže smí nahradit nejvýš dva balvany
    const clash = features.filter(q => q.type !== 'hill' && hits(q.x, q.z, q.radius + (q.type === 'boulder' ? 0.8 : 0.5)));
    if (clash.some(q => q.type !== 'boulder') || clash.length > (i < 300 ? 1 : 2) || world.spawns.some(p => hits(p.x, p.z, 2.2)) || forts.some(o => Math.hypot((o.x0 + o.x1 - f.x0 - f.x1) / 2, (o.z0 + o.z1 - f.z0 - f.z1) / 2) < 12)) continue;
    let lo = 99, hi = -99, ok = true;
    for (const [a, b, c, e] of zone) for (let x = a; x <= b; x += 1) for (let z = c; z <= e; z += 1) { if (Math.abs(x) > 18.6 || Math.abs(z) > 18.6 || wet(x, z, 1.3)) ok = false; const y = base(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (!ok || hi - lo > 1) continue;
    f.top = hi + f.H; f.low = lo; f.x = (f.x0 + f.x1) / 2; f.z = (f.z0 + f.z1) / 2; f.walls = wallsOf(f); f.spots = spotsOf(f);
    for (const q of clash) features.splice(features.indexOf(q), 1);
    for (let k = trees.length - 1; k >= 0; k--) if (hits(trees[k].x, trees[k].z, 1.3)) trees.splice(k, 1);
    forts.push(f); side = -side; first = r() < 0.5 ? 'tower' : 'broken';
  }
  return forts;
}
// tatáž tvrz otočená o 180° (mapa očima druhého hráče)
export function turnFort(f) {
  const back = { s: 'n', n: 's', e: 'w', w: 'e' };
  const q = { ...f, x0: -f.x1, x1: -f.x0, z0: -f.z1, z1: -f.z0, x: -f.x, z: -f.z, home: -f.home, stairs: f.stairs.map(s => ({ ...s, dir: back[s.dir], a: -s.b, b: -s.a })) };
  q.walls = wallsOf(q); q.spots = spotsOf(q); return q;
}
// půdorys schodiště: [x od, x do, z od, z do]; out = o kolik dál před ním musí být volno
export function stairBox(f, s, out = 0) {
  const L = STEP + out;
  return s.dir === 's' ? [s.a, s.b, f.z1, f.z1 + L] : s.dir === 'n' ? [s.a, s.b, f.z0 - L, f.z0] : s.dir === 'e' ? [f.x1, f.x1 + L, s.a, s.b] : [f.x0 - L, f.x0, s.a, s.b];
}
function wallsOf(f) {
  const out = [], gaps = d => f.stairs.filter(s => s.dir === d).sort((p, q) => p.a - q.a);
  const run = (d, from, to, line) => { let at = from; for (const g of gaps(d)) { if (g.a > at) out.push(line(at, g.a)); at = g.b; } if (to > at) out.push(line(at, to)); };
  run('s', f.x0, f.x1, (a, b) => [a, f.z1, b, f.z1]); run('n', f.x0, f.x1, (a, b) => [a, f.z0, b, f.z0]);
  run('e', f.z0, f.z1, (a, b) => [f.x1, a, f.x1, b]); run('w', f.z0, f.z1, (a, b) => [f.x0, a, f.x0, b]);
  f.edge = out.length; // dál už jsou jen boky schodišť
  for (const s of f.stairs) { const [a, b, c, e] = stairBox(f, s); out.push(...(s.dir === 's' || s.dir === 'n' ? [[a, c, a, e], [b, c, b, e]] : [[a, c, b, c], [a, e, b, e]])); }
  return out;
}
// Místa nahoře: nejdřív u hradby směrem k druhé straně, ne ve vchodu
function spotsOf(f) {
  const out = [], front = f.home > 0 ? f.z0 : f.z1;
  for (let x = f.x0 + 1; x < f.x1; x++) for (let z = f.z0 + 1; z < f.z1; z++) out.push({ x, z });
  return out.sort((p, q) => Math.abs(p.z - front) - Math.abs(q.z - front) || Math.abs(p.x - f.x) - Math.abs(q.x - f.x));
}
const inBox = ([a, b, c, e], x, z) => x >= a && x <= b && z >= c && z <= e;
export const onTop = (f, x, z) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1;
// výška v tvrzi nebo na schodech; null = jsme mimo
export function fortHeight(forts, x, z, base) {
  for (const f of forts) {
    if (inBox([f.x0 - 0.1, f.x1 + 0.1, f.z0 - 0.1, f.z1 + 0.1], x, z)) return f.top;
    for (const s of f.stairs) if (inBox(stairBox(f, s), x, z)) {
      const k = (s.dir === 's' ? z - f.z1 : s.dir === 'n' ? f.z0 - z : s.dir === 'e' ? x - f.x1 : f.x0 - x) / STEP;
      return f.top + (base(x, z) - f.top) * k;
    }
  }
  return null;
}
export function nearWall(forts, x, z, pad) {
  for (const f of forts) {
    if (x < f.x0 - 4 || x > f.x1 + 4 || z < f.z0 - 4 || z > f.z1 + 4) continue;
    for (const [ax, az, bx, bz] of f.walls) if (Math.hypot(Math.max(Math.min(ax, bx) - x, 0, x - Math.max(ax, bx)), Math.max(Math.min(az, bz) - z, 0, z - Math.max(az, bz))) < pad + 0.08) return true;
  }
  return false;
}
