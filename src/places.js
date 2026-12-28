// Jména míst z pohledu hráče (dívá se na sever: levá = západ = -x) a jejich rozpoznání v rozkazu.
const NOUNS = { bridge: ['most', 'm'], ford: ['brod', 'm'], torii: ['brána', 'f'], hill: ['kopec', 'm'], bush: ['keř', 'm'], boulder: ['balvan', 'm'], fort: ['tvrz', 'f'] };
// zvláštní druhy krytu a úkrytu podle krajiny
const KINDS = { bamboo: ['bambusový háj', 'm'], grass: ['vysoká tráva', 'f'], hay: ['stoh slámy', 'm'], ruin: ['zbořená zeď', 'f'], range: ['hřeben', 'm'], broken: ['zbořená tvrz', 'f'] };
const SIDE = { south: ' u nás', north: ' u nepřítele', middle: ' uprostřed' };
export const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function nameFeatures(features) {
  const groups = {};
  for (const f of features) {
    const perSide = ['hill', 'bush', 'boulder', 'fort'].includes(f.type);
    (groups[perSide ? `${f.type}|${KINDS[f.kind] ? f.kind : ''}|${f.side}` : f.type] ??= []).push(f);
  }
  for (const list of Object.values(groups)) {
    list.sort((a, b) => a.x - b.x);
    const n = list.length;
    list.forEach((f, i) => {
      const [noun, g] = KINDS[f.kind] ?? NOUNS[f.type];
      const left = g === 'f' ? 'levá' : 'levý', right = g === 'f' ? 'pravá' : 'pravý';
      let adj = '';
      if (n > 1) adj = i === 0 ? left : i === n - 1 ? right : n === 3 ? 'prostřední' : `${i + 1}. zleva`;
      f.name = `${adj} ${noun}`.trim() + (['hill', 'bush', 'boulder', 'fort'].includes(f.type) ? SIDE[f.side] : '');
    });
  }
}

const TYPES = [
  [/^(most(u|em|y|ech|um)?|lavk(a|u|ou|y|e))$/, ['bridge']],
  [/^(tvrz\w*|pevnost\w*|pevnustk\w*|opevnen\w*|hradb\w*|hrad(u|e|em)?|plosin\w*|vez(e|i|ich|emi)?|sokl\w*|teras\w*)$/, ['fort']],
  [/^brod(u|em|y|ech)?$/, ['ford']],
  [/^prechod(u|em|y|ech)?$/, ['bridge', 'ford']],
  [/^(bran(a|u|ou|e|y|am|ami|ach|ku|ky|kou|ce)|torii)$/, ['torii']],
  [/^(kopec|kopc(i|e|em|u|ich|um)|kopecek|vysin(a|u|e|y|ou)|pahorek|pahorku|hreben\w*|pohori\w*|hor(a|y|u|ou|ach)|vrch(u|ol|olu)?|vrsek|vrsku)$/, ['hill']],
  [/^(ker|kere|keri|kerem|kerum|kerik\w*|krovi|krovim)$/, ['bush']],
  [/^(bambus\w*|haj(e|i|em|ek|ku)?)$/, ['bush'], 'bamboo'],
  [/^(trav(a|y|e|u|ou)|rakos\w*)$/, ['bush'], 'grass'],
  [/^(stoh\w*|slam(a|y|e|u|ou))$/, ['boulder'], 'hay'],
  [/^(zed|zdi|zidk\w*|ruin\w*|trosk\w*)$/, ['boulder'], 'ruin'],
  [/^(balvan\w*|skal(a|u|y|ou|e|ami)|kamen(y|em|u|i|e|ne|ny|um)?)$/, ['boulder']],
];
const Q = {
  left: /^(z?lev|vlevo|nalevo|doleva|zapad)/, right: /^(z?prav(y|a|e|ou|ym|eho|emu|ych|ymi|$)|vpravo|napravo|doprava|vychod)/,
  middle: /^(prostred|stred|uprostred|doprostred)/, far: /^(vzdalen|zadn|severn|jejich|nepratel|horni)/, near: /^(blizs|nejbliz|predn|nas|jizn|dolni)/,
};

// Najde první zmíněné místo ve větě. Vrací i slova, která ho upřesnila (aby je parser nebral jako obchvat).
export function findPlace(clause, world, ref) {
  const words = clause.split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const hit = TYPES.find(([re]) => re.test(words[i]));
    if (!hit) continue;
    const types = hit[1];
    const used = [], q = {};
    for (let k = Math.max(0, i - 3); k <= Math.min(words.length - 1, i + 2); k++) {
      for (const [key, re] of Object.entries(Q)) if (re.test(words[k]) || (key === 'far' && words[k - 1] === 'u' && /^nepritel(e|u)$/.test(words[k]))) { q[key] = true; used.push(k); }
    }
    let list = world.features.filter(f => types.includes(f.type));
    // „bambus“ = opravdu bambus; „levý keř“ = keř, ne háj vedle něj
    const kind = hit[2], plainKind = q.left || q.right || q.middle ? (types[0] === 'bush' ? 'bush' : 'rock') : null;
    if (kind || (plainKind && ['bush', 'boulder'].includes(types[0]))) {
      const f = list.filter(x => x.kind === (kind ?? plainKind));
      if (f.length) list = f; else if (kind) list = [];
    }
    if (!list.length) return { types, feature: null, used, words, q };
    if (q.near || q.far) {
      const side = q.far ? 'north' : 'south';
      const f = list.filter(x => x.side === side);
      if (f.length) list = f;
    }
    else if (types[0] === 'boulder' || types[0] === 'bush') { // kryt bereme na naší straně, pokud neřekne „jejich“
      const f = list.filter(x => x.side === 'south');
      if (f.length) list = f;
    }
    list.sort((a, b) => a.x - b.x);
    let feature, ambiguous = false;
    if (q.left) feature = list[0];
    else if (q.right) feature = list[list.length - 1];
    else if (q.middle) feature = list.slice().sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
    else {
      feature = list.slice().sort((a, b) => Math.hypot(a.x - ref.x, a.z - ref.z) - Math.hypot(b.x - ref.x, b.z - ref.z))[0];
      ambiguous = list.length > 1 && !q.near && !q.far && !['boulder', 'bush', 'fort'].includes(feature.type);
    }
    return { types, feature, kind, ambiguous, used, words, q };
  }
  return null;
}
