// Postava samuraje: stejná v bitvě i v editoru. Nehybné části jsou slité do jedné sítě, aby jich zvládl telefon dvacet.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

// parts: [geometrie, barva, x, y, z, rx, ry, rz, sx, sy, sz]
function merge(parts) {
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

// Znak klanu otočený dozadu (−z), střed x=0, y, z
function emblem(kind, color, y, z, s = 1) {
  const f = [0, Math.PI, 0], at = (g, x = 0, dy = 0, rz = 0) => [g, color, x * s, y + dy * s, z, f[0], f[1], rz, s, s, s];
  if (kind === 'supiny') return [[0, 0.075], [-0.075, -0.055], [0.075, -0.055]].map(([x, d]) => at(new THREE.CircleGeometry(0.085, 3), x, d, Math.PI / 2));
  if (kind === 'kvet') return [0, 1, 2, 3, 4].map(i => at(disc(0.055, 10), Math.sin(i * 1.257) * 0.085, Math.cos(i * 1.257) * 0.085)).concat([at(disc(0.035, 8))]);
  if (kind === 'kriz') return [at(new THREE.PlaneGeometry(0.08, 0.3)), at(new THREE.PlaneGeometry(0.3, 0.08))];
  if (kind === 'vlna') return [-0.09, 0, 0.09].map(d => at(new THREE.PlaneGeometry(0.3, 0.05), 0, d));
  if (kind === 'hvezda') return [0, 1, 2].map(i => at(new THREE.PlaneGeometry(0.05, 0.32), 0, 0, i * Math.PI / 3));
  return [at(new THREE.RingGeometry(0.085, 0.14, 22)), at(disc(0.045, 12))];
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
  const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const parts = [[cyl(0.26, 0.36, 0.8, 8), A, 0, 0.95], [ball(0.19), skin, 0, 1.53], [box(0.045, 0.02, 0.02), dark, -0.07, 1.545, 0.18], [box(0.045, 0.02, 0.02), dark, 0.07, 1.545, 0.18], [box(0.07, 0.012, 0.02), '#8a5a44', 0, 1.455, 0.175], [box(0.66, 0.14, 0.3), A, 0, 1.28],
    // šňůrování: pásy na dó a na ramenou
    [cyl(0.292, 0.3, 0.035, 8), L, 0, 1.12], [cyl(0.33, 0.337, 0.035, 8), L, 0, 0.86], [box(0.68, 0.03, 0.31), L, 0, 1.22], [cyl(0.335, 0.35, 0.09, 8), dark, 0, 0.72]];
  for (const s of [-1, 1]) parts.push([box(0.2, 0.26, 0.3), A, s * 0.4, 1.2, 0, 0, 0, s * 0.25], [box(0.205, 0.03, 0.305), L, s * 0.42, 1.11, 0, 0, 0, s * 0.25]);
  if (look.helmet === 'kasa') parts.push([new THREE.ConeGeometry(0.35, 0.24, 12), look.hat ?? dark, 0, 1.73], [cyl(0.352, 0.352, 0.015, 12), L, 0, 1.615]);
  else if (look.helmet === 'celenka') parts.push([cyl(0.2, 0.2, 0.06, 12), L, 0, 1.6], [box(0.03, 0.02, 0.3), L, -0.05, 1.56, -0.3, 0.5], [box(0.03, 0.02, 0.26), L, 0.05, 1.56, -0.28, 0.4], [ball(0.17), dark, 0, 1.6, -0.03], [cyl(0.05, 0.05, 0.12, 6), dark, 0, 1.8, -0.06]);
  else {
    parts.push([new THREE.SphereGeometry(0.235, 12, 6, 0, 6.283, 0, 1.6), A, 0, 1.58], [cyl(0.24, 0.36, 0.13, 12), dark, 0, 1.55, -0.03], [box(0.3, 0.02, 0.14), dark, 0, 1.6, 0.25, 0.25], [cyl(0.245, 0.245, 0.03, 12), L, 0, 1.6]);
    if (look.helmet === 'rohata') parts.push([cyl(0.36, 0.46, 0.12, 12), A, 0, 1.47, -0.05], [cyl(0.462, 0.462, 0.02, 12), L, 0, 1.41, -0.05]);
  }
  const top = look.helmet === 'kasa' ? 1.74 : 1.72, gold = '#e3bd62', cz = look.helmet === 'kasa' ? 0.12 : 0.23;
  if (look.crest === 'srpek') parts.push([new THREE.TorusGeometry(0.19, 0.022, 5, 18, Math.PI * 1.15), gold, 0, top + 0.17, cz, 0, 0, Math.PI * 0.925]);
  if (look.crest === 'kriz') parts.push([box(0.05, 0.36, 0.025), gold, 0, top + 0.18, cz], [box(0.24, 0.05, 0.025), gold, 0, top + 0.22, cz]);
  if (look.crest === 'rohy') for (const s of [-1, 1]) parts.push([new THREE.ConeGeometry(0.045, 0.42, 6), gold, s * 0.17, top + 0.18, cz, 0, 0, -s * 0.45]);
  if (look.crest === 'vejir') for (let i = -2; i <= 2; i++) parts.push([box(0.06, 0.32, 0.02), i % 2 ? '#c8323a' : gold, Math.sin(i * 0.33) * 0.16, top + 0.03 + Math.cos(i * 0.33) * 0.16, cz, 0, 0, -i * 0.33]);
  if (look.crest === 'slunce') { parts.push([disc(0.12), gold, 0, top + 0.18, cz]); for (let i = 0; i < 8; i++) parts.push([box(0.03, 0.12, 0.02), gold, Math.sin(i * 0.785) * 0.18, top + 0.18 + Math.cos(i * 0.785) * 0.18, cz, 0, 0, -i * 0.785]); }
  if (look.back === 'plast') parts.push([cyl(0.3, 0.5, 1.02, 10, 1), L, 0, 0.83, -0.12, 0.1, 0, 0, 0.92, 1, 0.55], ...emblem(look.mon, look.monColor === L ? A : look.monColor, 1, -0.405, 1.1));
  else if (look.back === 'prapor') parts.push([cyl(0.018, 0.018, 1.7, 5), dark, 0, 1.7, -0.34], [box(0.42, 0.95, 0.015), L, 0.2, 2.1, -0.34], [box(0.46, 0.02, 0.02), dark, 0.2, 2.58, -0.34], ...emblem(look.mon, look.monColor === L ? A : look.monColor, 2.15, -0.36, 1).map(p => { p[2] += 0.2; return p; }));
  else if (look.mon) parts.push(...emblem(look.mon, look.monColor, 1.03, -0.34, 0.95));
  const torso = new THREE.Mesh(merge(parts), vc());
  if (ink) torso.add(new THREE.LineSegments(new THREE.EdgesGeometry(torso.geometry, 40), new THREE.LineBasicMaterial({ color: 0x1c130d, transparent: true, opacity: 0.6 })));
  const leg = x => { const g = new THREE.Group(); g.position.set(x, 0.62, 0); g.add(new THREE.Mesh(merge([[box(0.17, 0.62, 0.19), dark, 0, -0.31], [box(0.185, 0.24, 0.205), A, 0, -0.42], [box(0.18, 0.07, 0.27), '#3a2a1e', 0, -0.6, 0.04]]), vc())); return g; };
  const armOf = x => { // ruka otočná v rameni, dlaň na konci
    const arm = new THREE.Group(), hand = new THREE.Group(); arm.position.set(x, 1.3, 0); hand.position.y = -0.56;
    arm.add(new THREE.Mesh(merge([[cyl(0.085, 0.07, 0.52, 6), A, 0, -0.27], [cyl(0.082, 0.082, 0.04, 6), L, 0, -0.42], [ball(0.075, 6), skin, 0, -0.56]]), vc()), hand);
    return { arm, hand };
  };
  const legs = [leg(-0.14), leg(0.14)], arms = [armOf(-0.38), armOf(0.38)]; // [pravá, levá]
  body.add(torso, ...legs, ...arms.map(a => a.arm));
  body.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.add(body);
  return { root, body, arms, legs, torso };
}
