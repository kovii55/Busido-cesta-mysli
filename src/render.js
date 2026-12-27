// 3D zobrazení a dvě kamery. Jen čte stav simulace.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { rng, HALF } from './terrain.js';
import { WEAPONS, seenByTeam } from './sim.js';
import { markNo } from './planner.js';
import { NAMES } from './plan.js';

const col = c => new THREE.Color(c);
const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const inked = o => { o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), new THREE.LineBasicMaterial({ color: 0x1c130d }))); return o; };
const PATH_COLORS = { velitel: 0xf0d9a0, hattori: 0x8fc7b5, takeda: 0xf08a7a };

export function createView(canvas, labelLayer) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = col('#4e3d2b');
  scene.fog = new THREE.Fog('#4e3d2b', 30, 85);
  scene.add(new THREE.HemisphereLight(0xffe6c4, 0x2a2018, 1.5));
  const sun = new THREE.DirectionalLight(0xffb37a, 1.3); sun.position.set(-15, 18, 10); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);
  const cam = { mode: 'follow', who: 'velitel', dist: 9, want: 9, yaw: 0, pitch: 0.35, topDist: 38, topWant: 38, pan: { x: 0, z: 7 }, plan: { zoom: 1, x: 0, z: 0 } };
  let ground = null, lastSim = null, onTap = null;
  const raycaster = new THREE.Raycaster();
  let worldGroup = new THREE.Group(), actors = new THREE.Group(), overlay = new THREE.Group(), petals, views = {}, labels = {}, places = [];
  let blockers = [];
  scene.add(worldGroup, actors, overlay);
  const fxMeshes = new Map();

  function weaponMesh(type) {
    const g = new THREE.Group(), wood = mat('#3b2618'), steel = mat('#cfd3d6');
    const rod = (len, r, m, y = 0) => mesh(new THREE.CylinderGeometry(r, r, len, 6), m, 0, y, 0);
    if (type === 'jari') g.add(rod(2.6, 0.035, wood), mesh(new THREE.ConeGeometry(0.08, 0.36, 4), steel, 0, 1.46, 0));
    else if (type === 'naginata') g.add(rod(2, 0.035, wood), mesh(new THREE.BoxGeometry(0.11, 0.55, 0.03), steel, 0.03, 1.25, 0));
    else if (type === 'katana') g.add(rod(0.3, 0.035, wood, -0.1), mesh(new THREE.BoxGeometry(0.05, 0.85, 0.02), steel, 0, 0.45, 0));
    else if (type === 'odaci') g.add(rod(0.45, 0.04, wood, -0.2), mesh(new THREE.BoxGeometry(0.08, 1.4, 0.03), steel, 0, 0.7, 0));
    else if (type === 'kanabo') g.add(rod(0.4, 0.05, wood, -0.2), rod(0.9, 0.11, mat('#2a2420'), 0.45));
    else if (type === 'jumi') { // luk: oblouk vyklenutý dopředu a tětiva
      const b = mesh(new THREE.TorusGeometry(0.75, 0.03, 5, 16, Math.PI * 0.8), wood); b.rotation.set(0, -Math.PI / 2, -Math.PI * 0.4, 'YXZ'); b.position.z = -0.6; g.add(b, mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.43, 4), steel, 0, 0, -0.37)); }
    else if (type === 'teppo') g.add(mesh(new THREE.BoxGeometry(0.09, 0.12, 0.6), wood, 0, 0, -0.1), mesh(new THREE.BoxGeometry(0.06, 0.06, 0.95), mat('#1d1b1a'), 0, 0.08, 0.35));
    else if (type === 'tate') { g.add(inked(mesh(new THREE.BoxGeometry(0.95, 1.25, 0.1), mat('#6b4a2c'), 0.15, 0, 0.15))); }
    return g;
  }

  function arrowMesh() {
    const g = new THREE.Group(), wood = new THREE.MeshBasicMaterial({ color: '#f1e4c9' });
    const shaft = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 5), wood); shaft.rotation.x = Math.PI / 2;
    const tip = mesh(new THREE.ConeGeometry(0.06, 0.18, 5), new THREE.MeshBasicMaterial({ color: '#8d949c' }), 0, 0, 0.55); tip.rotation.x = Math.PI / 2;
    const red = new THREE.MeshBasicMaterial({ color: '#c82d38' });
    g.add(shaft, tip, mesh(new THREE.BoxGeometry(0.14, 0.01, 0.2), red, 0, 0, -0.42), mesh(new THREE.BoxGeometry(0.01, 0.14, 0.2), red, 0, 0, -0.42));
    return g;
  }

  // Ruka otočná v rameni, dlaň na konci
  function armMesh(x, sleeve, skin) {
    const arm = new THREE.Group(); arm.position.set(x, 1.3, 0);
    const hand = new THREE.Group(); hand.position.y = -0.56;
    hand.add(mesh(new THREE.SphereGeometry(0.075, 6, 5), skin));
    arm.add(mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.52, 6), sleeve, 0, -0.27, 0), hand);
    return { arm, hand };
  }

  const ease = p => 1 - (1 - p) * (1 - p);
  const mix = (a, b, p) => a + (b - a) * p;
  // x otočení ruky: záporné = dopředu. weapon = výsledný sklon zbraně (kladný = dopředu).
  function pose(sim, u, v, walking) {
    const age = sim.t - u.atk, swing = Math.sin(sim.t * 11) * (walking ? 0.55 : 0);
    let ra = -0.35 - swing * 0.4, la = -0.2 + swing * 0.5, raz = 0, laz = 0, tilt = 0.45, push = 0, lean = 0;
    const dur = u.weapon === 'kanabo' || u.weapon === 'odaci' ? 0.65 : 0.45;
    const p = age >= 0 && age < dur ? age / dur : -1;
    switch (u.weapon) {
      case 'jari':
        tilt = 0.35; la = ra - 0.3; laz = 0.5;
        if (p >= 0) { const t = Math.sin(Math.PI * Math.min(1, p * 1.2)); tilt = 1.55; ra = mix(-0.2, -1.5, t); la = mix(-0.6, -1.6, t); push = t * 0.9; lean = t * 0.25; }
        else if (u.lockId || u.status?.startsWith('Léčka')) { tilt = 1.35; ra = -0.6; la = -0.9; }
        break;
      case 'katana': case 'naginata': case 'odaci': case 'kanabo':
        if (u.weapon !== 'katana') { la = ra - 0.25; laz = 0.55; }
        if (p >= 0) {
          const k = p < 0.35 ? 0 : ease((p - 0.35) / 0.65), up = Math.min(1, p / 0.35);
          ra = p < 0.35 ? mix(-0.35, -2.8, up) : mix(-2.8, -0.5, k);
          tilt = p < 0.35 ? mix(0.45, -0.8, up) : mix(-0.8, 2.3, k);
          raz = u.weapon === 'katana' || u.weapon === 'naginata' ? mix(-0.5, 0.6, k) : 0;
          if (u.weapon !== 'katana') { la = ra; laz = 0.45; }
          lean = k * 0.3;
        }
        break;
      case 'jumi': { // levá drží luk, pravá natahuje tětivu
        const draw = Math.min(1, u.aim / 0.6);
        if (u.aim > 0 || (age >= 0 && age < 0.5)) { la = -1.57; ra = mix(-1.55, -1.0, draw); raz = -draw * 0.5; }
        else la = -0.5 + swing * 0.3;
        tilt = 0; break;
      }
      case 'teppo': {
        const aiming = u.aim > 0 || (age >= 0 && age < 0.6);
        ra = aiming ? -1.25 : -0.7; la = aiming ? -1.5 : -0.9; laz = 0.45; tilt = aiming ? 0 : -0.55;
        if (age >= 0 && age < 0.35) { const kick = 1 - age / 0.35; ra -= kick * 0.3; tilt = -kick * 0.45; lean = -kick * 0.15; }
        break;
      }
      case 'tate':
        la = -1.1; tilt = 0;
        if (p >= 0) { const t = Math.sin(Math.PI * p); la = -1.1 - t * 0.6; lean = t * 0.3; }
        break;
    }
    const [r, l] = v.arms, holder = u.weapon === 'jumi' || u.weapon === 'tate' ? l : r;
    r.arm.rotation.set(ra, 0, raz); l.arm.rotation.set(la, 0, laz);
    if (v.weapon.parent !== holder.hand) holder.hand.add(v.weapon);
    const armX = holder === r ? ra : la;
    v.weapon.rotation.set(tilt - armX, 0, -holder.arm.rotation.z);
    v.weapon.position.set(0, 0, 0);
    if (push) v.weapon.position.set(0, Math.cos(armX + tilt - armX) * push, Math.sin(tilt) * push).applyAxisAngle(new THREE.Vector3(1, 0, 0), -armX);
    v.legs[0].rotation.x = swing; v.legs[1].rotation.x = -swing;
    if (u.hp > 0) v.body.rotation.x = lean;
  }

  function soldier(u) {
    const root = new THREE.Group(), body = new THREE.Group();
    const armor = mat(u.team === 'ally' ? '#8e2226' : '#242a36'), skin = mat('#d8ab82'), dark = mat('#1d1512');
    const leg = x => { const g = new THREE.Group(); g.position.set(x, 0.62, 0); g.add(mesh(new THREE.BoxGeometry(0.16, 0.62, 0.18), dark, 0, -0.31, 0)); return g; };
    const legs = [leg(-0.14), leg(0.14)];
    const arms = [armMesh(-0.38, armor, skin), armMesh(0.38, armor, skin)]; // [pravá, levá]
    const torso = inked(mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.8, 7), armor.clone(), 0, 0.95, 0));
    body.add(torso, ...legs, ...arms.map(a => a.arm),
      mesh(new THREE.SphereGeometry(0.19, 10, 8), skin, 0, 1.53, 0),
      mesh(new THREE.ConeGeometry(0.33, 0.24, 10), dark, 0, 1.73, 0),
      mesh(new THREE.BoxGeometry(0.66, 0.14, 0.3), armor, 0, 1.28, 0));
    root.add(body);
    actors.add(root);
    const el = document.createElement('div'); el.className = 'label ' + u.team; labelLayer.append(el);
    labels[u.id] = el;
    views[u.id] = { root, body, arms, legs, torso, weapon: null, type: null, cone: null, px: u.x, pz: u.z, walk: 0 };
  }

  function setWorld(sim) {
    const w = sim.world, r = rng(w.seed + 3);
    for (const g of [worldGroup, actors, overlay]) { g.traverse(o => o.geometry?.dispose()); g.clear(); }
    labelLayer.innerHTML = ''; views = {}; labels = {}; places = []; blockers = [];
    for (const m of fxMeshes.values()) scene.remove(m);
    fxMeshes.clear();
    const geo = new THREE.PlaneGeometry(52, 52, 156, 156); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colors = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = w.height(x, z);
      pos.setY(i, y);
      const c = col('#6e573e').lerp(col('#8a7050'), Math.min(1, Math.max(0, y / 2)));
      if (y > 2.2) c.lerp(col('#8d8478'), Math.min(1, (y - 2.2) / 2)); // skalnaté vrcholy
      const band = Math.abs(((y * 2.5 + 100.5) % 1) - 0.5);
      if (y > 0.12 && band < 0.07) c.multiplyScalar(0.62); // vrstevnice
      if (y < -0.12) c.set('#43342a');
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) c.multiplyScalar(0.72);
      c.multiplyScalar(0.94 + r() * 0.1);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
    ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    worldGroup.add(ground);
    const at = (o, x, z, dy = 0) => { o.position.set(x, w.height(x, z) + dy, z); worldGroup.add(o); return o; };
    if (w.river) {
      for (let x = -26; x < 26; x += 0.5) {
        const a = w.riverZ(x), b = w.riverZ(x + 0.5);
        const s = mesh(new THREE.BoxGeometry(Math.hypot(0.5, b - a) + 0.05, 0.05, w.river.w * 2), mat('#2f4a52', { transparent: true, opacity: 0.9 }), x + 0.25, -0.27, (a + b) / 2);
        s.rotation.y = -Math.atan2(b - a, 0.5); worldGroup.add(s);
      }
      for (const c of w.crossings) {
        const zc = w.riverZ(c.x);
        if (c.type === 'bridge') {
          for (let dz = -2.8; dz <= 2.81; dz += 0.4) at(inked(mesh(new THREE.BoxGeometry(c.half * 2, 0.1, 0.36), mat('#7a3326'))), c.x, zc + dz, 0.05);
          for (const sx of [-1, 1]) {
            for (let dz = -2.8; dz <= 2.81; dz += 0.7) at(mesh(new THREE.BoxGeometry(0.13, 0.75, 0.13), mat('#9e1b24')), c.x + sx * c.half, zc + dz, 0.4);
            for (let dz = -2.45; dz <= 2.46; dz += 0.7) at(mesh(new THREE.BoxGeometry(0.1, 0.1, 0.75), mat('#9e1b24')), c.x + sx * c.half, zc + dz, 0.72);
          }
        } else for (let i = 0; i < 16; i++) at(mesh(new THREE.DodecahedronGeometry(0.22), mat('#8b8073')), c.x + (r() - 0.5) * c.half * 1.8, zc + (r() - 0.5) * 2.8, -0.04);
      }
    }
    for (const f of w.features) {
      if (f.type === 'boulder') { const b = inked(mesh(new THREE.DodecahedronGeometry(f.radius, 0), mat('#6b625a', { flatShading: true }))); b.scale.y = 0.95; b.rotation.y = r() * 6; at(b, f.x, f.z, f.radius * 0.45); blockers.push({ x: f.x, z: f.z, r: f.radius + 0.2, o: b, min: 0.35 }); }
      if (f.type === 'bush') for (let i = 0; i < 11; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * f.radius * 0.8, s = 0.35 + r() * 0.3;
        at(mesh(new THREE.IcosahedronGeometry(s, 0), mat(i % 3 ? '#3f4a2a' : '#56602f', { flatShading: true, transparent: true, opacity: 0.85 })), f.x + Math.cos(a) * d, f.z + Math.sin(a) * d, s * 0.7);
      }
      if (f.type === 'torii') {
        const red = mat('#9e1b24'), t = new THREE.Group();
        for (const s of [-1.3, 1.3]) t.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 3.4, 8), red, s, 1.7, 0));
        t.add(mesh(new THREE.BoxGeometry(3.9, 0.28, 0.4), red, 0, 3.45, 0), mesh(new THREE.BoxGeometry(4.2, 0.14, 0.5), mat('#1d1512'), 0, 3.66, 0), mesh(new THREE.BoxGeometry(3, 0.18, 0.2), red, 0, 2.8, 0));
        at(t, f.x, f.z);
        for (const s of [-2.6, 2.6]) {
          const l = new THREE.Group(), st = mat('#776c60');
          l.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.8, 6), st, 0, 0.4, 0), mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), mat('#ffb75a', { emissive: '#a35a18' }), 0, 0.97, 0), mesh(new THREE.ConeGeometry(0.45, 0.28, 4), st, 0, 1.28, 0));
          at(l, f.x + s, f.z + 1);
        }
      }
    }
    for (const t of w.trees) {
      const g = new THREE.Group(), s = t.size, cs = t.red ? ['#9e1b24', '#c82d38'] : ['#e87a96', '#f4a4b8'];
      g.add(mesh(new THREE.CylinderGeometry(0.13 * s, 0.26 * s, 2.2 * s, 6), mat('#2b1b12'), 0, 1.1 * s, 0));
      [[0, 2.3, 0, 1.1], [-0.6, 2.75, 0.2, 0.75], [0.55, 2.95, -0.2, 0.65], [0.05, 3.35, 0, 0.5]].forEach(([x, y, z, rad], i) => {
        const c = mesh(new THREE.IcosahedronGeometry(rad * s, 0), mat(cs[i % 2], { flatShading: true }), x * s, y * s, z * s); c.scale.y = 0.6; g.add(c);
      });
      at(g, t.x, t.z);
      blockers.push({ x: t.x, z: t.z, r: 1.5 * s + 0.4, o: g, min: 0.16 });
    }
    const p = new Float32Array(600);
    for (let i = 0; i < 200; i++) p.set([(r() - 0.5) * 40, r() * 7, (r() - 0.5) * 40], i * 3);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    petals = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#f4a4b8', size: 0.11 })); worldGroup.add(petals);
    for (const u of sim.units) soldier(u);
    for (const f of w.features) if (['bridge', 'ford', 'torii'].includes(f.type)) {
      const el = document.createElement('div'); el.className = 'label place'; el.textContent = f.name; labelLayer.append(el);
      places.push({ el, x: f.x, z: f.type === 'torii' ? f.z : w.riverZ(f.x), dy: f.type === 'torii' ? 4.2 : 1.3 });
    }
    cam.yaw = 0;
  }

  // Šipky plánovaných tras
  function drawPlan(sim) {
    overlay.traverse(o => o.geometry?.dispose()); overlay.clear();
    const h = sim.world.height;
    for (const id of Object.keys(PATH_COLORS)) {
      const u = sim.byId[id];
      if (u.hp <= 0 || !u.queue.length) continue;
      const pts = [{ x: u.x, z: u.z }, ...u.path];
      let last = pts.at(-1);
      for (const s of u.queue.slice(u.step, u.step + 4)) {
        let p = null;
        if (s.feature) p = sim.world.features.find(f => f.id === s.feature);
        else if (s.point) p = s.point;
        else if (s.type === 'flank') { const x = s.side === 'right' ? 15 : -15; pts.push({ x, z: 6 }, { x, z: -6 }); p = { x, z: -7 }; }
        else if (s.type === 'engage') p = sim.units.find(e => e.team === 'enemy' && e.hp > 0 && (e.id === s.target || WEAPONS[e.weapon].ranged) && seenByTeam(sim, e));
        if (p) { pts.push(p); last = p; }
      }
      if (pts.length < 2) continue;
      const line = [];
      for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 1; k += 0.1) {
        const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k;
        line.push(new THREE.Vector3(x, h(x, z) + 0.15, z));
      }
      overlay.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: PATH_COLORS[id] })));
      const a = line.at(-2), b = line.at(-1);
      if (a.distanceTo(b) > 0.01) {
        const head = mesh(new THREE.ConeGeometry(0.25, 0.65, 6), new THREE.MeshBasicMaterial({ color: PATH_COLORS[id] }));
        head.position.copy(b); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); overlay.add(head);
      }
    }
  }

  // Plánovací mapa: trasy, zastávky a kroužky pod vybranými
  function drawRoutes(sim, routes, selected, circle = null) {
    overlay.traverse(o => o.geometry?.dispose()); overlay.clear();
    const h = sim.world.height;
    for (const r of routes) {
      const m = new THREE.MeshBasicMaterial({ color: PATH_COLORS[r.id], transparent: true, opacity: r.planned ? 1 : 0.4, fog: false });
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(len));
        for (let k = 0; k < n; k++) {
          const p = new THREE.Vector3(a.x + (b.x - a.x) * k / n, 0, a.z + (b.z - a.z) * k / n);
          const q = new THREE.Vector3(a.x + (b.x - a.x) * (k + 1) / n, 0, a.z + (b.z - a.z) * (k + 1) / n);
          p.y = h(p.x, p.z) + 0.5; q.y = h(q.x, q.z) + 0.5;
          const bar = mesh(new THREE.BoxGeometry(r.planned ? 0.32 : 0.18, 0.08, p.distanceTo(q)), m);
          bar.position.copy(p).lerp(q, 0.5); bar.lookAt(q); overlay.add(bar);
        }
      }
      for (const p of r.stops) overlay.add(mesh(new THREE.SphereGeometry(0.45, 10, 8), m, p.x, h(p.x, p.z) + 0.6, p.z));
    }
    if (circle) {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const a = i / 48 * Math.PI * 2, x = circle.x + Math.cos(a) * circle.r, z = circle.z + Math.sin(a) * circle.r;
        pts.push(new THREE.Vector3(x, h(x, z) + 0.45, z));
      }
      const m = new THREE.MeshBasicMaterial({ color: circle.selected ? '#ffffff' : '#f0d9a0', fog: false });
      overlay.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, circle.selected ? 0.28 : 0.14, 6), m));
      const fill = mesh(new THREE.CircleGeometry(circle.r, 40), new THREE.MeshBasicMaterial({ color: '#f0d9a0', transparent: true, opacity: circle.selected ? 0.28 : 0.12, depthTest: false, fog: false }), circle.x, h(circle.x, circle.z) + 0.3, circle.z);
      fill.rotation.x = -Math.PI / 2; overlay.add(fill);
    }
    for (const id of selected) {
      const u = sim.byId[id];
      const ring = mesh(new THREE.RingGeometry(1.1, 1.5, 24), new THREE.MeshBasicMaterial({ color: PATH_COLORS[id], side: THREE.DoubleSide, fog: false }), u.x, h(u.x, u.z) + 0.3, u.z);
      ring.rotation.x = -Math.PI / 2; overlay.add(ring);
    }
  }

  // Na co hráč ťukl: bojovník, viditelný nepřítel, místo, nebo bod na zemi
  function pick(sim, clientX, clientY, briefing, circle = null) {
    const rect = canvas.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top;
    const screen = (px, py, pz) => { const p = new THREE.Vector3(px, py, pz).project(camera); return { x: (p.x + 1) / 2 * rect.width, y: (1 - p.y) / 2 * rect.height }; };
    const h = sim.world.height;
    const gap = (px, py, pz) => { const s = screen(px, py, pz); return Math.hypot(s.x - x, s.y - y); };
    const units = sim.units.filter(u => u.hp > 0 && (u.team === 'ally' || seenByTeam(sim, u, briefing)))
      // tělo i štítek; vlastní mají užší zásah, aby šlo ťuknout i vedle nich do kolečka
      .map(u => ({ u, d: Math.min(gap(u.x, h(u.x, u.z) + 1.5, u.z), gap(u.x, h(u.x, u.z) + 4.2, u.z)) })).filter(o => o.d < (o.u.team === 'ally' && circle ? 14 : 24)).sort((a, b) => a.d - b.d);
    if (units.length) return units[0].u.team === 'ally' ? { unit: units[0].u.id } : { enemy: units[0].u.id };
    let inside = false;
    if (circle) {
      const cy = h(circle.x, circle.z) + 0.5, c = screen(circle.x, cy, circle.z), e = screen(circle.x + circle.r, cy, circle.z);
      inside = Math.hypot(c.x - x, c.y - y) <= Math.abs(e.x - c.x);
    }
    const flag = hit => inside ? { ...hit, formation: true } : hit;
    const near = sim.world.features.filter(f => f.type !== 'hill').map(f => {
      const fz = f.type === 'bridge' || f.type === 'ford' ? sim.world.riverZ(f.x) : f.z, fy = h(f.x, fz) + 0.8;
      const a = screen(f.x, fy, fz), b = screen(f.x + Math.max(f.radius, 1.5), fy, fz);
      return { f, k: Math.hypot(a.x - x, a.y - y) / Math.max(16, Math.abs(b.x - a.x)) };
    }).filter(o => o.k <= 1).sort((a, b) => a.k - b.k);
    if (near.length) return flag({ feature: near[0].f });
    raycaster.setFromCamera(new THREE.Vector2(x / rect.width * 2 - 1, 1 - y / rect.height * 2), camera);
    const hit = ground && raycaster.intersectObject(ground)[0];
    if (!hit) return flag({});
    const clamp = v => Math.max(-19, Math.min(19, v));
    return flag({ point: { x: +clamp(hit.point.x).toFixed(2), z: +clamp(hit.point.z).toFixed(2) } });
  }

  const v3 = new THREE.Vector3();
  function frame(sim, dt, briefing = false, planning = null, area = null) {
    lastSim = sim;
    const h = sim.world.height, W = canvas.clientWidth, H = canvas.clientHeight;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== W || size.y !== H) { renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
    const k = 1 - Math.exp(-9 * dt);
    cam.dist += (cam.want - cam.dist) * k; cam.topDist += (cam.topWant - cam.topDist) * k;
    let me = sim.byId[cam.who];
    const first = cam.mode === 'follow' && cam.dist < 0.6, map = cam.mode === 'plan';
    scene.fog.near = map ? 250 : 30; scene.fog.far = map ? 400 : 85;
    // střed obrazu drží uprostřed volné plochy mezi horní lištou a kartou
    const shift = area ? H / 2 - (area.top + Math.max(area.top + 140, Math.min(H, area.bottom))) / 2 : 0;
    cam.shift = (cam.shift ?? shift) + (shift - (cam.shift ?? shift)) * k;
    camera.setViewOffset(W, H, 0, cam.shift, W, H);
    if (cam.mode === 'top' && !cam.free) { cam.pan.x = me.x; cam.pan.z = me.z; }
    if (cam.mode === 'follow') {
      const eye = h(me.x, me.z) + (me.crouch ? 1.05 : 1.65);
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      if (first) {
        camera.position.set(me.x, eye, me.z);
        camera.lookAt(me.x + fx * 5, eye - (cam.pitch - 0.35) * 5, me.z + fz * 5);
      } else {
        const d = cam.dist, horiz = Math.cos(cam.pitch) * d;
        const x = me.x - fx * horiz, z = me.z - fz * horiz;
        camera.position.set(x, Math.max(eye + Math.sin(cam.pitch) * d, h(x, z) + 0.5), z);
        camera.lookAt(me.x, eye - 0.3, me.z);
      }
    } else if (map) {
      // celá mapa na šířku obrazovky, posunutá nad kartu
      const d = Math.max(20 / (Math.tan(31 * Math.PI / 180) * camera.aspect), 56) * cam.plan.zoom, tilt = 1.36, { x, z } = cam.plan;
      camera.position.set(x, Math.sin(tilt) * d, z + Math.cos(tilt) * d);
      camera.lookAt(x, 0, z);
    } else {
      const tilt = 1.08, { x, z } = cam.pan;
      camera.position.set(x, Math.sin(tilt) * cam.topDist, z + Math.cos(tilt) * cam.topDist);
      camera.lookAt(x, 0, z);
    }
    // stromy a balvany mezi kamerou a sledovaným bojovníkem zprůhlední
    const sx = me.x - camera.position.x, sz = me.z - camera.position.z, l2 = sx * sx + sz * sz || 1;
    for (const b of blockers) {
      const t = ((b.x - camera.position.x) * sx + (b.z - camera.position.z) * sz) / l2;
      const hides = cam.mode === 'follow' && !first && t > 0 && t < 0.96 && Math.hypot(camera.position.x + sx * t - b.x, camera.position.z + sz * t - b.z) < b.r;
      if (hides !== !!b.faded) {
        b.faded = hides;
        b.o.traverse(m => { if (!m.material) return; m.material.transparent = hides; m.material.opacity = hides ? b.min : 1; m.material.depthWrite = !hides; m.material.needsUpdate = true; });
      }
    }
    for (const u of sim.units) {
      const v = views[u.id];
      if (v.type !== u.weapon) {
        v.weapon?.removeFromParent();
        v.weapon = weaponMesh(u.weapon); v.type = u.weapon; v.arms[0].hand.add(v.weapon);
        if (v.cone) { v.root.remove(v.cone); v.cone = null; }
        if (u.weapon === 'tate') { v.cone = mesh(new THREE.RingGeometry(0.7, 1.7, 14, 1, -Math.PI / 2 - 1.1, 2.2), new THREE.MeshBasicMaterial({ color: '#f0d9a0', transparent: true, opacity: 0.3, side: THREE.DoubleSide })); v.cone.rotation.x = -Math.PI / 2; v.cone.position.y = 0.1; v.root.add(v.cone); }
      }
      const enemy = u.team === 'enemy';
      // Před rozkazem jen zahlédnuté postavy bez zbraní; potom všichni, kdo se neschovávají v keři.
      const visible = !enemy || (map ? seenByTeam(sim, u, briefing) : briefing ? sim.glimpsed.includes(u.id) : !u.hidden);
      v.root.visible = visible && !(first && u === me);
      v.weapon.visible = !enemy || (!briefing && !map);
      v.root.scale.setScalar(map ? 1.8 : 1);
      const y = h(u.x, u.z);
      v.root.position.set(u.x, y, u.z); v.root.rotation.y = u.face;
      v.body.scale.y = u.crouch ? 0.68 : 1;
      v.root.rotation.z = 0; v.body.rotation.x = u.hp <= 0 ? -Math.PI / 2 : 0; v.body.position.y = u.hp <= 0 ? 0.25 : 0;
      v.walk = Math.hypot(u.x - v.px, u.z - v.pz) > 0.004 ? 0.15 : v.walk - dt;
      v.px = u.x; v.pz = u.z;
      pose(sim, u, v, v.walk > 0 && u.hp > 0);
      v.torso.material.emissive.set(sim.t - u.hitT < 0.25 && sim.t > 0 ? '#aa3020' : '#000000');
      const el = labels[u.id];
      v3.set(u.x, y + (map ? 3.6 : 2.3), u.z).project(camera);
      const show = u.hp > 0 && v3.z < 1 && !(first && u === me) &&
        (map ? visible : !enemy || (cam.mode === 'top' && visible && !briefing));
      el.style.display = show ? '' : 'none';
      let cls = `label ${u.team}`;
      if (show) {
        el.style.transform = `translate(-50%,-100%) translate(${(v3.x + 1) / 2 * W}px,${(1 - v3.y) / 2 * H}px)`;
        let html;
        if (map) { // na mapě jen krátké značky: písmeno a pořadí, nepřítel číslo
          cls = `label tag ${enemy ? 'foe' : 'u-' + u.id}${planning?.sel.includes(u.id) ? ' sel' : ''}`;
          const n = planning?.order?.indexOf(u.id) ?? -1;
          html = enemy ? `<b>${markNo(sim, u.id)}</b>` : `<b>${NAMES[u.id][0]}${n >= 0 ? n + 1 : ''}</b>`;
        } else {
          const gun = u.weapon === 'teppo' && u.cooldown > 0 ? ` ⏳${u.cooldown.toFixed(0)}s` : '';
          html = `<b>${enemy ? u.name.replace('Kurogane ', '') : NAMES[u.id]}</b> ${u.hidden ? '👁' : ''} ${Math.round(u.hp)}<i>${cam.mode === 'top' ? WEAPONS[u.weapon].name + gun : ''}${enemy ? '' : (cam.mode === 'top' ? ' · ' : '') + u.status}</i>`;
        }
        if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
      }
      if (el.className !== cls) el.className = cls;
    }
    for (const p of places) {
      v3.set(p.x, h(p.x, p.z) + p.dy, p.z).project(camera);
      const show = v3.z < 1 && Math.abs(v3.x) < 1.1;
      p.el.style.display = show ? '' : 'none';
      if (show) p.el.style.transform = `translate(-50%,-100%) translate(${(v3.x + 1) / 2 * W}px,${(1 - v3.y) / 2 * H}px)`;
    }
    // střely, kouř, seky
    const live = new Set();
    const fxm = (key, make) => { live.add(key); let m = fxMeshes.get(key); if (!m) { m = make(); fxMeshes.set(key, m); scene.add(m); } return m; };
    for (const p of sim.projectiles) {
      const m = fxm(p, () => p.arc ? arrowMesh() : mesh(new THREE.SphereGeometry(0.13, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffc14a' })));
      const at = k => {
        const x = p.from.x + (p.to.x - p.from.x) * k, z = p.from.z + (p.to.z - p.from.z) * k;
        const y = h(p.from.x, p.from.z) + 1.35 + (h(p.to.x, p.to.z) + 1.1 - h(p.from.x, p.from.z) - 1.35) * k;
        return new THREE.Vector3(x, y + (p.arc ? Math.sin(k * Math.PI) * Math.min(3, p.dur * 3) : 0), z);
      };
      m.position.copy(at(Math.min(1, p.k)));
      if (p.arc) m.lookAt(at(Math.min(1, p.k) + 0.03));
    }
    for (const f of sim.fx) {
      const age = sim.t - f.t;
      if (f.type === 'stuck') { // šíp zůstane trčet
        if (age > 12) continue;
        const m = fxm(f, arrowMesh);
        m.position.set(f.x, h(f.x, f.z) + 0.45, f.z);
        m.lookAt(f.x * 2 - f.fx, h(f.x, f.z) - 6, f.z * 2 - f.fz);
        continue;
      }
      if (age > (f.type === 'smoke' ? 3 : 0.3)) continue;
      const m = fxm(f, () => mesh(new THREE.IcosahedronGeometry(0.4, 1), new THREE.MeshBasicMaterial({ color: f.type === 'smoke' ? '#cfc6b8' : '#ffffff', transparent: true })));
      m.position.set(f.x, h(f.x, f.z) + 1.3 + (f.type === 'smoke' ? age * 0.4 : 0), f.z);
      m.scale.setScalar(f.type === 'smoke' ? 1 + age * 1.5 : 0.6); m.material.opacity = f.type === 'smoke' ? 0.7 * (1 - age / 3) : 0.8;
    }
    for (const [key, m] of fxMeshes) if (!live.has(key)) { scene.remove(m); fxMeshes.delete(key); }
    if (petals) {
      const a = petals.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * 0.45; if (y < 0 || Math.hypot(a.getX(i) - camera.position.x, y - camera.position.y, a.getZ(i) - camera.position.z) < 4) y = 7; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(y * 3 + i) * dt * 0.3); }
      a.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  // dotyk a myš: tažení = otáčení/posun, dva prsty nebo kolečko = zoom
  const pts = new Map();
  let pinch = 0;
  const zoom = f => {
    if (cam.mode === 'plan') cam.plan.zoom = Math.max(0.4, Math.min(1.15, cam.plan.zoom * f));
    else if (cam.mode === 'top') cam.topWant = Math.max(14, Math.min(42, cam.topWant * f));
    else { let d = cam.want < 0.6 && f > 1 ? 1.5 : cam.want * f; cam.want = d < 1.3 ? 0 : Math.min(17, d); }
  };
  let press = null; // krátké ťuknutí (na rozdíl od tažení a zoomu)
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); pinch = 0;
    press = pts.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  const up = e => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', e => {
    up(e);
    if (press && cam.mode === 'plan' && onTap && performance.now() - press.t < 700 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) onTap(e.clientX, e.clientY);
    press = null;
  });
  canvas.addEventListener('pointercancel', e => { up(e); press = null; });
  canvas.addEventListener('pointermove', e => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    pts.set(e.pointerId, e);
    if (pts.size >= 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch) zoom(pinch / d);
      pinch = d; return;
    }
    const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
    if (cam.mode === 'plan') {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) return; // chvění prstu není posun
      const s = cam.plan.zoom * 0.11;
      cam.plan.x = Math.max(-16, Math.min(16, cam.plan.x - dx * s));
      cam.plan.z = Math.max(-16, Math.min(16, cam.plan.z - dy * s));
    } else if (cam.mode === 'top') {
      cam.free = true;
      const s = cam.topDist / 600;
      cam.pan.x = Math.max(-HALF + 5, Math.min(HALF - 5, cam.pan.x - dx * s));
      cam.pan.z = Math.max(-HALF + 5, Math.min(HALF - 5, cam.pan.z - dy * s));
    } else { cam.yaw -= dx * 0.006; cam.pitch = Math.max(-0.1, Math.min(1.1, cam.pitch + dy * 0.004)); }
  });
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.15 : 0.87); }, { passive: false });

  return { cam, setWorld, drawPlan, drawRoutes, pick, frame, zoom, set onTap(fn) { onTap = fn; }, reset: () => { cam.plan = { zoom: 1, x: 0, z: 0 }; cam.want = 9; cam.yaw = 0; cam.pitch = 0.35; cam.topWant = 38; cam.pan = { x: 0, z: 7 }; cam.free = false; } };
}
