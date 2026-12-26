// Offline český parser rozkazů → DSL plán. Funguje bez klíče a internetu.
import { ALLIES } from './plan.js';
import { findPlace } from './places.js';

export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function parseOrder(text, sim) {
  let t = norm(text);
  // „v této formaci“ = nech seřazení, jak je
  if (ALLIES.some(id => sim.byId[id].queue?.some(s => s.type === 'formation_follow')))
    t = t.replace(/\b(v |ve )?(teto|te|tehle|stejne|soucasne) formaci\b/g, ' ');
  const units = {}, notes = [];
  const living = ALLIES.filter(id => sim.byId[id].hp > 0);
  const push = (ids, step) => ids.forEach(id => (units[id] ??= { steps: [], reactions: [] }).steps.push({ ...step }));
  const spear = living.find(id => ['jari', 'naginata'].includes(sim.byId[id].weapon));
  const clauses = t.split(/[,.;!?]|\s[-–—]\s|[–—]| a potom | potom | a pak | pak | a my | a (?=az |spolecne|potom|ja \w+(?:u|im|am)\b)/)
    .map((c, i) => c.trim()).filter(Boolean);
  // „a my …“ se rozdělením ztratí, proto si pamatujeme, kde stálo
  const weAt = [...t.matchAll(/ a my ([^,.;]*)/g)].map(m => m[1].trim().slice(0, 12));
  let subj = living.slice(), mentioned = new Set();

  const form = parseFormation(t, living, spear);
  for (const c of clauses) {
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
    const formationTail = /za nim|za kopim|ve formaci|formac|prvni/.test(c);
    if (named.length && !(formationTail && subj.length === living.length)) subj = [...new Set(named)].filter(id => living.includes(id));
    if (!subj.length) continue;
    const touch = () => subj.forEach(id => mentioned.add(id));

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
    if (!landmark && /balvan|kryt|skal|za kamen|schovej(te)? se za/.test(c)) { push(subj, { type: 'take_cover', side, feature: type === 'boulder' && (place.q.left || place.q.right || place.q.middle) ? place.feature.id : undefined }); did = true; }
    else if (/\bker\b|kere|keri|krov|zarost|lecc|leck/.test(c)) {
      push(subj, { type: 'hide_in_bush', side, feature: type === 'bush' && (place.q.left || place.q.right || place.q.middle) ? place.feature.id : undefined });
      push(subj, { type: 'ambush_in_bush' }); did = true;
    }
    if (flanking) {
      push(subj, { type: 'flank', side: right ? 'right' : 'left', feature: type === 'bridge' || type === 'ford' ? place.feature.id : undefined });
      push(subj, { type: 'engage', target: /strelec|strelce|musket/.test(c) ? 'shooter' : 'nearest' }); did = true;
    } else if (attackWords || (formationTail && /kopim|prvni|formac/.test(c))) {
      const attackers = /formac|spolecne|kopim|prvni|za nim/.test(c) ? living : subj;
      // už jsme vydali formační útok – další věta ho jen upřesňuje
      if (!attackers.every(id => units[id]?.steps.some(s => s.type === 'engage' || s.type === 'formation_follow'))) {
        const target = /nejslab|zranen/.test(c) ? 'weakest' : 'shooter';
        if (attackers.length > 1 && /formac|spolecne|kopim|prvni|za nim|klin/.test(t)) {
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
    if (/ustup|stahn|zpatky|couvn/.test(c)) { push(subj, { type: 'retreat_to', point: { x: 0, z: 14 } }); did = true; }
    if (!did && /drz|stuj|zustan|necho|cekejte|vyckej/.test(c)) { push(subj, { type: 'hold_position' }); did = true; }
    if (did) touch();
  }
  if (!form && !Object.keys(units).length) notes.push('Rozkazu jsem nerozuměl. Zkus slova jako balvan, keř, obejděte zleva, zaútočte, ustupte.');
  return { summary: 'Offline výklad rozkazu', units, notes, formation: form };
}

// „Seřaďte se za sebou, Takeda první, já poslední“
function parseFormation(t, living, spear) {
  if (/rozejd|rozdelte|zruste formaci|zrus formaci|rozpust/.test(t)) return 'none';
  if (/utoc|napad|vyraz/.test(t)) return null; // útok ve formaci řeší hlavní parser
  const column = /za sebou|za sebe|zastup|jeden za druhym/.test(t);
  const line = /vedle sebe|do rady|v rade|lini[ie]/.test(t);
  if (!column && !line && !/serad|srovnejte|klin|formac|za mnou|nasledujte|drzte se za|za takedou|za takedem|za hattorim|jdete za/.test(t)) return null;
  const shape = column ? 'column' : line ? 'line' : /klin/.test(t) ? 'wedge' : 'column';
  const NAME = { velitel: /velitel|\bja\b|\bbudu\b|\bjsem\b|\bpujdu\b|\bjdu\b/, hattori: /hattori/, takeda: /takeda|takedo/ };
  const rank = {};
  const parts = t.split(/[,.;!?]| a | potom | pak |[–—]/);
  parts.forEach((p, i) => {
    let who = living.filter(id => NAME[id].test(p));
    if (/s kopim|kopinik/.test(p) && spear) who = [spear];
    const r = /prvni|vpredu|v cele|dopredu|vede|povede/.test(p) ? 0 : /posledni|vzadu|dozadu|nakonec/.test(p) ? 9 : /druhy|druha|uprostred|prostredni/.test(p) ? 5 : 4;
    // „za Takedou“ znamená, že Takeda vede
    if (/za takedou|za takedem|za takedu/.test(p)) rank.takeda = 0;
    else if (/za hattorim/.test(p)) rank.hattori = 0;
    else if (/za mnou|nasledujte me/.test(p)) rank.velitel = 0;
    else who.forEach(id => rank[id] ??= r + i / 100);
  });
  const order = living.slice().sort((a, b) => (rank[a] ?? 6) - (rank[b] ?? 6));
  return order.length > 1 ? { shape, order } : null;
}
