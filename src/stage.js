// Scénka příběhu ve 3D: rekvizity, herci, světlo a kamera, která sleduje, kdo mluví.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { makeFigure, weaponMesh } from './figure.js';
import { MOODS, ROLES } from './stageset.js';

export const Z0 = 16.4; // tábor stojí na volném místě vpředu, stejně jako v menu
export const CLUE_AT = [[-0.95, -1.55], [0.25, -1.95], [1.45, -1.5]];
const PLACE = { velitel: [-1.25, 0.25], takeda: [-2.45, 0.95], hattori: [2.65, 1.15], npc0: [1.25, 0.2], npc1: [0.35, 1.35], npc2: [-0.75, 1.6] };

const mat = c => new THREE.MeshLambertMaterial({ color: c });
const mesh = (g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(g, typeof c === 'string' ? mat(c) : c); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; };
const box = (a, b, c) => new THREE.BoxGeometry(a, b, c), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const glow = c => new THREE.MeshBasicMaterial({ color: c });

function prop(key) {
  const g = new THREE.Group(), wood = '#4b3322';
  if (key === 'ohniste') {
    for (let i = 0; i < 8; i++) g.add(mesh(new THREE.DodecahedronGeometry(0.11), '#6b645b', Math.sin(i * 0.785) * 0.4, 0.05, Math.cos(i * 0.785) * 0.4));
    for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.045, 0.05, 0.7, 6), wood, 0, 0.13, 0, 1.35, i * 1.05, 0));
    g.userData.flames = [0, 1, 2].map(i => { const f = mesh(new THREE.ConeGeometry(0.16 - i * 0.04, 0.5 + i * 0.12, 7), glow(['#e8541e', '#ff9a2e', '#ffe08a'][i]), 0, 0.36, 0); f.castShadow = false; g.add(f); return f; });
    g.userData.light = 0.9;
  } else if (key === 'stan') {
    const s = new THREE.Shape([[-1.1, 0], [0, 1.6], [1.1, 0]].map(p => new THREE.Vector2(...p)));
    g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 1.8, bevelEnabled: false }), '#cbb68c', 0, 0, -0.9), mesh(box(0.05, 1.75, 0.05), wood, 0, 0.87, -0.95), mesh(box(0.55, 1.05, 0.02), '#2a1c14', 0, 0.5, -0.92), mesh(cyl(0.12, 0.12, 0.02, 14), '#9e1b24', 0, 1.18, -0.92, Math.PI / 2));
  } else if (key === 'prapory') for (const x of [-0.55, 0.55]) g.add(mesh(cyl(0.03, 0.03, 3, 6), wood, x, 1.5, 0), mesh(box(0.5, 1.7, 0.02), x < 0 ? '#9e1b24' : '#e9d9b4', x + 0.27, 2.05, 0), mesh(cyl(0.14, 0.14, 0.01, 16), x < 0 ? '#e9d9b4' : '#9e1b24', x + 0.27, 2.35, -0.016, Math.PI / 2));
  else if (key === 'lucerna') {
    g.add(mesh(cyl(0.22, 0.27, 0.15, 6), '#8a867c', 0, 0.07), mesh(cyl(0.09, 0.11, 0.7, 6), '#8a867c', 0, 0.48), mesh(box(0.4, 0.07, 0.4), '#8a867c', 0, 0.86), mesh(box(0.22, 0.22, 0.22), glow('#ffd58a'), 0, 1), mesh(new THREE.ConeGeometry(0.38, 0.24, 4), '#77736a', 0, 1.23, 0, 0, Math.PI / 4), mesh(new THREE.SphereGeometry(0.06, 8, 6), '#77736a', 0, 1.39));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(box(0.04, 0.24, 0.04), '#8a867c', x * 0.12, 1, z * 0.12));
    g.userData.light = 1.05;
  } else if (key === 'stul') { g.add(mesh(box(1.1, 0.06, 0.65), '#6b4a2c', 0, 0.5, 0), mesh(box(0.75, 0.01, 0.45), '#e9d9b4', 0, 0.537, 0, 0, 0.12), mesh(box(0.3, 0.012, 0.03), '#9e1b24', 0.05, 0.545, 0.02, 0, 0.6)); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(box(0.06, 0.5, 0.06), wood, x * 0.48, 0.25, z * 0.26)); }
  else if (key === 'vuz') { g.add(mesh(box(1.7, 0.1, 0.9), '#6b4a2c', 0, 0.6, 0), mesh(box(1.7, 0.25, 0.05), '#5a3d24', 0, 0.76, 0.43), mesh(box(1.7, 0.25, 0.05), '#5a3d24', 0, 0.76, -0.43), mesh(cyl(0.035, 0.035, 1.5, 6), wood, 1.4, 0.5, 0.25, 0, 0, 1.45), mesh(cyl(0.035, 0.035, 1.5, 6), wood, 1.4, 0.5, -0.25, 0, 0, 1.45)); for (const z of [-0.54, 0.54]) { g.add(mesh(new THREE.TorusGeometry(0.46, 0.045, 6, 20), wood, -0.1, 0.46, z)); for (let i = 0; i < 4; i++) g.add(mesh(box(0.05, 0.9, 0.04), wood, -0.1, 0.46, z, 0, 0, i * Math.PI / 4)); } for (const [x, z] of [[-0.45, 0.1], [0.1, -0.12], [0.5, 0.12]]) g.add(mesh(new THREE.SphereGeometry(0.27, 9, 7), '#bfa878', x, 0.8, z)); }
  else if (key === 'sudy') for (const [x, z, y] of [[0, 0, 0.32], [0.55, 0.12, 0.32], [0.27, 0.05, 0.92]]) g.add(mesh(cyl(0.25, 0.25, 0.58, 12), '#c2a26a', x, y, z), mesh(cyl(0.258, 0.258, 0.05, 12), '#5a3d24', x, y + 0.14, z), mesh(cyl(0.258, 0.258, 0.05, 12), '#5a3d24', x, y - 0.14, z));
  else if (key === 'trosky') { for (const [x, z, ry, rz, l] of [[0, 0, 0.4, 0.5, 2.2], [0.4, 0.2, -0.5, 1.2, 1.9], [-0.5, 0.1, 1.2, 0.9, 1.6], [0.1, -0.2, 0.1, 1.5, 2.4]]) g.add(mesh(box(0.15, l, 0.15), '#1f1814', x, l * 0.32 * Math.cos(rz) + 0.12, z, 0, ry, rz)); g.add(mesh(box(0.17, 1.9, 0.17), '#2a1f18', -1, 0.95, 0.3)); }
  else if (key === 'kameny') for (const [x, z, r] of [[0, 0, 0.45], [0.6, 0.2, 0.3], [-0.45, 0.25, 0.25]]) g.add(mesh(new THREE.DodecahedronGeometry(r), '#6f6a60', x, r * 0.6, z, x, z, 0));
  return g;
}
const SPOT = { ohniste: [0.05, -0.75, 0], stan: [3.5, 3, 0.5], prapory: [-3.5, 2.7, 0.15], lucerna: [3.45, 0.2, 0.2], stul: [-0.15, 1.35, 0.1], vuz: [-4.1, 0.9, 0.5], sudy: [3.9, -0.4, 0], trosky: [-2.9, 3, 0.2], kameny: [4.6, 1.4, 0] };

export function createStage({ scene, pose }) {
  let group = null, actors = {}, flames = [], light = null, h = () => 0, t = 0, shot = null, eye = null, aim = null, clues = [], glideNow = true;
  const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const api = {
    on: false, mood: MOODS.soumrak,
    set(spec, { h: height, hero }) {
      api.clear(); h = height; t = 0; group = new THREE.Group(); scene.add(group); api.on = true; api.mood = MOODS[spec.mood] ?? MOODS.soumrak;
      const at = (o, x, z, ry = 0) => { o.position.set(x, h(x, Z0 + z), Z0 + z); o.rotation.y = ry; group.add(o); return o; };
      let lamp = null;
      for (const key of new Set(spec.props)) if (SPOT[key]) { const g = at(prop(key), ...SPOT[key]); if (g.userData.flames) flames.push(...g.userData.flames); if (g.userData.light && !lamp) lamp = { x: g.position.x, y: g.position.y + g.userData.light, z: g.position.z }; }
      if (lamp) { light = new THREE.PointLight('#ff9d4a', api.mood.fire, 13, 1.6); light.position.set(lamp.x, lamp.y, lamp.z); group.add(light); }
      const cast = [['velitel', { ...hero, weapon: 'katana' }], ['takeda', { helmet: 'kasa', armor: '#7d2429', lace: '#f08a7a', mon: 'kruh', monColor: '#f08a7a', weapon: 'jari' }], ['hattori', { helmet: 'kabuto', armor: '#7d2429', lace: '#8fc7b5', mon: 'kruh', monColor: '#8fc7b5', weapon: 'katana' }], ...spec.npcs.slice(0, 3).map((n, i) => [n.id, ROLES[n.role] ?? ROLES.rolnik, PLACE['npc' + i]])];
      cast.forEach(([id, look, place], i) => {
        if (spec.absent?.includes(id)) return;
        const f = makeFigure({ crest: 'none', back: 'none', ...look }, { ink: true }), [x, z] = place ?? PLACE[id], w = weaponMesh(look.weapon);
        group.add(f.root); f.arms[0].hand.add(w); f.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
        const npc = i > 2, side = x < 0 ? -1 : 1;
        actors[id] = { ...f, weapon: w, kind: look.weapon ?? 'none', x: x + side * (npc ? 3.2 : 2.2), z: z + (npc ? 1.2 : 1.8), gx: x, gz: Z0 + z, wait: npc ? 1.1 : i * 0.25, face: 0, to: null, bow: 0, npc };
        actors[id].z += Z0;
      });
      clues = (spec.clues ?? []).map((c, i) => { const [x, z] = CLUE_AT[i], g = new THREE.Group(); g.add(mesh(box(0.26, 0.02, 0.19), '#e9d9b4', 0, 0.03, 0, 0, i), mesh(new THREE.TorusGeometry(0.28, 0.018, 5, 26), glow('#ffd98a'), 0, 0.05, 0, Math.PI / 2)); g.visible = false; return at(g, x, z); });
      api.look(null); glideNow = true;
    },
    clear() { if (group) { group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); group.removeFromParent(); } group = null; actors = {}; flames = []; light = null; clues = []; api.on = false; },
    // kdo mluví (null = celek)
    look(id) { shot = actors[id] ? { id } : null; for (const k in actors) actors[k].talk = k === id ? t : null; },
    skip() { for (const a of Object.values(actors)) { a.wait = 0; a.x = a.gx; a.z = a.gz; } },
    bow(id) { if (actors[id]) actors[id].bow = t + 1.6; },
    showClues(left) { clues.forEach((c, i) => { c.visible = left.includes(i); }); },
    inspect(i) { const a = actors.velitel, [x, z] = CLUE_AT[i] ?? [0, 0]; shot = { x, z: Z0 + z }; if (a) { a.gx = x - 0.15; a.gz = Z0 + z + 0.55; a.kneel = true; } },
    back() { const a = actors.velitel; if (a) { [a.gx, a.gz] = [PLACE.velitel[0], Z0 + PLACE.velitel[1]]; a.kneel = false; } api.look(null); },
    tick(dt) {
      t += dt;
      const speaker = shot?.id && actors[shot.id];
      for (const [id, a] of Object.entries(actors)) {
        let walking = false;
        if ((a.wait -= dt) <= 0) {
          const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), v = Math.min(d, 1.9 * dt);
          if (d > 0.02) { a.x += dx / d * v; a.z += dz / d * v; walking = d > 0.05; a.want = Math.atan2(dx, dz); }
        }
        if (!walking) { // dívá se na toho, kdo mluví, ale tvář nechá napůl ke kameře
          const o = speaker && speaker !== a ? speaker : a.npc ? actors.velitel : Object.values(actors).find(q => q.npc) ?? actors.velitel;
          const to = o && o !== a ? Math.atan2(o.x - a.x, o.z - a.z) : Math.PI;
          a.want = a.kneel ? Math.PI : Math.PI + angle(to - Math.PI) * 0.62;
        }
        a.face += angle((a.want ?? Math.PI) - a.face) * (1 - Math.exp(-7 * dt));
        const y = h(a.x, a.z);
        a.root.position.set(a.x, y, a.z); a.root.rotation.y = a.face;
        pose({ t }, { weapon: a.kind, atk: -9, aim: 0, status: '', hp: 100 }, a, walking);
        const low = a.kneel && !walking;
        a.body.scale.y += ((low ? 0.66 : 1) - a.body.scale.y) * Math.min(1, dt * 7);
        if (a.bow > t) a.body.rotation.x = Math.sin((a.bow - t) / 1.6 * Math.PI) * 0.6; else if (low) a.body.rotation.x = 0.35;
        if (a.talk !== null && a.talk !== undefined && !walking) { const s = t - a.talk; a.arms[1].arm.rotation.x = -0.55 - Math.sin(s * 3.1) * 0.28; a.arms[1].arm.rotation.z = 0.25 + Math.sin(s * 2.1) * 0.15; }
        a.body.position.y = walking ? Math.abs(Math.sin(t * 11)) * 0.025 : Math.sin(t * 1.4 + a.gx) * 0.008;
      }
      flames.forEach((f, i) => { const k = 0.85 + Math.sin(t * (9 + i * 3) + i) * 0.17; f.scale.set(1 / k, k, 1 / k); f.rotation.y = t * (2 + i); });
      if (light) light.intensity = api.mood.fire * (0.86 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17.3) * 0.06);
      clues.forEach((c, i) => { c.children[1].scale.setScalar(1 + Math.sin(t * 3 + i) * 0.14); });
    },
    camera(cam, dt, ground, height) {
      const base = height(0, Z0), wide = cam.aspect < 0.8 ? 1.3 : 1;
      let e, l;
      const a = shot?.id && actors[shot.id];
      if (a) { const s = a.x < 0 ? 1 : -1; e = [a.x + s * 0.75, height(a.x, a.z) + 1.75, a.z - 2.7 * wide]; l = [a.x + s * 0.12, height(a.x, a.z) + 1.35, a.z]; }
      else if (shot) { const y = height(shot.x, shot.z); e = [shot.x + 1.1, y + 1.2, shot.z - 2.2 * wide]; l = [shot.x, y + 0.5, shot.z + 0.2]; }
      else { e = [Math.sin(t * 0.18) * 0.6, base + 2.15, Z0 - 6.4 * wide]; l = [0, base + 0.95, Z0 + 0.6]; }
      e[1] = Math.max(e[1], ground(e[0], e[2]) + 0.55);
      const k = glideNow ? 1 : 1 - Math.exp(-2.6 * dt); glideNow = false;
      eye = eye ? eye.map((v, i) => v + (e[i] - v) * k) : e; aim = aim ? aim.map((v, i) => v + (l[i] - v) * k) : l;
      cam.position.set(...eye); cam.lookAt(...aim);
    },
  };
  return api;
}
