// Vybere z kódu všechny české texty, které může vidět hráč. Slouží jako seznam pro překlady (jazyky/cs.json).
import { parse } from 'acorn';
import { readFileSync, readdirSync } from 'fs';

// Zadání pro AI a rozbor češtiny hráč nevidí
const SKIP_FILES = ['lang.js', 'firebase.js'], SKIP = /prompt$|^(KINDS|RULES|FORMAT|FIGHT|snapshot|formGap|LOOK_RULES|SCHEMA|termsFor|fixWords|weaponRe|NUM|stem|numberRe|questionPrompt|norm|tryOrder)$/i;
const ATTR = /\b(?:placeholder|title|aria-label|alt)="([^"]*)"/g, GAP = '\u0001';
const letters = s => s.replaceAll(GAP, '').match(/\p{L}/gu)?.length ?? 0;
const looks = s => letters(s) > 1 && (/[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/.test(s) || /\p{L}{2,} \p{L}/u.test(s) || /^\P{L}*\p{Lu}\p{Ll}+/u.test(s) || /\u0001/.test(s) && /\p{L}{3}/u.test(s)) && !/^[\w-]+\.[a-z]|^https?:|[{};]\s*$|^[a-z-]+:|^[MmLl][\d. -]|=>|^[.#[]|\bvar\(|\bpx\b/.test(s);

function flat(n) { // řetězec, šablona nebo součet řetězců → jeden text s mezerami na doplnění
  if (n.type === 'Literal') return typeof n.value === 'string' ? n.value : null;
  if (n.type === 'TemplateLiteral') return n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? GAP : '')).join('');
  if (n.type === 'BinaryExpression' && n.operator === '+') { const a = flat(n.left), b = flat(n.right); return a === null && b === null ? null : (a ?? GAP) + (b ?? GAP); }
  return null;
}
export function pieces(text) {
  const out = []; for (const m of text.matchAll(ATTR)) out.push(m[1]);
  out.push(...text.replace(/<[^>]*>?/g, '\n\u0002').split('\u0002'));
  return out.map(s => s.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter(looks).map(s => { let i = 0; return s.replace(/\u0001/g, () => `{${i++}}`); });
}
export function collect(dir = 'src/') {
  const all = new Map(), add = (t, f) => { for (const s of pieces(t)) if (!all.has(s)) all.set(s, f); };
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js') && !SKIP_FILES.includes(f))) {
    const walk = (n, name) => {
      if (!n || typeof n.type !== 'string') return;
      if (n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' && n.source) return;
      const own = n.id?.name ?? (n.type === 'Property' && !n.computed ? n.key.name : undefined); if (own && SKIP.test(own)) return;
      if (n.type === 'BinaryExpression' && ['===', '!==', 'in'].includes(n.operator)) { walk(n.left, name); if (n.right.type !== 'Literal') walk(n.right, name); return; }
      const t = flat(n);
      if (t !== null) { add(t, f); const deep = m => { if (m.type === 'TemplateLiteral') m.expressions.forEach(e => walk(e, name)); else if (m.type === 'BinaryExpression') [m.left, m.right].forEach(s => flat(s) === null ? walk(s, name) : deep(s)); }; deep(n); return; }
      for (const [k, v] of Object.entries(n)) { if (k === 'key' && !n.computed) { if (v?.type === 'Literal') add(String(v.value), f); continue; } if (Array.isArray(v)) v.forEach(c => walk(c, name)); else if (v && typeof v === 'object') walk(v, name); }
    };
    walk(parse(readFileSync(dir + f, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }), '');
  }
  add(readFileSync(dir + 'index.html', 'utf8').replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, ''), 'index.html');
  return all;
}
if (process.argv[1]?.endsWith('texty.mjs')) { const all = collect(), by = {}; for (const [s, f] of all) (by[f] ??= []).push(s); for (const [f, l] of Object.entries(by)) console.log(`== ${f} (${l.length}, ${l.join('').length})`), process.argv[2] && f === process.argv[2] && console.log(l.join('\n')); console.log(all.size, [...all.keys()].join('').length); }
