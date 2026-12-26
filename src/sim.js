// Simulace bitvy a exekutor stepQueue. Nezávislé na 3D (testovatelné v Node).
import { makeGrid, findPath, walkable, nearestFree } from './nav.js';
import { rng, HALF } from './terrain.js';
import { ALLIES, NAMES } from './plan.js';

export const WEAPONS = {
  katana: { name: 'Katana', range: 1.7, dmg: 26, cd: 0.9 },
  jari: { name: 'Jari', range: 2.8, dmg: 24, cd: 1.1 },
  naginata: { name: 'Naginata', range: 2.5, dmg: 27, cd: 1.3 },
  odaci: { name: 'Ó-dači', range: 2.2, dmg: 38, cd: 1.8 },
  kanabo: { name: 'Kanabó', range: 1.8, dmg: 42, cd: 2.0 },
  jumi: { name: 'Jumi', range: 20, dmg: 18, cd: 2.6, ranged: true, arc: true, speed: 21 },
  teppo: { name: 'Teppó', range: 32, dmg: 48, cd: 8.5, ranged: true, speed: 70 },
  tate: { name: 'Tate', range: 1.4, dmg: 12, cd: 1.3 },
};
const SPEED = 3.6, RADIUS = 0.6;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function setWeapon(sim, unitId, weapon) {
  const u = sim.byId[unitId];
  const holder = sim.units.find(o => o.team === u.team && o !== u && o.weapon === weapon);
  if (holder) holder.weapon = u.weapon; // unikátnost v týmu: prohození
  u.weapon = weapon;
}

export function makeSim(world) {
  const r = rng(world.seed + 7);
  const grid = makeGrid(world);
  const mk = (id, name, team, weapon, x, z) => {
    const p = nearestFree(grid, x, z);
    return { id, name, team, weapon, armor: 'do-maru', hp: 100, x: p.x, z: p.z, face: team === 'ally' ? Math.PI : 0,
      queue: [], step: 0, stepT: 0, reactions: [], path: [], goal: null, cooldown: 0, aim: 0, reveal: 0, inBush: false, spotted: false, atk: -9, hitT: -9, route: null, stuckT: 0, crouch: false, hidden: false, status: 'Čeká na rozkaz', waiting: false };
  };
  const units = [
    mk('velitel', 'Velitel', 'ally', 'katana', 0, 13),
    mk('hattori', 'Hattori', 'ally', 'jumi', -4, 13),
    mk('takeda', 'Takeda', 'ally', 'jari', 4, 13),
  ];
  const doctrines = ['kryti_a_palba', 'obchvat', 'prepad', 'drzeni_vysiny'];
  const doctrine = doctrines[Math.floor(r() * doctrines.length)];
  const north = world.features.filter(f => f.side === 'north');
  const cover = north.filter(f => f.type === 'boulder');
  const gunAt = cover[Math.floor(r() * cover.length)] ?? { x: 0, z: -10, radius: 1 };
  units.push(mk('e_gun', 'Kurogane Džiró', 'enemy', 'teppo', gunAt.x + gunAt.radius + 0.9, gunAt.z - 0.3));
  const bush = north.find(f => f.type === 'bush');
  const second = doctrine === 'prepad' && bush ? bush : { x: -7, z: -11 };
  units.push(mk('e_yari', 'Kurogane Saburó', 'enemy', 'naginata', second.x, second.z));
  units.push(mk('e_kat', 'Kurogane Rjú', 'enemy', 'katana', doctrine === 'obchvat' ? 12 : 6, -12));
  const byId = Object.fromEntries(units.map(u => [u.id, u]));
  const sim = { dt: 0.05, world, grid, units, byId, doctrine, t: 0, shots: [], projectiles: [], log: [], fx: [], lastEnemyShot: -1, lastAllyHit: -1, orderAt: 0, over: null };
  updateStealth(sim, true);
  // V informačním kole je zahlédnut nejvýš jeden nebo dva nepřátelé, někdy žádný.
  const roll = r(), count = roll < 0.2 ? 0 : roll < 0.65 ? 1 : 2;
  sim.glimpsed = units.filter(e => e.team === 'enemy' && units.some(a => a.team === 'ally' && canSee(sim, a, e)))
    .map(e => [r(), e.id]).sort((a, b) => a[0] - b[0]).slice(0, count).map(x => x[1]);
  return sim;
}

const alive = (sim, team) => sim.units.filter(u => u.hp > 0 && (!team || u.team === team));
const foesOf = (sim, u) => alive(sim, u.team === 'ally' ? 'enemy' : 'ally');
const bushAt = (sim, u) => sim.world.features.find(f => f.type === 'bush' && dist(f, u) < f.radius);

const NOTICE = 14, CLOSE = 2.5;
const noticedBy = (sim, u) => foesOf(sim, u).some(f => dist(f, u) <= NOTICE && !blockedBy(sim, f, u) && !terrainBlocked(sim, f, u));

// Kdo vleze do keře nepozorován, zůstane skrytý, dokud nepřítel nepřijde blízko.
function updateStealth(sim, initial = false) {
  for (const u of sim.units) {
    const inside = !!bushAt(sim, u);
    if (inside && !u.inBush) u.spotted = !initial && noticedBy(sim, u);
    if (!inside) u.spotted = false;
    u.inBush = inside;
    u.hidden = inside && !u.spotted && u.reveal <= 0 && !foesOf(sim, u).some(f => dist(f, u) < CLOSE);
  }
}

export function terrainBlocked(sim, a, b) {
  const h = sim.world.height, ya = h(a.x, a.z) + 1.6, yb = h(b.x, b.z) + 1.2;
  for (let k = 0.1; k < 0.95; k += 0.06) {
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
    if (h(x, z) > ya + (yb - ya) * k) return { x, z };
  }
  return null;
}

// Protne úsečka a-b balvan? (arc = šíp: zastaví ho jen balvan těsně u cíle)
export function blockedBy(sim, a, b, arc = false) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
  let best = null, bk = 2;
  for (const f of sim.world.features) {
    if (f.type !== 'boulder') continue;
    const k = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.z - a.z) * dz) / l2));
    const px = a.x + dx * k, pz = a.z + dz * k;
    if (Math.hypot(px - f.x, pz - f.z) < f.radius && k < bk && (!arc || Math.hypot(b.x - px, b.z - pz) < 3)) { best = f; bk = k; }
  }
  return best ? { feature: best, x: a.x + dx * bk, z: a.z + dz * bk } : null;
}

export function canSee(sim, viewer, target) {
  if (target.hidden && dist(viewer, target) > CLOSE) return false;
  return !blockedBy(sim, viewer, target) && !terrainBlocked(sim, viewer, target);
}

// Kdo právě (nebo po splnění dřívějších kroků) jde ve formaci a za kým
const followStep = u => u.queue.slice(u.step).find(s => s.type === 'formation_follow');
const signature = steps => JSON.stringify(steps.filter(s => !['formation_follow', 'detach_from_formation'].includes(s.type)).map(s => [s.type, s.feature, s.side, !!s.cross, s.point]));
const MOVES = ['move_to', 'retreat_to', 'engage', 'hold_position', 'wait_until'];

export function applyPlan(sim, plan) {
  sim.orderAt = sim.t;
  if (plan.formation) sim.formationOrder = plan.formation === 'none' ? null : plan.formation.order;
  const alive = ALLIES.filter(id => sim.byId[id].hp > 0);
  const next = {};
  for (const id of alive) if (plan.units[id]) next[id] = plan.units[id].steps.map(s => ({ ...s }));

  // Formace platí dál, dokud ji hráč nezruší nebo bojovníkovi nedá jiný úkol
  let formation = plan.formation ?? null;
  if (!formation) {
    for (const id of alive) {
      const f = followStep(sim.byId[id]);
      if (!f || sim.byId[f.leader].hp <= 0) continue;
      const mine = next[id], theirs = next[f.leader];
      const together = !mine || (theirs && signature(mine) === signature(theirs) && mine.every(s => MOVES.includes(s.type)));
      if (together) next[id] = [{ type: 'formation_follow', leader: f.leader, shape: f.shape, slot: f.slot }];
    }
  } else if (formation === 'none') {
    for (const id of alive) if (!next[id] && followStep(sim.byId[id])) next[id] = [{ type: 'hold_position' }];
    for (const id in next) next[id] = next[id].filter(s => s.type !== 'formation_follow');
  } else {
    const order = formation.order.filter(id => alive.includes(id));
    const [leader, ...rest] = order;
    if (leader) {
      const lead = (next[leader] ?? []).filter(s => !['formation_follow', 'detach_from_formation'].includes(s.type));
      for (const id of rest) {
        const mine = next[id] ?? [];
        const follow = { type: 'formation_follow', leader, shape: formation.shape };
        // přípravné kroky (kryt, čekání) zůstanou, pohyb a útok nahradí následování
        const before = mine.findIndex(s => ['formation_follow', 'engage', 'move_to'].includes(s.type));
        next[id] = [...mine.slice(0, before < 0 ? mine.length : before).filter(s => ['take_cover', 'wait_until'].includes(s.type)), follow];
      }
      next[leader] = lead.length ? lead : [{ type: 'hold_position' }];
    }
  }

  for (const id in next) {
    const u = sim.byId[id];
    u.queue = next[id];
    u.reactions = plan.units[id]?.reactions ?? [];
    u.step = 0; u.stepT = 0; u.path = []; u.goal = null; u.waiting = false; u.crouch = false; u.route = null; u.spot = null; u.lockId = null; u.foe = null;
  }
}

// Každý následovník dostane vlastní místo, aby se dva netlačili na jeden bod
function formationSlot(sim, u, s) {
  const mates = ALLIES.filter(id => sim.byId[id].hp > 0 && followStep(sim.byId[id])?.leader === s.leader);
  const i = Math.max(0, mates.indexOf(u.id)), order = sim.formationOrder ?? [];
  const ranked = mates.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const n = order.length ? Math.max(0, ranked.indexOf(u.id)) : i, sign = n % 2 ? -1 : 1;
  if (s.shape === 'column') return { back: 1.7 * (n + 1), side: 0 };
  if (s.shape === 'line') return { back: 0, side: 1.7 * sign };
  return { back: 1.6, side: 1.4 * sign };
}

function findFeature(sim, u, step, type) {
  if (step.feature) return sim.world.features.find(f => f.id === step.feature);
  const mine = u.team === 'ally' ? 'south' : 'north';
  let list = sim.world.features.filter(f => f.type === type && (!step.side || !['south', 'north'].includes(step.side) || f.side === step.side));
  const own = list.filter(f => f.side === mine);
  if (own.length && !step.side) list = own;
  // kryt ve střední linii, ne kdesi za zády
  const line = type === 'boulder' ? list.filter(f => Math.abs(f.z) > 5 && Math.abs(f.z) < 11) : [];
  if (line.length) list = line;
  return list.sort((a, b) => dist(a, u) - dist(b, u))[0];
}

function pickTarget(sim, u, spec) {
  const foes = foesOf(sim, u);
  if (!foes.length) return null;
  if (spec && sim.byId[spec]?.hp > 0) return sim.byId[spec];
  if (spec === 'shooter') { const s = foes.find(f => WEAPONS[f.weapon].ranged); if (s) return s; }
  if (spec === 'weakest') return foes.slice().sort((a, b) => a.hp - b.hp)[0];
  return foes.slice().sort((a, b) => dist(a, u) - dist(b, u))[0];
}

function goTo(sim, u, p, exact = false) {
  if (!u.goal || dist(u.goal, p) > 0.8) {
    u.goal = { x: p.x, z: p.z };
    u.path = findPath(sim.grid, u, p);
    if (exact && walkable(sim.grid, p.x, p.z) && u.path.length) u.path[u.path.length - 1] = { x: p.x, z: p.z };
  }
}

function move(sim, u, dt, mult = 1) {
  if (!u.path.length) return true;
  const p = u.path[0], d = dist(u, p), w = sim.world, h = w.height;
  const wet = w.crossings.some(c => c.type === 'ford' && Math.abs(u.x - c.x) < c.half && Math.abs(u.z - w.riverZ(u.x)) < w.river.w);
  let v = SPEED * mult * (wet ? 0.65 : 1) * (u.inBush ? 0.55 : 1) * (u.weapon === 'tate' ? 0.85 : 1);
  // do kopce pomaleji
  if (d > 0.01) v /= 1 + Math.max(0, (h(u.x + (p.x - u.x) / d * 0.5, u.z + (p.z - u.z) / d * 0.5) - h(u.x, u.z)) / 0.5) * 0.6;
  v *= dt;
  if (d <= Math.max(v, 0.15) && walkable(sim.grid, p.x, p.z)) { u.x = p.x; u.z = p.z; u.path.shift(); return !u.path.length; }
  // na cílovém místě už stojí spolubojovník – stačí být vedle
  if (u.path.length === 1 && d < 1.2 && alive(sim, u.team).some(o => o !== u && !o.path.length && dist(o, p) < 0.9)) { u.path = []; return true; }
  const a0 = Math.atan2(p.x - u.x, p.z - u.z);
  u.face = a0;
  const others = alive(sim).filter(o => o !== u);
  const offs = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];
  const clear = off => { // nevrážet do někoho, kdo stojí v cestě
    const x = u.x + Math.sin(a0 + off) * 0.6, z = u.z + Math.cos(a0 + off) * 0.6;
    return walkable(sim.grid, x, z) && others.every(o => Math.hypot(o.x - x, o.z - z) > 0.85 || Math.hypot(o.x - x, o.z - z) >= dist(o, u));
  };
  const best = d > 1 ? offs.find(clear) : undefined;
  for (const off of best === undefined ? offs : [best, ...offs]) {
    const nx = u.x + Math.sin(a0 + off) * v, nz = u.z + Math.cos(a0 + off) * v;
    if (!walkable(sim.grid, nx, nz)) continue;
    u.x = nx; u.z = nz;
    break;
  }
  u.stuckT = dist(u, p) > d - v * 0.3 ? u.stuckT + dt : 0;
  if (u.stuckT > 0.7) { u.stuckT = 0; u.goal = null; u.path = []; }
  return false;
}

function separate(sim) {
  const list = alive(sim);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j], d = dist(a, b);
    if (d >= RADIUS * 1.6 || d === 0) continue;
    const push = (RADIUS * 1.6 - d) / 2, dx = (a.x - b.x) / d * push, dz = (a.z - b.z) / d * push;
    if (walkable(sim.grid, a.x + dx, a.z + dz)) { a.x += dx; a.z += dz; }
    if (walkable(sim.grid, b.x - dx, b.z - dz)) { b.x -= dx; b.z -= dz; }
  }
}

function hurt(sim, src, tgt, dmg) {
  if (tgt.weapon === 'tate') {
    const a = Math.atan2(src.x - tgt.x, src.z - tgt.z);
    if (Math.abs(Math.atan2(Math.sin(a - tgt.face), Math.cos(a - tgt.face))) < 1.1) dmg = Math.round(dmg * (WEAPONS[src.weapon].ranged ? 0.1 : 0.5));
  }
  tgt.hp = Math.max(0, tgt.hp - dmg);
  tgt.hitT = sim.t;
  if (tgt.team === 'ally') sim.lastAllyHit = sim.t;
  sim.log.push({ t: sim.t, text: `${src.name} zasáhl: ${tgt.name} (−${dmg})${tgt.hp ? '' : ', padl'}` });
}

function fire(sim, u, tgt) {
  const w = WEAPONS[u.weapon];
  u.cooldown = w.cd; u.aim = 0; u.reveal = 3; u.atk = sim.t;
  if (u.inBush && noticedBy(sim, u)) u.spotted = true;
  u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z);
  let block = blockedBy(sim, u, tgt, w.arc);
  if (!block && !w.arc) { const hit = terrainBlocked(sim, u, tgt); if (hit) block = { ...hit, feature: null }; }
  const end = block ?? tgt;
  sim.projectiles.push({ from: { x: u.x, z: u.z }, to: { x: end.x, z: end.z }, k: 0, dur: dist(u, end) / w.speed, arc: !!w.arc, src: u.id, tgt: tgt.id, block: block ? block.feature?.id ?? 'ground' : null });
  if (u.team === 'enemy') sim.lastEnemyShot = sim.t;
  if (u.weapon === 'teppo') sim.fx.push({ type: 'smoke', x: u.x, z: u.z, t: sim.t });
  sim.log.push({ t: sim.t, text: `${u.name} vystřelil (${w.name}) na: ${tgt.name}` });
}

// Útok na to, co je v dosahu, bez pohybu
function strikeInReach(sim, u, preferred) {
  const w = WEAPONS[u.weapon];
  if (u.cooldown > 0) return false;
  const inReach = foesOf(sim, u).filter(f => dist(u, f) <= w.range && canSee(sim, u, f));
  if (!inReach.length) return false;
  const f = inReach.includes(preferred) ? preferred : inReach.sort((a, b) => dist(a, u) - dist(b, u))[0];
  if (w.ranged) return drawShot(sim, u, f);
  else { u.cooldown = w.cd; u.reveal = 2.5; u.atk = sim.t;
    if (u.inBush && noticedBy(sim, u)) u.spotted = true; u.face = Math.atan2(f.x - u.x, f.z - u.z); hurt(sim, u, f, w.dmg); sim.fx.push({ type: 'slash', x: f.x, z: f.z, t: sim.t }); }
  return true;
}

// Natažení tětivy / přiložení k líci chvíli trvá
function drawShot(sim, u, tgt) {
  u.face = Math.atan2(tgt.x - u.x, tgt.z - u.z);
  u.aim += sim.dt;
  if (u.aim >= 0.6) fire(sim, u, tgt);
  return true;
}

function attack(sim, u, tgt, dt, mult = 1) {
  if (!tgt) return;
  const w = WEAPONS[u.weapon], d = dist(u, tgt);
  if (w.ranged) {
    if (d > w.range * 0.85 || (d > 2 && (blockedBy(sim, u, tgt, w.arc) || (!w.arc && terrainBlocked(sim, u, tgt))))) {
      if (!u.path.length) u.goal = null; // došel, ale pořád nevidí – hledej znovu
      goTo(sim, u, tgt); move(sim, u, dt, mult);
    } else {
      // střelec si drží odstup, ale zahnaný do kouta střílí zblízka
      const back = d < 4 && nearestFree(sim.grid, u.x + (u.x - tgt.x) / d * 3, u.z + (u.z - tgt.z) / d * 3);
      if (back && dist(back, u) > 1 && dist(back, tgt) > d + 1 && u.cooldown > 0) { goTo(sim, u, back); move(sim, u, dt); }
      else { u.path = []; u.goal = null; if (u.cooldown <= 0) drawShot(sim, u, tgt); }
    }
  } else if (d > w.range * 0.85) { goTo(sim, u, tgt); move(sim, u, dt, mult); }
  else { u.path = []; u.goal = null; strikeInReach(sim, u, tgt); }
}

function eventMet(sim, u, step) {
  const e = step.until;
  switch (e?.event) {
    case 'arrived': return !!u.goal && !u.path.length;
    case 'after_seconds': return u.stepT >= (e.value ?? 3);
    case 'all_allies_in_position': return alive(sim, u.team).every(a => a.waiting || !a.path.length);
    case 'enemy_fires': return sim.lastEnemyShot > sim.orderAt;
    case 'enemy_enters_range': return foesOf(sim, u).some(f => dist(u, f) <= (e.value ?? 6));
    case 'ally_hit': return sim.lastAllyHit > sim.orderAt;
    case 'target_reloading': { const t = pickTarget(sim, u, step.target ?? e.target ?? 'shooter'); return !!t && t.cooldown > 1; }
    case 'target_eliminated': { const t = step.target ?? e.target; return t === 'shooter' ? !foesOf(sim, u).some(f => WEAPONS[f.weapon].ranged) : sim.byId[u.lockId ?? t]?.hp <= 0; }
    default: return false;
  }
}

function nextStep(u) { u.step++; u.stepT = 0; u.path = []; u.goal = null; u.waiting = false; u.lockId = null; u.spot = null; u.route = null; u.foe = null; }

function coverSpot(sim, u, f) {
  const gun = foesOf(sim, u).find(e => WEAPONS[e.weapon].ranged) ?? { x: f.x, z: f.z + (u.team === 'ally' ? -10 : 10) };
  const a = Math.atan2(f.x - gun.x, f.z - gun.z);
  const mates = alive(sim, u.team).filter(o => o !== u && o.spot).map(o => o.spot);
  // vyber volné místo, které balvan opravdu kryje před střelcem
  let pick = null;
  for (const rad of [0.75, 0.95, 1.2]) {
    for (const off of [0, 0.45, -0.45, 0.25, -0.25, 0.65, -0.65]) {
      const rr = f.radius + rad, p = { x: f.x + Math.sin(a + off) * rr, z: f.z + Math.cos(a + off) * rr };
      if (walkable(sim.grid, p.x, p.z) && blockedBy(sim, gun, p) && mates.every(m => dist(m, p) > 0.95)) { pick = p; break; }
    }
    if (pick) break;
  }
  pick ??= nearestFree(sim.grid, f.x + Math.sin(a) * (f.radius + 0.9), f.z + Math.cos(a) * (f.radius + 0.9));
  u.spot = { id: f.id, ...pick };
}

// Aby se bojovníci netlačili na jeden bod, má každý vlastní místo vedle
function placePoint(sim, u, f) {
  if (!f) return null;
  const z = f.type === 'bridge' || f.type === 'ford' ? sim.world.riverZ(f.x) : f.z;
  const off = [0, -1, 1][ALLIES.indexOf(u.id)] ?? 0;
  return nearestFree(sim.grid, f.x + off, z);
}

function buildRoute(sim, u, s) {
  const w = sim.world, pts = [];
  const sx = s.side === 'right' ? 1 : -1; // levé křídlo = západ
  const c = s.feature && w.features.find(f => f.id === s.feature);
  if (c && (c.type === 'bridge' || c.type === 'ford')) {
    const zc = w.riverZ(c.x), from = u.z >= zc ? 1 : -1, off = [0, -0.6, 0.6][ALLIES.indexOf(u.id)] ?? 0;
    pts.push({ x: c.x + off, z: zc + from * 3.6 }, { x: c.x + off, z: zc - from * 3.6 });
  } else if (c) pts.push(placePoint(sim, u, c));
  if (s.type === 'flank') {
    const x = sx * (16 - ALLIES.indexOf(u.id) * 1.4), zs = w.riverZ(x);
    if (!c) pts.push({ x, z: zs + 6 });
    pts.push({ x, z: zs - 7 });
  }
  return pts.map(p => nearestFree(sim.grid, p.x, p.z));
}

// Nepřítel v cestě: nejdřív boj, potom pokračuje v rozkazu (krok se neztrácí)
function intercept(sim, u, s, dt) {
  if (!['move_to', 'flank', 'engage'].includes(s.type)) return false;
  const attacking = s.type !== 'engage' && u.queue.slice(u.step + 1).some(q => q.type === 'engage' || q.type === 'aim_and_fire');
  const ranged = WEAPONS[u.weapon].ranged;
  const radius = attacking ? (ranged ? 12 : 6) : (ranged ? 6 : 3.8);
  const near = foesOf(sim, u).filter(f => dist(u, f) <= radius + (f.id === u.foe ? 1.5 : 0) && canSee(sim, u, f))
    .sort((a, b) => dist(a, u) - dist(b, u));
  const foe = near.find(f => f.id === u.foe) ?? near[0];
  if (!foe) {
    if (u.foe) { u.foe = null; u.goal = null; u.path = []; }
    return false;
  }
  u.foe = foe.id; u.waiting = false; u.crouch = false;
  u.status = `Bojuje cestou: ${foe.name}`;
  attack(sim, u, foe, dt);
  return true;
}

// Krok se nikdy nepřeskočí, dokud není splněna jeho podmínka.
function runStep(sim, u, dt) {
  const s = u.queue[u.step];
  if (!s) { // prázdná / dokončená fronta: drž pozici, nenabíhej na nepřítele
    u.status = u.queue.length ? 'Drží pozici' : 'Čeká na rozkaz'; u.waiting = true; strikeInReach(sim, u); return;
  }
  u.stepT += dt;
  const label = s.label;
  const done = () => nextStep(u);
  if (intercept(sim, u, s, dt)) return;
  switch (s.type) {
    case 'move_to': case 'retreat_to': case 'hold_position': case 'take_cover': case 'hide_in_bush': case 'flank': case 'shield_wall': {
      let p = null;
      if (s.type === 'take_cover') { const f = findFeature(sim, u, s, 'boulder'); if (f) { if (!u.spot) coverSpot(sim, u, f); p = u.spot; } }
      else if (s.type === 'hide_in_bush') { const f = findFeature(sim, u, s, 'bush'); if (f) p = { x: f.x, z: f.z }; }
      else if (s.type === 'flank' || (s.cross && s.feature)) {
        u.route ??= { i: 0, pts: buildRoute(sim, u, s) };
        const through = u.route.i < u.route.pts.length - 1; // průchozí bod stačí minout těsně
        if (u.goal && ((through && dist(u, u.goal) < 1.1) || (!u.path.length && dist(u, u.goal) < 1.6))) {
          if (u.route.i >= u.route.pts.length - 1) { done(); return; }
          u.route.i++; u.goal = null;
        }
        p = u.route.pts[u.route.i];
      } else if (s.feature) p = placePoint(sim, u, sim.world.features.find(f => f.id === s.feature));
      else if (s.point) p = s.point;
      u.status = label ?? { move_to: 'Přesun', retreat_to: 'Ústup', hold_position: 'Drží pozici', take_cover: 'Do krytu', hide_in_bush: 'Do keře', flank: 'Obchvat ' + (s.side === 'right' ? 'zprava' : 'zleva'), shield_wall: 'Štítová hradba' }[s.type];
      const lagging = alive(sim, u.team).some(o => o.queue[o.step]?.type === 'formation_follow' && o.queue[o.step].leader === u.id && dist(o, u) > 4.5);
      if (p) { goTo(sim, u, p, true); move(sim, u, dt, lagging ? 0.5 : 1); }
      const arrived = !u.path.length;
      if (s.type === 'take_cover' && arrived) u.crouch = true;
      if (arrived || !WEAPONS[u.weapon].ranged) strikeInReach(sim, u);
      if (s.type === 'shield_wall' && arrived) { const g = pickTarget(sim, u, 'shooter'); if (g) u.face = Math.atan2(g.x - u.x, g.z - u.z); }
      if (s.type === 'flank' || (s.cross && s.feature)) return;
      if (s.until && s.until.event !== 'arrived') { if (eventMet(sim, u, s)) done(); }
      else if (arrived && !['hold_position', 'shield_wall'].includes(s.type)) done();
      else u.waiting = arrived;
      return;
    }
    case 'ambush_in_bush': {
      u.status = label ?? 'Léčka v keři';
      u.waiting = true; u.path = []; u.crouch = true;
      strikeInReach(sim, u);
      if (s.until && eventMet(sim, u, s)) { u.crouch = false; done(); }
      return;
    }
    case 'wait_until': {
      u.status = label ?? { enemy_fires: 'Čeká na výstřel', all_allies_in_position: 'Čeká na ostatní' }[s.until.event] ?? 'Čeká';
      u.waiting = true;
      strikeInReach(sim, u);
      if (eventMet(sim, u, s)) { u.crouch = false; done(); }
      return;
    }
    case 'detach_from_formation': done(); return;
    case 'formation_follow': {
      const lead = sim.byId[s.leader];
      u.crouch = false;
      if (lead.hp <= 0) { // vůdce padl: další krok, jinak bojuje dál sám, pokud formace útočila
        if (u.queue[u.step + 1]) done(); else u.queue = [{ type: s.attacking ? 'engage' : 'hold_position', target: 'nearest' }], u.step = 0, u.goal = null, u.path = [];
        return;
      }
      u.status = label ?? `Ve formaci za: ${lead.name}`;
      const leadStep = lead.queue[lead.step];
      // formace bojuje spolu s vůdcem a brání se, když na ni někdo jde
      const busy = lead.foe && sim.byId[lead.foe].hp > 0 ? sim.byId[lead.foe] : null;
      const locked = leadStep?.type === 'engage' ? pickTarget(sim, lead, lead.lockId ?? leadStep.target) : null;
      if (leadStep?.type === 'engage') s.attacking = true;
      const threat = foesOf(sim, u).filter(f => dist(u, f) <= 3.8 && canSee(sim, u, f)).sort((a, b) => dist(a, u) - dist(b, u))[0];
      const tgt = threat ?? busy ?? (locked && dist(lead, locked) < 4.5 ? locked : null);
      if (tgt) { u.waiting = false; u.status = `Bojuje ve formaci: ${tgt.name}`; attack(sim, u, tgt, dt); return; }
      const { back, side } = formationSlot(sim, u, s), f = lead.face;
      const p = nearestFree(sim.grid, lead.x - Math.sin(f) * back + Math.cos(f) * side, lead.z - Math.cos(f) * back - Math.sin(f) * side);
      const d = dist(u, p);
      u.waiting = d < 0.6;
      if (d > 0.3) { goTo(sim, u, p); move(sim, u, dt, d > 2 ? 1.2 : 0.95); }
      else { u.path = []; u.face = lead.face; }
      strikeInReach(sim, u);
      return;
    }
    case 'aim_and_fire': case 'engage': case 'protect_ally': case 'feint_and_retreat': {
      if (s.until?.event && s.until.event !== 'target_eliminated' && u.stepT > dt && eventMet(sim, u, s)) { done(); return; }
      u.crouch = false;
      if (s.type === 'protect_ally') {
        const a = sim.byId[s.ally ?? 'velitel'];
        u.status = label ?? `Chrání: ${a.name}`;
        const threat = foesOf(sim, u).find(f => dist(f, a) < 4);
        if (threat) attack(sim, u, threat, dt); else { if (dist(u, a) > 2) { goTo(sim, u, a); move(sim, u, dt); } strikeInReach(sim, u); }
        return;
      }
      if (s.type === 'feint_and_retreat') {
        u.status = label ?? 'Klamný výpad';
        if (u.stepT < 1.5) attack(sim, u, pickTarget(sim, u, s.target), dt); else { u.goal = null; u.queue.splice(u.step + 1, 0, { type: 'retreat_to', point: { x: u.x, z: Math.min(HALF - 3, u.z + 7) } }); done(); }
        return;
      }
      // cíl se uzamkne, aby bojovník neskákal mezi nepřáteli
      if (!u.lockId || sim.byId[u.lockId].hp <= 0) {
        // útok jako poslední úkol platí, dokud někdo z nepřátel stojí
        if (u.lockId && u.queue[u.step + 1]) { done(); return; }
        u.lockId = pickTarget(sim, u, s.target)?.id ?? null;
        if (!u.lockId) { done(); return; }
      }
      const tgt = sim.byId[u.lockId];
      u.status = label ?? `Útočí na: ${tgt.name}`;
      // vůdce formace počká na opozdilce
      const followers = alive(sim, u.team).filter(o => o.queue[o.step]?.type === 'formation_follow' && o.queue[o.step].leader === u.id);
      const lag = followers.some(o => dist(o, u) > 3.5) && dist(u, tgt) > 4;
      attack(sim, u, tgt, dt, lag ? 0.55 : followers.length ? 0.9 : 1);
      return;
    }
  }
}

function enemyAI(sim, u, dt) {
  const w = WEAPONS[u.weapon], foes = foesOf(sim, u);
  if (w.ranged) {
    // střelec drží post, míří a pálí i na přikrčené za balvanem
    const open = foes.filter(f => !f.hidden).sort((a, b) => dist(a, u) - dist(b, u));
    const t = open.find(f => dist(u, f) <= w.range && !terrainBlocked(sim, u, f));
    u.status = u.cooldown > 0 ? 'Nabíjí' : 'Míří';
    if (t && u.cooldown <= 0) {
      u.face = Math.atan2(t.x - u.x, t.z - u.z);
      u.aim += dt;
      const running = foes.some(f => f.path.length); // první ránu si šetří na usazený cíl
      if (u.aim > 1.2 && sim.t > 6.5 && (!running || sim.lastEnemyShot >= 0 || sim.t > 11)) fire(sim, u, t);
    } else u.aim = 0;
    if (!t && sim.t > 10 && open[0]) attack(sim, u, open[0], dt, 0.7); // nevidí-li nikoho, hledá si místo
    else u.path = [];
    return;
  }
  const seen = foes.filter(f => !f.hidden).sort((a, b) => dist(a, u) - dist(b, u))[0];
  const aggro = { kryti_a_palba: 6, prepad: 5, obchvat: 8, drzeni_vysiny: 7 }[sim.doctrine];
  if (strikeInReach(sim, u)) return;
  if (seen && (dist(u, seen) < aggro || u.hp < 100)) { attack(sim, u, seen, dt, 0.85); return; }
  if (sim.doctrine === 'obchvat' && u.id === 'e_kat' && sim.t > 8 && seen) { attack(sim, u, seen, dt, 0.8); return; }
  if (sim.t > 25 && seen) { attack(sim, u, seen, dt, 0.7); return; }
  u.path = [];
}

export function step(sim, dt = 0.05) {
  if (sim.over) return;
  sim.t += dt;
  sim.dt = dt;
  for (const u of alive(sim)) { u.cooldown = Math.max(0, u.cooldown - dt); u.reveal = Math.max(0, u.reveal - dt); }
  updateStealth(sim);
  for (const u of alive(sim)) {
    if (u.hp <= 0) continue;
    if (u.team === 'ally') runStep(sim, u, dt); else enemyAI(sim, u, dt);
  }
  separate(sim);
  for (const p of sim.projectiles) {
    p.k += dt / Math.max(p.dur, 0.05);
    if (p.k < 1) continue;
    const src = sim.byId[p.src], tgt = sim.byId[p.tgt];
    if (p.arc && (p.block || tgt.hp <= 0 || Math.hypot(tgt.x - p.to.x, tgt.z - p.to.z) >= 1.2)) sim.fx.push({ type: 'stuck', x: p.to.x, z: p.to.z, fx: p.from.x, fz: p.from.z, t: sim.t });
    if (p.block) sim.log.push({ t: sim.t, text: `Střela od: ${src.name} ${p.block === 'ground' ? 'skončila v kopci' : 'narazila do balvanu'}` });
    else if (tgt.hp > 0 && Math.hypot(tgt.x - p.to.x, tgt.z - p.to.z) < 1.2) hurt(sim, src, tgt, WEAPONS[src.weapon].dmg);
  }
  sim.projectiles = sim.projectiles.filter(p => p.k < 1);
  if (!alive(sim, 'enemy').length) sim.over = 'win';
  else if (!alive(sim, 'ally').length) sim.over = 'loss';
}
