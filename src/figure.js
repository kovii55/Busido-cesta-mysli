// Postava samuraje: stejná v bitvě i v editoru. Nehybné části jsou slité do jedné sítě, aby jich zvládl telefon dvacet.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

export const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
// parts: [geometrie, barva, x, y, z, rx, ry, rz, sx, sy, sz]
export function merge(parts) {
  const pos = [], nor = [], colr = [], c = new THREE.Color(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const [geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal;
    M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)); N.getNormalMatrix(M);
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(M); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); nor.push(v.x, v.y, v.z);
      colr.push(c.r, c.g, c.b);
    }
    geo.dispose(); if (g !== geo) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return out;
}
const box = (a, b, c) => new THREE.BoxGeometry(a, b, c), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, n = 10) => new THREE.SphereGeometry(r, n, Math.max(5, n - 3)), disc = (r, n = 20) => new THREE.CircleGeometry(r, n);

// Znak klanu jako obtisk: tvar kolem (0,0), potom se přitiskne na záda, na plášť nebo na praporec
const strip = (w, h) => new THREE.PlaneGeometry(w, h, w > h ? 8 : 1, w > h ? 1 : 8);
function emblem(kind, color) {
  const at = (g, x = 0, y = 0, rz = 0) => [g, color, x, y, 0, 0, 0, rz];
  if (kind === 'supiny') return [[0, 0.075], [-0.075, -0.055], [0.075, -0.055]].map(([x, y]) => at(new THREE.CircleGeometry(0.085, 3), x, y, Math.PI / 2));
  if (kind === 'kvet') return [0, 1, 2, 3, 4].map(i => at(disc(0.055, 10), Math.sin(i * 1.257) * 0.085, Math.cos(i * 1.257) * 0.085)).concat([at(disc(0.035, 8))]);
  if (kind === 'kriz') return [at(strip(0.08, 0.3)), at(strip(0.3, 0.08))];
  if (kind === 'vlna') return [-0.09, 0, 0.09].map(d => at(strip(0.28, 0.05), 0, d));
  if (kind === 'sipy') return [-1, 1].flatMap(s => [at(strip(0.035, 0.3), 0, 0, s * Math.PI / 4), at(new THREE.CircleGeometry(0.05, 3), s * -0.115, 0.115, Math.PI / 2 + s * Math.PI / 4)]);
  if (kind === 'hvezda') return [0, 1, 2].map(i => at(strip(0.05, 0.32), 0, 0, i * Math.PI / 3));
  return [at(new THREE.RingGeometry(0.085, 0.14, 22)), at(disc(0.045, 12))];
}
// Přitiskne znak na zadní stranu sítě: každý vrchol leží těsně nad povrchem, takže nic nevisí ve vzduchu
function stamp(target, art, x0, y0, s) {
  const p = art.attributes.position, q = target.attributes.position, V = i => [q.getX(i), q.getY(i), q.getZ(i)], tris = [];
  for (let i = 0; i < q.count; i += 3) {
    const [a, b, c] = [V(i), V(i + 1), V(i + 2)];
    if (Math.min(a[2], b[2], c[2]) < 0 && Math.max(a[1], b[1], c[1]) > y0 - 0.3 && Math.min(a[1], b[1], c[1]) < y0 + 0.3) tris.push([a, b, c]);
  }
  for (let i = 0; i < p.count; i++) {
    const x = x0 - p.getX(i) * s, y = y0 + p.getY(i) * s;
    let z = 0;
    for (const [a, b, c] of tris) {
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      if (u >= -0.001 && v >= -0.001 && u + v <= 1.001) z = Math.min(z, u * a[2] + v * b[2] + (1 - u - v) * c[2]);
    }
    p.setXYZ(i, x, y, z - 0.012);
  }
  art.computeVertexNormals();
  return art;
}
function join(a, b) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], 3));
  a.dispose(); b.dispose(); return g;
}

export function weaponMesh(type) {
  const g = new THREE.Group(), wood = mat('#3b2618'), steel = mat('#cfd3d6');
  const rod = (len, r, m, y = 0) => mesh(cyl(r, r, len, 6), m, 0, y, 0);
  if (type === 'jari') g.add(rod(2.6, 0.035, wood), mesh(new THREE.ConeGeometry(0.08, 0.36, 4), steel, 0, 1.46, 0));
  else if (type === 'nagae') g.add(rod(3.5, 0.032, mat('#5a2020'), 0.35), mesh(new THREE.ConeGeometry(0.07, 0.3, 4), steel, 0, 2.24, 0));
  else if (type === 'naginata') g.add(rod(2, 0.035, wood), mesh(box(0.11, 0.55, 0.03), steel, 0.03, 1.25, 0));
  else if (type === 'katana') g.add(rod(0.3, 0.035, wood, -0.1), mesh(box(0.05, 0.85, 0.02), steel, 0, 0.45, 0), mesh(cyl(0.08, 0.08, 0.03, 10), mat('#b08d3c'), 0, 0.05, 0));
  else if (type === 'wakizasi') g.add(rod(0.22, 0.035, mat('#7a1f26'), -0.08), mesh(box(0.05, 0.5, 0.02), steel, 0, 0.28, 0));
  else if (type === 'odaci') g.add(rod(0.45, 0.04, wood, -0.2), mesh(box(0.08, 1.4, 0.03), steel, 0, 0.7, 0));
  else if (type === 'kanabo') g.add(rod(0.4, 0.05, wood, -0.2), rod(0.9, 0.11, mat('#2a2420'), 0.45));
  else if (type === 'kusarigama') {
    const blade = mesh(new THREE.TorusGeometry(0.2, 0.025, 4, 10, 2), steel, -0.05, 0.42, 0); blade.rotation.z = 0.3;
    g.add(rod(0.6, 0.035, wood, 0.1), blade);
    for (let i = 0; i < 6; i++) g.add(mesh(new THREE.TorusGeometry(0.04, 0.012, 4, 7), mat('#6d7075'), 0.02 * i, -0.24 - i * 0.075, 0));
    g.add(mesh(ball(0.07, 7), mat('#3a3d42'), 0.12, -0.72, 0));
  } else if (type === 'suriken') g.add(starMesh(0.7));
  else if (type === 'jumi') { // luk: oblouk vyklenutý dopředu a tětiva
    const b = mesh(new THREE.TorusGeometry(0.75, 0.03, 5, 16, Math.PI * 0.8), wood); b.rotation.set(0, -Math.PI / 2, -Math.PI * 0.4, 'YXZ'); b.position.z = -0.6; g.add(b, mesh(cyl(0.006, 0.006, 1.43, 4), steel, 0, 0, -0.37)); }
  else if (type === 'teppo') g.add(mesh(box(0.09, 0.12, 0.6), wood, 0, 0, -0.1), mesh(box(0.06, 0.06, 0.95), mat('#1d1b1a'), 0, 0.08, 0.35));
  else if (type === 'tate') g.add(mesh(merge([[box(0.95, 1.25, 0.1), '#6b4a2c'], [box(0.97, 0.08, 0.13), '#2a1c12', 0, 0.35], [box(0.97, 0.08, 0.13), '#2a1c12', 0, -0.35], [disc(0.17), '#e9d9b4', 0, 0, 0.06]]), new THREE.MeshLambertMaterial({ vertexColors: true }), 0.15, 0, 0.15));
  return g;
}
export function starMesh(s = 1) {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: '#c3cad2' });
  for (const a of [0, Math.PI / 4]) { const b = mesh(box(0.3 * s, 0.02, 0.09 * s), m); b.rotation.y = a * 2; g.add(b); }
  return g;
}

export function makeFigure(look, { ink = false } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(), skin = '#d8ab82', dark = '#1d1512', A = look.armor, L = look.lace;
  const gold = '#e3bd62', steel = '#aeb4b8', open = (rt, rb, h, from, len, n = 14) => new THREE.CylinderGeometry(rt, rb, h, n, 1, true, from, len);
  const parts = [[ball(0.19, 12), skin, 0, 1.53], [box(0.045, 0.02, 0.02), dark, -0.07, 1.545, 0.18], [box(0.045, 0.02, 0.02), dark, 0.07, 1.545, 0.18], [box(0.07, 0.012, 0.02), '#8a5a44', 0, 1.455, 0.175]];
  if (look.civil) parts.push([cyl(0.2, 0.3, 0.72, 10), A, 0, 1.02], [cyl(0.29, 0.38, 0.62, 10), A, 0, 0.4], [cyl(0.292, 0.3, 0.09, 10), L, 0, 0.78], [box(0.52, 0.13, 0.26), A, 0, 1.3], [box(0.035, 0.32, 0.02), L, -0.06, 1.22, 0.225, -0.12, 0, 0.35], [box(0.035, 0.32, 0.02), L, 0.06, 1.22, 0.225, -0.12, 0, -0.35]);
  else {
    parts.push([cyl(0.26, 0.36, 0.8, 8), A, 0, 0.95], [box(0.66, 0.14, 0.3), A, 0, 1.28],
      // šňůrování: pásy na dó a na ramenou
      [cyl(0.292, 0.3, 0.035, 8), L, 0, 1.12], [cyl(0.33, 0.337, 0.035, 8), L, 0, 0.86], [box(0.68, 0.03, 0.31), L, 0, 1.22], [cyl(0.335, 0.35, 0.09, 8), dark, 0, 0.72]);
    for (const s of [-1, 1]) parts.push([box(0.2, 0.26, 0.3), A, s * 0.4, 1.2, 0, 0, 0, s * 0.25], [box(0.205, 0.03, 0.305), L, s * 0.42, 1.11, 0, 0, 0, s * 0.25]);
  }
  // vlasy vzadu a na temeni, obličej zůstává volný
  const hair = c => [[new THREE.SphereGeometry(0.203, 14, 6, 0, 6.283, 0, 1.05), c, 0, 1.535], [new THREE.SphereGeometry(0.205, 10, 8, Math.PI, Math.PI, 0.7, 1.35), c, 0, 1.535, -0.004]];
  const kabuto = look.helmet === 'kabuto' || look.helmet === 'rohata';
  if (look.helmet === 'kasa') parts.push(...hair(look.hair ?? dark), [new THREE.ConeGeometry(0.35, 0.24, 14), look.hat ?? dark, 0, 1.74], [cyl(0.352, 0.352, 0.015, 14), L, 0, 1.625]);
  else if (look.helmet === 'celenka') { // hačimaki: pásek těsně kolem čela, plech vpředu, uzel a dva cípy vzadu, drdol
    parts.push(...hair(look.hair ?? dark), [open(0.196, 0.207, 0.05, 0, 6.283, 18), L, 0, 1.61], [box(0.15, 0.052, 0.016), steel, 0, 1.612, 0.2, -0.16], [box(0.012, 0.03, 0.02), gold, 0, 1.612, 0.206, -0.16],
      [ball(0.032, 7), L, 0, 1.605, -0.21], [box(0.045, 0.2, 0.012), L, -0.035, 1.515, -0.235, 0.22, 0, -0.2], [box(0.045, 0.25, 0.012), L, 0.03, 1.49, -0.24, 0.24, 0, 0.14],
      [cyl(0.036, 0.05, 0.07, 8), look.hair ?? dark, 0, 1.745, -0.05, -0.35], [cyl(0.026, 0.026, 0.02, 8), L, 0, 1.762, -0.057, -0.35], [cyl(0.04, 0.03, 0.09, 8), look.hair ?? dark, 0, 1.79, -0.03, 0.9]);
  } else if (look.helmet === 'vlasy') parts.push(...hair(look.hair ?? dark), [ball(0.065, 8), look.hair ?? dark, 0, 1.74, -0.09], [cyl(0.03, 0.03, 0.02, 8), L, 0, 1.71, -0.075, -0.7]);
  else if (kabuto) { // miska končí nad čelem, kšilt trčí dopředu, plátový límec kryje jen boky a týl
    parts.push([new THREE.SphereGeometry(0.226, 16, 7, 0, 6.283, 0, 1.45), A, 0, 1.605], [open(0.226, 0.23, 0.035, 0, 6.283, 18), L, 0, 1.632], [cyl(0.028, 0.034, 0.03, 8), gold, 0, 1.838]);
    for (let i = 0; i < 4; i++) parts.push([new THREE.TorusGeometry(0.227, 0.007, 4, 14, Math.PI), dark, 0, 1.612, 0, 0, i * Math.PI / 4]);
    parts.push([new THREE.CylinderGeometry(0.228, 0.325, 0.03, 12, 1, false, -0.95, 1.9), dark, 0, 1.628, 0.012], [new THREE.CylinderGeometry(0.326, 0.329, 0.008, 12, 1, false, -0.95, 1.9), gold, 0, 1.61, 0.012]);
    const big = look.helmet === 'rohata', rows = big ? 4 : 3, wide = big ? 0.062 : 0.04;
    for (let i = 0; i < rows; i++) {
      const rt = 0.232 + i * wide, y = 1.605 - i * 0.052, gap = 1.0 + i * 0.06;
      parts.push([open(rt, rt + wide + 0.012, 0.062, gap, 6.283 - 2 * gap), i % 2 ? dark : A, 0, y], [open(rt + wide + 0.012, rt + wide + 0.014, 0.014, gap, 6.283 - 2 * gap), L, 0, y - 0.034]);
    }
    for (const s of [-1, 1]) parts.push([box(big ? 0.1 : 0.07, big ? 0.13 : 0.1, 0.018), A, s * (big ? 0.265 : 0.245), 1.6, 0.15, 0, s * 0.75], [disc(big ? 0.03 : 0.022, 10), gold, s * (big ? 0.272 : 0.25), 1.6, 0.163, 0, s * 0.75]);
  }
  // hřeben (maedate) vyrůstá z držáku připevněného k čelu přilby
  const [cy, cz] = look.helmet === 'kasa' ? [1.725, 0.2] : look.helmet === 'celenka' ? [1.625, 0.215] : [1.665, 0.222];
  if (look.crest && look.crest !== 'none') parts.push([box(0.075, 0.06, 0.035), gold, 0, cy, cz - 0.008], [box(0.03, 0.075, 0.02), gold, 0, cy + 0.045, cz]);
  const by = cy + 0.05;
  if (look.crest === 'srpek') { const R = 0.18; parts.push([new THREE.TorusGeometry(R, 0.024, 6, 22, Math.PI * 1.15), gold, 0, by + R, cz, 0, 0, Math.PI * 0.925, 1, 1, 0.6]); for (const s of [-1, 1]) { const a = 0.075 * Math.PI; parts.push([new THREE.ConeGeometry(0.024, 0.1, 6), gold, s * (R * Math.cos(a) - 0.012), by + R + R * Math.sin(a) + 0.045, cz, 0, 0, s * 0.27, 1, 1, 0.6]); } }
  if (look.crest === 'kriz') parts.push([box(0.045, 0.32, 0.022), gold, 0, by + 0.15, cz], [box(0.22, 0.045, 0.022), gold, 0, by + 0.19, cz]);
  if (look.crest === 'rohy') for (const s of [-1, 1]) { // dvě ploché větve z držáku: nejdřív do stran, potom vzhůru
    let x = s * 0.02, y = by - 0.02;
    for (const [a, len, r0, r1] of [[1.05, 0.13, 0.034, 0.032], [0.62, 0.14, 0.032, 0.026], [0.18, 0.17, 0.026, 0.004]]) {
      const dx = Math.sin(a) * len * s, dy = Math.cos(a) * len;
      parts.push([cyl(r1, r0, len * 1.06, 7), gold, x + dx / 2, y + dy / 2, cz, 0, 0, -s * a, 1, 1, 0.45]); x += dx; y += dy;
    }
  }
  if (look.crest === 'vejir') for (let i = -2; i <= 2; i++) parts.push([cyl(0.052, 0.012, 0.3, 4), i % 2 ? '#c8323a' : gold, Math.sin(i * 0.36) * 0.15, by - 0.03 + Math.cos(i * 0.36) * 0.15, cz + Math.abs(i) * 0.002, 0, 0, -i * 0.36, 1, 1, 0.22]);
  if (look.crest === 'plamen') for (const [x, h, w, lean] of [[0, 0.34, 0.05, 0], [-0.075, 0.24, 0.042, 0.3], [0.075, 0.24, 0.042, -0.3], [-0.13, 0.15, 0.034, 0.65], [0.13, 0.15, 0.034, -0.65]]) parts.push([new THREE.ConeGeometry(w, h, 7), x ? gold : '#c8323a', x, by - 0.02 + h / 2 - Math.abs(x) * 0.15, cz + (x ? 0 : 0.006), 0, 0, lean, 1, 1, 0.35]);
  if (look.crest === 'vazka') { // vážka couvat neumí, proto ji samurajové nosili pro štěstí
    parts.push([cyl(0.017, 0.01, 0.26, 6), gold, 0, by + 0.09, cz], [ball(0.032, 8), gold, 0, by + 0.235, cz], [ball(0.016, 6), '#c8323a', -0.022, by + 0.25, cz + 0.018], [ball(0.016, 6), '#c8323a', 0.022, by + 0.25, cz + 0.018]);
    for (const s of [-1, 1]) for (const [y, a, len] of [[0.19, 0.22, 0.2], [0.14, -0.12, 0.17]]) parts.push([ball(1, 10), '#e9dcb8', s * (0.02 + Math.cos(a) * len / 2), by + y + Math.sin(a) * len / 2, cz, 0, 0, s * a, len / 2, 0.026, 0.006]);
  }
  if (look.crest === 'slunce') { const y = by + 0.17; parts.push([cyl(0.1, 0.1, 0.022, 20), gold, 0, y, cz, Math.PI / 2]); for (let i = 0; i < 12; i++) parts.push([new THREE.ConeGeometry(0.022, 0.09, 4), gold, Math.sin(i * 0.5236) * 0.142, y + Math.cos(i * 0.5236) * 0.142, cz, 0, 0, -i * 0.5236, 1, 1, 0.45]); }
  const flag = look.back === 'prapor', cape = look.back === 'plast', ink2 = look.monColor === L ? A : look.monColor;
  if (cape) parts.push([cyl(0.3, 0.5, 1.02, 14, 1), L, 0, 0.83, -0.16, 0.12, 0, 0, 0.95, 1, 0.62], [box(0.5, 0.05, 0.1), L, 0, 1.33, -0.17]);
  if (flag) parts.push([box(0.12, 0.3, 0.09), dark, 0, 1.12, -0.29], [cyl(0.018, 0.018, 1.62, 6), dark, 0, 1.76, -0.34], [box(0.42, 0.95, 0.015), L, 0.215, 2.08, -0.34], [box(0.46, 0.022, 0.022), dark, 0.21, 2.56, -0.34]);
  let shell = merge(parts);
  if (look.mon && !look.civil) shell = join(shell, stamp(shell, merge(emblem(look.mon, cape || flag ? ink2 : look.monColor)), flag ? 0.215 : 0, flag ? 2.12 : cape ? 1.02 : 1.0, flag ? 1 : cape ? 1.05 : 0.8));
  const torso = new THREE.Mesh(shell, vc());
  if (ink) torso.add(new THREE.LineSegments(new THREE.EdgesGeometry(torso.geometry, 40), new THREE.LineBasicMaterial({ color: 0x1c130d, transparent: true, opacity: 0.6 })));
  const pants = look.civil ? '#3a2f28' : A;
  const leg = x => { // stehno otočné v kyčli, holeň v koleni
    const g = new THREE.Group(), shin = new THREE.Group(); g.position.set(x, HIP, 0); shin.position.y = -HIP / 2;
    g.add(new THREE.Mesh(merge([[box(0.17, 0.33, 0.19), dark, 0, -0.155]]), vc()), shin);
    shin.add(new THREE.Mesh(merge([[box(0.17, 0.31, 0.19), dark, 0, -0.155], [box(0.185, 0.25, 0.205), pants, 0, -0.105], [box(0.18, 0.07, 0.27), '#3a2a1e', 0, -0.29, 0.04]]), vc())); g.userData.shin = shin; return g;
  };
  const armOf = x => { // ruka otočná v rameni, dlaň na konci
    const arm = new THREE.Group(), hand = new THREE.Group(); arm.position.set(x, 1.3, 0); hand.position.y = -0.56;
    arm.add(new THREE.Mesh(merge([[cyl(0.085, 0.07, 0.52, 6), A, 0, -0.27], [cyl(0.082, 0.082, 0.04, 6), L, 0, -0.42], [ball(0.075, 6), skin, 0, -0.56]]), vc()), hand);
    return { arm, hand };
  };
  const legs = [leg(-0.14), leg(0.14)], arms = [armOf(-0.38), armOf(0.38)]; // [pravá, levá]
  const upper = new THREE.Group(); upper.add(torso, ...arms.map(a => a.arm)); // trup s rukama se umí předklonit v pase
  body.add(upper, ...legs);
  body.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.add(body);
  return { root, body, upper, arms, legs, torso };
}

const HIP = 0.62;
// Polohy nohou: [klesnutí boků, stehno a holeň pravé, stehno a holeň levé, předklon trupu]
export const STANCE = {
  podrep: [0.38, 0.74, 0.78, -1.82, 1.82, 0.42], // přikrčený: jedno koleno u země, druhá noha před tělem
  kleci: [0.3, 0.06, 1.46, 0.06, 1.46, 0.08], sedi: [0.5, -1.42, 2.95, -1.42, 2.95, 0.04],
  svazany: [0.5, -1.42, 2.95, -1.42, 2.95, 0.2], raneny: [0.53, -1.5, 0.3, -1.25, 0.95, 0.28],
};
// k = 0 stojí, 1 = plně v poloze; step = výkyv nohou při chůzi v podřepu
export function bend(v, stance, k, step = 0) {
  const [drop, a, b, c, d, lean] = STANCE[stance] ?? STANCE.podrep, [r, l] = v.legs, q = lean * k;
  v.upper.rotation.x = q; v.upper.position.set(0, HIP * (1 - Math.cos(q)), -HIP * Math.sin(q));
  for (const [leg, t, s, dir] of [[r, a, b, 1], [l, c, d, -1]]) { leg.rotation.x = leg.rotation.x * (1 - k) + (t + step * dir * 0.35) * k; leg.userData.shin.rotation.x = s * k; }
  return drop * k;
}
