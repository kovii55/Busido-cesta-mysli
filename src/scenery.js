// Vzhled bojiště: textury země, voda, stromy, úkryty, obzor a částice. Jen čte svět, nic v něm nemění.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { HALF } from './terrain.js';
import { buildFort } from './fortview.js';

const LOOK = {
  sakura: { sky: ['#241d22', '#5b3f3a', '#b07a55'], fog: '#94694c', light: ['#ffe2c2', 1.35, '#ffbd92', 1.8], grass: ['#5a5538', '#756844'], dirt: '#84694f', rock: '#7d7266', stone: '#756a60', bush: ['#4a5430', '#65703a'], flower: '#f4a4b8',
    trees: [['#e07d98', '#f2a3b8', '#f9c5d0'], ['#96202a', '#c23a42', '#dd6a62']], fall: ['#f4a4b8', 0.45, 0.12], sun: '#c33a35' },
  podzim: { sky: ['#261c1c', '#6a3f2b', '#cf8748'], fog: '#a4693c', light: ['#ffdcae', 1.35, '#ffb884', 1.9], grass: ['#6b5534', '#88693f'], dirt: '#7a604a', rock: '#7c6d5e', stone: '#70645a', bush: ['#75562a', '#94692c'], flower: '#d9582b',
    trees: [['#a8321f', '#d1522a', '#e67d35'], ['#c98a22', '#e2ab3a', '#efc765'], ['#7f1d20', '#aa2b2b', '#cf4a35']], fall: ['#e07a30', 0.6, 0.15], sun: '#d8452f' },
  zima: { sky: ['#2b2c36', '#6d6a72', '#c3b3a2'], fog: '#aca093', light: ['#eef0ff', 1.3, '#ffd9b5', 1.5], grass: ['#bdb6aa', '#dcd5c8'], dirt: '#94836d', rock: '#77726e', stone: '#6e6b69', bush: ['#4d5a4a', '#64705c'], flower: '#a8323a', snow: true, pines: true,
    trees: [['#2f4038', '#3d5146', '#4e6355']], fall: ['#ffffff', 0.8, 0.1], sun: '#d9a08a' },
  bambus: { sky: ['#1c2420', '#4a5640', '#a59a66'], fog: '#7f7d55', light: ['#f0f0c8', 1.3, '#ffd28a', 1.8], grass: ['#4b5235', '#667044'], dirt: '#73624a', rock: '#6c6f60', stone: '#646a5c', bush: ['#3d4c27', '#566a30'], flower: '#e8dc9a', bamboo: true,
    trees: [['#5b7a34', '#7b9a44', '#9ab75a']], fall: ['#b9c56a', 0.5, 0.11], sun: '#e0b25a' },
  ryze: { sky: ['#2a2230', '#7a5140', '#e0a35c'], fog: '#b58450', light: ['#ffe8b8', 1.4, '#ffcb94', 1.8], grass: ['#7f6f40', '#a08c55'], dirt: '#7d684b', rock: '#7d7262', stone: '#766b5d', bush: ['#a98f3a', '#cdb35a'], flower: '#c8323a',
    trees: [['#5d6b34', '#76833f', '#94a052'], ['#a8321f', '#d1522a', '#e67d35']], fall: ['#ffe3a0', 0.12, 0.09], sun: '#e2543a' },
};

const col = c => new THREE.Color(c);
const lambert = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const inked = (o, a = 28) => { o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, a), new THREE.LineBasicMaterial({ color: 0x1c130d, transparent: true, opacity: 0.55 }))); return o; };
const smooth = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

// hodnotový šum, stejný při každém kreslení
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1 + 7, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3 + 3) * 0.15;

// --- textury kreslené štětcem, navazují na okrajích; střední šeď = beze změny ---
const S = 512;
function tile(draw, base = 133) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, S, S); g.lineCap = 'round';
  const wrap = (x, y, r, f) => { for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) { g.save(); g.translate(x + ox, y + oy); f(g); g.restore(); } };
  const rnd = (a, b) => a + Math.random() * (b - a), tone = (v, a) => `rgba(${v},${v},${v},${a})`;
  const blot = (n, r0, r1, a) => { for (let i = 0; i < n; i++) { const r = rnd(r0, r1), t = Math.random() < 0.5 ? 70 : 205; wrap(rnd(0, S), rnd(0, S), r, q => { const e = q.createRadialGradient(0, 0, 0, 0, 0, r); e.addColorStop(0, tone(t, a)); e.addColorStop(1, tone(t, 0)); q.fillStyle = e; q.fillRect(-r, -r, 2 * r, 2 * r); }); } };
  draw({ wrap, rnd, tone, blot });
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
let T = null;
const textures = () => T ??= {
  grass: tile(({ wrap, rnd, tone, blot }) => {
    blot(50, 30, 90, 0.16);
    for (let i = 0; i < 5200; i++) { const l = rnd(7, 20), a = rnd(-0.7, 0.7), v = Math.random() < 0.52 ? rnd(55, 105) : rnd(160, 225); wrap(rnd(0, S), rnd(0, S), 22, q => { q.strokeStyle = tone(v | 0, 0.5); q.lineWidth = rnd(0.8, 2); q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(a * 4, -l * 0.6, a * l, -l); q.stroke(); }); }
  }),
  snow: tile(({ wrap, rnd, tone, blot }) => {
    blot(70, 30, 110, 0.1);
    for (let i = 0; i < 90; i++) { const l = rnd(30, 90); wrap(rnd(0, S), rnd(0, S), 100, q => { q.strokeStyle = tone(95, 0.16); q.lineWidth = rnd(1, 3); q.beginPath(); q.moveTo(-l, 0); q.quadraticCurveTo(0, rnd(-14, 14), l, rnd(-6, 6)); q.stroke(); }); }
    for (let i = 0; i < 1500; i++) wrap(rnd(0, S), rnd(0, S), 3, q => { q.fillStyle = tone(Math.random() < 0.6 ? 235 : 90, 0.35); q.fillRect(0, 0, rnd(0.8, 2.2), rnd(0.8, 2.2)); });
  }, 136),
  dirt: tile(({ wrap, rnd, tone, blot }) => {
    blot(60, 20, 70, 0.2);
    for (let i = 0; i < 2600; i++) wrap(rnd(0, S), rnd(0, S), 6, q => { q.fillStyle = tone(Math.random() < 0.5 ? 78 : 190, rnd(0.2, 0.55)); q.beginPath(); q.ellipse(0, 0, rnd(0.8, 3.2), rnd(0.6, 2), rnd(0, 3), 0, 7); q.fill(); });
    for (let i = 0; i < 70; i++) wrap(rnd(0, S), rnd(0, S), 16, q => { const r = rnd(4, 11); q.fillStyle = tone(168, 0.7); q.strokeStyle = tone(60, 0.6); q.lineWidth = 1.4; q.beginPath(); q.ellipse(0, 0, r, r * rnd(0.55, 0.85), rnd(0, 3), 0, 7); q.fill(); q.stroke(); });
  }),
  rock: tile(({ wrap, rnd, tone, blot }) => {
    blot(80, 20, 80, 0.26);
    for (let i = 0; i < 170; i++) { const n = 5, step = rnd(8, 24), a0 = rnd(-0.5, 0.5); wrap(rnd(0, S), rnd(0, S), 130, q => { q.strokeStyle = tone(Math.random() < 0.6 ? 45 : 205, 0.42); q.lineWidth = rnd(0.8, 2.6); q.beginPath(); q.moveTo(0, 0); let x = 0, y = 0; for (let k = 0; k < n; k++) { x += Math.cos(a0) * step; y += Math.sin(a0) * step + rnd(-7, 7); q.lineTo(x, y); } q.stroke(); }); }
  }),
  water: tile(({ wrap, rnd, tone }) => {
    for (let i = 0; i < 420; i++) { const l = rnd(14, 60); wrap(rnd(0, S), rnd(0, S), 70, q => { q.strokeStyle = tone(Math.random() < 0.55 ? 245 : 60, rnd(0.18, 0.5)); q.lineWidth = rnd(1, 3); q.beginPath(); q.moveTo(-l, 0); q.quadraticCurveTo(-l / 2, -rnd(3, 9), 0, 0); q.quadraticCurveTo(l / 2, rnd(3, 9), l, 0); q.stroke(); }); }
  }, 150),
};

function skyTexture([top, mid, low]) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), e = g.createLinearGradient(0, 0, 0, 256);
  e.addColorStop(0, top); e.addColorStop(0.28, mid); e.addColorStop(0.5, low); e.addColorStop(1, low);
  g.fillStyle = e; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function groundMaterial(snow) {
  const t = textures(), m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tG: { value: snow ? t.snow : t.grass }, tD: { value: t.dirt }, tR: { value: t.rock } });
    sh.vertexShader = 'attribute vec2 splat; varying vec2 vSplat; varying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = splat; vXZ = position.xz;');
    // dvě měřítka přes sebe, aby nebylo vidět opakování
    sh.fragmentShader = 'uniform sampler2D tG; uniform sampler2D tD; uniform sampler2D tR; varying vec2 vSplat; varying vec2 vXZ;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 g = mix(texture2D(tG, vXZ * 0.24).rgb, texture2D(tG, vXZ.yx * 0.067 + 0.3).rgb, 0.38);
      vec3 d = mix(texture2D(tD, vXZ * 0.27).rgb, texture2D(tD, vXZ.yx * 0.08).rgb, 0.35);
      vec3 k = mix(texture2D(tR, vXZ * 0.2).rgb, texture2D(tR, vXZ.yx * 0.06).rgb, 0.35);
      g = clamp((g - 0.52) * 1.9 + 0.52, 0.12, 1.0); d = clamp((d - 0.52) * 1.7 + 0.52, 0.12, 1.0); k = clamp((k - 0.52) * 1.6 + 0.52, 0.12, 1.0);
      float edge = (g.r - 0.52) * 0.6;
      diffuseColor.rgb *= mix(mix(g, d, smoothstep(0.25, 0.75, vSplat.x + edge)), k, smoothstep(0.25, 0.75, vSplat.y + edge)) * 1.92;`);
  };
  return m;
}

export function buildScenery(w, r, group) {
  const L = LOOK[w.theme], t = textures(), h = w.height, blockers = [], own = [];
  const between = (a, b) => a + r() * (b - a), pickOf = l => l[Math.floor(r() * l.length)];
  const roadDist = (x, z) => {
    let best = 99;
    for (const road of w.roads) for (let i = 1; i < road.length; i++) {
      const [ax, az] = road[i - 1], bx = road[i][0] - ax, bz = road[i][1] - az;
      const k = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
      best = Math.min(best, Math.hypot(x - ax - bx * k, z - az - bz * k));
    }
    return best;
  };
  // za hranicí bojiště se krajina zvedá do údolních svahů
  const visual = (x, z) => {
    const out = Math.max(Math.abs(x), Math.abs(z)) - 30;
    let y = (w.ground ?? h)(x, z); // tvrze se kreslí zvlášť, země pod nimi zůstává
    if (out > 0) y += Math.min(out * 0.2, 7) * (0.6 + fbm(x * 0.09, z * 0.09)) * (w.river ? smooth(2, 9, Math.abs(z - w.riverZ(x))) : 1);
    return y;
  };
  const place = (o, x, z, dy = 0) => { o.position.set(x, h(x, z) + dy, z); group.add(o); return o; };
  const shade = (o, receive = false) => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = receive; } }); return o; };

  // --- země ---
  const seg = 210, geo = new THREE.PlaneGeometry(2, 2, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, colors = [], splat = [];
  const stretch = u => { const a = Math.abs(u); return Math.sign(u) * (a < 0.8 ? a * 28.75 : 23 + (a - 0.8) * 235); }; // uvnitř jemná síť, venku hrubá
  const g0 = col(L.grass[0]), g1 = col(L.grass[1]), dirt = col(L.dirt), rock = col(L.rock), snowy = col('#e6dfd3'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = stretch(pos.getX(i)), z = stretch(pos.getZ(i)), y = visual(x, z);
    pos.setXYZ(i, x, y, z);
    const slope = Math.hypot(visual(x + 0.35, z) - y, visual(x, z + 0.35) - y) / 0.35, n = fbm(x * 0.16, z * 0.16);
    c.copy(g0).lerp(g1, smooth(0.25, 0.75, n));
    const river = w.river ? Math.abs(z - w.riverZ(x)) - w.river.w : 99;
    let road = Math.max(smooth(1.5, 0.75, roadDist(x, z) + (noise(x * 0.9, z * 0.9) - 0.5) * 0.7), smooth(1.9, 0.5, river), smooth(0.72, 0.86, fbm(x * 0.3 + 40, z * 0.3)) * 0.8);
    let stone = Math.max(smooth(0.62, 1.05, slope + (n - 0.5) * 0.5), smooth(1.7, 2.9, y + (n - 0.5) * 1.6));
    if (river < 0.4) stone = 0;
    c.lerp(dirt, road).lerp(rock, stone);
    if (L.snow && y > 1.6) c.lerp(snowy, smooth(1.6, 3, y) * (1 - stone * 0.5));
    if (river < 0.5) c.multiplyScalar(0.62 + 0.38 * smooth(-0.6, 0.5, river)); // mokrý břeh
    // stínování reliéfu: světlo od severozápadu, takže je hřeben čitelný i shora na mapě
    if (y > 0.25) { const lit = ((visual(x + 0.6, z) - visual(x - 0.6, z)) + (visual(x, z + 0.6) - visual(x, z - 0.6))) / 1.2; c.multiplyScalar(Math.max(0.5, Math.min(1.5, 1 - lit * 0.5))); }
    const inside = Math.abs(x) <= HALF && Math.abs(z) <= HALF;
    const band = Math.abs(((y * 2 + 100.5) % 1) - 0.5);
    if (inside && y > 0.15 && band < 0.07) c.multiplyScalar(0.66); // tušové vrstevnice
    if (!inside) c.multiplyScalar(0.66);
    c.multiplyScalar(0.9 + n * 0.22);
    colors.push(c.r, c.g, c.b); splat.push(road, stone);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('splat', new THREE.Float32BufferAttribute(splat, 2));
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const ground = new THREE.Mesh(geo, groundMaterial(L.snow)); ground.receiveShadow = true; group.add(ground);

  // --- voda ---
  let water = null;
  if (w.river) {
    const p = [], uv = [], id = [], n = 220, W2 = w.river.w + 0.25;
    for (let i = 0; i <= n; i++) {
      const x = -70 + 140 * i / n, z = w.riverZ(x), d = (w.riverZ(x + 0.1) - z) / 0.1, l = Math.hypot(1, d);
      for (const s of [-1, 1]) { p.push(x - s * d / l * W2, -0.24, z + s / l * W2); uv.push(x * 0.16, s * 0.24); }
      if (i) { const k = i * 2; id.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals();
    const map = t.water.clone(); map.needsUpdate = true; own.push(map);
    water = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: L.snow ? '#7f969c' : '#547478', map, transparent: true, opacity: 0.9, shininess: 70, specular: L.light[2], side: THREE.DoubleSide }));
    water.receiveShadow = true; group.add(water);
    const plank = lambert('#7a4630'), plank2 = lambert('#69392a'), red = lambert('#a3222a'), cap = lambert('#1f1613');
    for (const k of w.crossings) {
      const zc = w.riverZ(k.x);
      if (k.type === 'bridge') {
        const deck = new THREE.Group();
        for (let dz = -2.8, i = 0; dz <= 2.81; dz += 0.35, i++) deck.add(inked(mesh(new THREE.BoxGeometry(k.half * 2 + 0.15, 0.1, 0.32), i % 3 ? plank : plank2, k.x, h(k.x, zc + dz) + 0.05, zc + dz)));
        for (const sx of [-1, 1]) {
          for (let dz = -2.8; dz <= 2.81; dz += 1.4) {
            const y = h(k.x, zc + dz);
            deck.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.95, 8), red, k.x + sx * k.half, y + 0.47, zc + dz), mesh(new THREE.SphereGeometry(0.12, 8, 6), cap, k.x + sx * k.half, y + 1, zc + dz));
          }
          for (const up of [0.42, 0.78]) for (let dz = -2.45; dz <= 2.46; dz += 0.7) {
            const y0 = h(k.x, zc + dz - 0.35), y1 = h(k.x, zc + dz + 0.35), b = mesh(new THREE.BoxGeometry(0.08, 0.08, 0.74), red, k.x + sx * k.half, (y0 + y1) / 2 + up, zc + dz);
            b.rotation.x = -Math.atan2(y1 - y0, 0.7); deck.add(b);
          }
        }
        group.add(shade(deck, true));
      } else for (let i = 0; i < 20; i++) {
        const s = mesh(new THREE.DodecahedronGeometry(between(0.18, 0.36), 0), lambert(L.stone, { flatShading: true })); s.scale.y = 0.45; s.rotation.y = r() * 6;
        const z = zc + between(-1.6, 1.6); place(shade(s, true), k.x + between(-0.9, 0.9) * k.half, z, 0.02);
      }
    }
  }

  // --- pomocné hromadné kreslení (stébla, kamínky, květy…) ---
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), K = new THREE.Vector3();
  function many(g, m, list, shadow = false) { // list: [x, y, z, měřítko, výška, otočení, náklon, barva]
    if (!list.length) return null;
    const o = new THREE.InstancedMesh(g, m, list.length);
    list.forEach(([x, y, z, s, sy, ry, tilt = 0, color], i) => { o.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(tilt, ry, 0, 'YXZ')), K.set(s, sy, s))); if (color) o.setColorAt(i, c.set(color)); });
    o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false; group.add(o); own.push(o);
    return o;
  }
  const blade = new THREE.ConeGeometry(0.055, 1, 3); blade.translate(0, 0.5, 0);
  const dry = (x, z, pad = 0.5) => !w.river || Math.abs(z - w.riverZ(x)) > w.river.w + pad;
  const clear = (x, z) => dry(x, z) && roadDist(x, z) > 1.1 && !w.solids.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 0.15);

  // trsy trávy, kamínky, květy a rákos u vody
  const tufts = [], pebbles = [], flowers = [], reeds = [];
  for (let i = 0; i < 420; i++) {
    const x = between(-24, 24), z = between(-24, 24);
    if (!clear(x, z) || fbm(x * 0.2, z * 0.2) < 0.4) continue;
    for (let k = 0; k < 4; k++) { const px = x + between(-0.25, 0.25), pz = z + between(-0.25, 0.25); tufts.push([px, h(px, pz) - 0.03, pz, between(0.7, 1.2), between(0.22, L.snow ? 0.34 : 0.5), r() * 6, between(-0.35, 0.35), pickOf([...L.bush, L.grass[1]])]); }
  }
  for (let i = 0; i < 260; i++) { const x = between(-23, 23), z = between(-23, 23); if (dry(x, z, 0)) pebbles.push([x, h(x, z), z, between(0.05, 0.17), between(0.04, 0.11), r() * 6, 0, L.stone]); }
  for (let i = 0; i < 60; i++) { const x = between(-19, 19), z = between(-19, 19); if (clear(x, z)) for (let k = 0; k < 4; k++) { const px = x + between(-0.5, 0.5), pz = z + between(-0.5, 0.5); flowers.push([px, h(px, pz) + 0.16, pz, 0.055, 0.045, 0, 0, r() < 0.7 ? L.flower : '#f3e6c4']); } }
  if (w.river) for (let i = 0; i < 260; i++) {
    const x = between(-26, 26), z = w.riverZ(x) + (r() < 0.5 ? 1 : -1) * (w.river.w + between(0, 0.7));
    if (!w.crossings.some(k => Math.abs(k.x - x) < k.half + 0.6)) reeds.push([x, h(x, z) - 0.1, z, between(0.6, 1), between(0.6, 1.25), r() * 6, between(-0.2, 0.2), pickOf([L.bush[1], L.grass[1], L.bush[0]])]);
  }
  const plant = () => lambert('#ffffff', { flatShading: true });
  many(blade, plant(), tufts); many(blade.clone(), plant(), reeds);
  many(new THREE.DodecahedronGeometry(1, 0), plant(), pebbles);
  many(new THREE.IcosahedronGeometry(1, 0), plant(), flowers);

  // --- balvany, stohy, zbořené zdi ---
  const rough = (rad, detail, amount) => { // kámen s nepravidelným povrchem
    const g = new THREE.IcosahedronGeometry(rad, detail), p = g.attributes.position, o = r() * 50;
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const k = 1 - amount / 2 + amount * noise(V.x * 1.6 / rad + o, (V.y * 1.3 + V.z * 1.7) / rad + o); p.setXYZ(i, V.x * k, V.y * k, V.z * k); }
    g.computeVertexNormals(); return g;
  };
  const top = (g, lowc, highc, from) => { // mech nebo sníh na vršku
    const p = g.attributes.position, n = g.attributes.normal, out = [];
    for (let i = 0; i < p.count; i++) { c.set(lowc).multiplyScalar(0.85 + noise(p.getX(i) * 3, p.getZ(i) * 3 + p.getY(i)) * 0.35); if (n.getY(i) > from && p.getY(i) > 0.1) c.lerp(col(highc), 0.8); out.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3)); return g;
  };
  for (const f of w.features) {
    if (f.type === 'boulder') {
      const o = new THREE.Group(), R = f.radius;
      if (f.kind === 'hay') {
        const straw = lambert('#c39a45', { map: t.grass }), dark = lambert('#94702d', { map: t.grass });
        o.add(inked(mesh(new THREE.CylinderGeometry(R * 0.95, R, 1.15, 12), straw, 0, 0.55, 0)), mesh(new THREE.ConeGeometry(R * 1.12, 0.95, 12), dark, 0, 1.55, 0), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), lambert('#3b2618'), 0, 2.15, 0), mesh(new THREE.TorusGeometry(R * 0.98, 0.05, 5, 16), dark, 0, 0.62, 0));
        o.children[3].rotation.x = Math.PI / 2;
      } else if (f.kind === 'ruin') { // kruhový základ zbořené věže
        const m = [lambert(L.stone), lambert(L.rock)];
        for (let row = 0; row < 4; row++) for (let i = 0; i < 8; i++) {
          if (row > 1 && noise(i * 0.8 + R * 9, row) < 0.28 + row * 0.1) continue;
          const a = (i + (row % 2) / 2) / 8 * 6.283, b = inked(mesh(new THREE.BoxGeometry(R * 0.74, 0.4, 0.42), m[(i + row) % 2], Math.sin(a) * R * 0.78, 0.18 + row * 0.41, Math.cos(a) * R * 0.78)); b.rotation.set(0, a + (r() - 0.5) * 0.12, (r() - 0.5) * 0.06); o.add(b);
        }
        o.add(mesh(new THREE.CylinderGeometry(R * 0.65, R * 0.7, 0.9, 10), lambert('#4a4038'), 0, 0.4, 0));
      } else {
        const b = inked(mesh(top(rough(R * 1.04, 2, 0.42), L.stone, L.snow ? '#efe9df' : L.bush[1], L.snow ? 0.45 : 0.72), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), 38); b.position.y = R * 0.42; b.rotation.y = r() * 6; o.add(b);
        for (let i = 0; i < 3; i++) { const a = r() * 6.28, s = R * between(0.16, 0.3); o.add(mesh(new THREE.DodecahedronGeometry(s, 0), lambert(L.stone, { flatShading: true }), Math.cos(a) * R * 0.98, s * 0.3, Math.sin(a) * R * 0.98)); }
      }
      place(shade(o, true), f.x, f.z);
      blockers.push({ x: f.x, z: f.z, r: R + 0.2, o, min: 0.35 });
    }
    if (f.type === 'bush') {
      const list = [], n = Math.round(f.radius * f.radius * (f.kind === 'bamboo' ? 9 : f.kind === 'grass' ? 46 : 7));
      const spot = i => { const a = i * 2.4, d = Math.sqrt((i + 0.5) / n) * f.radius * 0.96; return [f.x + Math.cos(a) * d + between(-0.12, 0.12), f.z + Math.sin(a) * d + between(-0.12, 0.12)]; };
      const fade = { transparent: true, opacity: 0.93 };
      if (f.kind === 'bamboo') {
        const leaves = [];
        for (let i = 0; i < n; i++) { const [x, z] = spot(i), y = h(x, z), H = between(2.6, 4), tint = pickOf(['#7d9a45', '#93ab50', '#69863a', '#a8b45c']); list.push([x, y, z, 1, H, r() * 6, between(-0.07, 0.07), tint]); for (let k = 0; k < 6; k++) leaves.push([x + between(-0.35, 0.35), y + H * between(0.55, 1), z + between(-0.35, 0.35), between(0.7, 1.3), between(0.35, 0.6), r() * 6, between(1.7, 2.6), tint]); }
        const stalk = new THREE.CylinderGeometry(0.045, 0.055, 1, 6); stalk.translate(0, 0.5, 0);
        const a = many(stalk, lambert('#ffffff'), list, true), b = many(blade.clone(), plant(), leaves, true);
        for (const o of [a, b]) blockers.push({ x: f.x, z: f.z, r: f.radius + 0.3, o, min: 0.3, tall: true });
      } else if (f.kind === 'grass') {
        for (let i = 0; i < n; i++) { const [x, z] = spot(i); list.push([x, h(x, z) - 0.05, z, between(0.9, 1.5), between(0.9, 1.6), r() * 6, between(-0.22, 0.22), pickOf([...L.bush, '#d9c07a'])]); }
        const heads = list.filter((_, i) => i % 5 === 0).map(([x, y, z, , H]) => [x, y + H, z, 0.07, 0.2, 0, 0.3, '#f0dfb4']);
        many(blade.clone(), plant(), list, true); many(new THREE.IcosahedronGeometry(1, 0), plant(), heads);
      } else {
        for (let i = 0; i < n + 5; i++) { const [x, z] = spot(i % n), s = between(0.36, 0.62); list.push([x, h(x, z) + s * between(0.35, 0.95), z, s, s * 0.85, r() * 6, 0, L.snow && r() < 0.45 ? '#e9e3d8' : pickOf([...L.bush, L.bush[0]])]); }
        many(new THREE.IcosahedronGeometry(1, 1), lambert('#ffffff', { flatShading: true, ...fade }), list, true);
        many(new THREE.IcosahedronGeometry(1, 0), plant(), list.slice(0, 9).map(([x, y, z, s]) => [x + between(-0.3, 0.3), y + s * 0.8, z + between(-0.3, 0.3), 0.06, 0.06, 0, 0, L.flower]));
      }
    }
    if (f.type === 'torii') {
      const red = lambert('#a81f28'), dark = lambert('#1f1613'), g = new THREE.Group();
      for (const s of [-1.3, 1.3]) g.add(mesh(new THREE.CylinderGeometry(0.17, 0.21, 3.4, 10), red, s, 1.7, 0), mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.35, 10), dark, s, 0.15, 0));
      g.add(mesh(new THREE.BoxGeometry(3.9, 0.28, 0.4), red, 0, 3.45, 0), mesh(new THREE.BoxGeometry(3, 0.18, 0.2), red, 0, 2.8, 0), mesh(new THREE.BoxGeometry(0.4, 0.45, 0.12), lambert('#e3c98c'), 0, 3.12, 0.06));
      for (const s of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(2.35, 0.16, 0.56), L.snow ? lambert('#ece6da') : dark, s * 1.13, 3.73, 0); b.rotation.z = s * 0.075; g.add(b); }
      const rope = mesh(new THREE.TorusGeometry(1.25, 0.07, 6, 16, Math.PI * 0.62), lambert('#d8c08a'), 0, 3.75, 0.1); rope.rotation.z = Math.PI * 1.19; g.add(rope);
      for (const x of [-0.6, 0, 0.6]) g.add(mesh(new THREE.BoxGeometry(0.14, 0.4, 0.02), lambert('#f3ecdc'), x, 2.32 + Math.abs(x) * 0.25, 0.1));
      place(shade(g), f.x, f.z);
      for (const s of [-2.6, 2.6]) {
        const l = new THREE.Group(), st = lambert(L.stone);
        l.add(mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.8, 6), st, 0, 0.4, 0), mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), new THREE.MeshBasicMaterial({ color: '#ffc873' }), 0, 0.97, 0), mesh(new THREE.ConeGeometry(0.48, 0.3, 4), st, 0, 1.29, 0));
        place(shade(l), f.x + s, f.z + (f.back || (w.duel && w.even && f.z > 0) ? -1 : 1));
      }
    }
  }
  // válečné korouhve: naše červené, nepřátelské černé
  for (const f of w.forts ?? []) {
    const o = buildFort(f, { L, lambert, mesh, inked, many, noise, r, ground: w.ground, rockMap: t.rock });
    group.add(shade(o.group, true)); blockers.push({ x: f.x, z: f.z, r: 3, o: o.top, min: 0.35 });
  }
  const banner = (x, z, cloth) => {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.045, 3.4, 6), lambert('#3b2618'), 0, 1.7, 0), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5), lambert('#3b2618'), 0.35, 3.3, 0), mesh(new THREE.BoxGeometry(0.62, 2, 0.03), lambert(cloth), 0.38, 2.25, 0), mesh(new THREE.CircleGeometry(0.2, 18), new THREE.MeshBasicMaterial({ color: '#efe0c0', side: THREE.DoubleSide }), 0.38, 2.6, 0.03));
    g.children[1].rotation.z = Math.PI / 2; place(shade(g), x, z);
  };
  for (const [x, z] of [[-6.5, 17.5], [6, 17.5]]) if (clear(x, z)) banner(x, z, '#9e1b24');
  for (const f of w.features.filter(q => q.type === 'torii')) for (const s of [-3.7, 3.4]) if (clear(f.x + s, f.z - 0.8)) banner(f.x + s, f.z - 0.8, '#23262f');

  for (const f of w.forts ?? []) if (f.kind === 'tower') banner(f.x0 + 0.35, f.home > 0 ? f.z0 + 0.35 : f.z1 - 0.35, f.home > 0 ? '#9e1b24' : '#23262f');

  // --- stromy ---
  const cone = (rad, H) => new THREE.ConeGeometry(rad, H, 9);
  for (const q of w.trees) {
    const g = new THREE.Group(), s = q.size, colors = q.red ? L.trees.at(-1) : pickOf(L.trees), bark = lambert(L.bamboo ? '#7f8f45' : '#33221a');
    if (L.pines) {
      g.add(mesh(new THREE.CylinderGeometry(0.1 * s, 0.2 * s, 1.4 * s, 7), bark, 0, 0.7 * s, 0));
      [[1.15, 1.5, 1.7], [0.9, 1.35, 2.5], [0.6, 1.15, 3.3]].forEach(([rad, H, y], i) => { g.add(mesh(cone(rad * s, H * s), lambert(colors[i], { flatShading: true }), 0, y * s, 0), mesh(cone(rad * 0.72 * s, H * 0.55 * s), lambert('#e9e3d8', { flatShading: true }), 0, (y + H * 0.27) * s, 0)); });
    } else if (L.bamboo && !q.red) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4, d = i ? 0.3 * s : 0, H = between(3.4, 4.8) * s, x = Math.cos(a) * d, z = Math.sin(a) * d;
        const st = mesh(new THREE.CylinderGeometry(0.05, 0.065, H, 6), lambert(colors[i % 3]), x, H / 2, z); st.rotation.set(between(-0.06, 0.06), 0, between(-0.06, 0.06)); g.add(st);
        const leaf = mesh(new THREE.IcosahedronGeometry(0.55 * s, 0), lambert(colors[(i + 1) % 3], { flatShading: true }), x * 2.4, H * between(0.78, 1), z * 2.4); leaf.scale.set(1.1, 0.5, 1.1); g.add(leaf);
      }
    } else { // sakura / javor: křivý kmen, větve a vrstvené koruny
      const lean = between(-0.16, 0.16), trunk = mesh(new THREE.CylinderGeometry(0.12 * s, 0.27 * s, 2.3 * s, 7), bark, 0, 1.1 * s, 0); trunk.rotation.z = lean; g.add(trunk);
      for (const [a, len] of [[0.9, 1.1], [-0.8, 1.2]]) { const b = mesh(new THREE.CylinderGeometry(0.05 * s, 0.1 * s, len * s, 5), bark, -Math.sin(a) * 0.5 * s, 2.2 * s, 0); b.rotation.z = a; g.add(b); }
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + s, d = i ? (0.5 + (i % 3) * 0.22) * s : 0, rad = (i ? between(0.5, 0.78) : 1) * s;
        const crown = mesh(rough(rad, 1, 0.35), lambert(colors[i % 3], { flatShading: true }), Math.cos(a) * d - lean * 2, (2.45 + (i % 4) * 0.27) * s, Math.sin(a) * d); crown.scale.y = 0.62; g.add(crown);
      }
    }
    g.rotation.y = r() * 6; place(shade(g), q.x, q.z);
    blockers.push({ x: q.x, z: q.z, r: 1.6 * s + 0.4, o: g, min: 0.16 });
  }
  // spadané květy a listí pod stromy
  const litter = [];
  if (!L.snow) for (const q of w.trees) for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 2.1, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (dry(x, z, 0)) litter.push([x, h(x, z) + 0.03, z, between(0.06, 0.11), 0.012, r() * 6, 0, pickOf(q.red ? L.trees.at(-1) : L.trees[0])]); }
  many(new THREE.IcosahedronGeometry(1, 0), plant(), litter);

  // --- okolí za hranicí: les na svazích, hory a slunce ---
  const far = new THREE.Group(); group.add(far);
  const trunks = [], crowns = [];
  for (let i = 0; i < 230; i++) {
    const a = r() * 6.28, d = between(25, 58), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.max(Math.abs(x), Math.abs(z)) < 23.5 || !dry(x, z, 2) || roadDist(x, z) < 2 || (z > 18 && Math.abs(x) < 24 && z < 40)) continue;
    const s = between(0.8, 1.7), y = visual(x, z), tint = pickOf(L.pines ? L.trees[0] : [...L.trees[0], ...L.bush, '#3c4630', '#3c4630']);
    trunks.push([x, y, z, s, 1.6 * s, 0, 0, '#33221a']); crowns.push([x, y + 1.1 * s, z, 1.25 * s, 2.6 * s, r() * 6, 0, tint], [x, y + 2.3 * s, z, 0.85 * s, 2.1 * s, r() * 6, 0, L.snow ? '#ddd6ca' : tint]);
  }
  const post = new THREE.CylinderGeometry(0.1, 0.16, 1, 5); post.translate(0, 0.5, 0);
  const crown = new THREE.ConeGeometry(1, 1, 7); crown.translate(0, 0.5, 0);
  many(post, plant(), trunks); many(crown, plant(), crowns);
  [[92, 15, 0.62, 0], [84, 9.5, 0.4, 9]].forEach(([R, H, mixf, o]) => {
    const p = [], id = [], n = 160;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, u = Math.cos(a) * 3.2 + o, v = Math.sin(a) * 3.2; const y = H * (0.25 + Math.pow(fbm(u * 1.5, v * 1.5), 1.4) * 1.9); p.push(Math.cos(a) * R, -8, Math.sin(a) * R, Math.cos(a) * R, y, Math.sin(a) * R); if (i) { const k = i * 2; id.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id);
    far.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col(L.sky[1]).lerp(col(L.fog), mixf), side: THREE.DoubleSide, fog: false })));
  });
  far.add(mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: L.sun, fog: false }), -26, 17, -100));

  // --- padající květy, listí, sníh ---
  const N = L.snow ? 420 : 240, p = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) p.set([(r() - 0.5) * 44, r() * 8, (r() - 0.5) * 44], i * 3);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const fall = new THREE.Points(pg, new THREE.PointsMaterial({ color: L.fall[0], size: L.fall[2] })); fall.frustumCulled = false; group.add(fall);

  const sky = skyTexture(L.sky); own.push(sky);
  return { ground, far, fall, blockers, visual, sky, fog: L.fog, light: L.light,
    dispose() { for (const o of own) o.dispose(); },
    tick(dt, camera, horizon) {
      far.visible = horizon;
      if (water) { water.material.map.offset.x -= dt * 0.07; water.material.map.offset.y = Math.sin(water.material.map.offset.x * 5) * 0.02; }
      const a = pg.attributes.position;
      for (let i = 0; i < N; i++) { let y = a.getY(i) - dt * L.fall[1] * (0.7 + (i % 5) * 0.15); if (y < 0 || Math.hypot(a.getX(i) - camera.position.x, y - camera.position.y, a.getZ(i) - camera.position.z) < 4) y = 8; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(y * 3 + i) * dt * 0.35); }
      a.needsUpdate = true;
    } };
}
