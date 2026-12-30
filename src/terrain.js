// Procedurální bojiště. Souřadnice v metrech, -20..20. Jih (+z) = hráč, sever (-z) = nepřítel, západ (-x) = levé křídlo hráče.
import { nameFeatures } from './places.js';
import { connected } from './nav.js';
import { placeForts, fortHeight, nearWall, turnFort, stairBox } from './forts.js';
export const SIZE = 40, HALF = 20, CELL = 1, N = 40;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Krajiny: vzhled a to, co v nich roste a stojí (druh keře = léčka, druh balvanu = kryt)
export const THEMES = {
  sakura: { label: 'Sakurový soumrak', bushes: ['bush'], rocks: ['rock'] },
  podzim: { label: 'Javorový podzim', bushes: ['grass', 'bush'], rocks: ['rock', 'ruin'] },
  zima: { label: 'Zasněžený kraj', bushes: ['bush'], rocks: ['rock'] },
  bambus: { label: 'Bambusové údolí', bushes: ['bamboo', 'bush'], rocks: ['rock', 'ruin'] },
  ryze: { label: 'Zlatá pole', bushes: ['grass'], rocks: ['hay', 'rock'] },
};

// Kde tým začíná: trojice v řadě, větší týmy ve dvou řadách
export const spawns = size => size <= 3 ? [0, -4, 4].map(x => ({ x, z: 13 }))
  : [0, -4, 4, -8, 8, 0, -4, 4, -8, 8].slice(0, size).map((x, i) => ({ x, z: i < 5 ? 13 : 16 }));

export function makeWorld(seed = Date.now(), { size = 3, duel = null, even = true, mirror = false } = {}) { // mirror = souměrná mapa i bez druhého hráče (turnaj proti botům); // duel = 'a' | 'b': mapa pro dva hráče; even = souměrná, jinak má každá strana jiný terén
  const twin = (duel || mirror) && even, wild = duel && !even;
  const r = rng(seed);
  const between = (a, b) => a + r() * (b - a);
  const look = rng(seed + 101), themeKeys = Object.keys(THEMES);
  const theme = themeKeys[Math.floor(look() * themeKeys.length)], style = THEMES[theme];
  const hasRiver = r() < 0.65;
  const mountain = r() < 0.4;
  const biome = mountain ? (hasRiver ? 'Horská řeka' : 'Hornatý kraj')
    : hasRiver ? (r() < 0.5 ? 'Klikatá řeka' : 'Říční údolí') : (r() < 0.5 ? 'Kopce a údolí' : 'Kamenitá pláň');
  const hills = [];
  const hillCount = mountain ? 6 : biome === 'Kamenitá pláň' ? 2 : 4;
  for (let i = 0; i < hillCount; i++) {
    const h = mountain ? between(2.6, 5) : between(0.7, biome === 'Kopce a údolí' ? 2.4 : 1.5);
    const hill = { x: between(-17, 17), z: (i % 2 ? 1 : -1) * between(mountain ? 7 : 5, 18), h, s: between(mountain ? 4.2 : 3.5, 6), shape: 'dome', a: look() * Math.PI };
    const kind = look(); // stolová hora s rovným vrškem, dlouhý hřeben, nebo oblý kopec
    if (kind < 0.3) { hill.shape = 'mesa'; hill.h = Math.min(h, 2.3); }
    else if (kind < 0.55) { hill.shape = 'ridge'; hill.h = Math.min(h, 2.8); }
    hills.push(hill);
  }
  // Táhlá pohoří: lomená čára s vrcholy a sedly. Vlastní náhoda, aby se nezměnilo rozmístění ostatních věcí.
  const g = rng(seed + 303), gb = (a, b) => a + g() * (b - a);
  const kinds = { 'Horská řeka': 3, 'Hornatý kraj': 3, 'Kopce a údolí': 2, 'Říční údolí': 2, 'Klikatá řeka': 1, 'Kamenitá pláň': 1 }[biome], tall = mountain ? [3.6, 5.8] : [1.8, 3.2];
  hills.splice(biome === 'Kamenitá pláň' ? 1 : 0, hills.length, ...(biome === 'Kamenitá pláň' ? [] : hills.slice(0, 1).map(q => ({ ...q, h: Math.min(q.h, 1.6) }))));
  const start = Math.floor(g() * 4);
  for (let i = 0; i < (twin ? Math.min(1, kinds) : kinds); i++) {
    const way = duel || mirror ? [0, 1, 3, 3][(start + i) % 4] : (start + i) % 4, pts = [], n = 8, H = gb(...tall), s = mountain ? gb(2.5, 3.5) : gb(2.4, 3.6), pass = 2 + Math.floor(g() * 4), bend = gb(1.2, 2.8), ph = gb(0, 6);
    const line = way < 2 ? { x: (way ? 1 : -1) * gb(11.5, 15.5), z: -30, dx: gb(-1.5, 1.5), dz: 58 } // podél křídla od severu k jihu
      : way === 2 ? { x: g() < 0.5 ? -31 : 31, z: -gb(5, 8.5), dx: gb(28, 38), dz: gb(-4, 3) } // napříč nepřátelskou polovinou
      : { x: g() < 0.5 ? -31 : 31, z: gb(4.5, 6.5), dx: gb(20, 26), dz: gb(-6, 0) }; // výběžek na naší straně
    if (way > 1 && line.x > 0) line.dx *= -1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, wob = Math.sin(t * 7 + ph) * bend + gb(-0.6, 0.6);
      let x = line.x + line.dx * t + (way < 2 ? wob : 0), z = line.z + line.dz * t + (way < 2 ? 0 : wob);
      if (z > 8.5 && Math.abs(x) < 13) x = Math.sign(x || 1) * 13; // náš tábor zůstane volný
      const saddle = k === pass || k === pass + 3 ? 0.32 : 1; // sedlem se dá projít
      pts.push({ x, z, h: H * saddle * gb(0.72, 1.05) * (way > 1 && k === n ? 0.15 : 1) });
    }
    const top = pts.filter(p => Math.abs(p.x) < 17 && Math.abs(p.z) < 17).sort((a, b) => b.h - a.h)[0];
    if (top) { const q = { shape: 'range', pts, s, h: top.h, x: top.x, z: top.z }; hills.push(wild && g() < 0.5 ? turn(q) : q); }
  }
  const river = hasRiver ? { amp: between(1, 2.5), f: between(0.15, 0.28), p: between(0, 6.28), w: 1.5 } : null;
  if (twin) { // jižní půlka se otočí na sever
    const half = hills.filter(h => h.shape === 'range' || h.z > 0);
    hills.splice(0, hills.length, ...half, ...half.map(turn));
    if (river) river.p = 0;
  }
  const riverZ = x => river ? river.amp * Math.sin(x * river.f + river.p) : 0;
  const crossings = [];
  if (river) {
    const slots = r() < 0.55 ? [-11, 0, 11] : [-8, 8];
    for (const sx of slots) crossings.push({ type: r() < 0.6 ? 'bridge' : 'ford', x: sx + between(-2, 2) });
    if (!crossings.some(c => c.type === 'bridge')) crossings[Math.floor(r() * crossings.length)].type = 'bridge';
    if (twin) crossings.forEach((c, i) => { const j = crossings.length - 1 - i; if (j === i) c.x = 0; else if (j < i) { c.x = -crossings[j].x; c.type = crossings[j].type; } });
    for (const c of crossings) c.half = c.type === 'bridge' ? 1.7 : 2;
  }

  const features = [];
  const counters = {};
  const sideOf = z => z > 2 ? 'south' : z < -2 ? 'north' : 'middle';
  const add = (type, x, z, radius) => {
    const side = sideOf(z);
    const key = `${type}_${side}`;
    counters[key] = (counters[key] || 0) + 1;
    const f = { id: `${key}_${counters[key]}`, type, side, x: +x.toFixed(2), z: +z.toFixed(2), radius: +radius.toFixed(2) };
    if (type === 'bush') f.kind = style.bushes[Math.floor(look() * style.bushes.length)];
    if (type === 'boulder') f.kind = look() < 0.5 ? style.rocks[0] : style.rocks.at(-1);
    features.push(f);
    return f;
  };
  const base = wild ? [...spawns(size), ...spawns(size).map(turn)] : spawns(size), nearSpawn = (x, z, rad) => base.some(p => Math.hypot(x - p.x, z - p.z) < rad + 1.2); // tým nezačíná v keři
  const free = (x, z, rad) => !nearSpawn(x, z, rad) && Math.abs(z - riverZ(x)) > (river ? river.w + rad + 0.8 : 0) &&
    features.every(f => Math.hypot(f.x - x, f.z - z) > f.radius + rad + 1.2);
  const scatter = (type, count, x0, x1, z0, z1, rad0, rad1) => {
    let placed = 0;
    for (let i = 0; i < 300 && placed < count; i++) {
      const x = between(x0, x1), z = between(z0, z1), rad = between(rad0, rad1);
      if (free(x, z, rad)) { add(type, x, z, rad); placed++; }
    }
  };
  // Každá strana má svůj počet a svoje rozmístění úkrytů: někde je jich víc než bojovníků, jinde míň, jednou v houfu, jindy roztroušené
  const lay = rng(seed + 909), roll = (a, b) => a + Math.floor(lay() * (b - a + 1)), sides = twin ? [1] : [1, -1];
  const [least, most] = { 3: [2, 6], 5: [3, 8], 10: [5, 13] }[size] ?? [Math.ceil(size / 2), size + 3];
  const plan = sides.map(s => ({ s, left: roll(least, most), lean: (lay() - 0.5) * 15, wide: 5 + lay() * 10, bushes: roll(size > 5 ? 3 : 2, size > 5 ? 6 : 5) }));
  const rocks = (p, n, z0, z1, xMax) => {
    for (let i = 0; i < 500 && n > 0 && p.left > 0; i++) {
      const x = i < 250 ? p.lean + (lay() + lay() - 1) * p.wide : (lay() - 0.5) * 2 * xMax, z = p.s * (z0 + lay() * (z1 - z0)), rad = 0.95 + lay() * 0.55;
      if (Math.abs(z) > 10.5 && Math.abs(x) < 11) continue; // tábory zůstanou volné, tým se v nich řadí
      if (Math.abs(x) < xMax && free(x, z, rad)) { add('boulder', x, z, rad); n--; p.left--; }
    }
  };
  for (const p of plan) rocks(p, 2, 5, 10.5, 11); // dva vždycky v dosahu tábora
  const wide = style.bushes[0] === 'bush' ? 0 : 0.5; // háje a vysoká tráva jsou rozlehlejší
  for (const p of plan) p.s > 0 ? scatter('bush', p.bushes, -13, 13, 3.5, 13, 1.1, 1.5 + wide) : scatter('bush', p.bushes, -13, 13, -13, -3.5, 1.1, 1.5 + wide);
  const gateRoll = r();
  for (const gx of wild ? [-13, 13] : gateRoll < 0.3 ? [0] : gateRoll < 0.75 ? [-10, 10] : [-12, 0, 12]) add('torii', gx + between(-1.5, 1.5) * (wild ? 0.5 : 1), between(-17, -14), 1.5);
  for (const p of plan) rocks(p, 99, 2.4, 11.5, 15.5); // ne až v rozích za táborem, tam by nikoho nekryly
  const trees = [];
  for (let i = 0; i < 400 && trees.length < 22; i++) {
    const x = between(-19, 19), z = between(-19, 19);
    if (Math.abs(x) < 9 && Math.abs(z) > 9) continue;
    if (!free(x, z, 0.5)) continue;
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.5)) continue;
    trees.push({ x, z, radius: 0.45, red: r() < 0.4, size: between(0.8, 1.35) });
  }
  if (twin) {
    const half = features.filter(f => f.type === 'torii' ? Math.abs(f.x) > 9.5 : f.z > 0 && Math.hypot(f.x, f.z) > f.radius + 0.6);
    features.length = 0; for (const k in counters) delete counters[k];
    for (const f of half) for (const q of [f, turn(f)]) Object.assign(add(q.type, q.x, q.z, q.radius), f.kind ? { kind: f.kind } : {});
    const wood = trees.filter(t => t.z > 0); trees.splice(0, trees.length, ...wood, ...wood.map(turn));
  }
  if (river) {
    for (const c of crossings) add(c.type, c.x, riverZ(c.x), c.half);
  }
  for (const h of hills) if (h.h > 1) { const f = add('hill', h.x, h.z, h.s); if (h.shape === 'range') f.kind = 'range'; }

  const solids = []; // pevné překážky – přesné kruhy a zábradlí mostů

  const baseH = (x, z) => {
    let y = 0;
    let crest = 0;
    for (const h of hills) {
      if (h.shape === 'range') {
        let best = 0;
        for (let i = 1; i < h.pts.length; i++) {
          const a = h.pts[i - 1], b = h.pts[i], vx = b.x - a.x, vz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
          const d2 = (x - a.x - vx * k) ** 2 + (z - a.z - vz * k) ** 2;
          if (d2 < h.s * h.s * 5) { const e = k * k * (3 - 2 * k), v = (a.h + (b.h - a.h) * e) * Math.exp(-d2 / (h.s * h.s * 0.85)); if (v > best) best = v; }
        }
        // žebra a rozsochy, ať hřeben není hladký val
        crest = Math.max(crest, best * (0.9 + 0.1 * (twin ? Math.cos : Math.sin)(x * 1.3 + z * 0.9) * Math.cos(z * 1.1 - x * 0.6)));
        continue;
      }
      const dx = x - h.x, dz = z - h.z;
      if (h.shape === 'mesa') { const k = Math.max(0, Math.min(1, (h.s * 1.15 - Math.hypot(dx, dz)) / (h.s * 0.65))); y += h.h * k * k * (3 - 2 * k); }
      else if (h.shape === 'ridge') { const u = (dx * Math.cos(h.a) + dz * Math.sin(h.a)) / 1.7, v = (dz * Math.cos(h.a) - dx * Math.sin(h.a)) / 0.75; y += h.h * Math.exp(-(u * u + v * v) / (h.s * h.s * 0.6)); }
      else y += h.h * Math.exp(-(dx * dx + dz * dz) / (h.s * h.s * 0.6));
    }
    return Math.max(y, crest) + Math.min(y, crest) * 0.3;
  };
  const ground = (x, z) => {
    let y = baseH(x, z);
    if (river) {
      const d = Math.abs(z - riverZ(x));
      const bank = river.w + 1.5 + (mountain ? 2.5 : 0);
      if (d < bank) {
        const k = Math.min(1, (bank - d) / (bank - river.w));
        y = y * (1 - k) - 0.5 * k;
        const br = d < river.w + 1.5 && crossings.find(c => c.type === 'bridge' && Math.abs(x - c.x) < c.half);
        if (br) y = Math.max(y, 0.15 + 0.5 * Math.max(0, 1 - (d / (river.w + 1.5)) ** 2));
        else if (crossings.some(c => c.type === 'ford' && Math.abs(x - c.x) < c.half)) y = Math.max(y, -0.18);
      }
    }
    return y;
  };
  // Tvrze mají vlastní náhodu, aby se ostatní na mapách nezměnilo
  const forts = twin ? [] : placeForts({ r: rng(seed + 505), size, world: { river, riverZ, spawns: base }, features, base: ground, trees });
  forts.forEach((f, i) => { const side = sideOf(f.z), q = { id: `fort_${side}_${i + 1}`, type: 'fort', kind: f.kind, side, x: f.x, z: f.z, radius: 2.4 }; f.id = q.id; features.push(q); });
  const height = forts.length ? (x, z) => fortHeight(forts, x, z, ground) ?? ground(x, z) : ground;
  // tvrz mohla nějaký úkryt nahradit: aspoň jeden na dva bojovníky zůstane vždycky
  const extra = rng(seed + 707), need = Math.ceil(size / 2);
  const entry = (x, z, pad) => forts.some(f => f.stairs.some(s => { const [a, b, c, e] = stairBox(f, s, 2); return Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - e)) < pad; })); // schody zůstanou volné
  for (const s of twin ? [1] : [1, -1]) for (let i = 0; i < 2500 && features.filter(f => f.type === 'boulder' && sideOf(f.z) === sideOf(s * 9)).length < need; i++) {
    const x = extra() * 31 - 15.5, z = s * (3.5 + extra() * 7), rad = 0.85 + extra() * 0.4;
    if (free(x, z, rad) && !entry(x, z, rad + 0.5) && !forts.some(f => Math.hypot(f.x - x, f.z - z) < 5.5) && !trees.some(t => Math.hypot(t.x - x, t.z - z) < rad + 1.2) && !crossings.some(c => Math.hypot(c.x - x, riverZ(c.x) - z) < 4.5)) { const f = add('boulder', x, z, rad); if (twin) add('boulder', -x, -z, rad).kind = f.kind; }
  }
  for (const f of features) {
    if (f.type === 'boulder') solids.push({ x: f.x, z: f.z, r: f.radius });
    if (f.type === 'torii') for (const [dx, dz, rad] of [[-1.3, 0, 0.2], [1.3, 0, 0.2], [-2.6, 1, 0.25], [2.6, 1, 0.25]]) solids.push({ x: f.x + dx, z: f.z + (twin && f.z > 0 ? -dz : dz), r: rad });
  }
  for (const tr of trees) solids.push({ x: tr.x, z: tr.z, r: 0.28 * tr.size });
  // Z tábora se musí dát dojít k soupeři. Když přechod ucpaly překážky, ty nejbližší k němu zmizí (v souměrné mapě vždy obě naproti sobě).
  for (let i = 0; i < 16 && river && !connected({ features, solids, forts, river, riverZ, crossings }, { x: 0, z: 13 }, { x: 0, z: -13 }); i++) {
    const far = o => Math.min(...crossings.map(c => Math.hypot(c.x - o.x, riverZ(c.x) - o.z))), o = [...features.filter(f => f.type === 'boulder'), ...trees].sort((p, q) => far(p) - far(q))[0];
    if (!o || far(o) > 9) break;
    for (const [x, z] of twin ? [[o.x, o.z], [-o.x, -o.z]] : [[o.x, o.z]]) for (const l of [features, trees, solids]) { const k = l.findIndex(q => (l !== features || q.type === 'boulder') && Math.abs(q.x - x) + Math.abs(q.z - z) < 0.02); if (k >= 0) l.splice(k, 1); }
  }
  nameFeatures(features);
  // Cesty z našeho tábora přes nejbližší přechod k branám (jen vzhled)
  const roads = features.filter(f => f.type === 'torii').map(g => {
    const c = [...crossings].sort((a, b) => Math.abs(a.x - g.x) - Math.abs(b.x - g.x))[0];
    const mid = c ? [[c.x, riverZ(c.x) + 3.5], [c.x, riverZ(c.x) - 3.5]] : [[g.x * 0.5 + (look() - 0.5) * 5, 1]];
    const raw = [[0, 26], [0, 13], ...mid, [g.x, g.z + 2], [g.x, g.z - 12]], pts = [];
    for (let i = 1; i < raw.length; i++) for (let k = 0; k < 6; k++) { // oblé zatáčky (Catmull–Rom)
      const [p0, p1, p2, p3] = [raw[Math.max(0, i - 2)], raw[i - 1], raw[i], raw[Math.min(raw.length - 1, i + 1)]], t = k / 6;
      pts.push([0, 1].map(d => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t)));
    }
    return [...pts, raw.at(-1)];
  });
  const world = { seed, size, duel, even, theme, roads, biome: `${style.label} – ${biome.toLowerCase()}`, mountain, hills, river, riverZ, crossings, features, trees, solids, forts, ground, height };
  return wild && duel === 'b' ? turnWorld(world, sideOf) : world;
}

const turn = o => ({ ...o, x: -o.x, z: -o.z, ...(o.pts ? { pts: o.pts.map(p => ({ ...p, x: -p.x, z: -p.z })) } : {}) });
// Celé bojiště otočené o 180°: oba hráči vidí svůj tábor dole, místo i výšky jsou přitom tytéž
function turnWorld(w, sideOf) {
  const n = {}, back = l => l.map(turn), forts = w.forts.map(f => ({ ...turnFort(f) }));
  const features = w.features.map(f => { const q = turn(f); q.side = f.side === 'middle' ? 'middle' : sideOf(q.z); const k = `${q.type}_${q.side}`; n[k] = (n[k] ?? 0) + 1; q.id = `${k}_${n[k]}`; if (f.type === 'torii') q.back = true; if (f.type === 'fort') forts.find((_, i) => w.forts[i].id === f.id).id = q.id; delete q.name; return q; });
  nameFeatures(features);
  return { ...w, features, forts, hills: back(w.hills), trees: back(w.trees), solids: back(w.solids), crossings: w.crossings.map(c => ({ ...c, x: -c.x })), river: w.river && { ...w.river, p: -w.river.p },
    riverZ: x => -w.riverZ(-x), ground: (x, z) => w.ground(-x, -z), height: (x, z) => w.height(-x, -z), roads: w.roads.map(l => l.map(([x, z]) => [-x, -z])) };
}

function sortSolids(solids) {
  const cells = new Map();
  for (const o of solids) { const R = o.r + 0.6; for (let i = Math.floor(o.x - R); i <= Math.floor(o.x + R); i++) for (let j = Math.floor(o.z - R); j <= Math.floor(o.z + R); j++) { const k = i * 64 + j; cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); } }
  return cells;
}
export const BODY = 0.3, RAIL_HALF = 2.8;
// Je na tomto místě voda nebo pevná překážka? (pad = poloměr postavy)
export function isSolid(world, x, z, pad = BODY) {
  // překážky roztříděné po metrech, ať se nemusí pokaždé procházet všechny
  const near = pad <= 0.6 ? (world.cells ??= sortSolids(world.solids)).get(Math.floor(x) * 64 + Math.floor(z)) : world.solids;
  if (near) for (const o of near) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + pad) ** 2) return true;
  if (world.forts?.length && nearWall(world.forts, x, z, pad)) return true;
  if (!world.river) return false;
  const onDeck = world.crossings.some(c => Math.abs(x - c.x) < c.half - pad);
  for (const c of world.crossings) {
    if (c.type === 'bridge' && Math.abs(Math.abs(x - c.x) - c.half) < pad && Math.abs(z - world.riverZ(c.x)) < RAIL_HALF) return true;
  }
  return !onDeck && Math.abs(z - world.riverZ(x)) < world.river.w;
}
