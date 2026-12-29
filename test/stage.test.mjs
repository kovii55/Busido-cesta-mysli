// Scénky: kdo kde stojí, odpovídá příběhu (hradba, brána, zajatec), a nikdo z nepřátel se neplete mezi nás
import * as S from '../src/story.js';
import { readDirection } from '../src/direct.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 5) console.log(k, ...x); }, D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let q = 5; const r = () => (q = (q * 48271) % 2147483647) / 2147483647, pick = l => l[Math.floor(r() * l.length)], H = ['velitel', 'hattori', 'takeda'];
function check(sc, dir, tag) {
  const now = Object.fromEntries(Object.entries(dir.actors).map(([k, a]) => [k, a.at]));
  const look = when => { for (const n of sc.npcs) { const a = dir.actors[n.id];
    if (a.where === 'na_hradbe' && (now[n.id][1] < 8 || !dir.set.some(p => p.key === 'ochoz' && Math.abs(p.at[0] - now[n.id][0]) < 2.3))) bad('hradba', tag, when, now[n.id]);
    if (Math.abs(now[n.id][0]) > 7) continue;
    if (a.where === 'u_brany' && now[n.id][1] < 6) bad('brana', tag, when, now[n.id]);
    if (a.state === 'svazany' && !(D(now[n.id], now.takeda) < 6 && now[n.id][1] < 4)) bad('zajatec', tag, when, now[n.id]);
    if (['nepritel', 'velitel_nepritele'].includes(n.role) && a.state === 'volny') for (const h of H) if (D(now[h], now[n.id]) < 2.2 && Math.abs(now[h][0]) < 7 && Math.abs(now[n.id][0]) < 7) bad('mezi-nami', tag, when, n.id, now[n.id], h, now[h]); } };
  const ids = Object.keys(now); for (const a of ids) for (const b of ids) if (a < b && D(now[a], now[b]) < 0.6) bad('na-sobe', tag, a, b, now[a], now[b]);
  look(0); dir.beats.forEach((b, i) => { for (const d of b.do) { if (d.act === 'jdi' || d.act === 'bez') { if (dir.actors[d.who].state === 'svazany') bad('svazany-jde', tag); now[d.who] = d.to; } if (dir.actors[d.who].state === 'svazany' && ['tas', 'ukaz', 'mavni', 'oslav'].includes(d.act)) bad('svazany-gesto', tag, d.act); } look(i + 1); });
}
for (let node = 0; node <= 6; node++) for (const last of ['win', 'loss']) for (const flags of [[], ['mizuno', 'rin', 'klaster', 'vuz']]) { const s = S.fresh(); Object.assign(s, { node, last, flags }); const sc = S.readScene(S.localScene(s), s); check(sc, sc.dir, `místní ${node} ${last}`); }
{ const s = S.fresh(); Object.assign(s, { node: 5, last: 'win', flags: ['rin'] }); const d = S.readScene(S.localScene(s), s).dir.actors; if (d.n1.where !== 'na_hradbe' || d.n3.where !== 'u_brany') bad('finale', d); Object.assign(s, { node: 1 }); if (S.readScene(S.localScene(s), s).dir.actors.n1.state !== 'svazany') bad('rin'); }
// náhodná režie, jakou by mohla poslat AI, včetně nesmyslů
const roles = ['zajatec', 'nepritel', 'velitel_nepritele', 'mnich', 'posel', 'rolnice'], acts = ['jdi', 'bez', 'odejdi', 'tas', 'ukaz', 'mluvi', 'ukloni', 'vstan', 'padni', 'poklekni'];
for (let i = 0; i < 3000; i++) {
  const n = 1 + Math.floor(r() * 3), npcs = Array.from({ length: n }, (_, k) => ({ id: 'n' + (k + 1), name: 'Host' + k, role: pick(roles), ...(r() < 0.6 ? { where: pick(['u_nas', 'proti', 'na_hradbe', 'u_brany', 'stranou', 'nesmysl']) } : {}), ...(r() < 0.5 ? { state: pick(['volny', 'svazany', 'raneny', 'kleci', 'sedi']) } : {}) }));
  const ids = [...H, ...npcs.map(p => p.id)], at = () => [r() * 12 - 6, r() * 9], sc = { title: 'x', theme: 'zima', props: [], npcs, lines: Array.from({ length: 6 }, () => ({ who: pick(ids), text: 'Heslo! Tady je hrad.' })) };
  const dir = readDirection({ backdrop: pick(['hrad', 'tabor', 'sin', 'les']), set: Array.from({ length: 6 }, () => ({ key: pick(['ohniste', 'stan', 'kameny', 'brana', 'vuz']), at: at() })), actors: Object.fromEntries(ids.map(id => [id, { at: at(), pose: 'stoji', enter: pick(['vlevo', 'pozadu', 'na_miste']) }])), beats: sc.lines.map((_, k) => ({ line: k + 1, do: Array.from({ length: 2 }, () => ({ who: pick(ids), act: pick(acts), to: r() < 0.4 ? pick(ids) : at() })), shot: { type: 'celek' } })) }, sc);
  check(sc, dir, 'ai ' + i);
}
console.log('Selhání:', fail);
