// Rozehraná hra: bitva (Šarvátka, Střet, Velká bitva, Příběh) nebo kolo minihry přežije zavření hry i výpadek.
// Je uložená jen v tomhle prohlížeči; do zálohy ani do účtu nejde. V záznamu je hlavička (co se hraje) a zvlášť stav bitvy.
import { makeWorld } from './terrain.js';
import { makeGrid } from './nav.js';
import { setTeam } from './plan.js';

const HEAD = 'busido.rozehrano', BODY = 'busido.rozehrano.stav';
const SKIP = { sim: ['grid', 'chase', 'sight'] }; // dá se kdykoli spočítat znovu

// --- celý stav jako seznam uzlů: sdílené odkazy (sim.byId = sim.units) zůstanou sdílené i po načtení ---
// hodnota: číslo, text, true/false, null; [i] = uzel i; ['u'] undefined, ['+'], ['-'] nekonečna, ['n'] NaN, ['w', kde, i] = část krajiny
export function encode(root) {
  const nodes = [], ids = new Map(), world = root.sim?.world, part = new Map();
  if (world) { part.set(world, ['w']); for (const k of ['features', 'forts', 'crossings']) (world[k] ?? []).forEach((f, i) => part.has(f) || part.set(f, ['w', k, i])); }
  const val = v => {
    if (v === undefined || typeof v === 'function') return ['u'];
    if (typeof v === 'number' && !Number.isFinite(v)) return [Number.isNaN(v) ? 'n' : v > 0 ? '+' : '-'];
    if (v === null || typeof v !== 'object') return v;
    if (part.has(v)) return part.get(v);
    if (!ids.has(v)) put(v);
    return [ids.get(v)];
  };
  const put = o => {
    const i = nodes.length; ids.set(o, i); nodes.push(null);
    if (o instanceof RegExp) return void (nodes[i] = ['r', o.source, o.flags]);
    if (o instanceof Set) return void (nodes[i] = ['s', ...[...o].map(val)]);
    if (o instanceof Map) return void (nodes[i] = ['m', ...[...o].map(([k, v]) => [val(k), val(v)])]);
    if (ArrayBuffer.isView(o)) return void (nodes[i] = ['s']);
    if (Array.isArray(o)) return void (nodes[i] = ['a', ...o.map(val)]);
    const out = {}, skip = o === root.sim ? SKIP.sim : []; for (const k of Object.keys(o)) if (!skip.includes(k) && k !== '__proto__') out[k] = val(o[k]); nodes[i] = out;
  };
  const top = val(root);
  return { top, nodes, ...(world ? { land: { seed: world.seed, size: world.size, names: world.features.map(f => f.name ?? null) } } : {}) };
}
export function decode(data) {
  const { nodes, land } = data, made = [], world = land ? makeWorld(land.seed, { size: land.size }) : null;
  if (world) { setTeam(land.size); if (world.features.length !== land.names.length) throw new Error('krajina'); world.features.forEach((f, i) => { if (land.names[i] !== null) f.name = land.names[i]; }); }
  const val = v => {
    if (!Array.isArray(v)) return v;
    const [k, a, b] = v; if (typeof k === 'number') return node(k);
    if (k === 'w') return a ? world[a][b] : world;
    return { u: undefined, '+': Infinity, '-': -Infinity, n: NaN }[k];
  };
  // nejdřív vzniknou všechny schránky, potom se naplní: odkazy smí vést i dokola
  const node = i => made[i];
  nodes.forEach((n, i) => { made[i] = !Array.isArray(n) ? {} : n[0] === 'a' ? [] : n[0] === 's' ? new Set() : n[0] === 'm' ? new Map() : new RegExp(n[1], n[2]); });
  nodes.forEach((n, i) => {
    const o = made[i]; if (!Array.isArray(n)) { for (const k in n) if (k !== '__proto__') o[k] = val(n[k]); return; }
    if (n[0] === 'a') for (let k = 1; k < n.length; k++) o.push(val(n[k])); else if (n[0] === 's') for (let k = 1; k < n.length; k++) o.add(val(n[k])); else if (n[0] === 'm') for (let k = 1; k < n.length; k++) o.set(val(n[k][0]), val(n[k][1]));
  });
  const root = val(data.top);
  if (root.sim) { root.sim.world = world; root.sim.grid = makeGrid(world); }
  return root;
}

const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const drop = k => { try { localStorage.removeItem(k); } catch {} };
export const newId = () => Math.random().toString(36).slice(2, 10);

// Hlavička: { id, v, kind: 'bitva' | 'mini', size, seed, story, over, game }
export function head() {
  const h = get(HEAD); if (!h || typeof h !== 'object' || typeof h.id !== 'string') return null;
  if (h.kind === 'bitva') return [3, 5, 10].includes(h.size) && Number.isSafeInteger(h.seed) ? h : null;
  return h.kind === 'mini' && typeof h.game === 'string' ? h : null;
}
// Co hráče drží: dohraná bitva, u které se čeká jen na známku, už ne
export const held = () => { const h = head(); return h && !h.over ? h : null; };
// state = kořen se stavem, nebo null: bitva teprve začíná a načte se od začátku
export function save(h, state) {
  try { const text = state ? JSON.stringify({ id: h.id, ...encode(state) }) : null; text ? localStorage.setItem(BODY, text) : localStorage.removeItem(BODY); localStorage.setItem(HEAD, JSON.stringify(h)); return text?.length ?? 0; }
  catch { drop(BODY); try { localStorage.setItem(HEAD, JSON.stringify(h)); } catch {} return 0; } // plné úložiště: vrátí se aspoň na začátek téže bitvy
}
export function load(h) { // stav, nebo null, když chybí nebo je z jiné verze hry
  const b = get(BODY); if (!b || b.id !== h.id) return null;
  try { return decode(b); } catch { return null; }
}
export function clear(id) { if (id && get(HEAD)?.id !== id) return; drop(HEAD); drop(BODY); }
