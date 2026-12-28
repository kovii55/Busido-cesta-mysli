// Režie scénky: kulisy, rozestavení, pohyb, gesta a kamera. Buď ji napíše AI (druhý dotaz po scénáři), nebo ji sestaví hra.
// Souřadnice jeviště z pohledu diváka: x −6 (vlevo) až 6 (vpravo), y 0 (vpředu u kamery) až 9 (vzadu).
import { plain } from './places.js';
import { BACKDROPS, BACK, GESTURES, PROPS, ROLES, SHOTS, WEATHER } from './stageset.js';

const HEROES = ['velitel', 'hattori', 'takeda'], num = (v, a, b, d) => Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, +v)) : d;
const HOME = { velitel: [1.2, 1.8], takeda: [2.5, 2.5], hattori: [-2.7, 2.7] }, GUEST = [[-1.2, 1.7], [-0.2, 3], [-3.6, 1.7], [0.9, 3.5]];
export const POSES = ['stoji', 'kleci', 'sedi'], ENTER = ['vlevo', 'vpravo', 'pozadu', 'na_miste'], HELMETS = ['kasa', 'kabuto', 'rohata', 'celenka', 'vlasy', 'lysy'];
export const SIZE = { ohniste: 0.6, pochoden: 0.3, stan: 1.4, jurta: 2, prapory: 0.8, prapory_nepritel: 0.8, lucerna: 0.45, lampiony: 0.4, stul: 0.8, vuz: 1.4, sudy: 0.8, bedny: 0.8, truhla: 0.6, stojan: 0.8, drevo: 0.8, trosky: 1.2, dum_horici: 2.4, dum: 2.4, stanek: 1.2, studna: 0.8, plot: 0.5, snopy: 0.9, strasak: 0.4, kun: 1.1, chram: 3.4, pagoda: 2, zvon: 1.1, socha: 0.9, jizo: 0.8, hroby: 1.1, torii: 0.3, oltar: 0.8, brana: 3.4, hradba: 2.4, vez: 2.6, palisada: 0.8, most: 1.6, voda: 0, lod: 1.5, rohoz: 0, paravan: 1, sakura: 0.5, javor: 0.5, borovice: 0.5, bambusy: 0.7, suchy_strom: 0.4, skala: 1.7, kameny: 0.8, sin: 0 };
const BIG = ['dum', 'dum_horici', 'chram', 'pagoda', 'brana', 'hradba', 'vez', 'jurta', 'skala', 'voda', 'most'];

const cast = scene => [...HEROES, ...scene.npcs.map(n => n.id)];
export function whoIs(scene, w) {
  const p = plain(w ?? '');
  return cast(scene).find(c => plain(c) === p) ?? scene.npcs.find(n => plain(n.name) === p)?.id ?? null;
}
// Místo pro herce: ne do kulisy a ne na někoho jiného
function freeSpot(at, set, taken) {
  let [x, y] = at;
  for (let k = 0; k < 12; k++) {
    const wall = set.find(p => Math.hypot(p.at[0] - x, p.at[1] - y) < (SIZE[p.key] ?? 0.6) * p.size + 0.35), man = taken.find(q => Math.hypot(q[0] - x, q[1] - y) < 0.85);
    if (!wall && !man) break;
    if (wall) { const d = Math.hypot(x - wall.at[0], y - wall.at[1]) || 1, r = (SIZE[wall.key] ?? 0.6) * wall.size + 0.4; const dx = (x - wall.at[0]) / d || 0, dy = (y - wall.at[1]) / d || -1; x = wall.at[0] + dx * r; y = wall.at[1] + dy * r; if (y < 0.3 || Math.abs(x) > 6) { x = wall.at[0] + (wall.at[0] > 0 ? -1 : 1) * r; y = Math.max(0.6, wall.at[1]); } }
    else { x += x >= man[0] ? 0.9 : -0.9; if (Math.abs(x) > 5.5) { x = Math.sign(x) * 4.6; y += 0.9; } }
  }
  return [+Math.max(-6, Math.min(6, x)).toFixed(2), +Math.max(0.3, Math.min(8.5, y)).toFixed(2)];
}
const point = (v, d) => Array.isArray(v) && Number.isFinite(+v[0]) && Number.isFinite(+v[1]) ? [num(v[0], -6, 6, d?.[0] ?? 0), num(v[1], 0.2, 9, d?.[1] ?? 2)] : v && Number.isFinite(+v.x) ? [num(v.x, -6, 6, 0), num(v.y ?? v.z, 0.2, 9, 2)] : d ?? null;

// Kontrola a oprava režie. strict = od AI chceme skutečnou choreografii, jinak chyba pro opravný dotaz.
export function readDirection(j, scene, strict = false) {
  const spare = autoDirect(scene), n = scene.lines.length, key = (v, map) => map[v] ? v : Object.keys(map).find(k => plain(k) === plain(v ?? '').replace(/\s+/g, '_')) ?? null;
  const backdrop = key(j.backdrop, BACKDROPS), room = (backdrop ?? spare.backdrop) === 'sin';
  const set = (Array.isArray(j.set) ? j.set : []).map(p => { const k = key(p?.key ?? p?.prop, PROPS), at = point(p?.at); return k && at ? { key: k, at: [at[0], BIG.includes(k) ? Math.max(at[1], 6.5) : at[1]], turn: num(p.turn, -180, 180, 0), size: num(p.size, 0.6, 1.8, 1) } : null; }).filter(Boolean)
    .filter((p, i, l) => l.findIndex(q => Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) < 0.5) === i && !(room && BIG.includes(p.key))).slice(0, 12);
  const taken = [], actors = {};
  for (const id of cast(scene)) {
    const a = j.actors?.[id] ?? (Array.isArray(j.actors) ? j.actors.find(q => whoIs(scene, q?.id ?? q?.who) === id) : null) ?? {}, d = spare.actors[id];
    const at = freeSpot(point(a.at, d.at), set, taken); taken.push(at);
    actors[id] = { at, face: whoIs(scene, a.face) ?? (a.face === 'kamera' ? 'kamera' : null), pose: POSES.includes(a.pose) ? a.pose : 'stoji', enter: ENTER.includes(a.enter) ? a.enter : HEROES.includes(id) ? 'na_miste' : d.enter };
  }
  const crowd = (Array.isArray(j.crowd) ? j.crowd : []).filter(c => ROLES[c?.role] && point(c.at)).slice(0, 3).map(c => ({ role: c.role, count: Math.round(num(c.count, 1, 4, 2)), at: [point(c.at)[0], Math.max(3.4, point(c.at)[1])], pose: POSES.includes(c.pose) ? c.pose : 'stoji' }));
  const src = Array.isArray(j.beats) ? j.beats : [], now = Object.fromEntries(Object.entries(actors).map(([id, a]) => [id, a.at])), beats = [];
  let moves = 0, acts = 0, shots = new Set();
  for (let i = 0; i < n; i++) {
    const b = src.find(q => Number(q?.line) === i + 1) ?? (src.some(q => q?.line !== undefined) ? {} : src[i] ?? {});
    const doing = (Array.isArray(b.do) ? b.do : b.do ? [b.do] : []).slice(0, 5).map(a => {
      const id = whoIs(scene, a?.who); if (!id) return null;
      const act = String(a.act ?? a.gesture ?? '').toLowerCase();
      if (act === 'jdi' || act === 'bez') {
        let to = point(a.to); const other = whoIs(scene, a.to);
        if (!to && other) to = [now[other][0] + (now[id][0] > now[other][0] ? 1 : -1), now[other][1]];
        if (!to) return null;
        to = freeSpot(to, set, Object.entries(now).filter(([o]) => o !== id).map(q => q[1])); now[id] = to; moves++;
        return { who: id, act, to };
      }
      if (act === 'odejdi') { const side = a.to === 'vlevo' || a.to === 'vpravo' ? a.to : now[id][0] < 0 ? 'vlevo' : 'vpravo'; now[id] = [side === 'vlevo' ? -9 : 9, now[id][1]]; moves++; return { who: id, act: 'jdi', to: now[id] }; }
      const g = key(act, GESTURES); if (!g) return null;
      acts++; const at = whoIs(scene, a.at) ?? point(a.at);
      return { who: id, act: g, ...(at ? { at } : {}) };
    }).filter(Boolean);
    const q = b.shot ?? {}, type = key(typeof q === 'string' ? q : q.type, SHOTS), on = whoIs(scene, q.on), withWho = whoIs(scene, q.with), at = point(q.at);
    let shot = null;
    if (type && !(['detail', 'podhled', 'nadhled'].includes(type) && !on) && !(['dvojice', 'pres_rameno'].includes(type) && (!on || !withWho || on === withWho)) && !(type === 'pohled' && !at)) shot = { type, ...(on ? { on } : {}), ...(withWho ? { with: withWho } : {}), ...(at ? { at } : {}) };
    if (shot) shots.add(shot.type);
    beats.push({ do: doing.length || strict || Array.isArray(b.do) ? doing : spare.beats[i].do, shot: shot ?? spare.beats[i].shot });
  }
  if (strict) {
    if (!backdrop) throw new Error(`Chybí platné "backdrop" (${Object.keys(BACKDROPS).join(', ')}).`);
    if (set.length < 4) throw new Error('V "set" jsou méně než 4 platné kulisy s "key" a "at":[x,y].');
    if (moves < 2) throw new Error('Scéna je statická: aspoň dvakrát musí někdo jít ({"who","act":"jdi","to":[x,y]}).');
    if (acts < Math.ceil(n / 2)) throw new Error('Málo gest: aspoň u poloviny replik má někdo něco udělat.');
    if (shots.size < 3) throw new Error('Kamera se nemění: použij aspoň 3 různé typy "shot".');
  }
  return { backdrop: backdrop ?? spare.backdrop, weather: key(j.weather, WEATHER) ?? spare.weather, set: set.length ? set : spare.set, actors, crowd, beats };
}

// Režie bez AI: kulisy podle krajiny a děje, pohyb a záběry podle toho, kdo a co říká
const GUESS = [[/hrad|bran[au]|nadvor/, 'hrad'], [/klaster|mnich|chram|zvon/, 'klaster'], [/hori|vypal|popel|trosk|dout/, 'vypalena'], [/trh|kupec|obchod|sake/, 'trh'], [/hrob|mrtv|hrbitov/, 'hrbitov'], [/tabor|stan/, 'tabor'], [/rek[auy]|brod|most|lod/, 'reka'], [/vesnic|chalup/, 'vesnice'], [/sin|sal/, 'sin'], [/les|bambus/, 'les']];
const FALLS = { sakura: 'kvety', podzim: 'listi', zima: 'snih', bambus: 'svetlusky', ryze: 'nic' };
export function autoDirect(scene) {
  const text = plain([scene.title, ...scene.lines.map(l => l.text)].join(' ')), backdrop = GUESS.map(([re, k]) => [k, (text.match(new RegExp(re.source, 'g')) ?? []).length]).sort((a, b) => b[1] - a[1])[0];
  const back = backdrop[1] ? backdrop[0] : 'tabor', spots = [[0, 0.9], [-4.6, 4.4], [4.6, 4.2], [-3.3, 5.3], [3.2, 5.4], [5.2, 2.2]];
  const set = [...new Set(scene.props.length ? scene.props : ['ohniste', 'lucerna'])].slice(0, 6).map((key, i) => ({ key, at: key === 'ohniste' ? spots[0] : spots[1 + i % 5], turn: i % 2 ? -14 : 16, size: 1 }));
  const taken = [], actors = {}; let g = 0;
  for (const id of cast(scene)) { const at = freeSpot(HOME[id] ?? GUEST[g++ % 4], set, taken); taken.push(at); actors[id] = { at, face: null, pose: 'stoji', enter: HOME[id] ? 'na_miste' : g % 2 ? 'vlevo' : 'pozadu' }; }
  const spoke = {}, now = Object.fromEntries(Object.entries(actors).map(([k, a]) => [k, a.at])); let last = null, k = 0;
  const beats = scene.lines.map((l, i) => {
    const p = plain(l.text), id = l.who, doing = [];
    if (!actors[id]) { const s = i ? { type: k++ % 2 ? 'nadhled' : 'jizda', on: 'velitel' } : { type: 'jizda' }; return { do: [], shot: s }; }
    if (!spoke[id] && !HOME[id]) doing.push({ who: id, act: 'ukloni' });
    else if (/!/.test(l.text) && id === 'takeda') doing.push({ who: id, act: 'tas' });
    else if (/hrad|cest|tam\b|sever|kopc|hor[ay]|stopy|vozy|brana/.test(p)) doing.push({ who: id, act: 'ukaz', at: [id === 'velitel' ? -4 : 4, 8] });
    else if (/ztrat|mrtv|prosim|zemrel|nestihl/.test(p)) doing.push({ who: id, act: 'smutek' });
    else doing.push({ who: id, act: 'mluvi' });
    if (spoke[id] === 1 && i > 2) { const x = now[id][0], to = freeSpot([x + (x > 0 ? -0.9 : 0.9), Math.max(0.9, now[id][1] - 0.5)], set, Object.entries(now).filter(([o]) => o !== id).map(q => q[1])); now[id] = to; doing.push({ who: id, act: 'jdi', to }); }
    if (/\?/.test(l.text) && last && last !== id && actors[last]) doing.push({ who: last, act: i % 2 ? 'pokyv' : 'zavrt' });
    spoke[id] = (spoke[id] ?? 0) + 1;
    const other = last && last !== id && actors[last] ? last : id === 'velitel' ? scene.npcs[0]?.id ?? 'hattori' : 'velitel';
    const shot = [{ type: 'detail', on: id }, { type: 'pres_rameno', on: id, with: other }, { type: 'dvojice', on: id, with: other }, { type: /!/.test(l.text) ? 'podhled' : 'detail', on: id }][k++ % 4];
    last = id;
    return { do: doing, shot };
  });
  return { backdrop: back, weather: /dout|popel|hori/.test(text) && back === 'vypalena' ? 'popel' : FALLS[scene.theme] ?? 'nic', set, actors, crowd: [], beats };
}

const EXAMPLE = { backdrop: 'klaster', weather: 'snih', set: [{ key: 'ohniste', at: [0, 1], turn: 0, size: 1 }, { key: 'socha', at: [-4.2, 4.5], turn: 20, size: 1.2 }, { key: 'lucerna', at: [3.6, 3.4] }, { key: 'rohoz', at: [-1.6, 2.6] }, { key: 'zvon', at: [4.8, 6.5], turn: -20 }, { key: 'borovice', at: [-5.6, 6.5], size: 1.4 }],
  actors: { velitel: { at: [2.2, 1.6], face: 'n1', pose: 'stoji', enter: 'vpravo' }, hattori: { at: [3.4, 2.6], face: 'n1', enter: 'vpravo' }, takeda: { at: [4.6, 1.4], face: 'kamera', enter: 'vpravo' }, n1: { at: [-1.6, 2.6], face: 'velitel', pose: 'sedi', enter: 'na_miste' } }, crowd: [{ role: 'mnich', count: 3, at: [-3.4, 5.6], pose: 'kleci' }],
  beats: [{ line: 1, do: [], shot: { type: 'jizda' } }, { line: 2, do: [{ who: 'n1', act: 'vstan' }, { who: 'n1', act: 'ukloni', at: 'velitel' }], shot: { type: 'pres_rameno', on: 'n1', with: 'velitel' } }, { line: 3, do: [{ who: 'takeda', act: 'jdi', to: [0.9, 0.8] }, { who: 'takeda', act: 'tas' }, { who: 'n1', act: 'lekni' }], shot: { type: 'podhled', on: 'takeda' } }, { line: 4, do: [{ who: 'hattori', act: 'jdi', to: 'takeda' }, { who: 'hattori', act: 'zavrt' }], shot: { type: 'dvojice', on: 'hattori', with: 'takeda' } }] };
export function directPrompt(scene) {
  return `Jsi filmový režisér. Převeď hotový scénář na 3D scénku: postav kulisy, rozestav herce a ke každé replice napiš pohyb, gesta a záběr. Odpověz POUZE jedním JSON objektem ve stejném tvaru jako VZOR.
JEVIŠTĚ (z pohledu diváka): x od -6 (vlevo) do 6 (vpravo), y od 0 (vpředu u kamery) do 9 (vzadu). Herci hrají na y 0.6 až 4.5, velké stavby patří na y 6.5 až 9. Před herce nestav nic vyššího než ohniště. Dvě postavy od sebe aspoň 1, u rozhovoru 1.2 až 2.
KLÍČE
- backdrop (daleko vzadu): ${JSON.stringify(BACKDROPS)}
- weather: ${JSON.stringify(WEATHER)}
- set.key: ${JSON.stringify(PROPS)}
- pose: ${POSES.join(', ')} · enter (odkud přijde): ${ENTER.join(', ')} · role v crowd: ${Object.keys(ROLES).join(', ')}
- act: "jdi" nebo "bez" s "to":[x,y] nebo "to":"id postavy"; "odejdi" s "to":"vlevo|vpravo"; gesta ${JSON.stringify(GESTURES)}
- shot.type: ${JSON.stringify(SHOTS)}
VZOR (jiná scéna, neopisuj ji): ${JSON.stringify(EXAMPLE)}
PRAVIDLA
- "beats" má přesně ${scene.lines.length} položek, jednu pro každou repliku ("line" od 1).
- Pohyb ať vychází z textu: kdo hrozí, jde blíž nebo tasí; kdo lže, uhýbá a otáčí se; kdo prosí, poklekne; posel přiběhne a zase odejde; kdo o něčem mluví, ukáže na to ("at").
- Aspoň v polovině replik se někdo pohne nebo udělá gesto, a to i ten, kdo právě poslouchá. Nejméně dvakrát někdo někam jde.
- 6 až 10 kulis, které vyprávějí, co se tu stalo a kdo tu žije. Rozmísti je nesouměrně, některé blízko, některé vzadu.
- Záběry střídej: začni celkem nebo jízdou, u důležité věty detail, u hádky dvojice nebo pres_rameno, u hrozby podhled.
POSTAVY: ${JSON.stringify([{ id: 'velitel', popis: 'hráč' }, { id: 'hattori', popis: 'rozvážný samuraj' }, { id: 'takeda', popis: 'prudký samuraj s kopím' }, ...scene.npcs.map(n => ({ id: n.id, popis: `${n.name}, ${n.role}` }))])}
MÍSTO A NÁLADA: ${JSON.stringify({ nazev: scene.title, krajina: scene.theme, denniDoba: scene.mood, popis: scene.place || undefined })}
SCÉNÁŘ: ${JSON.stringify(scene.lines.map((l, i) => ({ line: i + 1, who: l.who, text: l.text, ...(l.mood ? { emoce: l.mood } : {}) })))}`;
}
