// Vzhled tvrzí: šikmý kamenný sokl (išigaki), prkenná podlaha, bílá hradba s taškami, schody; u zbořené suť a ohořelé trámy
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { stairBox } from './forts.js';

export function buildFort(f, { L, lambert, mesh, inked, many, noise, r, ground, rockMap }) {
  const g = new THREE.Group(), broken = f.kind === 'broken', W = f.x1 - f.x0, D = f.z1 - f.z0, y0 = f.low - 0.5, H = f.top - y0;
  const between = (a, b) => a + r() * (b - a), pick = l => l[Math.floor(r() * l.length)];
  const stone = lambert(L.stone, { map: rockMap }), dark = lambert('#2a211c'), wood = lambert('#6d4730'), wood2 = lambert('#5d3b28'), plaster = lambert(broken ? '#cfc3ad' : '#e9e0cd'), tiles = lambert(L.snow ? '#d9d4ca' : '#3a3a40'), char = lambert('#241a16');
  const core = new THREE.BoxGeometry(W + 0.3, H, D + 0.3), p = core.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * 0.32); p.setZ(i, p.getZ(i) + Math.sign(p.getZ(i)) * 0.32); }
  core.computeVertexNormals();
  g.add(inked(mesh(core, stone, f.x, y0 + H / 2 - 0.03, f.z)));
  // zdivo z neopracovaných kamenů po celém obvodu
  const blocks = [], tint = () => { const c = new THREE.Color(L.stone).lerp(new THREE.Color(L.rock), r()); return c.multiplyScalar(between(0.8, 1.22)); }, inStair = (x, z) => f.stairs.some(s => { const [a, b, c, e] = stairBox(f, s, 0.2); return x > a - 0.1 && x < b + 0.1 && z > c - 0.6 && z < e; });
  const rows = Math.ceil((H - 0.3) / 0.42);
  for (let k = 0; k < rows; k++) {
    const y = y0 + 0.3 + k * 0.42, lean = 0.15 + 0.32 * (1 - (y - y0) / H);
    for (const [len, at] of [[W, (t) => [f.x0 + t, f.z1 + lean, 0]], [W, (t) => [f.x0 + t, f.z0 - lean, 0]], [D, (t) => [f.x1 + lean, f.z0 + t, Math.PI / 2]], [D, (t) => [f.x0 - lean, f.z0 + t, Math.PI / 2]]])
      for (let t = (k % 2) * 0.35 - 0.1; t < len + 0.1; t += 0.72) { const [x, z, a] = at(Math.max(0, Math.min(len, t + between(-0.06, 0.06)))); if (!inStair(x, z)) blocks.push([x, y, z, between(0.88, 1.08), between(0.85, 1.05), a, between(-0.05, 0.05), tint()]); }
  }
  many(new THREE.BoxGeometry(0.68, 0.39, 0.2), lambert('#ffffff', { flatShading: true }), blocks, true);
  // podlaha
  for (let z = f.z0 + 0.2, i = 0; z < f.z1; z += 0.4, i++) {
    if (broken && noise(i * 1.7 + f.x, 3) < 0.3) continue;
    g.add(mesh(new THREE.BoxGeometry(W - (broken ? between(0, 0.8) : 0), 0.05, 0.36), i % 3 ? wood : wood2, f.x, f.top + 0.005, z));
  }
  // hradba po metru, u zbořené ulámaná
  const top = new THREE.Group(), rub = stone.clone(), base = wood2.clone(), cap = tiles.clone(); g.add(top); // vlastní materiály: před kamerou průsvitní jen hradba
  for (const [ax, az, bx, bz] of f.walls.slice(0, f.edge)) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len)), turn = bz !== az ? Math.PI / 2 : 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, l = len / n, q = broken ? noise(x * 1.3 + 5, z * 1.3) : 1;
      if (broken && q < 0.28) { for (let k = 0; k < 3; k++) { const s = between(0.12, 0.24); top.add(mesh(new THREE.DodecahedronGeometry(s, 0), rub, x + between(-0.4, 0.4), f.top + s * 0.6, z + between(-0.2, 0.2))); } continue; }
      const h = broken ? 0.2 + q * 0.6 : 0.78, part = new THREE.Group(); part.position.set(x, f.top, z); part.rotation.y = turn;
      part.add(inked(mesh(new THREE.BoxGeometry(l, h, 0.16), plaster, 0, h / 2, 0)), mesh(new THREE.BoxGeometry(l + 0.01, 0.16, 0.19), base, 0, 0.08, 0));
      if (!broken || q > 0.62) { const roof = mesh(new THREE.CylinderGeometry(0.2, 0.2, l + 0.02, 3), cap, 0, h + 0.06, 0); roof.rotation.set(0, 0, Math.PI / 2); roof.scale.set(0.62, 1, 1); part.add(roof); if (i % 2) part.add(mesh(new THREE.BoxGeometry(0.13, 0.18, 0.18), dark, 0, h * 0.62, 0)); }
      top.add(part);
    }
  }
  // schody a jejich boky
  for (const s of f.stairs) {
    const [a, b, c, e] = stairBox(f, s), ns = s.dir === 's' || s.dir === 'n', mx = (a + b) / 2, mz = (c + e) / 2, sign = s.dir === 's' || s.dir === 'e' ? 1 : -1, L0 = 3, from = s.dir === 's' ? f.z1 : s.dir === 'n' ? f.z0 : s.dir === 'e' ? f.x1 : f.x0;
    const at = (k, side = 0) => ns ? [mx + side, from + sign * k] : [from + sign * k, mz + side];
    const low = ground(...at(L0)), rise = f.top - low, steps = 7;
    for (let i = 0; i < steps; i++) {
      const k = (i + 0.5) / steps * L0, y = f.top - rise * (i + 0.35) / steps, [x, z] = at(k), th = y - low + 0.5;
      const o = mesh(ns ? new THREE.BoxGeometry(2.86, th, L0 / steps + 0.02) : new THREE.BoxGeometry(L0 / steps + 0.02, th, 2.86), stone, x, y - th / 2, z); g.add(s.rubble ? o : inked(o));
    }
    if (s.rubble) { for (let i = 0; i < 34; i++) { const k = between(0.1, L0 + 0.5), [x, z] = at(k, between(-1.35, 1.35)), sz = between(0.1, 0.26), y = k < L0 ? f.top - rise * k / L0 : low; const o = mesh(new THREE.DodecahedronGeometry(sz, 0), i % 3 ? stone : plaster, x, y - sz * 0.35, z); o.rotation.set(r() * 3, r() * 3, 0); g.add(o); } }
    for (const side of [-1.5, 1.5]) { // šikmé boky
      const [x, z] = at(L0 / 2, side), len = Math.hypot(L0, rise), slope = Math.atan2(rise, L0), o = mesh(new THREE.BoxGeometry(len + 0.1, 0.42, 0.26), stone, x, (f.top + low) / 2 + 0.1, z);
      const wrap = new THREE.Group(); wrap.position.copy(o.position); o.position.set(0, 0, 0); o.rotation.z = -slope; wrap.rotation.y = ns ? (sign > 0 ? -Math.PI / 2 : Math.PI / 2) : (sign > 0 ? 0 : Math.PI); wrap.add(inked(o)); g.add(wrap);
    }
  }
  if (broken) for (let i = 0; i < 4; i++) { // ohořelé trámy
    const o = mesh(new THREE.BoxGeometry(0.14, between(1.2, 2.1), 0.14), char, pick([f.x0, f.x1]) , f.top + 0.5, between(f.z0, f.z1)); o.rotation.set(between(-0.5, 0.5), 0, between(-0.4, 0.4)); g.add(o);
  } else for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]]) { // nárožní sloupky s lucernou
    g.add(mesh(new THREE.BoxGeometry(0.24, 1.25, 0.24), wood2, x, f.top + 0.62, z), mesh(new THREE.BoxGeometry(0.2, 0.24, 0.2), new THREE.MeshBasicMaterial({ color: '#ffcf86' }), x, f.top + 1.36, z), mesh(new THREE.ConeGeometry(0.26, 0.18, 4), tiles, x, f.top + 1.56, z));
  }
  return { group: g, top };
}
