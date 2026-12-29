// Náhradní Firestore pro zkoušky: v paměti, s posluchači a se skutečnými pravidly ze souboru firestore.rules (přeloženými do JS).
import { readFileSync } from 'fs';
String.prototype.size = Array.prototype.size = function () { return this.length; };
String.prototype.matches = function (re) { return new RegExp(`^(?:${re})$`).test(this); };
const hide = (o, l) => { for (const k in l) Object.defineProperty(o, k, { value: l[k], enumerable: false }); return o; };
const list = a => hide([...a], { hasOnly: l => a.every(x => l.includes(x)), hasAll: l => l.every(x => a.includes(x)) });
const map = v => new Proxy(hide({ ...v }, { keys: () => list(Object.keys(v)), diff: o => ({ affectedKeys: () => list([...new Set([...Object.keys(v), ...Object.keys(o)])].filter(k => JSON.stringify(v[k]) !== JSON.stringify(o[k]))) }) }), { get: (o, k) => { if (typeof k === 'string' && !(k in o)) throw new Error('chybí ' + k); return o[k]; } });
const TIME = { cas: true }, isType = (v, t) => ({ string: typeof v === 'string', int: Number.isInteger(v), bool: typeof v === 'boolean', list: Array.isArray(v) })[t];
function js(e) {
  e = e.replace(/([\w.\[\]]+) is (string|int|bool|list)/g, "isType($1, '$2')").replace(/([\w.]+(?:\(\))?) in (\[[^\]]*\]|[\w.]+)/g, '$2.includes($1)');
  for (let i; (i = e.indexOf('/databases/$(database)/documents/')) >= 0;) { let j = i, d = 0; for (; j < e.length; j++) { if (e[j] === '(') d++; if (e[j] === ')' && --d < 0) break; } e = e.slice(0, i) + '`' + e.slice(i, j).replace('/databases/$(database)/documents/', '').replace(/\$\((.*)\)$/, '${$1}') + '`' + e.slice(j); }
  return e;
}
export function loadRules(file = new URL('../firestore.rules', import.meta.url)) {
  const src = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, ''); let i = 0;
  const until = c => { const s = i; while (src[i] !== c) i++; return src.slice(s, i++).trim(); }, body = () => { const s = i; for (let d = 1; d; i++) { if (src[i] === '{') d++; if (src[i] === '}') d--; } return src.slice(s, i - 1); };
  function block() { const out = { fn: '', allow: [], kids: [] }; for (;;) { while (/\s/.test(src[i])) i++; if (src[i] === '}' || i >= src.length) { i++; return out; }
    if (src.startsWith('match', i)) { i += 5; while (src[i] === ' ') i++; const s = i; while (!(src[i] === '{' && src[i - 1] === ' ')) i++; const path = src.slice(s, i).trim(); i++; out.kids.push({ path, ...block() }); }
    else if (src.startsWith('function', i)) { const head = until('{'), b = body(); out.fn += `${head} { ${js(b).replace(/\blet /g, 'const ')} }\n`; }
    else if (src.startsWith('allow', i)) { i += 5; const ops = until(':').split(',').map(t => t.trim()), e = until(';').replace(/^if /, ''); out.allow.push([ops, js(e)]); } else throw new Error('pravidla: ' + src.slice(i, i + 40)); } }
  i = src.indexOf('{') + 1; const root = block().kids[0], T = {};
  for (const m of root.kids) { const [, col, v] = /^\/(\w+)\/\{(\w+)\}$/.exec(m.path); T[col] = { v, allow: m.allow.map(([ops, e]) => [ops, new Function('request', 'resource', 'exists', 'get', 'isType', v, `${root.fn}${m.fn} return (${e});`)]) }; }
  return (op, path, { auth, old, next, docs }) => {
    const [col, id] = path.split('/'), t = T[col]; if (!t) return false; const res = d => d ? { data: map(d) } : null, g = p => { const d = docs[p]; if (!d) throw new Error('není'); return res(d); };
    return t.allow.some(([ops, fn]) => { if (!ops.includes(op)) return false; try { return fn({ auth, time: TIME, resource: res(next) }, res(old), p => !!docs[p], g, isType, id) === true; } catch { return false; } });
  };
}
export function fakeFire({ now = () => Date.now(), rules = loadRules() } = {}) {
  const docs = {}, ears = new Set(), denied = []; const err = (op, p) => { denied.push(op + ' ' + p); return Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); };
  const stamp = (v, t = now()) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === TIME ? { toMillis: () => t } : x])), seal = v => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x]));
  const tell = p => { for (const e of [...ears]) queueMicrotask(() => ears.has(e) && e.fire(p)); };
  return { docs, denied, as(uid, provider = 'password') { // pohled jednoho přihlášeného hráče
    const auth = uid && { uid, token: { firebase: { sign_in_provider: provider } } }, may = (op, p, next) => { if (!rules(op, p, { auth, old: docs[p], next, docs })) throw err(op, p); };
    const snap = p => ({ id: p.split('/')[1], exists: () => !!docs[p], data: () => docs[p] && { ...docs[p] } });
    const set = async (p, v) => { may(docs[p] ? 'update' : 'create', p, seal(v)); docs[p] = stamp(v); tell(p); };
    return { getFirestore: () => ({}), serverTimestamp: () => TIME, doc: (d, c, id) => `${c}/${id}`, collection: (d, c) => c, where: (f, op, v) => ({ f, op, v }), query: (c, w) => ({ c, w }),
      getDoc: async p => { may('get', p); return snap(p); }, setDoc: set, updateDoc: async (p, v) => { if (!docs[p]) throw err('update', p); await set(p, { ...docs[p], ...v }); }, deleteDoc: async p => { may('delete', p); delete docs[p]; tell(p); },
      runTransaction: async (d, fn) => { let n = null; const r = await fn({ get: async p => { may('get', p); return snap(p); }, set: (p, v) => n = [p, v] }); await set(...n); return r; },
      onSnapshot(q, fn, no = () => {}) {
        const one = typeof q === 'string', hit = p => p.startsWith(q.c + '/') && docs[p] && (q.w.op === '==' ? docs[p][q.w.f] === q.w.v : docs[p][q.w.f].includes(q.w.v));
        const e = { fire(p) { if (p && (one ? p !== q : !p.startsWith(q.c + '/'))) return; try { if (one) { may('get', q); fn(snap(q)); } else { const l = Object.keys(docs).filter(hit); for (const d of l) may('list', d); fn({ forEach: f => l.forEach(d => f(snap(d))) }); } } catch (x) { ears.delete(e); no(x); } } };
        ears.add(e); queueMicrotask(() => e.fire()); return () => ears.delete(e);
      } };
  } };
}
