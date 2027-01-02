// Offline český parser rozkazů → DSL plán. Funguje bez klíče a internetu.
import { ALLIES, stemOf, STEMS } from './plan.js';
import { SQUADS } from './formations.js';
import { WEAPONS, formationIn } from './sim.js';
import { findPlace } from './places.js';

export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// „bez boje“, „neútočte“, „utečte“…
const PEACE = /\b(bez (boje|bojovani|utoku|utoceni|utocit)|(na nikoho )?neutoc\w*|neboju\w*|nebojovat|nenapad\w*|nestril\w*|utec\w*|utik\w*|prchn\w*|utek)\b/g;
const STILL = ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'];

// Skupiny podle zbraní a oddíly: „střelci na kopec, kopiníci drží most, oddíl B zaútočí“
const ROLES = [
  [/\b(nasi )?(strelci|strelce|strelcum|lucistni\w*|lukostrelc\w*|musketyr\w*)\b/, u => WEAPONS[u.weapon].ranged],
  [/\b(kopinici|kopiniky|kopinikum|(ti|vsichni) s kop\w+)\b/, u => ['jari', 'nagae', 'naginata'].includes(u.weapon)],
  [/\b(sermir\w*|(ti|vsichni) s mec\w*)\b/, u => ['katana', 'wakizasi', 'odaci'].includes(u.weapon)],
  [/\b(stitonos\w*|(ti|vsichni) se stit\w*)\b/, u => u.weapon === 'tate'],
];
const TH = ['prvni\\w*', 'druh\\w+', 'tret\\w+', 'ctvrt\\w+', 'pat\\w+'];
const SQUAD_RE = SQUADS.map((n, k) => new RegExp(`(?<!\\b(?:utvor|vytvor|udela|udelej|sestav|zformuj)\\w* (?:si )?)\\b(oddil\\w*|skupin\\w*|druzstv\\w*|formac\\w*) ${n.toLowerCase()}\\b(?! (?:do|v|na|se|k)\\b(?=[^,.;]*\\boddil))${TH[k] ? `|\\b${TH[k]} (oddil|skupin|druzstv)` : ''}`));

// --- formace z textu: která, z koho a v jakém pořadí ---
const SHAPE_WORDS = [['column', /za sebou|za sebe|zastup\w*|jeden za druhym/g], ['line', /vedle sebe|\bna radu\b|\b(do|v|ve|jako) rad[yeu]\b|\b(udelaj\w*|udela\w*|utvor\w*|vytvor\w*) radu\b|\blini[eiu]\b/g], ['scales', /ryb\w+ supin\w*|\bsupin\w*/g], ['crane', /jerab\w*( krid\w*)?|pulmesic\w*/g],
  ['circle', /\b(do|v|ve) kruhu|kruhov\w*|\b(udelaj\w*|udela\w*|utvor\w*|vytvor\w*) kruh\b/g], ['block', /ctverec|ctverc\w*|do bloku/g], ['double', /dvojstup\w*|dvojrad\w*|po dvou/g], ['arrow', /\bsip(u|em)?\b(?! do)|sipov\w*/g], ['wedge', /\bklin\w*|trojuheln\w*/g]];
// „utvoří formaci“ bez tvaru: k útoku klín, jinak zástup
SHAPE_WORDS.push(['any', /\b(utvor|vytvor|udela|udelej|sestav|zformuj)\w* (?:si )?(?:spolecnou |jednu |novou )?formaci\b(?! [b-l]\b)/g]);
const FILL = /^(at|a|se|si|s|z|ze|do|v|ve|k|na|jako|spolu|spolecne|dohromady|my|vy|oni|ti|nasi|ted|nyni|hned|pak|potom|budou|bude|budu|budeme|pujdou|pujde|pujdu|jdou|jde|jdete|jdeme|jdi|serad\w*|srad\w*|srovn\w*|utvor\w*|udel\w*|vytvor\w*|sestav\w*|postav\w*|stoup\w*|formac\w*|tesn\w*|sirok\w*|vede|vest|povede|povedu|vedu|cele|vpredu|vzadu|konci|posledni\w*|prvni\w*|druh\w{1,2}|tret\w{1,3}|ctvrt\w{1,2}|pat\w{1,2}|sest\w{1,2}|sedm\w{1,2}|osm\w{1,2}|devat\w{1,2}|za|nim|ni|nimi|mnou|hlavni|jeden|dva|tri|ctyri|pet|sest|oddil\w*|skupin\w*|druzstv\w*|[a-l]|\d+|metr\w*|m|rozestup\w*|vsichni|vsem|vsechny|krome|az|mimo|ostatni\w*|zbytek|zbyl\w*|prosim)$/;
const MAKE = /serad|srad|srovn|utvor|udel|vytvor|sestav|postav|zmen|zform|prejd\w* (do|na) /;
export function readForms(t, sim, living, squadOf, spear, refs = []) {
  const out = [], named = new Set();
  const people = s => {
    const [yes, no = ''] = s.split(/\b(?:krome|az na|mimo)\b/), ids = p => living.filter(id => stemOf(id).test(p) || (id === 'velitel' && /\b(ja|me|mne|mnou|budu|pujdu|jdu|povedu|vedu)\b/.test(p)));
    const set = new Set(ids(yes)); SQUAD_RE.forEach((re, k) => { if (re.test(yes)) living.filter(id => squadOf(id) === k).forEach(id => set.add(id)); });
    if (!/nepr/.test(yes)) for (const [re, is] of ROLES) if (re.test(yes)) living.filter(id => is(sim.byId[id])).forEach(id => set.add(id));
    if (/\b(vsichni|vsem|vsechny|cely tym|celeho tymu)\b/.test(yes)) living.forEach(id => set.add(id));
    if (/\b(ostatni\w*|zbytek|zbyli|zbyvajici)\b/.test(yes)) { const rest = living.filter(id => !named.has(id) && !set.has(id)); set.clear(); rest.forEach(id => set.add(id)); }
    ids(no).forEach(id => set.delete(id));
    return living.filter(id => set.has(id));
  };
  const tidyPiece = p => p.split(/\s+/).filter(Boolean).every(x => FILL.test(x) || living.some(id => stemOf(id).test(x)) || /^(ja|me|mnou)$/.test(x) || ROLES.some(([re]) => re.test(x)));
  for (const line of t.split(/[.;!?]/)) {
    const hits = SHAPE_WORDS.flatMap(([shape, re]) => [...line.matchAll(re)].map(m => ({ shape, i: m.index, end: m.index + m[0].length }))).sort((a, b) => a.i - b.i).filter((h, k, l) => !k || h.i >= l[k - 1].end);
    let from = 0;
    hits.forEach((h, k) => {
      if (refs.some(x => x.shape === h.shape) && !MAKE.test(line) && !/\b(do|v|ve) $/.test(line.slice(0, h.i)) && !/^(do|v|ve) /.test(line.slice(h.i, h.end))) { from = h.end; return; } // „klín ať jde dál“ = ta, která už je
      const cut = s => s.split(/,|:|\ba\b|\bpak\b|\bpotom\b/), front = cut(line.slice(from, h.i)), back = cut(line.slice(h.end, hits[k + 1]?.i ?? line.length));
      let near = [front.pop()]; while (front.length && tidyPiece(front.at(-1))) near.unshift(front.pop());
      const early = []; // „…, Kiso první“ hned za tvarem patří ještě k němu
      if (hits[k + 1]) { const own = people(near.join(' , ')); for (const p of back) { const w = people(p); if (!w.length && !p.trim()) { early.push(p); continue; } if (!w.length || !w.every(id => own.includes(id)) || !/prvni|druh|tret|cele|vede|posledni/.test(p)) break; early.push(p); } }
      const earlier = people(front.join(' , ')); earlier.forEach(id => named.add(id));
      const rear = []; if (!hits[k + 1]) for (const p of back) { if (!tidyPiece(p)) { if (!rear.length && !/utoc|napad|jd|bez|vyraz/.test(p)) rear.push(p); break; } rear.push(p); }
      let before = people(near.join(' , ')); const after = people(rear.join(' , ')); if (!before.length && !after.length && front.length) { let i = front.findLastIndex(p => people(p).length); if (i >= 0) { const l = [front[i]]; while (i > 0 && (!front[i - 1].trim() || (tidyPiece(front[i - 1]) && people(front[i - 1]).length))) l.unshift(front[--i]); before = people(l.join(' , ')); } } // „Takeda a Hattori zaútočí a utvoří formaci“: pořád mluví o nich
      const ids = before.length > 1 && !(before.length < living.length && /\bz[e]?\b/.test(rear[0] ?? '') && after.length) ? before : !before.length && after.length < living.length && after.length && rear.every(p => !people(p).length || /prvni|druh|tret|ctvrt|pat[yae]|posledni|cele|vede|vpredu|vzadu/.test(p)) ? [] : [...new Set([...before, ...after])]; // „v klínu, Takeda první, Hattori druhý“ je jen pořadí, patří do něj všichni
      if (ids.length === 1 && ALLIES.some(id => !living.includes(id) && sim.byId[id].hp <= 0 && stemOf(id).test(line.slice(0, h.end)))) { out.lost = true; from = h.end; return; } // ten druhý už padl: formace nevznikne a nikoho jiného do ní hra nebere
      const text = `${near.join(', ')} ${line.slice(h.i, h.end)}, ${[...early, ...rear].join(', ')}`, all = ids.length > 1 ? ids : living, f = parseFormation(text, all, all.includes(spear) ? spear : null);
      ids.forEach(id => named.add(id));
      const ahead = /\b(?:vpredu|dopredu|v cele|v prvni rade)\b([^.;]*)/.exec(line)?.[1] ?? '', rank = id => { const x = sim.byId[id].weapon; return x === 'tate' && /stit/.test(ahead) ? 0 : ['jari', 'nagae', 'naginata'].includes(x) && /kop/.test(ahead) ? 1 : WEAPONS[x].ranged ? 3 : 2; };
      if (f && !f.explicit && /stit|kop/.test(ahead)) f.order = [...f.order].sort((a, b) => rank(a) - rank(b));
      out.push({ ranked: !!ahead, shape: h.shape === 'any' ? (/utoc|napad|vyraz/.test(t) ? 'wedge' : 'column') : h.shape === 'arrow' && all.length < 5 ? 'wedge' : h.shape, any: h.shape === 'any', order: f?.order ?? all, who: ids.length > 1 ? ids : null, explicit: !!f?.explicit, spacing: spacingIn(line) });
      from = early.some(p => p.trim()) ? line.indexOf(early.at(-1), h.end) + early.at(-1).length : h.end;
    });
  }
  return out;
}
// „rozestupy 2 metry“, „metr a půl od sebe“, „těsně“
export const SPACING = /rozestup|metr|tesn|od sebe|blizko|k sobe|semkn|roztah/;
function spacingIn(t) {
  const m = /(?:rozestup\w*|mezer\w*)\D{0,14}(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?) ?(?:m|metr\w*) (?:od sebe|rozestup)/.exec(t);
  return m ? Number((m[1] ?? m[2]).replace(',', '.')) : /(vetsi|sirsi|delsi) rozestup|dal od sebe|roztahn/.test(t) ? 'wider' : /(mensi|uzsi|tesne) rozestup|tesn|blizko u sebe|bliz k sobe|semkn/.test(t) ? 'tighter' : undefined;
}
function splitSquads(t, living) {
  if (/(spojte|sluc|slouc)\w* .*(oddil|skupin)|jeden oddil/.test(t)) return Object.fromEntries(living.map(id => [id, 0]));
  if (!/(rozdel|vytvor|udelejte)/.test(t) || !/oddil|skupin|druzstv/.test(t)) return undefined;
  const n = /\btri\b|\b3\b/.test(t) ? 3 : 2;
  return Object.fromEntries(living.map((id, i) => [id, Math.min(n - 1, Math.floor(i / Math.ceil(living.length / n)))]));
}

// „2,5 sekundy“, „pět vteřin“, „minutu“ → „#2.5#“, ať číslo přežije dělení na věty
const NUM = { pul: 0.5, puldruhe: 1.5, jedn: 1, dv: 2, tri: 3, ctyri: 4, pet: 5, sest: 6, sedm: 7, osm: 8, devet: 9, deset: 10, patnact: 15, dvacet: 20, tricet: 30 };
const secondsIn = t => t.replace(/(?:\b(\d+)(?:\s?[.,]\s?(\d+))?|\b(puldruhe|pul|jednu|jedne|dve|dvou|tri|trech|ctyri|ctyrech|pet|peti|sest|sesti|sedm|sedmi|osm|osmi|devet|deviti|deset|deseti|patnact|dvacet|tricet))?\s*\b(s|sek|sekund\w*|vterin\w*|minut\w*)\b\.?/g, (all, a, b, w, unit) => {
  if (!a && !w && !/^(sekund|vterin|minut)[uy]$/.test(unit)) return all;
  const n = a ? parseFloat(`${a}.${b ?? 0}`) : w ? NUM[Object.keys(NUM).sort((x, y) => y.length - x.length).find(k => w.startsWith(k) || (k === 'devet' && w === 'deviti'))] ?? 1 : 1;
  return ` #${/^min/.test(unit) ? n * 60 : n}# `;
});
export function parseOrder(text, sim, only = null) {
  let t = secondsIn(norm(text));
  // „v této formaci“ = nech seřazení, jak je
  if (ALLIES.some(id => sim.byId[id].queue?.some(s => s.type === 'formation_follow')))
    t = t.replace(/\b(v |ve )?(teto|te|tehle|stejne|soucasne) formaci\b/g, ' ');
  const units = {}, notes = [];
  const living = ALLIES.filter(id => sim.byId[id].hp > 0 && (!only || id === only));
  const push = (ids, step) => ids.forEach(id => (units[id] ??= { steps: [], reactions: [] }).steps.push({ ...step }));
  const spear = living.find(id => ['jari', 'naginata'].includes(sim.byId[id].weapon));
  const clauses = t.split(/[,;!?]|(?<!#\d+)\.|\s[-–—]\s|[–—]| a potom | potom | a pak | pak | a my | a (?=az |spolecne|potom|(?:tam )?(?:po|vy)?ck(?:a|e[jt])\w*|(?:tam )?cek(?:a|ej)\w*|ja \w+(?:u|im|am)\b|(?:at )?(?:se )?(?:utvor|vytvor|udela|udelej|sestav|zformuj|serad|srad|srovn|rozpust)|(?:v|ve|do) (?:klin|zastup|rad[uyae]\b|kruh|ctverc|sip|dvojstup|dvojrad|rybi|jerab))/)
    .map((c, i) => c.trim()).filter(Boolean);
  // „a my …“ se rozdělením ztratí, proto si pamatujeme, kde stálo
  const weAt = [...t.matchAll(/ a my ([^,.;]*)/g)].map(m => m[1].trim().slice(0, 12));
  const squads = living.length > 3 && !only ? splitSquads(t, living) : undefined;
  const squadOf = id => squads?.[id] ?? sim.byId[id].squad;
  let subj = living.slice(), mentioned = new Set();

  let form = parseFormation(t.replace(PEACE, ' '), living, spear);
  // formace, které už jsou: „klín ať jde na most“ je rozkaz jí, ne nová formace
  const refs = [...new Set(living.map(id => sim.byId[id].squad))].map(k => ({ k, f: formationIn(sim, k) })).filter(x => x.f).map(({ k, f }) => ({ shape: f.shape, order: f.order, k }));
  const lines = only ? [] : readForms(t.replace(PEACE, ' '), sim, living, squadOf, spear, refs), forms = lines.some(f => f.who && f.who.length < living.length) ? lines : [];
  if (lines.lost && !lines.length) form = null;
  const shaped = (c, shape) => new RegExp(SHAPE_WORDS.find(([s]) => s === shape)?.[1].source ?? '$^').test(c);
  const spoken = MAKE.test(t) ? [] : refs.filter(x => shaped(t, x.shape));
  if (form && form !== 'none' && !form.explicit && !lines.length && spoken.length) form = form.spacing !== undefined ? { order: null, spacing: form.spacing } : null;
  if (form?.order && !form.explicit && lines.length === 1) form.order = lines[0].order;
  // „zahoďte všechny dosavadní pokyny“, „Takedovi smaž rozkazy“: nejdřív se maže, zbytek věty se zadá až potom
  const CLEAR = /\b(zahod\w*|smaz\w*|vymaz\w*|zrus\w*|zapomen\w*)\b(?=.*\b(pokyn\w*|rozkaz\w*|prikaz\w*|povel\w*|ukol\w*|vsechno|vse\b|dosavadni\w*))|\b(pokyn\w*|rozkaz\w*|prikaz\w*|vsechno|vse|dosavadni\w*)\b.*\b(zahod\w*|smaz\w*|vymaz\w*|zrus\w*)\b/, clear = new Set();
  // kde ve větě padla řeč o formaci: kroky řečené před tím se splní ještě před ní
  const late = [...(forms.length ? forms.map(f => ({ f, ids: f.order })) : form ? [{ f: form, ids: living }] : [])];
  const ANY = /formac|serad|srad|srovn|rozpust|rozejd|zrus|rozestup|semkn|roztah|tesne|od sebe|k sobe/, names = (f, c) => f === 'none' || !f.order ? ANY.test(c) : f.any || f.shapeGiven === false ? ANY.test(c) || /za nim|za mnou|za kopim|nasleduj/.test(c) : shaped(c, f.shape) || (f.shape === 'wedge' && shaped(c, 'arrow'));
  const mark = c => { for (const l of [...late]) { if (!names(l.f, c)) continue;
    const here = living.filter(id => stemOf(id).test(c)); if (here.length && late.length > 1 && !here.some(id => l.ids.includes(id))) continue; // klín je víc, tenhle patří jiným
    for (const id of l.ids) for (const s of units[id]?.steps ?? []) s.early = true; late.splice(late.indexOf(l), 1); } };
  if (lines.lost) notes.push('Na formaci zbyl jen jeden, ostatní z ní už padli.');
  const quiet = new Set(), byName = new Set();
  // „pozor, v levém keři u nepřítele někdo je“ = hlášení, ne rozkaz ke schování
  const suspects = [], BUSH = /\bker\b|kere|keri|krov|porost|zarost|bambus|\bhaj(e|i|em|ku)?\b|\btrav|rakos/;
  const reported = c => BUSH.test(c) && !/(schovej|schovat|skryj|ukryj|nalic|udelej|priprav|cekej|bodej|bodni|jdi|jdete|bezte|vlez)/.test(c) && /(pozor|nepritel|nekdo|\bje tam|lecka|leck[uy]|ciha|skryv|schovav|schovan|podezr|sedi)/.test(c);
  function bushIn(c) {
    const exact = sim.world.features.filter(f => f.type === 'bush' && c.includes(norm(f.name))).sort((a, b) => b.name.length - a.name.length)[0];
    if (exact) return exact; // celé jméno místa má přednost
    let place = findPlace(c, sim.world, { x: 0, z: 0 }), list = sim.world.features.filter(f => f.type === 'bush');
    if (!place && /porost|zarost|krov/.test(c)) place = findPlace(c.replace(/porost\w*|zarost\w*|krov\w*/, 'keri'), sim.world, { x: 0, z: 0 });
    if (!place) return null;
    if (place.types[0] !== 'bush') return null;
    if (place.kind) list = list.filter(f => f.kind === place.kind);
    else if ((place.q.left || place.q.right || place.q.middle) && list.some(f => f.kind === 'bush')) list = list.filter(f => f.kind === 'bush');
    const side = place.q.far ? 'north' : place.q.near ? 'south' : /\b(uprostred|ve? stredu)\b/.test(c) && !place.q.left && !place.q.right ? 'middle' : null;
    if (side && list.some(f => f.side === side)) list = list.filter(f => f.side === side);
    list.sort((a, b) => a.x - b.x);
    return (place.q.left ? list[0] : place.q.right ? list.at(-1) : place.q.middle ? [...list].sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0] : [...list].sort((a, b) => Math.hypot(a.x - sim.byId[living[0]].x, a.z - sim.byId[living[0]].z) - Math.hypot(b.x - sim.byId[living[0]].x, b.z - sim.byId[living[0]].z))[0]) ?? null;
  }
  const shots = /strilej|strelej|vystrel(te|i)?\b|vypal|strel(te|it)?\b/;
  // „oddíl B ať jde za oddílem A šest metrů“: následování, ne formace
  const FOLLOW = /\bza (?:oddil\w*|skupin\w*|druzstv\w*|formac\w*) ([a-l])\b|\bza (nami)\b|\bza (mnou)\b(?=[^,]*(?:\d|metr))/, AFTER = new RegExp(`\\bza (${Object.values(STEMS).join('|')})(?=[^,]*(?:\\d|metr|krok))`);
  // „přeskočte to“, „Hattori ať přestane útočit“: vynechá, co zrovna dělá
  const STOP = /\b(preskoc\w*|prestan\w*|necekej\w*|(ne|pre)cekat|uz (neceke|neutoc|nebran)\w*)\b/, skips = new Set();
  let heard = '';
  for (let c of clauses.flatMap((x, i) => /\b\d$/.test(clauses[i - 1] ?? '') && /^zleva/.test(x) ? [] : /\b\d$/.test(x) && /^zleva/.test(clauses[i + 1] ?? '') ? [`${x}. ${clauses[i + 1]}`] : [x])) { // „2. zleva“ není konec věty
    const tip = !shots.test(c) && reported(c) ? bushIn(c) : null;
    if (tip) { suspects.push(tip.id); if (!/utoc|zautoc|napad|znic|zabi/.test(c)) continue; c = c.replace(BUSH, ' ').replace(/\bkeri?\b|\bkere\b/g, ' '); push(only ? [only] : living, { type: 'move_to', feature: tip.id }); }
    if (CLEAR.test(c)) { const who = /\b(vsech|vsichni|vsem)\b/.test(c) ? [] : living.filter(id => stemOf(id).test(c) || (id === 'velitel' && /\b(moje|mne|mi)\b/.test(c))); SQUAD_RE.forEach((re, k) => { if (re.test(c)) who.push(...living.filter(id => squadOf(id) === k)); }); for (const id of who.length ? who : living) clear.add(id); if (who.length) { subj = [...new Set(who)]; subj.forEach(id => mentioned.add(id)); } continue; }
    if (STOP.test(c)) { const who = living.filter(id => stemOf(id).test(c)); for (const id of who.length ? who : living) skips.add(id); if (who.length) { subj = who; who.forEach(id => mentioned.add(id)); } const i = c.indexOf(' a ', c.search(STOP)); if (i < 0) continue; c = c.slice(i + 3); }
    mark(c); heard += ` ${c} `;
    const chase = !only && (FOLLOW.exec(c) ?? AFTER.exec(c));
    if (chase) {
      const unit = /^za [a-l]$|oddil|skupin|druzstv|formac/.test(chase[0]) ? null : living.find(id => stemOf(id).test(chase[0].slice(3))) ?? 'velitel', ahead = unit ? -2 : SQUADS.indexOf(chase[1].toUpperCase()), before = c.slice(0, chase.index), own = SQUAD_RE.findIndex(re => re.test(before));
      const who = own >= 0 ? living.filter(id => squadOf(id) === own) : living.filter(id => stemOf(id).test(before) || (id === 'velitel' && unit !== 'velitel' && /\bja\b/.test(before)));
      const gap = +(/(\d+)\s*(m\b|metr|krok)/.exec(c)?.[1] ?? 4), f = own >= 0 && formationIn(sim, own), heads = f ? [f.order.find(id => who.includes(id))] : who;
      if (heads.length && own !== ahead) { heads.forEach((id, i) => push([id], { type: 'follow_group', who: unit ? { unit } : { squad: ahead }, gap, ...(i ? { side: (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 } : {}) })); who.forEach(id => mentioned.add(id)); continue; }
    }
    // „počkej 2,5 s“, „po třech vteřinách zaútočte“ = nejdřív čekat; „útočte 5 sekund“, „držte 10 s“ = potom skončit
    const time = /(\b(?:po|za|az po|jeste)\s+)?#([\d.]+)#/.exec(c), secs = time && { type: 'wait_until', until: { event: 'after_seconds', value: +time[2] } };
    if (time) c = c.replace(time[0], ' ');
    const later = secs && !time[1] && /utoc|\butok|napad|\bdrz|\bbran(te|\b|i\b)|hlidej|stril/.test(c), wait = secs && !later;
    if (wait) c = c.replace(/\b(po|vy)?cke[jt]\w*|\bcek(ej|a|at|am|ame)\w*|\bvyckav\w*/g, ' ');
    // čekání: kdo čeká, stojí před „až“; jméno za ním je ten, na koho se čeká
    const till = /\b(az|jakmile|dokud|nez|po|na vystrel)\b/.exec(c), near = !!till && /na dosah|bliz(ko|i)\b|priblizi/.test(c), shot = !!till && /vystrel|vypal|strili/.test(c.slice(till.index)), waits = near || shot, whole = c;
    if (waits) c = c.slice(0, till.index) + ' ';
    const calm = c.search(PEACE) >= 0;
    c = c.replace(PEACE, ' ');
    const named = [];
    if (/\b(vsichni|vsem|spolecne|cely tym|tym)\b/.test(c)) named.push(...living);
    else {
      if (/velitel|\bja\b|\bjdu\b|\bpujdu\b/.test(c)) named.push('velitel');
      for (const id of living) if (id !== 'velitel' && stemOf(id).test(c)) named.push(id);
      if (!lines.length) for (const x of spoken) if (shaped(c, x.shape)) named.push(...x.order.filter(id => living.includes(id)));
      SQUAD_RE.forEach((re, k) => { if (re.test(c)) named.push(...living.filter(id => squadOf(id) === k)); });
      if (!/nepr/.test(c)) for (const [re, is] of ROLES) if (re.test(c)) named.push(...living.filter(id => is(sim.byId[id])));
      if (/my dva|ostatni|zbytek|my se/.test(c) || weAt.some(w => w && c.startsWith(w))) {
        const others = living.filter(id => !mentioned.has(id));
        named.push(...(others.length ? others : living));
      }
    }
    if (!/\b(vsichni|vsem|spolecne|cely tym|tym|formac\w*)\b/.test(c)) named.forEach(id => byName.add(id));
    const formationTail = /za nim|za kopim|ve formaci|formac|prvni(?! oddil| skup| druz)/.test(c);
    if (named.length && !(formationTail && subj.length === living.length && !forms.length && !lines.lost)) subj = [...new Set(named)].filter(id => living.includes(id));
    if (!subj.length) continue;
    if (waits) c = whole;
    const touch = () => subj.forEach(id => mentioned.add(id));
    if (calm) { subj.forEach(id => quiet.add(id)); touch(); }
    if (shots.test(c) && !calm && BUSH.test(c)) { // „střelci ať vystřelí do pravého keře“
      const f = bushIn(c), who = subj.filter(id => WEAPONS[sim.byId[id].weapon].ranged);
      if (f && who.length) { if (reported(c)) suspects.push(f.id); push(who, { type: 'fire_at', feature: f.id }); who.forEach(id => { mentioned.add(id); byName.add(id); }); continue; }
      if (f) notes.push('Nikdo z vybraných nemá střelnou zbraň.');
    }

    const ref = sim.byId[subj[0]];
    const place = findPlace(c, sim.world, ref);
    // slova, která upřesnila místo („levý most“), už neznamenají obchvat
    const rest = place ? place.words.filter((_, i) => !place.used.includes(i)).join(' ') : c;
    let left = /zleva|vlevo|levym|leve kridlo|doleva|z leva/.test(rest), right = /zprava|vpravo|pravym|prave kridlo|doprava|z prava/.test(rest);
    const flanking = /obejd|obchva|obejit|(?<!jerab\w* )kridl|zleva|zprava|z leva|z prava/.test(c) || ((left || right) && /jdi|jdete|bez|pujd|utoc/.test(rest));
    if (flanking && !left && !right && place) { left = !!place.q.left; right = !!place.q.right; }
    const side = place?.q.far ? 'north' : place?.q.near ? 'south' : undefined;
    let did = false;
    if (wait) { push(subj, secs); did = true; }
    const type = place?.feature?.type;
    const landmark = ['bridge', 'ford', 'torii', 'hill', 'fort'].includes(type);
    const attackWords = /utoc|\butok(em)?\b|zautoc|vyraz|napad|znic|zabi|sejmi|vrhn/.test(c);
    if (attackWords && !calm) subj.forEach(id => quiet.delete(id));
    if (place && !place.feature) notes.push('Takové místo na tomto bojišti není.');
    if (landmark && place.ambiguous) notes.push(`Takových míst je tu víc, beru „${place.feature.name}“. Upřesni: levý, pravý, prostřední.`);
    const goThere = () => {
      if (!landmark || flanking) return;
      const isCrossing = type === 'bridge' || type === 'ford';
      const stay = /\bdrz|bran(te|\b|i\b)|hlidej|obsad|zustan|cekej|pockej|postav/.test(c);
      const cross = isCrossing && !stay && /pres |prejd|prejit|\bza most|\bza brod|projd|prebehn/.test(c);
      push(subj, { type: 'move_to', feature: place.feature.id, cross, label: `${cross ? 'Přes' : 'K:'} ${place.feature.name}` });
      if (stay) push(subj, { type: 'hold_position', guard: true });
      did = true;
    };

    // podmínka „až střelec vystřelí“
    if (shot || near) {
      const ours = /(spolubojovn|nekdo z nas|nas\w* strel|kamarad)/.test(c) || ALLIES.some(id => !subj.includes(id) && stemOf(id).test(c.slice(till.index)));
      push(subj, { type: 'wait_until', until: { event: shot && near ? 'enemy_fires_or_near' : near ? 'enemy_near' : ours ? 'ally_fires' : /kdokoli|nekdo\b|jakykoli/.test(c) ? 'any_fires' : 'enemy_fires' } }); did = true;
    } else if (/(az|jakmile|dokud)\b.*(nabij)/.test(c)) {
      push(subj, { type: 'wait_until', until: { event: 'target_reloading' } }); did = true;
    } else if (/oddel/.test(c)) { push(subj, { type: 'detach_from_formation' }); did = true; }

    goThere();
    if (!landmark && /balvan|kryt|skal|za kamen|\bstoh|\bslam|\bzed\b|\bzdi\b|zidk|ruin|trosk|schovej(te)? se za/.test(c)) { push(subj, { type: 'take_cover', side, feature: type === 'boulder' && (place.kind || place.q.left || place.q.right || place.q.middle) ? place.feature.id : undefined }); did = true; }
    else if (/\bker\b|kere|keri|krov|zarost|bambus|\bhaj(e|i|em|ku)?\b|\btrav|rakos|lecc|leck/.test(c)) {
      push(subj, { type: 'hide_in_bush', side, feature: type === 'bush' && (place.kind || place.q.left || place.q.right || place.q.middle) ? place.feature.id : undefined });
      push(subj, { type: 'ambush_in_bush' }); did = true;
    }
    if (flanking) {
      push(subj, { type: 'flank', side: right ? 'right' : 'left', feature: type === 'bridge' || type === 'ford' ? place.feature.id : undefined });
      push(subj, { type: 'engage', target: /strelec|strelce|musket/.test(c) ? 'shooter' : 'nearest' }); did = true;
    } else if (attackWords) {
      const attackers = /formac|spolecne|kopim|prvni|za nim/.test(c) && !forms.length && !lines.lost ? living : subj;
      // už jsme vydali formační útok – další věta ho jen upřesňuje
      if (!attackers.every(id => units[id]?.steps.some(s => s.type === 'engage' || s.type === 'formation_follow'))) {
        const target = /nejslab|zranen/.test(c) ? 'weakest' : /strelec|strelce|musket/.test(c) ? 'shooter' : 'nearest';
        if (attackers.length > 1 && !lines.lost && /formac|spolecne|kopim|prvni|za nim|klin|trojuheln/.test(heard)) {
          let lead = /kopim|kopi\b|jari/.test(heard) ? spear : null;
          if (/kopim|kopi\b/.test(heard) && !spear) notes.push('Nikdo nemá kopí (jari/naginata), vede Velitel.');
          lead ??= spear ?? attackers[0];
          if (target !== 'nearest') push([lead], { type: 'engage', target });
          attackers.filter(id => id !== lead).forEach((id, i) => {
            push([id], { type: 'formation_follow', leader: lead, slot: { back: 1.6, side: i ? -1.2 : 1.2 } });
            push([id], { type: 'engage', target: 'nearest' });
          });
          push([lead], { type: 'engage', target: 'nearest' });
        } else push(attackers, { type: 'engage', target });
        subj = attackers;
      }
      did = true;
    }
    if (!waits && /strilej|strelej|vystrel(te|)\b|mir(te)? na/.test(c)) { push(subj, { type: 'aim_and_fire', target: 'shooter' }); did = true; }
    if (/stit|pavez/.test(c) && !/vpredu|dopredu|v cele|prvni|vzadu/.test(c)) { push(subj, { type: 'shield_wall' }); did = true; }
    if (/chran|kryj/.test(c)) { push(subj, { type: 'protect_ally', ally: living.find(id => id !== 'velitel' && !subj.includes(id) && stemOf(id).test(c)) ?? living.find(id => id !== 'velitel' && stemOf(id).test(c)) ?? 'velitel' }); did = true; }
    if (!did && /ustup|stahn|zpatky|couvn/.test(c)) { push(subj, { type: 'retreat_to', point: { x: 0, z: 14 } }); did = true; }
    if (!did && /drz|stuj|zustan|necho|cekejte|vyckej/.test(c)) { push(subj, { type: 'hold_position', guard: true }); did = true; }
    if (later && did) push(subj, secs);
    if (did) touch();
  }
  if (/misto (toho|nich)/.test(t)) for (const id of Object.keys(units).length ? Object.keys(units) : living) clear.add(id); // „místo toho“ = dosavadní neplatí
  const ask = [];
  for (const id of quiet) {
    const u = units[id] ??= { steps: [], reactions: [] };
    u.steps = u.steps.filter(s => STILL.includes(s.type) || s.type === 'hold_position').map(s => STILL.includes(s.type) ? { ...s, peace: true } : s);
    if (!u.steps.some(s => s.peace)) { delete units[id]; ask.push(id); }
  }
  // formace vyslovená u pochodu bez boje platí jen pro tu cestu
  if (quiet.size && form?.order) { // cesta platí pro všechny, kdo v té formaci jdou, ne jen pro naposledy jmenované
    const way = Object.values(units).find(u => u.steps.some(s => s.peace));
    if (way) for (const id of form.order) if (!units[id]?.steps.some(s => s.peace)) { units[id] = { steps: way.steps.map(s => ({ ...s })), reactions: [] }; quiet.add(id); if (ask.includes(id)) ask.splice(ask.indexOf(id), 1); }
  }
  if (quiet.size && form && form !== 'none') return { summary: 'Offline výklad rozkazu', units, notes, skip: skips.size ? [...skips] : false, formation: null, march: form, clear: [...clear], quiet: [...quiet], ask, suspects, solo: [], lines, said: [] };
  const skip = skips.size ? [...skips] : false;
  if (!form && !Object.keys(units).length && !ask.length && !skip && !squads && !suspects.length && !forms.length && !clear.size) notes.push('Rozkazu jsem nerozuměl. Zkus slova jako balvan, keř, obejděte zleva, zaútočte, ustupte.');
  return { summary: 'Offline výklad rozkazu', units, notes, formation: forms.length ? null : form, quiet: [...quiet], ask, squads, skip, suspects, clear: [...clear],
    forms: forms.length ? forms.map(({ shape, order, spacing }) => ({ shape, order, spacing })) : undefined, lines, said: [...new Set([...SQUAD_RE.flatMap((re, k) => re.test(t) ? [k] : []), ...(form === 'none' ? refs.filter(x => (/(?:rozpust|zrus)\w*([^,.;]*)/.exec(t)?.[1] ?? '') && shaped(/(?:rozpust|zrus)\w*([^,.;]*)/.exec(t)[1], x.shape)).map(x => x.k) : [])])],
    // kdo má vlastní úkol: jmenovaní; „klín“ nebo „oddíl B“ znamená celou formaci, ne jejího vedoucího
    solo: !(form && !forms.length) && byName.size < living.length ? [...byName].filter(id => !forms.some(f => f.order.includes(id)) && !(!stemOf(id).test(t) && !(id === 'velitel' && /\b(ja|velitel\w*|pujdu|jdu)\b/.test(t)) && refs.some(x => x.order.includes(id)))) : [] };
}

// „Seřaďte se za sebou, Takeda první, Hattori druhý a já třetí“
export function parseFormation(t, living, spear) {
  if (/oddil|skupin|druzstv/.test(t) && /rozdel/.test(t)) t = t.replace(/rozdel\w*/g, ' ');
  if (/rozejd|rozdelte|zrus(te)? (formaci|klin|radu|zastup|kruh|ctverec)|rozpust/.test(t)) return 'none';
  const shapeGiven = /za sebou|za sebe|zastup|jeden za druhym/.test(t) ? 'column'
    : /vedle sebe|na radu|do rady|v rade|\blini[ei]/.test(t) ? 'line'
    : /rybi|supin/.test(t) ? 'scales' : /jerab|pulmesic|\bsevre/.test(t) ? 'crane' : /\b(do|v) kruhu|kruhov/.test(t) ? 'circle'
    : /ctverec|ctverc|do bloku/.test(t) ? 'block' : /dvojstup|dvojrad|po dvou/.test(t) ? 'double'
    : /do sipu|\bv sipu|sipov/.test(t) ? (living.length >= 5 ? 'arrow' : 'wedge') : /klin|trojuheln/.test(t) ? 'wedge' : null;
  const spacing = /(vetsi|sirsi|delsi) rozestup|dal od sebe|roztahn/.test(t) ? 'wider'
    : /(mensi|uzsi|tesne) rozestup|tesne|blizko u sebe|bliz k sobe|semkn/.test(t) ? 'tighter' : undefined;
  const words = shapeGiven || /serad|srovnejte|formac|za mnou|nasledujte|drzte se za|jdete za/.test(t) || living.some(id => new RegExp('\\bza ' + STEMS[id]).test(t));
  if (!words) return spacing ? { order: null, spacing } : null;
  const shape = shapeGiven ?? (/utoc|napad|vyraz/.test(t) ? 'wedge' : 'column');

  const NAME = [['velitel', /^(velitel\w*|ja|me|mnou|budu|pujdu|jdu|jsem)$/], ...living.filter(id => id !== 'velitel').map(id => [id, new RegExp('^' + STEMS[id])])];
  const RANK = [[1, /^(prvni\w*|vpredu|cele|vede|povede|povedes|dopredu)$/], [2, /^druh(y|a|e|em|ym)$/], [3, /^tret(i|im|imu)$/], [4, /^ctvrt(y|a|ym)$/], [5, /^pat(y|a|ym)$/], [6, /^sest(y|a|ym)$/], [7, /^sedm(y|a|ym)$/], [8, /^osm(y|a|ym)$/], [9, /^devat(y|a|ym)$/], [99, /^(posledni\w*|vzadu|dozadu|nakonec)$/]];
  const text = spear ? t.replace(/ten s kopim|ta s kopim|kopinik\w*/g, spear) : t;
  const rank = {}, chain = {}, mention = [];
  let previous = null, explicit = false;
  for (const part of text.split(/[,.;!?–—]| a | potom | pak /)) {
    const tokens = part.split(/\s+/).filter(Boolean), names = [], ranks = [];
    tokens.forEach((w, i) => {
      const n = NAME.find(([, re]) => re.test(w)), r = RANK.find(([, re]) => re.test(w));
      if (n && living.includes(n[0])) names.push({ id: n[0], i, after: tokens[i - 1] === 'za' });
      if (r) ranks.push({ v: r[0], i });
    });
    const ref = names.find(n => n.after), own = names.filter(n => !n.after);
    for (const n of names) if (!mention.includes(n.id)) mention.push(n.id);
    if (ref) { // „za Takedou půjde Hattori“
      explicit = true;
      rank[ref.id] ??= 1;
      for (const n of own) rank[n.id] = rank[ref.id] + 0.1;
      previous = own.at(-1)?.id ?? ref.id;
      continue;
    }
    const rankFirst = ranks.length && (!own.length || ranks[0].i < own[0].i);
    ranks.forEach(r => {
      const free = own.filter(n => rank[n.id] === undefined);
      const who = rankFirst ? free.find(n => n.i > r.i) ?? free[0] : [...free].reverse().find(n => n.i < r.i) ?? free[0];
      if (who) { rank[who.id] = r.v; explicit = true; previous = who.id; }
    });
    if (/za nim|za ni\b|za nima/.test(part) && previous) {
      for (const n of own) if (rank[n.id] === undefined) { chain[n.id] = previous; rank[n.id] = (rank[previous] ?? 1) + 0.1; previous = n.id; explicit = true; }
    } else if (own.length) previous = own.at(-1).id;
  }
  // pevná čísla obsadí svá místa, ostatní doplní zbytek
  const slots = Array(living.length).fill(null);
  for (const id of living) if (Number.isInteger(rank[id])) {
    let k = Math.min(rank[id], living.length) - 1;
    if (slots[k]) k = slots.indexOf(null);
    slots[k] = id;
  }
  const value = id => rank[id] ?? (mention.includes(id) ? 12 + mention.indexOf(id) / 10 : 14);
  const rest = living.filter(id => !slots.includes(id)).sort((a, b) => value(a) - value(b));
  // „Hattori za Takedou“ ve velkém týmu se týká jen jmenovaných
  const order = slots.map(x => x ?? rest.shift()).filter(id => shapeGiven || living.length <= 3 || !mention.length || mention.includes(id));
  return order.length > 1 ? { shape, order, spacing: spacingIn(t) ?? spacing, explicit, shapeGiven: !!shapeGiven } : null;
}
