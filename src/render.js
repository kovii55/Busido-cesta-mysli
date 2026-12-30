// 3D zobrazení a dvě kamery. Jen čte stav simulace.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { rng, HALF } from './terrain.js';
import { buildScenery } from './scenery.js';
import { WEAPONS, seenByTeam, markNo, anon, formationIn, awayIn, busyAlone, countdown } from './sim.js';
import { oval, inOval, squadColor } from './formations.js';
import { createStage } from './stage.js';
import { NAMES, COLORS } from './plan.js';
import { makeFigure, weaponMesh, starMesh, bend } from './figure.js';

const col = c => new THREE.Color(c);
const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const PATH_COLORS = COLORS;
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

const LOBBY_Z = 16.4, LOBBY = { velitel: [0, 0], hattori: [-1.55, 1.5], takeda: [1.55, 1.5] };

export function createView(canvas, labelLayer) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = col('#4e3d2b');
  scene.fog = new THREE.Fog('#4e3d2b', 30, 85);
  const hemi = new THREE.HemisphereLight(0xffe6c4, 0x3a2c20, 1.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb37a, 1.3); sun.position.set(-20, 26, 14); scene.add(sun);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 80 });
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);
  const cam = { mode: 'follow', who: 'velitel', dist: 9, want: 9, yaw: 0, pitch: 0.35, topDist: 38, topWant: 38, pan: { x: 0, z: 7 }, plan: { zoom: 1, x: 0, z: 0 }, turn: 0, weapon: null };
  let ground = null, lastSim = null, onTap = null;
  const raycaster = new THREE.Raycaster();
  let worldGroup = new THREE.Group(), actors = new THREE.Group(), overlay = new THREE.Group(), scenery = null, views = {}, labels = {}, places = [];
  let blockers = [];
  scene.add(worldGroup, actors, overlay);
  const fxMeshes = new Map();

  function arrowMesh() {
    const g = new THREE.Group(), wood = new THREE.MeshBasicMaterial({ color: '#f1e4c9' });
    const shaft = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 5), wood); shaft.rotation.x = Math.PI / 2;
    const tip = mesh(new THREE.ConeGeometry(0.06, 0.18, 5), new THREE.MeshBasicMaterial({ color: '#8d949c' }), 0, 0, 0.55); tip.rotation.x = Math.PI / 2;
    const red = new THREE.MeshBasicMaterial({ color: '#c82d38' });
    g.add(shaft, tip, mesh(new THREE.BoxGeometry(0.14, 0.01, 0.2), red, 0, 0, -0.42), mesh(new THREE.BoxGeometry(0.01, 0.14, 0.2), red, 0, 0, -0.42));
    return g;
  }

  function chainMesh() { // závaží kusarigamy na řetězu
    const g = new THREE.Group(), iron = new THREE.MeshBasicMaterial({ color: '#c9ced3' }), chain = mesh(new THREE.BoxGeometry(0.035, 0.035, 1), iron);
    g.add(mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: '#4a4f55' })), chain); g.userData.chain = chain;
    return g;
  }
  const LONG = ['naginata', 'odaci', 'kanabo']; // držené oběma rukama
  const ease = p => 1 - (1 - p) * (1 - p);
  const mix = (a, b, p) => a + (b - a) * p;
  // x otočení ruky: záporné = dopředu. weapon = výsledný sklon zbraně (kladný = dopředu).
  function pose(sim, u, v, walking) {
    const age = sim.t - u.atk, swing = Math.sin(sim.t * 11) * (walking ? 0.55 : 0);
    let ra = -0.35 - swing * 0.4, la = -0.2 + swing * 0.5, raz = 0, laz = 0, tilt = 0.45, push = 0, lean = 0;
    const dur = u.weapon === 'kanabo' || u.weapon === 'odaci' ? 0.65 : 0.45;
    const p = age >= 0 && age < dur ? age / dur : -1;
    switch (u.weapon) {
      case 'jari': case 'nagae':
        tilt = 0.35; la = ra - 0.3; laz = 0.5;
        if (p >= 0) { const t = Math.sin(Math.PI * Math.min(1, p * 1.2)); tilt = 1.55; ra = mix(-0.2, -1.5, t); la = mix(-0.6, -1.6, t); push = t * 0.9; lean = t * 0.25; }
        else if (u.lockId || u.status?.startsWith('Léčka')) { tilt = 1.35; ra = -0.6; la = -0.9; }
        break;
      case 'suriken': // hod přes rameno
        if (u.aim > 0) { ra = -2.4; } else if (p >= 0) { ra = mix(-2.6, -0.6, ease(p)); lean = 0.15; }
        tilt = 0; break;
      case 'kusarigama': // roztočí závaží nad hlavou a hodí
        if (u.aim > 0) { ra = -2.7 + Math.sin(sim.t * 26) * 0.25; raz = Math.cos(sim.t * 26) * 0.35; tilt = 0.2; } else if (p >= 0) { ra = mix(-2.7, -1.1, ease(p)); lean = 0.18; tilt = 0.6; }
        break;
      case 'katana': case 'wakizasi': case 'naginata': case 'odaci': case 'kanabo':
        if (LONG.includes(u.weapon)) { la = ra - 0.25; laz = 0.55; }
        if (p >= 0) {
          const k = p < 0.35 ? 0 : ease((p - 0.35) / 0.65), up = Math.min(1, p / 0.35);
          ra = p < 0.35 ? mix(-0.35, -2.8, up) : mix(-2.8, -0.5, k);
          tilt = p < 0.35 ? mix(0.45, -0.8, up) : mix(-0.8, 2.3, k);
          raz = ['katana', 'naginata', 'wakizasi'].includes(u.weapon) ? mix(-0.5, 0.6, k) : 0;
          if (LONG.includes(u.weapon)) { la = ra; laz = 0.45; }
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

  let heroLook = null; // vzhled Velitele z editoru
  function lookFor(u, i) {
    if (u.id === 'velitel' && heroLook) return heroLook;
    if (u.team === 'ally') return { helmet: i % 3 === 1 ? 'kabuto' : 'kasa', crest: 'none', armor: '#7d2429', lace: COLORS[u.id], back: 'none', mon: 'kruh', monColor: COLORS[u.id] };
    return { helmet: ['kasa', 'kabuto', 'celenka', 'kasa', 'rohata'][i % 5], crest: i === 0 ? 'rohy' : 'none', armor: ['#242a36', '#2d2a2a', '#1f2f33'][i % 3], lace: '#6d7f95', back: 'none', mon: 'supiny', monColor: '#aab4c4', hat: '#14161c' };
  }
  function soldier(sim, u, i) {
    const f = makeFigure(lookFor(u, i), { ink: sim.size <= 3 });
    actors.add(f.root);
    const el = document.createElement('div'); el.className = 'label ' + u.team; labelLayer.append(el);
    labels[u.id] = el;
    views[u.id] = { ...f, weapon: null, type: null, cone: null, px: u.x, pz: u.z, x: u.x, z: u.z, face: u.face, walk: 0 };
  }
  let guest = '';
  function setLook(look) { // překreslí Velitele hned, i uprostřed editoru
    heroLook = look;
    const v = views.velitel;
    if (!v) return;
    v.root.traverse(o => o.geometry?.dispose()); v.root.removeFromParent();
    const f = makeFigure(look, { ink: true }); actors.add(f.root);
    Object.assign(v, f, { weapon: null, type: null, cone: null });
  }

  // Druhý hráč z party stojí v menu vedle mě místo mých mužů; null = zase moji muži
  function setGuest(look) {
    const key = look ? JSON.stringify(look) : '', v = views.hattori; if (key === guest || !v) return;
    guest = key; v.root.traverse(o => o.geometry?.dispose()); v.root.removeFromParent();
    const u = lastSim?.byId.hattori, f = makeFigure(look ?? lookFor(u ?? { id: 'hattori', team: 'ally' }, 1), { ink: true }); actors.add(f.root); Object.assign(v, f, { weapon: null, type: null, cone: null });
  }

  function setWorld(sim) {
    guest = '';
    const w = sim.world, r = rng(w.seed + 3);
    for (const g of [worldGroup, actors, overlay]) { g.traverse(o => o.geometry?.dispose()); g.clear(); }
    labelLayer.innerHTML = ''; views = {}; labels = {}; places = []; blockers = [];
    for (const m of fxMeshes.values()) scene.remove(m);
    fxMeshes.clear();
    stage.clear(); scenery?.dispose();
    scenery = buildScenery(w, r, worldGroup);
    ground = scenery.ground; blockers = scenery.blockers;
    scene.background = scenery.sky; scene.fog.color.set(scenery.fog);
    hemi.color.set(scenery.light[0]); hemi.intensity = scenery.light[1];
    sun.color.set(scenery.light[2]); sun.intensity = scenery.light[3];
    for (const team of ['ally', 'enemy']) sim.units.filter(u => u.team === team).forEach((u, i) => soldier(sim, u, i));
    for (const f of w.features) if (['bridge', 'ford', 'torii', 'fort'].includes(f.type)) {
      const el = document.createElement('div'); el.className = 'label place'; el.textContent = f.name; labelLayer.append(el);
      places.push({ el, x: f.x, z: f.type === 'torii' ? f.z : f.type === 'fort' ? f.z - 2.6 : w.riverZ(f.x), dy: f.type === 'torii' ? 4.2 : f.type === 'fort' ? 1.6 : 1.3 });
    }
    cam.yaw = 0;
  }

  // Šipky plánovaných tras
  function drawPlan(sim) {
    overlay.traverse(o => o.geometry?.dispose()); overlay.clear();
    const h = sim.world.height;
    for (const id of Object.keys(PATH_COLORS)) {
      const u = sim.byId[id];
      if (!u || u.hp <= 0 || !u.queue.length) continue;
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
  function drawRoutes(sim, routes, selected, reach = null) {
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
    for (const id of selected) {
      const u = sim.byId[id];
      const ring = mesh(new THREE.RingGeometry(1.1, 1.5, 24), new THREE.MeshBasicMaterial({ color: PATH_COLORS[id], side: THREE.DoubleSide, fog: false }), u.x, h(u.x, u.z) + 0.3, u.z);
      ring.rotation.x = -Math.PI / 2; overlay.add(ring);
    }
    if (reach) { // dostřel a porosty: zelený v dosahu všech, žlutý jen někoho, oranžový nikoho
      for (const g of reach.guns) band(h, g.x, g.z, g.r, 0.34, PATH_COLORS[g.id], 120);
      for (const f of reach.goals) band(h, f.x, f.z, f.radius + 0.25, 0.4, f.ok === f.all ? '#7fd26a' : f.ok ? '#ffd45a' : '#ff8a3c', 32);
    }
  }
  function band(h, cx, cz, r, w, color, n) { // pruh ležící na zemi, jen uvnitř bojiště
    const pos = [], at = (a, q) => { const x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; return [x, h(Math.max(-20, Math.min(20, x)), Math.max(-20, Math.min(20, z))) + 0.45, z]; };
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p = [at(a, r), at(a, r + w), at(b, r), at(b, r + w)];
      if (p.some(q => Math.abs(q[0]) > 21 || Math.abs(q[2]) > 21)) continue;
      pos.push(...p[0], ...p[1], ...p[2], ...p[1], ...p[3], ...p[2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    overlay.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, fog: false })));
  }

  // Ovál kolem každé formace leží na zemi pořád: v boji i při plánování
  const rings = [];
  function drawOvals(sim, list, map) {
    const h = sim.world.height, N = 56;
    for (let k = 0; k < Math.max(rings.length, list.length); k++) {
      let g = rings[k];
      if (!g) {
        const pos = new THREE.BufferAttribute(new Float32Array((N + 1) * 9), 3), idx = [], fill = [];
        pos.setUsage(THREE.DynamicDrawUsage);
        for (let i = 0; i < N; i++) { const a = i * 3; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); fill.push(a, a + 3, a + 2); }
        const make = (index, opacity) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', pos); q.setIndex(index); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false })); m.frustumCulled = false; scene.add(m); return m; };
        g = rings[k] = { pos, line: make(idx, 0.9), fill: make(fill, 0.12) };
      }
      const o = list[k]; g.line.visible = !!o; g.fill.visible = !!o && map;
      if (!o) continue;
      const w = map ? (o.selected ? 0.5 : 0.28) : 0.09, c = Math.cos(o.turn), s = Math.sin(o.turn), lift = map ? 0.45 : 0.1, my = h(o.x, o.z) + lift;
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2;
        for (const [j, e] of [[0, 0], [1, w]]) { const u = Math.cos(a) * (o.a + e), v = Math.sin(a) * (o.b + e), x = o.x + u * c - v * s, z = o.z + u * s + v * c; g.pos.setXYZ(i * 3 + j, x, h(x, z) + lift, z); }
        g.pos.setXYZ(i * 3 + 2, o.x, my, o.z);
      }
      g.pos.needsUpdate = true;
      g.line.material.color.set(o.selected ? '#ffffff' : squadColor(o.squad)); g.line.material.opacity = map ? 0.95 : 0.6;
      g.fill.material.color.set(squadColor(o.squad)); g.fill.material.opacity = o.selected ? 0.3 : 0.12;
    }
  }
  const liveOvals = sim => sim.squads.map((_, k) => {
    const f = formationIn(sim, k); if (!f) return null;
    const away = awayIn(sim, k), l = f.order.filter(id => id !== away && sim.byId[id].hp > 0 && !busyAlone(sim, id)).map(id => views[id]);
    return l.length > 1 ? { ...oval(l, 1.1), squad: k } : null;
  }).filter(Boolean);

  // Na co hráč ťukl: bojovník, viditelný nepřítel, místo, nebo bod na zemi
  function pick(sim, clientX, clientY, briefing, circles = [], marked = false) {
    const rect = canvas.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top;
    const screen = (px, py, pz) => { const p = new THREE.Vector3(px, py, pz).project(camera); return { x: (p.x + 1) / 2 * rect.width, y: (1 - p.y) / 2 * rect.height }; };
    const h = sim.world.height;
    const gap = (px, py, pz) => { const s = screen(px, py, pz); return Math.hypot(s.x - x, s.y - y); };
    const units = sim.units.filter(u => u.hp > 0 && (u.team === 'ally' || seenByTeam(sim, u, briefing)))
      // tělo i štítek; dokud není nikdo označený, mají členové formace užší zásah, aby šlo ťuknout i vedle nich do kolečka
      .map(u => ({ u, d: Math.min(gap(u.x, h(u.x, u.z) + 1.5, u.z), gap(u.x, h(u.x, u.z) + 4.2, u.z)) })).filter(o => o.d < (o.u.team === 'ally' && !marked && circles.some(c => inOval(c, o.u)) ? 14 : 24)).sort((a, b) => a.d - b.d);
    if (units.length) return units[0].u.team === 'ally' ? { unit: units[0].u.id } : { enemy: units[0].u.id };
    raycaster.setFromCamera(new THREE.Vector2(x / rect.width * 2 - 1, 1 - y / rect.height * 2), camera);
    const hit = ground && raycaster.intersectObject(ground)[0], inside = hit && circles.find(o => inOval(o, hit.point));
    const flag = q => inside ? { ...q, formation: true, squad: inside.squad } : q;
    const near = sim.world.features.filter(f => f.type !== 'hill').map(f => {
      const fz = f.type === 'bridge' || f.type === 'ford' ? sim.world.riverZ(f.x) : f.z, fy = h(f.x, fz) + 0.8;
      const a = screen(f.x, fy, fz), b = screen(f.x + Math.max(f.radius, 1.5), fy, fz);
      return { f, k: Math.hypot(a.x - x, a.y - y) / Math.max(16, Math.abs(b.x - a.x)) };
    }).filter(o => o.k <= 1).sort((a, b) => a.k - b.k);
    if (near.length) return flag({ feature: near[0].f });
    if (!hit) return flag({});
    const clamp = v => Math.max(-19, Math.min(19, v));
    return flag({ point: { x: +clamp(hit.point.x).toFixed(2), z: +clamp(hit.point.z).toFixed(2) } });
  }

  // Když telefon nestíhá, ubere rozlišení a potom stíny
  let tickNo = 0, slow = 0, quality = location.hash.includes('hq') ? 9 : 2;
  function adapt(dt) {
    slow = dt > 0.042 ? slow + dt : Math.max(0, slow - dt * 2);
    if (slow < 2.5 || quality > 2 || quality <= 0) return;
    slow = 0; quality--;
    if (quality === 1) { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(canvas.clientWidth, canvas.clientHeight, false); }
    else sun.castShadow = false;
  }

  const alarms = {};
  const v3 = new THREE.Vector3(), stage = createStage({ scene, pose });
  function frame(sim, dt, briefing = false, planning = null, area = null, ovals = null) {
    lastSim = sim;
    const h = sim.world.height, W = canvas.clientWidth, H = canvas.clientHeight;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== W || size.y !== H) { renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
    const k = 1 - Math.exp(-9 * dt);
    cam.dist += (cam.want - cam.dist) * k; cam.topDist += (cam.topWant - cam.topDist) * k;
    // pohyb i otáčení se mezi kroky simulace dopočítává, aby obraz neškubal
    const glide = 1 - Math.exp(-16 * dt), act = cam.mode === 'scene' && stage.on, lobby = cam.mode === 'lobby' || cam.mode === 'editor' || act;
    for (const u of sim.units) {
      const v = views[u.id], far = Math.hypot(u.x - v.x, u.z - v.z) > 3;
      v.x += (u.x - v.x) * (far ? 1 : glide); v.z += (u.z - v.z) * (far ? 1 : glide); v.face += angle(u.face - v.face) * (far ? 1 : glide);
    }
    const who = sim.byId[cam.who], me = { x: views[who.id].x, z: views[who.id].z, low: who.low ?? 0 };
    const first = cam.mode === 'follow' && cam.dist < 0.6, map = cam.mode === 'plan';
    if (!act) scene.fog.near = map ? 250 : cam.mode === 'top' ? 60 : 26; if (!act) scene.fog.far = map ? 400 : cam.mode === 'top' ? 130 : 78;
    adapt(dt);
    // střed obrazu drží uprostřed volné plochy mezi horní lištou a kartou
    const shift = area ? H / 2 - (area.top + Math.max(area.top + 140, Math.min(H, area.bottom))) / 2 : 0;
    cam.shift = (cam.shift ?? shift) + (shift - (cam.shift ?? shift)) * k;
    camera.setViewOffset(W, H, 0, cam.shift, W, H);
    if (cam.mode === 'top' && !cam.free) { cam.pan.x = me.x; cam.pan.z = me.z; }
    if (act) stage.camera(camera, dt, (x, z) => scenery.visual(x, z), h);
    else if (lobby) { // menu: Velitel čelem ke kameře, za ním jeho muži
      const near = cam.mode === 'editor' ? 3.5 : 4.7, base = h(0, LOBBY_Z), sway = Math.sin(performance.now() / 4200) * 0.12;
      camera.position.set(sway, Math.max(base + 1.65, scenery.visual(sway, LOBBY_Z - near) + 0.6), LOBBY_Z - near);
      camera.lookAt(0, base + (cam.mode === 'editor' ? 1.2 : 1.25), LOBBY_Z);
    } else if (cam.mode === 'follow') {
      const eye = h(me.x, me.z) + 1.65 - me.low * 0.5;
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      if (first) {
        camera.position.set(me.x, eye, me.z);
        camera.lookAt(me.x + fx * 5, eye - (cam.pitch - 0.35) * 5, me.z + fz * 5);
      } else {
        const d = cam.dist, horiz = Math.cos(cam.pitch) * d;
        const x = me.x - fx * horiz, z = me.z - fz * horiz;
        camera.position.set(x, Math.max(eye + Math.sin(cam.pitch) * d, scenery.visual(x, z) + 0.5), z);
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
    camera.updateMatrixWorld(); // štítky se počítají už z nové polohy kamery, jinak by se při otáčení opožďovaly
    // stromy a balvany mezi kamerou a sledovaným bojovníkem zprůhlední
    const sx = me.x - camera.position.x, sz = me.z - camera.position.z, l2 = sx * sx + sz * sz || 1;
    for (const b of blockers) {
      const t = ((b.x - camera.position.x) * sx + (b.z - camera.position.z) * sz) / l2;
      const hides = cam.mode === 'follow' && !first && ((t > 0 && t < 0.96 && Math.hypot(camera.position.x + sx * t - b.x, camera.position.z + sz * t - b.z) < b.r) || (b.tall && Math.hypot(me.x - b.x, me.z - b.z) < b.r));
      if (hides !== !!b.faded) {
        b.faded = hides;
        b.o.traverse(m => { if (!m.material) return; const base = m.material.userData.base ??= { o: m.material.opacity, t: m.material.transparent }; m.material.transparent = hides || base.t; m.material.opacity = hides ? Math.min(b.min, base.o) : base.o; m.material.depthWrite = !hides; m.material.needsUpdate = true; });
      }
    }
    for (const u of sim.units) {
      const v = views[u.id], type = lobby && u.id === 'velitel' && cam.weapon ? cam.weapon : u.weapon;
      if (v.type !== type) {
        v.weapon?.removeFromParent();
        v.weapon = weaponMesh(type); v.type = type; v.weapon.traverse(o => { if (o.isMesh) o.castShadow = true; }); v.arms[0].hand.add(v.weapon);
        if (v.cone) { v.root.remove(v.cone); v.cone = null; }
        if (type === 'tate') { v.cone = mesh(new THREE.RingGeometry(0.7, 1.7, 14, 1, -Math.PI / 2 - 1.1, 2.2), new THREE.MeshBasicMaterial({ color: '#f0d9a0', transparent: true, opacity: 0.3, side: THREE.DoubleSide })); v.cone.rotation.x = -Math.PI / 2; v.cone.position.y = 0.1; v.root.add(v.cone); }
      }
      const enemy = u.team === 'enemy';
      // Před rozkazem jen zahlédnuté postavy bez zbraní; potom všichni, kdo se neschovávají v keři.
      const visible = !enemy || (map ? seenByTeam(sim, u, briefing) : briefing ? sim.glimpsed.includes(u.id) : !u.hidden);
      v.root.visible = visible && !(first && u === who);
      if (lobby) { // sestava do menu
        if (act) { v.root.visible = false; labels[u.id].style.display = 'none'; continue; }
        const i = Object.keys(LOBBY).indexOf(u.id), duo = guest && cam.mode === 'lobby', spot = duo ? [i ? -0.72 : 0.72, 0] : LOBBY[u.id];
        v.root.visible = i === 0 || (i > 0 && cam.mode === 'lobby' && !(duo && u.id !== 'hattori'));
        if (!v.root.visible) { labels[u.id].style.display = 'none'; continue; }
        v.root.scale.setScalar(1); v.body.rotation.x = 0;
        v.root.position.set(spot[0], h(spot[0], LOBBY_Z + spot[1]), LOBBY_Z + spot[1]);
        v.root.rotation.y = Math.PI + (i ? -spot[0] * 0.12 : cam.turn);
        v.weapon.visible = true; if (v.cone) v.cone.visible = false;
        v.body.position.y = Math.sin(performance.now() / 900 + i * 2) * 0.012;
        pose(sim, { ...u, weapon: type, atk: -9, aim: 0, lockId: null, status: '', hp: 100 }, v, false); bend(v, 'podrep', 0);
        labels[u.id].style.display = 'none';
        continue;
      }
      v.weapon.visible = !enemy || (!briefing && !map);
      if (v.cone) v.cone.visible = v.weapon.visible; // kužel štítu nesmí prozradit zbraň
      v.root.scale.setScalar(map ? 1.8 : 1);
      const y = h(v.x, v.z);
      v.root.position.set(v.x, y, v.z); v.root.rotation.y = v.face;
      v.root.rotation.z = 0; v.body.rotation.x = u.hp <= 0 ? -Math.PI / 2 : 0; v.body.position.y = u.hp <= 0 ? 0.25 : 0;
      v.walk = Math.hypot(u.x - v.px, u.z - v.pz) > 0.004 ? 0.15 : v.walk - dt;
      v.px = u.x; v.pz = u.z;
      pose(sim, u, v, v.walk > 0 && u.hp > 0);
      { // přikrčení je plynulá poloha, postava zůstává stejně velká
        const k = u.hp > 0 ? u.low ?? 0 : 0, e = k * k * (3 - 2 * k);
        v.body.position.y -= bend(v, 'podrep', e, v.walk > 0 ? Math.sin(sim.t * 7) : 0);
      }
      v.torso.material.emissive.set(sim.t - u.hitT < 0.25 && sim.t > 0 ? '#aa3020' : '#000000');
      const el = labels[u.id];
      v3.set(v.x, y + (map ? 3.6 : 2.3 - (u.low ?? 0) * 0.42), v.z).project(camera);
      const show = u.hp > 0 && v3.z < 1 && Math.abs(v3.x) < 1.15 && Math.abs(v3.y) < 1.15 && !(first && u === who) &&
        (map ? visible : !enemy || (cam.mode === 'top' && visible && !briefing));
      el.style.display = show ? '' : 'none';
      let cls = `label ${u.team}`;
      if (show) {
        el.style.transform = `translate3d(${((v3.x + 1) / 2 * W).toFixed(2)}px,${((1 - v3.y) / 2 * H).toFixed(2)}px,0) translate(-50%,-100%)`;
        let html;
        if (map) { // na mapě jen krátké značky: písmeno a pořadí, nepřítel číslo
          cls = `label tag ${enemy ? 'foe' : 'u-' + u.id}${planning?.sel.includes(u.id) ? ' sel' : ''}`;
          const n = planning?.order?.indexOf(u.id) ?? -1;
          html = enemy ? `<b>${markNo(sim, u.id)}</b>` : `<b>${NAMES[u.id][0]}${n >= 0 ? n + 1 : ''}</b>`;
        } else {
          const left = !enemy && !briefing ? countdown(sim, u) : ''; // odpočet „Čekat…“
          const gun = u.weapon === 'teppo' && u.cooldown > 0 ? ` ⏳${u.cooldown.toFixed(0)}s` : '';
          html = `<b>${enemy ? u.name.split(' ').at(-1) : NAMES[u.id]}</b> ${u.hidden ? '👁' : ''} ${Math.round(u.hp)}${sim.size > 3 && u !== who && cam.mode !== 'top' ? '' : `<i>${cam.mode === 'top' ? WEAPONS[u.weapon].name + gun : ''}${enemy ? '' : (cam.mode === 'top' ? ' · ' : '') + anon(sim, u.status)}${left && !u.status.includes(left) ? ` · ${left}` : ''}</i>`}`;
        }
        if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
      }
      if (el.className !== cls) el.className = cls;
    }
    for (const p of places) {
      v3.set(p.x, h(p.x, p.z) + p.dy, p.z).project(camera);
      const show = !lobby && v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.2;
      p.el.style.display = show ? '' : 'none';
      if (show) p.el.style.transform = `translate3d(${((v3.x + 1) / 2 * W).toFixed(2)}px,${((1 - v3.y) / 2 * H).toFixed(2)}px,0) translate(-50%,-100%)`;
    }
    // vykřičníky nad nahlášenými porosty
    const flagged = act || lobby ? [] : [...Object.keys(sim.suspects).filter(id => !sim.suspects[id].empty), ...(area?.marks ?? [])];
    for (const id of new Set([...Object.keys(alarms), ...flagged])) {
      if (!flagged.includes(id)) { alarms[id].remove(); delete alarms[id]; continue; }
      const f = sim.world.features.find(q => q.id === id), el = alarms[id] ??= Object.assign(document.createElement('div'), { className: 'label alarm', textContent: '❗' });
      if (!el.isConnected) labelLayer.append(el);
      v3.set(f.x, h(f.x, f.z) + (f.kind === 'bamboo' ? 3.6 : 1.9), f.z).project(camera);
      el.style.display = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 ? '' : 'none';
      el.style.transform = `translate3d(${((v3.x + 1) / 2 * W).toFixed(1)}px,${((1 - v3.y) / 2 * H).toFixed(1)}px,0) translate(-50%,-100%)`;
    }
    drawOvals(sim, lobby ? [] : ovals ?? liveOvals(sim), map);
    if (act) stage.tick(dt);
    // střely, kouř, seky
    const live = new Set();
    const fxm = (key, make) => { live.add(key); let m = fxMeshes.get(key); if (!m) { m = make(); fxMeshes.set(key, m); scene.add(m); } return m; };
    for (const p of sim.projectiles) {
      const m = fxm(p, () => p.arc ? arrowMesh() : sim.byId[p.src].weapon === 'suriken' ? starMesh(1.1) : sim.byId[p.src].weapon === 'kusarigama' ? chainMesh() : mesh(new THREE.SphereGeometry(0.13, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffc14a' })));
      const at = k => {
        const x = p.from.x + (p.to.x - p.from.x) * k, z = p.from.z + (p.to.z - p.from.z) * k;
        const y = h(p.from.x, p.from.z) + 1.35 + (h(p.to.x, p.to.z) + 1.1 - h(p.from.x, p.from.z) - 1.35) * k;
        return new THREE.Vector3(x, y + (p.arc ? Math.sin(k * Math.PI) * Math.min(3, p.dur * 3) : 0), z);
      };
      m.position.copy(at(Math.min(1, p.k)));
      if (m.userData.chain) { // řetěz od ruky k letícímu závaží
        const v = views[p.src], from = new THREE.Vector3(v.x, h(v.x, v.z) + 1.35, v.z), len = Math.max(0.05, from.distanceTo(m.position));
        m.lookAt(from); m.userData.chain.scale.z = len; m.userData.chain.position.z = len / 2;
      } else if (m.isGroup && !p.arc) m.rotation.y += dt * 30;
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
    scenery.tick(dt, camera, cam.mode === 'follow' || lobby);
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = tickNo++ % 3 === 0; // stíny stačí obnovovat každý třetí snímek
    renderer.render(scene, camera);
  }

  // dotyk a myš: tažení = otáčení/posun, dva prsty nebo kolečko = zoom
  const pts = new Map();
  let pinch = 0;
  const zoom = f => {
    const big = { 5: 1, 10: 2 }[lastSim?.size] ?? 0; // větší bitva, dál jde kamera oddálit
    if (['lobby', 'editor', 'scene'].includes(cam.mode)) return;
    if (cam.mode === 'plan') cam.plan.zoom = Math.max(0.4, Math.min([1.15, 1.3, 1.5][big], cam.plan.zoom * f));
    else if (cam.mode === 'top') cam.topWant = Math.max(14, Math.min([42, 48, 56][big], cam.topWant * f));
    else { let d = cam.want < 0.6 && f > 1 ? 1.5 : cam.want * f; cam.want = d < 1.3 ? 0 : Math.min([17, 20, 25][big], d); }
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
    if (cam.mode === 'scene') return;
    if (cam.mode === 'lobby' || cam.mode === 'editor') { cam.turn += dx * 0.012; return; }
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

  // scénka příběhu: rekvizity a herci na stejném terénu, jiné světlo
  function playScene(sim, spec) {
    stage.set(spec, { h: sim.world.height, hero: heroLook, lights: { hemi, sun } });
    const m = stage.mood; cam.mode = 'scene';
    scenery.fall.visible = false; // počasí si vede scénka sama
    scenery.far.traverse(o => o.material?.color.lerp(col(m.sky), { mlha: 1, noc: 1 }[spec.mood] ?? 0.6)); // obzor se ztrácí v oparu
    scene.background = col(m.sky); scene.fog.color.set(m.sky); scene.fog.near = m.near; scene.fog.far = m.far;
    hemi.color.set(m.hemi[0]); hemi.intensity = m.hemi[1]; sun.color.set(m.sun[0]); sun.intensity = m.sun[1];
  }
  function endScene() { stage.clear(); }
  return { cam, stage, sim: () => lastSim, playScene, endScene, setLook, setGuest, setWorld, drawPlan, drawRoutes, pick, frame, zoom, set onTap(fn) { onTap = fn; }, reset: () => { cam.plan = { zoom: 1, x: 0, z: 0 }; cam.want = 9; cam.yaw = 0; cam.pitch = 0.35; cam.topWant = 38; cam.pan = { x: 0, z: 7 }; cam.free = false; } };
}
