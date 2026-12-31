// NavGrid 40x40 – jediný zdroj pravdy o průchodnosti. A* + vyhlazení cesty.
import { N, HALF, CELL, isSolid, RAIL_HALF } from './terrain.js';

export const FREE = 0, WATER = 1, CROSS = 2, BLOCK = 3, BUSH = 4;
const idx = (i, j) => j * N + i;
export const toCell = v => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
export const toWorld = i => i * CELL - HALF + CELL / 2;

export function makeGrid(world) {
  const g = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = toWorld(i), z = toWorld(j);
    let s = FREE;
    if (world.river && Math.abs(z - world.riverZ(x)) < world.river.w) s = CROSS;
    if (world.features.some(f => f.type === 'bush' && Math.hypot(f.x - x, f.z - z) < f.radius)) s = BUSH;
    if (isSolid(world, x, z, 0.33)) s = BLOCK;
    // tenké zábradlí nesmí „propadnout“ mezi středy buněk
    if (world.crossings.some(c => c.type === 'bridge' && Math.abs(Math.abs(x - c.x) - c.half) <= 0.5 && Math.abs(z - world.riverZ(c.x)) < RAIL_HALF)) s = BLOCK;
    g[idx(i, j)] = s;
  }
  g.world = world;
  return g;
}

export function walkable(g, x, z) {
  return Math.abs(x) < HALF && Math.abs(z) < HALF && !isSolid(g.world, x, z);
}

// Souvislé plochy, po kterých se dá chodit
function areas(g) {
  const out = [], seen = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) {
    if (seen[c] || g[c] === BLOCK) continue;
    const list = [c]; seen[c] = 1;
    for (let k = 0; k < list.length; k++) { const i = list[k] % N, j = (list[k] / N) | 0; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a >= 0 && b >= 0 && a < N && b < N && !seen[idx(a, b)] && g[idx(a, b)] !== BLOCK) { seen[idx(a, b)] = 1; list.push(idx(a, b)); } }
    out.push(list);
  }
  return out;
}
// Volná krajina: všechno kromě malých uzavřených koutů. Kdo je v takovém koutě, je uvězněný. (Velkých ploch může být víc, třeba oba břehy řeky.)
export function openGround(g) { return g.open ??= (l => new Set(l.filter((a, i) => a.length >= 120 || l.every(b => b.length <= a.length)).flat()))(areas(g)); }
// Dá se dojít z místa a na místo b?
export function connected(world, a, b) {
  const g = makeGrid(world), l = areas(g), near = p => { let best = null, bd = 1e9; l.forEach((q, k) => { if (q.length > 40) for (const c of q) { const d = Math.hypot(toWorld(c % N) - p.x, toWorld((c / N) | 0) - p.z); if (d < bd) { bd = d; best = k; } } }); return best; };
  return near(a) === near(b);
}
export const trapped = (g, p) => !walkable(g, p.x, p.z) || (() => { // ani jedna sousední buňka hlavní plochy, na kterou by se dalo vykročit
  const i = toCell(p.x), j = toCell(p.z), open = openGround(g);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (a >= 0 && b >= 0 && a < N && b < N && open.has(idx(a, b)) && clearStep(g, p, { x: toWorld(a), z: toWorld(b) })) return false;
  return true;
})();
// Nejbližší místo hlavní plochy, kde nikdo nestojí
export function wayOut(g, p, taken = [], min = 0) {
  let best = null, bd = Infinity;
  for (const c of openGround(g)) { const q = { x: toWorld(c % N), z: toWorld((c / N) | 0) }, d = Math.hypot(q.x - p.x, q.z - p.z); if (d >= min && d < bd && walkable(g, q.x, q.z) && taken.every(o => Math.hypot(o.x - q.x, o.z - q.z) > 0.9)) { best = q; bd = d; } }
  return best;
}

export function nearestFree(g, x, z) {
  x = Math.max(-HALF + 0.6, Math.min(HALF - 0.6, x));
  z = Math.max(-HALF + 0.6, Math.min(HALF - 0.6, z));
  if (walkable(g, x, z)) return { x, z };
  for (let r = 0.5; r < 12; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) {
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (walkable(g, px, pz)) return { x: px, z: pz };
  }
  return { x, z };
}

export function clearLine(g, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const nx = d ? -(b.z - a.z) / d * 0.35 : 0, nz = d ? (b.x - a.x) / d * 0.35 : 0;
  for (let t = 0; t <= d; t += 0.3) {
    const k = d ? t / d : 0, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
    if (!walkable(g, x, z) || !walkable(g, x + nx, z + nz) || !walkable(g, x - nx, z - nz)) return false;
  }
  return true;
}

function clearStep(g, a, b) {
  for (let k = 0.2; k <= 1; k += 0.2) if (!walkable(g, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false;
  return true;
}

// Vede přímá cesta moc blízko někoho, komu se chce vyhnout? (vyjít z jeho blízkosti nebo do cíle u něj se smí)
export function risky(fear, a, b) {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
  return fear.some(f => { const k = Math.max(0, Math.min(l, (f.x - a.x) * dx + (f.z - a.z) * dz)), d = Math.hypot(a.x + dx * k - f.x, a.z + dz * k - f.z); return d < Math.min(f.r * 0.9, Math.hypot(a.x - f.x, a.z - f.z), Math.hypot(b.x - f.x, b.z - f.z)) - 0.15; });
}
// fear = [{ x, z, r }]: kruhy, kterým se cesta raději vyhne; shade(x, z) = o kolik je horší jít přes to místo (třeba na ráně střelcům)
export function findPath(g, from, to, fear = null, shade = null) {
  const goal = nearestFree(g, to.x, to.z), shy = !!fear?.length, known = shade && new Float32Array(N * N).fill(-1);
  const lit = shade ? (x, z) => { const n = idx(toCell(x), toCell(z)); return known[n] < 0 ? known[n] = shade(toWorld(n % N), toWorld((n / N) | 0)) : known[n]; } : null;
  const along = (a, b) => { let c = 0; const d = Math.hypot(b.x - a.x, b.z - a.z); for (let t = 0.5; t < d; t++) c += lit(a.x + (b.x - a.x) * t / d, a.z + (b.z - a.z) * t / d); return c; };
  if (clearLine(g, from, goal) && !(shy && risky(fear, from, goal)) && !(lit && along(from, goal) > 0)) return [goal];
  const dread = shy || lit ? n => { const x = toWorld(n % N), z = toWorld((n / N) | 0); let c = lit ? lit(x, z) : 0; if (shy) for (const f of fear) { const d = Math.hypot(f.x - x, f.z - z); if (d < f.r) c += 9 * (1 - d / f.r) + 2; } return c; } : null;
  const start = nearestFree(g, from.x, from.z);
  const s = idx(toCell(start.x), toCell(start.z)), t = idx(toCell(goal.x), toCell(goal.z));
  const cost = new Float32Array(N * N).fill(Infinity), prev = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
  cost[s] = 0;
  const open = [[0, s]];
  const ok = (i, j) => i >= 0 && j >= 0 && i < N && j < N && (g[idx(i, j)] !== BLOCK || idx(i, j) === t);
  while (open.length) {
    let m = 0;
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[m][0]) m = k;
    const c = open[m][1];
    open[m] = open[open.length - 1]; open.pop();
    if (c === t) break;
    if (done[c]) continue;
    done[c] = 1;
    const ci = c % N, cj = (c / N) | 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const i = ci + di, j = cj + dj;
      if (!ok(i, j) || (di && dj && (!ok(ci + di, cj) || !ok(ci, cj + dj)))) continue;
      // z buňky těsně u překážky vyrazíme jen tam, kam se dá skutečně dojít
      if (c === s && g[s] === BLOCK && !clearStep(g, from, { x: toWorld(i), z: toWorld(j) })) continue;
      const n = idx(i, j), nc = cost[c] + (di && dj ? 1.414 : 1) + (dread ? dread(n) : 0);
      if (nc < cost[n]) {
        cost[n] = nc; prev[n] = c;
        open.push([nc + Math.hypot(i - (t % N), j - ((t / N) | 0)), n]);
      }
    }
  }
  let end = t;
  if (prev[t] < 0 && s !== t) { // cíl je obklopený překážkami: dojde aspoň nejblíž k němu
    let best = Math.hypot((s % N) - (t % N), ((s / N) | 0) - ((t / N) | 0)); end = -1;
    for (let c = 0; c < N * N; c++) if (done[c]) { const d = Math.hypot((c % N) - (t % N), ((c / N) | 0) - ((t / N) | 0)); if (d < best - 0.5) { best = d; end = c; } }
    if (end < 0) return [];
  }
  const cells = [];
  for (let c = end; c !== s && c >= 0; c = prev[c]) cells.push({ x: toWorld(c % N), z: toWorld((c / N) | 0) });
  cells.reverse();
  if (end === t) { if (cells.length) cells[cells.length - 1] = goal; else cells.push(goal); }
  // vyhlazení: přeskoč body, na které je přímá volná cesta
  const out = [];
  let cur = from, k = 0;
  while (k < cells.length) {
    let far = k;
    for (let m = cells.length - 1; m > k; m--) if (clearLine(g, cur, cells[m]) && !(shy && risky(fear, cur, cells[m])) && !(lit && along(cur, cells[m]) > cells.slice(k, m + 1).reduce((a, q) => a + lit(q.x, q.z), 0) + 0.4)) { far = m; break; }
    out.push(cells[far]); cur = cells[far]; k = far + 1;
  }
  return out;
}

// Jak daleko (v metrech chůze) je odkudkoli z nejbližšího zdroje: balvany, hradby i voda se obcházejí. sources = [{ x, z, late }], fear jako u findPath.
export function flood(g, sources, fear = null) {
  const cost = new Float32Array(N * N).fill(Infinity), rows = [];
  const put = (c, v) => { if (v < cost[c]) { cost[c] = v; (rows[Math.floor(v * 4)] ??= []).push(c, v); } };
  for (const p of sources) { const q = nearestFree(g, p.x, p.z); put(idx(toCell(q.x), toCell(q.z)), p.late ?? 0); }
  const extra = new Float32Array(N * N);
  if (fear) for (const f of fear) for (let j = toCell(f.z - f.r); j <= toCell(f.z + f.r); j++) for (let i = toCell(f.x - f.r); i <= toCell(f.x + f.r); i++) { const d = Math.hypot(f.x - toWorld(i), f.z - toWorld(j)); if (d < f.r) extra[idx(i, j)] += 6 * (1 - d / f.r) + 1; }
  for (let b = 0; b < rows.length; b++) { const l = rows[b]; if (!l) continue;
    for (let k = 0; k < l.length; k += 2) { const c = l[k]; if (l[k + 1] > cost[c]) continue; const ci = c % N, cj = (c / N) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const i = ci + di, j = cj + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= N || j >= N) continue; const n = idx(i, j);
        if (g[n] === BLOCK || (di && dj && (g[idx(i, cj)] === BLOCK || g[idx(ci, j)] === BLOCK))) continue;
        put(n, cost[c] + (di && dj ? 1.414 : 1) * (g[n] === BUSH ? 1.8 : g[n] === CROSS ? 1.4 : 1) + extra[n]);
      } } }
  return cost;
}
// Kolik je kolem každé buňky volna (0 až 1): v koutě, u kraje mapy a v úzkých místech málo
export function roomy(g) {
  if (g.room) return g.room; const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let n = 0, all = 0; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { if (a * a + b * b > 26) continue; all++; const x = i + a, z = j + b; if (x >= 1 && z >= 1 && x < N - 1 && z < N - 1 && g[idx(x, z)] !== BLOCK) n++; } out[idx(i, j)] = n / all; }
  return g.room = out;
}
