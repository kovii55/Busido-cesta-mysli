// Offline český parser rozkazů → DSL plán. Funguje bez klíče a internetu.
import { ALLIES } from './plan.js';
import { findPlace } from './places.js';

export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// „bez boje“, „neútočte“, „utečte“…
const PEACE = /\b(bez (boje|bojovani|utoku|utoceni|utocit)|(na nikoho )?neutoc\w*|neboju\w*|nebojovat|nenapad\w*|nestril\w*|utec\w*|utik\w*|prchn\w*|utek)\b/g;
const STILL = ['move_to', 'retreat_to', 'take_cover', 'hide_in_bush', 'flank'];

export function parseOrder(text, sim, only = null) {
  let t = norm(text);
  // „v této formaci“ = nech seřazení, jak je
  if (ALLIES.some(id => sim.byId[id].queue?.some(s => s.type === 'formation_follow')))
    t = t.replace(/\b(v |ve )?(teto|te|tehle|stejne|soucasne) formaci\b/g, ' ');
  const units = {}, notes = [];
  const living = ALLIES.filter(id => sim.byId[id].hp > 0 && (!only || id === only));
  const push = (ids, step) => ids.forEach(id => (units[id] ??= { steps: [], reactions: [] }).steps.push({ ...step }));
  const spear = living.find(id => ['jari', 'naginata'].includes(sim.byId[id].weapon));
  const clauses = t.split(/[,.;!?]|\s[-–—]\s|[–—]| a potom | potom | a pak | pak | a my | a (?=az |spolecne|potom|ja \w+(?:u|im|am)\b)/)
    .map((c, i) => c.trim()).filter(Boolean);
  // „a my …“ se rozdělením ztratí, proto si pamatujeme, kde stálo
  const weAt = [...t.matchAll(/ a my ([^,.;]*)/g)].map(m => m[1].trim().slice(0, 12));
  let subj = living.slice(), mentioned = new Set();

  const form = parseFormation(t.replace(PEACE, ' '), living, spear);
  const quiet = new Set(), byName = new Set();
  for (let c of clauses) {
    const calm = c.search(PEACE) >= 0;
    c = c.replace(PEACE, ' ');
    const named = [];
    if (/\b(vsichni|vsem|spolecne|cely tym|tym)\b/.test(c)) named.push(...living);
    else {
      if (/velitel|\bja\b|\bjdu\b|\bpujdu\b/.test(c)) named.push('velitel');
      if (/hattori/.test(c)) named.push('hattori');
      if (/takeda|takedo/.test(c)) named.push('takeda');
      if (/my dva|ostatni|zbytek|my se/.test(c) || weAt.some(w => w && c.startsWith(w))) {
        const others = living.filter(id => !mentioned.has(id));
        named.push(...(others.length ? others : living));
      }
    }
    if (!/\b(vsichni|vsem|spolecne|cely tym|tym|formac\w*)\b/.test(c)) named.forEach(id => byName.add(id));
    const formationTail = /za nim|za kopim|ve formaci|formac|prvni/.test(c);
    if (named.length && !(formationTail && subj.length === living.length)) subj = [...new Set(named)].filter(id => living.includes(id));
    if (!subj.length) continue;
    const touch = () => subj.forEach(id => mentioned.add(id));
    if (calm) { subj.forEach(id => quiet.add(id)); touch(); }

    const ref = sim.byId[subj[0]];
    const place = findPlace(c, sim.world, ref);
    // slova, která upřesnila místo („levý most“), už neznamenají obchvat
    const rest = place ? place.words.filter((_, i) => !place.used.includes(i)).join(' ') : c;
    let left = /zleva|vlevo|levym|leve kridlo|doleva|z leva/.test(rest), right = /zprava|vpravo|pravym|prave kridlo|doprava|z prava/.test(rest);
    const flanking = /obejd|obchva|obejit|kridl|zleva|zprava|z leva|z prava/.test(c) || ((left || right) && /jdi|jdete|bez|pujd|utoc/.test(rest));
    if (flanking && !left && !right && place) { left = !!place.q.left; right = !!place.q.right; }
    const side = place?.q.far ? 'north' : place?.q.near ? 'south' : undefined;
    let did = false;
    const type = place?.feature?.type;
    const landmark = ['bridge', 'ford', 'torii', 'hill'].includes(type);
    const attackWords = /utoc|zautoc|vyraz|napad|znic|zabi|sejmi|vrhn/.test(c);
    if (attackWords && !calm) subj.forEach(id => quiet.delete(id));
    if (place && !place.feature) notes.push('Takové místo na tomto bojišti není.');
    if (landmark && place.ambiguous) notes.push(`Takových míst je tu víc, beru „${place.feature.name}“. Upřesni: levý, pravý, prostřední.`);
    const goThere = () => {
      if (!landmark || flanking) return;
      const isCrossing = type === 'bridge' || type === 'ford';
      const stay = /\bdrz|bran(te|\b|i\b)|hlidej|obsad|zustan|cekej|pockej|postav/.test(c);
      const cross = isCrossing && !stay && /pres |prejd|prejit|\bza most|\bza brod|projd|prebehn/.test(c);
      push(subj, { type: 'move_to', feature: place.feature.id, cross, label: `${cross ? 'Přes' : 'K:'} ${place.feature.name}` });
      if (stay) push(subj, { type: 'hold_position' });
      did = true;
    };

    // podmínka „až střelec vystřelí“
    if (/(az|jakmile|pockej|cekej|po)\b.*(vystrel|vypali|strili)/.test(c)) {
      push(subj, { type: 'wait_until', until: { event: 'enemy_fires' } }); did = true;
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
      const attackers = /formac|spolecne|kopim|prvni|za nim/.test(c) ? living : subj;
      // už jsme vydali formační útok – další věta ho jen upřesňuje
      if (!attackers.every(id => units[id]?.steps.some(s => s.type === 'engage' || s.type === 'formation_follow'))) {
        const target = /nejslab|zranen/.test(c) ? 'weakest' : 'shooter';
        if (attackers.length > 1 && /formac|spolecne|kopim|prvni|za nim|klin|trojuheln/.test(t)) {
          let lead = /kopim|kopi\b|jari/.test(t) ? spear : null;
          if (/kopim|kopi\b/.test(t) && !spear) notes.push('Nikdo nemá kopí (jari/naginata), vede Velitel.');
          lead ??= spear ?? attackers[0];
          push([lead], { type: 'engage', target });
          attackers.filter(id => id !== lead).forEach((id, i) => {
            push([id], { type: 'formation_follow', leader: lead, slot: { back: 1.6, side: i ? -1.2 : 1.2 } });
            push([id], { type: 'engage', target: 'nearest' });
          });
          push([lead], { type: 'engage', target: 'nearest' });
        } else push(attackers, { type: 'engage', target: /strelec|strelce|musket/.test(c) ? 'shooter' : target === 'weakest' ? 'weakest' : 'nearest' });
        subj = attackers;
      }
      did = true;
    }
    if (/strilej|strelej|vystrel(te|)\b|mir(te)? na/.test(c)) { push(subj, { type: 'aim_and_fire', target: 'shooter' }); did = true; }
    if (/stit|pavez/.test(c)) { push(subj, { type: 'shield_wall' }); did = true; }
    if (/chran|kryj/.test(c)) { push(subj, { type: 'protect_ally', ally: /takedu/.test(c) ? 'takeda' : /hattoriho/.test(c) ? 'hattori' : 'velitel' }); did = true; }
    if (!did && /ustup|stahn|zpatky|couvn/.test(c)) { push(subj, { type: 'retreat_to', point: { x: 0, z: 14 } }); did = true; }
    if (!did && /drz|stuj|zustan|necho|cekejte|vyckej/.test(c)) { push(subj, { type: 'hold_position' }); did = true; }
    if (did) touch();
  }
  const ask = [];
  for (const id of quiet) {
    const u = units[id] ??= { steps: [], reactions: [] };
    u.steps = u.steps.filter(s => STILL.includes(s.type) || s.type === 'hold_position').map(s => STILL.includes(s.type) ? { ...s, peace: true } : s);
    if (!u.steps.some(s => s.peace)) { delete units[id]; ask.push(id); }
  }
  // formace vyslovená u pochodu bez boje platí jen pro tu cestu
  if (quiet.size && form && form !== 'none') return { summary: 'Offline výklad rozkazu', units, notes, formation: null, march: form, quiet: [...quiet], ask };
  if (!form && !Object.keys(units).length && !ask.length) notes.push('Rozkazu jsem nerozuměl. Zkus slova jako balvan, keř, obejděte zleva, zaútočte, ustupte.');
  return { summary: 'Offline výklad rozkazu', units, notes, formation: form, quiet: [...quiet], ask,
    solo: !form && byName.size < living.length ? [...byName] : [] };
}

// „Seřaďte se za sebou, Takeda první, Hattori druhý a já třetí“
export function parseFormation(t, living, spear) {
  if (/rozejd|rozdelte|zruste formaci|zrus formaci|rozpust/.test(t)) return 'none';
  const shapeGiven = /za sebou|za sebe|zastup|jeden za druhym/.test(t) ? 'column'
    : /vedle sebe|do rady|v rade|\blini[ei]/.test(t) ? 'line'
    : /klin|trojuheln|do sipu/.test(t) ? 'wedge' : null;
  const spacing = /(vetsi|sirsi|delsi) rozestup|dal od sebe|roztahn/.test(t) ? 'wider'
    : /(mensi|uzsi|tesne) rozestup|tesne|blizko u sebe|bliz k sobe|semkn/.test(t) ? 'tighter' : undefined;
  const words = shapeGiven || /serad|srovnejte|formac|za mnou|nasledujte|drzte se za|za takedou|za takedem|za hattorim|jdete za/.test(t);
  if (!words) return spacing ? { order: null, spacing } : null;
  const shape = shapeGiven ?? (/utoc|napad|vyraz/.test(t) ? 'wedge' : 'column');

  const NAME = [['velitel', /^(velitel\w*|ja|me|mnou|budu|pujdu|jdu|jsem)$/], ['hattori', /^hattori/], ['takeda', /^taked/]];
  const RANK = [[1, /^(prvni\w*|vpredu|cele|vede|povede|povedes|dopredu)$/], [2, /^druh(y|a|e|em|ym)$/], [3, /^tret(i|im|imu)$/], [9, /^(posledni\w*|vzadu|dozadu|nakonec)$/]];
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
  const value = id => rank[id] ?? (mention.includes(id) ? 4 + mention.indexOf(id) / 10 : 6);
  const rest = living.filter(id => !slots.includes(id)).sort((a, b) => value(a) - value(b));
  const order = slots.map(x => x ?? rest.shift());
  return order.length > 1 ? { shape, order, spacing, explicit, shapeGiven: !!shapeGiven } : null;
}
