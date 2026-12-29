// Scénka příběhu ve 3D: hraje režii z direct.js – kulisy, počasí, herce, gesta a záběry.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { makeFigure, weaponMesh, merge, vc, bend, STANCE } from './figure.js';
import { makePiece } from './pieces.js';
import { MOODS, ROLES, BACK } from './stageset.js';

export const Z0 = 16.4; // jeviště stojí na volném místě vpředu, stejně jako tábor v menu
export const CLUE_AT = [[0.95, -1.55], [-0.25, -1.95], [-1.45, -1.5]];
const wx = x => -x, wz = y => Z0 - 1.5 + y; // jeviště z pohledu diváka → svět
const angle = a => Math.atan2(Math.sin(a), Math.cos(a)), hash = i => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
const DOWN = ['kleci', 'sedi', 'svazany', 'raneny'], WALL_TOP = 1.94 * 1.1;

export function createStage({ scene, pose }) {
  let group = null, actors = {}, flames = [], lights = [], smokes = [], rain = null, h = () => 0, t = 0, shot = null, eye = null, aim = null, clues = [], cut = true, dir = null, beat = -1, shake = 0;
  const live = () => Object.values(actors).filter(a => Math.abs(a.x) < 6.6 && !a.extra);

  function person(id, look, at, more = {}) {
    const f = makeFigure({ crest: 'none', back: 'none', ...look }, { ink: true }), w = weaponMesh(more.state === 'svazany' ? 'none' : look.weapon);
    if (more.state === 'svazany') { look = { ...look, weapon: undefined }; f.upper.add(new THREE.Mesh(merge([0.92, 1.0, 1.1].map((y, i) => [new THREE.TorusGeometry(0.345 - i * 0.018, 0.018, 5, 20), '#cbb27c', 0, y, 0, Math.PI / 2, 0, 0, 1.1]).concat([[new THREE.TorusGeometry(0.1, 0.02, 5, 12), '#cbb27c', 0, 0.86, -0.36]])), vc())); }
    group.add(f.root); f.arms[0].hand.add(w);
    const x = wx(at[0]), z = wz(at[1]), from = more.enter;
    actors[id] = { ...f, id, weapon: w, kind: look.weapon ?? 'none', x: from === 'vlevo' ? wx(-7.5) : from === 'vpravo' ? wx(7.5) : x, z: from === 'pozadu' ? wz(8.8) : z, gx: x, gz: z, pace: 1.9, wait: 0, face: Math.PI, low: DOWN.includes(more.pose) ? 1 : 0, lift: more.where === 'na_hradbe' ? WALL_TOP : 0, act: null, posture: 'stoji', seed: hash(x * 3 + z) * 6, ...more };
    actors[id].posture = more.pose ?? 'stoji'; delete actors[id].pose;
  }
  // počasí: body v kvádru kolem jeviště
  const FALL = { kvety: ['#f6b3c4', 0.12, 170, 0.55, 0.5], listi: ['#d8702c', 0.15, 130, 0.7, 0.6], snih: ['#ffffff', 0.075, 420, 0.8, 0.25], dest: ['#aebfca', 0.07, 620, 9, 0.1], popel: ['#ff9a4a', 0.07, 150, -0.5, 0.6], svetlusky: ['#f4f08a', 0.12, 46, 0, 0.5] };
  function weather(kind) {
    const f = FALL[kind]; if (!f) return null;
    const p = new Float32Array(f[2] * 3); for (let i = 0; i < f[2]; i++) p.set([(hash(i) - 0.5) * 18, hash(i + 500) * 7, Z0 - 5 + hash(i + 900) * 17], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const o = new THREE.Points(g, new THREE.PointsMaterial({ color: f[0], size: f[1], transparent: true, opacity: 0.85 })); o.frustumCulled = false; group.add(o);
    return { o, p, kind, v: f[3], sway: f[4] };
  }
  const spotOf = at => typeof at === 'string' ? actors[at] && { x: actors[at].x, z: actors[at].z } : Array.isArray(at) ? { x: wx(at[0]), z: wz(at[1]) } : null;

  const api = {
    on: false, mood: MOODS.soumrak,
    set(spec, { h: height, hero }) {
      api.clear(); t = 0; group = new THREE.Group(); scene.add(group); api.on = true; api.mood = MOODS[spec.mood] ?? MOODS.soumrak; dir = spec.dir; beat = -1; h = height;
      if (dir.backdrop === 'sin') { let top = -9; for (let x = -7; x <= 7; x++) for (let z = -5; z <= 9; z++) top = Math.max(top, height(x, Z0 + z)); h = () => top + 0.08; } // rovná podlaha síně
      const snow = spec.theme === 'zima' && dir.backdrop !== 'sin', spots = [];
      for (const p of [...(BACK[dir.backdrop] ?? []), ...dir.set]) {
        const g = makePiece(p.key, { snow, size: p.size }); if (!g) continue;
        const x = wx(p.at[0]), z = wz(p.at[1]), y = p.key === 'voda' ? Math.max(h(x, z), h(x - 3, z), h(x + 3, z)) : h(x, z);
        g.position.set(x, y - (p.at[1] > 7 && p.key !== 'voda' && p.key !== 'sin' ? 0.12 : 0), z); g.rotation.y = -p.turn * Math.PI / 180; group.add(g);
        flames.push(...g.userData.flames);
        const up = v => { const q = new THREE.Vector3(...v).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y); return q.add(g.position); };
        if (g.userData.light) spots.push(up(g.userData.light));
        if (g.userData.smoke && smokes.length < 15) { const q = up(g.userData.smoke); for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), new THREE.MeshLambertMaterial({ color: '#3a3431', transparent: true, depthWrite: false })); group.add(m); smokes.push({ m, x: q.x, y: q.y, z: q.z, k: i / 5 }); } }
      }
      // telefon zvládne dvě bodová světla: ta nejblíž hercům
      spots.sort((a, b) => Math.hypot(a.x, a.z - Z0) - Math.hypot(b.x, b.z - Z0));
      for (const [i, p] of spots.slice(0, 2).entries()) { const l = new THREE.PointLight('#ff9d4a', 1, i ? 16 : 13, 1.6); l.position.copy(p); l.userData.k = i ? 1.3 : 1; group.add(l); lights.push(l); }
      const HERO = { velitel: { ...hero, weapon: 'katana' }, takeda: { helmet: 'kasa', armor: '#7d2429', lace: '#f08a7a', mon: 'kruh', monColor: '#f08a7a', weapon: 'jari' }, hattori: { helmet: 'kabuto', armor: '#7d2429', lace: '#8fc7b5', mon: 'kruh', monColor: '#8fc7b5', weapon: 'katana' } };
      const looks = { ...HERO, ...Object.fromEntries(spec.npcs.map(n => [n.id, { ...(ROLES[n.role] ?? ROLES.rolnik), ...(n.armor ? { armor: n.armor } : {}), ...(n.lace ? { lace: n.lace } : {}), ...(n.helmet ? { helmet: n.helmet } : {}) }])) };
      for (const [id, a] of Object.entries(dir.actors)) if (looks[id]) person(id, looks[id], a.at, { enter: a.enter, pose: a.pose, stare: a.face, npc: !HERO[id], where: a.where, state: a.state });
      let n = 0;
      for (const c of dir.crowd) for (let i = 0; i < c.count && n < 6; i++, n++) person('dav' + n, ROLES[c.role], [c.at[0] + (i - (c.count - 1) / 2) * 0.95, c.at[1] + (i % 2) * 0.5], { pose: c.pose, extra: true, npc: true });
      clues = (spec.clues ?? []).map((c, i) => {
        const [x, z] = CLUE_AT[i], g = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.19), new THREE.MeshLambertMaterial({ color: '#e9d9b4' })), b = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 5, 26), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
        a.position.y = 0.03; a.rotation.y = i; b.position.y = 0.05; b.rotation.x = Math.PI / 2; g.add(a, b); g.visible = false; g.position.set(x, h(x, Z0 + z), Z0 + z); group.add(g); return g;
      });
      rain = weather(dir.weather); shot = { type: 'celek' }; cut = true; eye = aim = null;
    },
    clear() { if (group) { group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); group.removeFromParent(); } group = null; actors = {}; flames = []; lights = []; smokes = []; clues = []; rain = null; api.on = false; },
    // replika i: záběr a co kdo dělá
    beat(i, who) {
      const b = dir.beats[i]; if (!b) return;
      for (const a of Object.values(actors)) a.talk = a.id === who ? t : null;
      shot = b.shot; cut = beat < 0 || ['pres_rameno', 'nadhled', 'pohled'].includes(b.shot.type) || Math.abs(i - beat) !== 1; shot.t = t;
      if (i > beat) b.do.forEach((d, k) => { const a = actors[d.who]; if (!a) return;
        if (d.act === 'jdi' || d.act === 'bez') { a.gx = wx(d.to[0]); a.gz = wz(d.to[1]); a.pace = d.act === 'bez' ? 3.7 : 1.9; a.wait = k * 0.25; a.posture = 'stoji'; return; }
        const delay = k * 0.3;
        if (d.act === 'poklekni') { a.posture = 'kleci'; return; } if (d.act === 'sedni') { a.posture = 'sedi'; return; } if (d.act === 'vstan') { a.posture = 'stoji'; return; }
        if (d.act === 'lekni') { a.gz += a.gz < a.z ? 0 : 0.5; a.pace = 2.6; shake = 0.25; }
        a.act = { kind: d.act, t: t + delay, at: d.at ?? null };
      });
      beat = Math.max(beat, i);
    },
    skip() { for (const a of Object.values(actors)) { a.wait = 0; a.x = a.gx; a.z = a.gz; } },
    bow(id) { if (actors[id]) actors[id].act = { kind: 'ukloni', t }; },
    showClues(left) { clues.forEach((c, i) => { c.visible = left.includes(i); }); },
    inspect(i) { const a = actors.velitel, [x, z] = CLUE_AT[i] ?? [0, 0]; shot = { type: 'stopa', x, z: Z0 + z, t }; if (a) { a.home ??= [a.gx, a.gz]; a.gx = x + 0.15; a.gz = Z0 + z + 0.6; a.posture = 'kleci'; } },
    back() { const a = actors.velitel; if (a?.home) { [a.gx, a.gz] = a.home; a.home = null; a.posture = 'stoji'; } for (const q of Object.values(actors)) q.talk = null; shot = { type: 'celek', t }; },
    tick(dt) {
      t += dt;
      const talker = Object.values(actors).find(a => a.talk !== null && a.talk !== undefined);
      for (const a of Object.values(actors)) {
        let walking = false;
        if ((a.wait -= dt) <= 0) {
          const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), v = Math.min(d, a.pace * dt);
          if (d > 0.03) { a.x += dx / d * v; a.z += dz / d * v; walking = d > 0.06; if (walking) a.want = Math.atan2(dx, dz); }
        }
        const act = a.act, s = act ? t - act.t : 0;
        if (!walking) { // dívá se na mluvčího (nebo na to, na co ukazuje), tvář napůl ke kameře
          const o = act?.at && s < 2.6 ? spotOf(act.at) : talker && talker !== a ? talker : a.stare === 'kamera' ? null : actors[a.stare] ?? (a.npc ? actors.velitel : Object.values(actors).find(q => q.npc && !q.extra) ?? actors.velitel);
          const to = o && o !== a ? Math.atan2(o.x - a.x, o.z - a.z) : Math.PI;
          a.want = a.posture === 'kleci' && a.home ? Math.PI : Math.PI + angle(to - Math.PI) * (act?.kind === 'ukaz' && s < 2.6 ? 0.5 : (shot.type === 'detail' || shot.type === 'podhled') && actors[shot.on] === a ? 0.4 : 0.66); // v detailu je mluvčímu vidět do tváře
        }
        a.face += angle((a.want ?? Math.PI) - a.face) * (1 - Math.exp(-7 * dt));
        a.root.position.set(a.x, h(a.x, a.z) + a.lift, a.z); a.root.rotation.set(0, a.face, 0);
        pose({ t: t + a.seed }, { weapon: a.kind, atk: -9, aim: 0, status: '', hp: 100 }, a, walking);
        // klek a sed: tělo dolů, nohy dozadu
        a.low += ((DOWN.includes(a.posture) && !walking ? 1 : 0) - a.low) * Math.min(1, dt * 6);
        const B = a.body, [r, l] = a.arms;
        if (STANCE[a.posture]) a.stance = a.posture;
        B.position.y = (walking ? Math.abs(Math.sin(t * 11)) * 0.025 : Math.sin(t * 1.4 + a.seed) * 0.008) - bend(a, a.stance ?? 'kleci', a.low);
        if (a.posture === 'svazany') { r.arm.rotation.set(0.62, 0, 0.42); l.arm.rotation.set(0.62, 0, -0.42); } // ruce svázané za zády
        if (a.posture === 'raneny') l.arm.rotation.set(-0.95, 0, -0.75);
        if (!walking && !a.lift && talker?.lift && a.low < 0.1) a.upper.rotation.x -= 0.12; // vzhlíží k hradbě
        if (a.lift && a.low < 0.1) a.upper.rotation.x += 0.1;
        if (a.talk !== null && a.talk !== undefined && !walking && a.posture !== 'svazany' && !(act && s >= 0 && s < 2)) { const q = t - a.talk; l.arm.rotation.x = -0.55 - Math.sin(q * 3.1) * 0.28; l.arm.rotation.z = 0.25 + Math.sin(q * 2.1) * 0.15; B.rotation.z = Math.sin(q * 1.7) * 0.02; }
        if (act && s >= 0) {
          const k = n => Math.sin(Math.min(1, s / n) * Math.PI), hold = n => Math.min(1, s * 4) * (s > n ? Math.max(0, 1 - (s - n) * 3) : 1); // hold: rychle nahoru, výdrž, zpět
          const mixArm = (arm, x, z, w) => { arm.rotation.x += (x - arm.rotation.x) * w; arm.rotation.z += (z - arm.rotation.z) * w; };
          switch (act.kind) {
            case 'ukloni': B.rotation.x += k(1.7) * 0.62; break;
            case 'ukaz': mixArm(l.arm, -1.52, 0.1, hold(2.2)); break;
            case 'mavni': mixArm(l.arm, -0.3, 2.5 + Math.sin(s * 9) * 0.3, hold(1.9)); break;
            case 'tas': mixArm(r.arm, -1.9, -0.25, hold(2.6)); B.rotation.x += hold(2.6) * 0.1; if (a.weapon) a.weapon.rotation.x = 0.45 + 1.9 - hold(2.6) * 0.7; break;
            case 'pokyv': B.rotation.x += Math.max(0, Math.sin(s * 7)) * 0.16 * hold(1.3); break;
            case 'zavrt': a.root.rotation.y += Math.sin(s * 8) * 0.24 * hold(1.4); break;
            case 'zaloz': mixArm(l.arm, -1.0, -0.75, hold(5)); mixArm(r.arm, -0.9, 0.7, a.kind === 'none' ? hold(5) : 0); break;
            case 'oslav': mixArm(l.arm, -2.7 + Math.sin(s * 8) * 0.2, 0.3, hold(2.3)); mixArm(r.arm, -2.7 + Math.cos(s * 8) * 0.2, -0.3, hold(2.3)); B.position.y += Math.abs(Math.sin(s * 6)) * 0.09 * hold(2.3); break;
            case 'smutek': B.rotation.x += hold(4) * 0.3; mixArm(l.arm, 0, 0.05, hold(4)); break;
            case 'lekni': B.rotation.x -= k(1) * 0.3; mixArm(l.arm, -1.3, 0.5, hold(0.9)); mixArm(r.arm, -1.2, -0.5, a.kind === 'none' ? hold(0.9) : 0); break;
            case 'padni': { const f = Math.min(1, s * 1.8); B.rotation.x = f * f * 1.45; B.position.y = -f * 0.32; break; }
            case 'mluvi': l.arm.rotation.x = -0.7 - Math.sin(s * 3.4) * 0.35; l.arm.rotation.z = 0.35 + Math.sin(s * 2.3) * 0.25; break;
          }
          if (s > 6 && act.kind !== 'padni') a.act = null;
        }
      }
      flames.forEach((f, i) => { const k = 0.85 + Math.sin(t * (9 + (i % 3) * 3) + i) * 0.17; f.scale.set(1 / k, k, 1 / k); f.rotation.y = t * (2 + (i % 3)); });
      lights.forEach((l, i) => { l.intensity = api.mood.fire * l.userData.k * (0.86 + Math.sin(t * 11 + i) * 0.08 + Math.sin(t * 17.3 + i * 2) * 0.06); });
      for (const s of smokes) { const k = (s.k + t * 0.16) % 1; s.m.position.set(s.x + k * 1.1 + Math.sin(t + s.k * 9) * 0.15, s.y + k * 3.6, s.z); s.m.scale.setScalar(0.6 + k * 2.4); s.m.material.opacity = 0.42 * (1 - k) * Math.min(1, k * 6); }
      clues.forEach((c, i) => { c.children[1].scale.setScalar(1 + Math.sin(t * 3 + i) * 0.14); });
      if (rain) {
        const { p, kind, v, sway } = rain, base = h(0, Z0);
        for (let i = 0; i < p.length; i += 3) {
          if (kind === 'svetlusky') { p[i] += Math.sin(t * 0.7 + i) * dt * 0.5; p[i + 1] = base + 0.6 + (Math.sin(t * 0.5 + i * 1.7) + 1) * 1.1; p[i + 2] += Math.cos(t * 0.6 + i * 0.7) * dt * 0.4; continue; }
          p[i + 1] -= v * dt * (0.7 + hash(i) * 0.6); p[i] += Math.sin(t * 1.3 + i) * sway * dt;
          if (p[i + 1] < base - 0.2) p[i + 1] += 7; else if (p[i + 1] > base + 7) p[i + 1] -= 7;
        }
        rain.o.geometry.attributes.position.needsUpdate = true;
        if (kind === 'svetlusky') rain.o.material.opacity = 0.55 + Math.sin(t * 2.2) * 0.35;
      }
      shake = Math.max(0, shake - dt);
    },
    camera(cam, dt, ground, height) {
      const S = shot ?? { type: 'celek' }, tall = cam.aspect < 0.8, wide = tall ? 1.18 : 1, age = t - (S.t ?? 0), on = actors[S.on], other = actors[S.with], y = a => h(a.x, a.z) + a.lift - a.low * 0.42;
      const crew = live(), xs = crew.map(a => a.gx), cx = crew.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0, span = crew.length ? Math.max(...xs) - Math.min(...xs) : 4, base = h(0, Z0);
      const near = crew.length ? Math.min(...crew.map(a => a.gz)) : Z0, dist = Math.max(5.2, Math.min(tall ? 8.2 : 7.4, (span / 2 + 0.7) / Math.tan(cam.fov * Math.PI / 360) / Math.max(cam.aspect, 0.5)));
      let e, l;
      const all = () => { e = [cx + Math.sin(t * 0.18) * 0.5, base + 2.25, near - dist]; l = [cx, base + 1, near + 1.4]; };
      if (S.type === 'stopa') { const q = h(S.x, S.z); e = [S.x - 1.1, q + 1.25, S.z - 2.3 * wide]; l = [S.x, q + 0.45, S.z + 0.3]; }
      else if (S.type === 'jizda') { const k = Math.sin(Math.min(1, age / 9) * Math.PI - Math.PI / 2); e = [cx + k * Math.max(1.6, span * 0.45), base + 1.9 + age * 0.03, near - dist * 0.86]; l = [cx + k * Math.max(0.5, span * 0.28), base + 1.15, near + 2.2]; }
      else if (S.type === 'pohled' && S.at) { const p = { x: wx(S.at[0]), z: wz(S.at[1]) }; e = [p.x * 0.45, base + 2, near - 1.6 + Math.min(1.2, age * 0.12)]; l = [p.x, h(p.x, p.z) + 1.3, p.z]; }
      else if (on && (S.type === 'detail' || (S.type === 'pres_rameno' && on.low > 0.5))) { /* klečícího by záda druhého zakryla */ const s = on.x < 0 ? 1 : -1; e = [on.x + s * 0.62, y(on) + 1.62, on.z - 2.15 * wide + Math.min(0.35, age * 0.05)]; l = [on.x + s * 0.06, y(on) + 1.27, on.z]; }
      else if (S.type === 'podhled' && on) { const s = on.x < 0 ? 1 : -1; e = [on.x + s * 0.95, y(on) + 0.45, on.z - 2.35 * wide]; l = [on.x, y(on) + 1.35, on.z]; }
      else if (S.type === 'nadhled' && on) { e = [on.x + 1.4, y(on) + 5.4, on.z - 4.4 * wide]; l = [on.x, y(on) + 0.7, on.z + 0.3]; }
      else if (on && other && (S.type === 'pres_rameno' || (S.type === 'dvojice' && (Math.abs(on.z - other.z) > 2.6 || on.lift !== other.lift)))) { // za zády jednoho na druhého; když by kamera byla za kulisami, vezme je z boku
        const dx = on.x - other.x, dz = on.z - other.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, side = uz > -0.2 ? (ux > 0 ? 1 : -1) : 1;
        e = [other.x - ux * 1.9 * wide + uz * 0.95 * side, y(other) + 1.9, other.z - Math.max(uz, 0.35) * 1.9 * wide - 1.15]; l = [on.x, y(on) + 1.28, on.z];
      }
      else if (S.type === 'dvojice' && on && other) { const mx = (on.x + other.x) / 2, mz = (on.z + other.z) / 2, w = Math.abs(on.x - other.x), q = Math.max(2.9 * wide, (w / 2 + 0.65) / Math.tan(cam.fov * Math.PI / 360) / Math.max(cam.aspect, 0.5)); e = [mx + 0.3, y(on) + 1.65, Math.min(on.z, other.z) - Math.min(7, q)]; l = [mx, y(on) + 1.12, mz]; }
      else all();
      e[1] = Math.max(e[1], ground(e[0], e[2]) + 0.5, height(e[0], e[2]) + 0.5);
      if (shake > 0) { e[0] += Math.sin(t * 60) * shake * 0.08; e[1] += Math.cos(t * 53) * shake * 0.06; }
      const k = cut ? 1 : 1 - Math.exp(-2.6 * dt); cut = false;
      eye = eye ? eye.map((v, i) => v + (e[i] - v) * k) : e; aim = aim ? aim.map((v, i) => v + (l[i] - v) * k) : l;
      cam.position.set(...eye); cam.lookAt(...aim);
    },
  };
  return api;
}
