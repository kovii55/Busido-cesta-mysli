// Tenká vrstva pro AI. Klíč je jen v localStorage, nikdy v kódu.
import { ACTIONS, EVENTS } from './plan.js';
import { WEAPONS, markNo, anon } from './sim.js';

const KEY = 'busido.ai', GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
export const defaults = { provider: 'offline', geminiKey: '', model: 'gemini-flash-lite-latest', fallback: 'gemma-4-31b-it', endpoint: '', baseUrl: '', oaModel: '', oaKey: '' };
export function loadSettings() { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...defaults }; } }
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }

// --- situace pro AI: jen to, co ví hráč; skrytého nepřítele si dohledá hra sama ---
export function snapshot(sim, inputType) {
  const r = v => +v.toFixed(1), f = sim.formation;
  const standing = u => u.queue.slice(u.step).map(({ type, feature, point, side, target, until, peace, tail }) => ({ type, feature, point, side, target, until, peace, tail }));
  return {
    inputType,
    features: sim.world.features.map(({ id, name, type, side, x, z, radius }) => ({ id, name, type, side, x, z, radius })),
    units: sim.units.filter(u => u.team === 'ally' && u.hp > 0).map(u => {
      const w = WEAPONS[u.weapon];
      return { id: u.id, weapon: u.weapon, weaponName: w.name, role: w.ranged ? 'střelec' : ['jari', 'naginata'].includes(u.weapon) ? 'kopiník' : u.weapon === 'tate' ? 'štít' : 'boj nablízko',
        range: w.range, armor: u.armor, hp: Math.round(u.hp), x: r(u.x), z: r(u.z), hiddenInBush: u.hidden, reloading: u.cooldown > 1, doing: anon(sim, u.status), standingSteps: standing(u) };
    }),
    formation: f ? { shape: f.shape, order: f.order, spacing: f.spacing, onlyForThisMarch: !!f.temp, leaderAway: sim.away === f.order[0] } : null,
    playerKnownIntel: {
      reportsBeforeBattle: sim.intel ?? [],
      enemies: Object.entries(sim.seen ?? {}).filter(([id]) => sim.byId[id].hp > 0).map(([id, s]) => ({ id, number: markNo(sim, id), x: r(s.x), z: r(s.z), seenSecondsAgo: r(sim.t - s.t), weapon: s.armed ? sim.byId[id].weapon : 'neznámá' })),
      note: 'Další nepřátelé mohou být skrytí; jejich počet hráč nezná.',
    },
    lastSeconds: sim.log.filter(e => e.t > sim.t - 5.5).slice(-12).map(e => anon(sim, e.text)),
    previousOrders: (sim.orders ?? []).slice(-3),
  };
}

const FORMAT = `{"summary":"krátce česky, jak jsi rozkaz pochopil",
 "units":{"velitel":{"steps":[KROK,...],"reactions":[REAKCE,...]},"hattori":{...},"takeda":{...}},
 "formation":{"shape":"column|line|wedge","order":["první","druhý","třetí"],"spacing":1.7},
 "march":{"shape":"...","order":[...],"spacing":1.7}, "solo":["id"], "tail":{"ids":["id"],"gap":3},
 "logicScore":0-100,"logicReason":"jedna krátká věta","memoryScore":0-100,"memoryReason":"jedna krátká věta"}`;

const RULES = `ZÁKLAD
- Dělej PŘESNĚ to, co rozkaz říká. Nic nepřidávej, nikoho neposílej do útoku, když to hráč neřekl.
- Do "units" dej jen toho, koho se rozkaz týká. Ostatní vynech, pokračují podle standingSteps. "já" = velitel, "my dva" = zbylí dva, "všichni" = celý tým.
- Klíče formation, march, solo, tail, reactions uveď jen tehdy, když je rozkaz potřebuje.
- Kroky se plní po pořadě a žádný se nepřeskočí. Útok jako poslední krok trvá, dokud stojí nějaký nepřítel.
- Role podle zbraně ("ten s kopím", "střelec", "ten se štítem") čti z units.weapon a role v SITUACI, ne ze jména.
KROK {"type":T,"feature":id,"point":{"x":0,"z":0},"side":"left|right|south|north","target":"shooter|nearest|weakest|id nepřítele","ally":id,"cross":true,"peace":true,"until":{"event":E,"value":číslo},"label":"krátce česky"} – vyplň jen potřebné.
T: ${ACTIONS.join(', ')}
E: ${EVENTS.join(', ')}
- take_cover = za balvan (stranu odvrácenou od střelce najde hra). hide_in_bush + ambush_in_bush = léčka: bodá z keře a nevychází z něj.
- "až X vystřelí / až nabíjí / až budou všichni na místě" = wait_until s enemy_fires / target_reloading / all_allies_in_position a teprve potom další krok.
- Obchvat = flank se side left/right (a feature mostu, jde-li přes něj), potom engage. "zaútoč na místo" = move_to tam a potom engage.
- "braň / drž místo" = move_to feature, potom hold_position. "přes most/brod" = move_to s "cross":true.
REAKCE {"when":{"event":E,"value":číslo},"do":KROK} – jednorázová odpověď na událost, potom se bojovník vrátí k plánu. Příklad: "když vystřelí, zvedni štít" = {"when":{"event":"enemy_fires"},"do":{"type":"shield_wall"}}.
FORMACE
- column = zástup za sebou, line = řada vedle sebe, wedge = klín neboli trojúhelník (první v čele, druhý vlevo, třetí vpravo; čelo útočí první). spacing 1.2 až 4 m.
- Pořadí v "order" ber doslova z rozkazu ("Takeda první, Hattori druhý"). Pohyb a útok dej JEN prvnímu, ostatní jdou s ním sami.
- Formace platí i v dalších kolech. "v této formaci" nebo beze zmínky = klíč formation vynech. Jen jiné rozestupy = {"spacing":číslo}. Zrušení = "formation":"none".
- Z formace člen odejde jen krokem detach_from_formation ("oddělte se") nebo zrušením. Jiný vlastní úkol člena je odbočka, po ní se vrátí.
- Rozkaz jen jednomu jmenovanému, i vedoucímu = přidej "solo":["id"]; formace na vedoucího počká. Rozkaz celé formaci dej prvnímu bez "solo".
- "Hattori ať jde za formací" (není její součástí) = "tail":{"ids":["hattori"],"gap":metry 2 až 10}.
BEZ BOJE
- "bez boje", "neútočte", "utečte" = krokům pohybu dej "peace":true a nepoužij engage ani aim_and_fire. Formace jen pro tu cestu patří do "march"; po příchodu se obnoví původní.
MÍSTA
- Hráč hledí na sever. x: -20 (vlevo, západ) až 20 (vpravo, východ). z: 20 (naše strana, jih) až -20 (nepřítel, sever).
- Místo vybírej podle pole name ("levý most", "pravá brána") a do feature piš jeho id ze SITUACE. Levý a pravý nikdy nezaměň. Bez upřesnění ber balvan nebo keř na naší straně (south).
NEPŘÍTEL
- "nepřítel 1" = číslo number v playerKnownIntel.enemies, do target dej jeho id. Koho hráč neviděl, na toho miř přes "shooter" nebo "nearest" a v summary o něm nic neprozrazuj.
HODNOCENÍ (posuzuj jen text rozkazu)
- logicScore: jak rozumný je rozkaz vzhledem ke zbraním, terénu a situaci.
- memoryScore: zda hráč správně využil, co viděl nebo slyšel (playerKnownIntel, lastSeconds). Když nic takového nezmínil, dej 50; když si s tím protiřečí, méně.`;

// Vzory: každý ukazuje jednu taktiku, kterou hra umí
const EXAMPLES = [
  ['Všichni za balvany, a až střelec vystřelí, zaútočte v klínu, Takeda první, Hattori druhý.',
    { summary: 'Kryt, po výstřelu útok v klínu vedený Takedou.', units: Object.fromEntries(['velitel', 'hattori'].map(id => [id, { steps: [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires' } }] }]).concat([['takeda', { steps: [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires' } }, { type: 'engage', target: 'shooter' }, { type: 'engage', target: 'nearest' }] }]])), formation: { shape: 'wedge', order: ['takeda', 'hattori', 'velitel'] } }],
  ['Takeda do keře a bodá každého, kdo přijde. My dva se oddělíme a obejdeme je zleva.',
    { summary: 'Takeda léčka, Velitel a Hattori obchvat zleva.', units: { takeda: { steps: [{ type: 'hide_in_bush' }, { type: 'ambush_in_bush' }] }, ...Object.fromEntries(['velitel', 'hattori'].map(id => [id, { steps: [{ type: 'detach_from_formation' }, { type: 'flank', side: 'left' }, { type: 'engage', target: 'nearest' }] }])) } }],
  ['Já skočím k pravé bráně a vrátím se, vy počkejte.',
    { summary: 'Velitel sám k pravé bráně, ostatní čekají.', units: { velitel: { steps: [{ type: 'move_to', feature: '<id pravá brána>' }] } }, solo: ['velitel'] }],
  ['V zástupu bez boje přejděte levý most.',
    { summary: 'Přesun bez boje přes levý most v zástupu.', units: Object.fromEntries(['velitel', 'hattori', 'takeda'].map(id => [id, { steps: [{ type: 'move_to', feature: '<id levý most>', cross: true, peace: true }] }])), march: { shape: 'column', order: ['velitel', 'hattori', 'takeda'] } }],
];

export function buildPrompt(sim, order, inputType = 'team_order', only = null) {
  return `Jsi taktický překladač rozkazů ve hře o samurajích. Přelož český rozkaz do JSON plánu. Odpověz POUZE jedním JSON objektem, bez komentářů a bez markdownu.
FORMÁT:
${FORMAT}
${RULES}
PŘÍKLADY (id míst vždy ber ze SITUACE; hodnocení tu není uvedené, ty ho doplň):
${EXAMPLES.map(([q, a]) => `Rozkaz: ${JSON.stringify(q)}\n${JSON.stringify(a)}`).join('\n')}
${only ? `TEĎ VELÍ JEN SÁM SOBĚ: rozkaz platí pouze pro "${only}". Do "units" dej jen "${only}", ostatním nic nedávej. Nepoužij formation, march, tail. Chce-li z formace, dej mu detach_from_formation.\n` : ''}SITUACE: ${JSON.stringify(snapshot(sim, inputType))}
ROZKAZ HRÁČE: ${JSON.stringify(order)}`;
}

// --- čtení odpovědi ---
// Projde text od „{“ po odpovídající „}“ a cestou opraví běžné chyby modelů.
function repairFrom(text, start) {
  let out = '', str = false;
  const stack = [];
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (str) {
      if (c === '\\') { out += c + (text[++i] ?? '\\'); continue; }
      if (c === '"') str = false;
      out += c === '\n' ? '\\n' : c === '\t' ? '\\t' : c === '\r' ? '' : c;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === ',' && /^\s*(?:[}\]]|$)/.test(text.slice(i + 1, i + 400))) continue; // koncová čárka
    out += c;
    if (c === '"') str = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); if (!stack.length) return out; }
  }
  // useknutá odpověď: dovřít, co zbylo
  return (out + (str ? '"' : '')).replace(/[,:]\s*$/, m => m[0] === ':' ? ':null' : '') + stack.reverse().join('');
}

export function extractAndRepairJson(text) {
  const s = String(text ?? '').replace(/```(?:json)?/gi, '');
  let i = s.indexOf('{'), error = null, spare = null;
  if (i < 0) throw new Error('Odpověď neobsahuje JSON: ' + (text || '(prázdná odpověď)'));
  for (let n = 0; i >= 0 && n < 12; n++, i = s.indexOf('{', i + 1)) {
    try {
      const json = JSON.parse(repairFrom(s, i));
      if (json.units || json.plans || json.formation || json.ok) return json;
      spare ??= json;
    } catch (e) { error ??= e; }
  }
  if (spare) return spare;
  throw new Error(`Neplatný JSON (${error.message}): ${text}`);
}
export const parseJson = extractAndRepairJson;

// --- volání ---
async function post(url, body, headers = {}) {
  let res, text;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
    text = await res.text();
  } catch (e) {
    const slow = e.name === 'TimeoutError';
    throw Object.assign(new Error(slow ? 'Model neodpověděl do 25 s.' : `Síťová chyba (fetch): ${e.message}`), { transient: !slow });
  }
  if (!res.ok) {
    let msg = text;
    try { const d = JSON.parse(text), e = (Array.isArray(d) ? d[0] : d).error; if (e?.message) msg = `${e.status ? e.status + ': ' : ''}${e.message}`; } catch {}
    throw Object.assign(new Error(`HTTP ${res.status} ${res.statusText}\n${msg}`), { transient: res.status >= 500 });
  }
  return JSON.parse(text);
}

async function ask(s, model, prompt, temperature) {
  if (s.provider !== 'gemini') {
    const d = await post(s.baseUrl.replace(/\/+$/, '') + '/chat/completions', { model, temperature, messages: [{ role: 'user', content: prompt }] }, { Authorization: 'Bearer ' + s.oaKey });
    return d.choices?.[0]?.message?.content ?? '';
  }
  // bez responseSchema (HTTP 400); Gemma neumí ani responseMimeType
  const generationConfig = model.startsWith('gemma') ? { temperature } : { responseMimeType: 'application/json', temperature };
  const base = (s.endpoint || GOOGLE).replace(/\/+$/, '');
  const d = await post(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s.geminiKey)}`, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig });
  const out = (d.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
  if (!out) throw new Error('Prázdná odpověď modelu: ' + JSON.stringify(d.promptFeedback ?? d.candidates?.[0]?.finishReason ?? d));
  return out;
}

// check(json) vyhodí chybu, když je plán nepoužitelný – potom dostane šanci záložní model
export async function callTacticalAI(s, prompt, check = () => {}, temperature = 0.2) {
  if (s.provider === 'gemini' && !s.geminiKey) throw new Error('Chybí Google API klíč (⚙ Nastavení AI).');
  const errors = [];
  const models = [...new Set(s.provider === 'gemini' ? [s.model, s.fallback].filter(Boolean) : [s.oaModel])];
  for (const model of models) for (let attempt = 1; attempt <= 2; attempt++) {
    const t0 = Date.now();
    try {
      const raw = await ask(s, model, prompt, temperature), json = extractAndRepairJson(raw);
      check(json);
      return { json, raw, model, ms: Date.now() - t0, errors };
    } catch (e) {
      errors.push(`[${model}, ${Date.now() - t0} ms] ${e.message}`);
      if (!e.transient || attempt === 2) break; // opakuje se jen přechodná chyba, jinak rovnou záložní model
      await new Promise(r => setTimeout(r, 800));
    }
  }
  throw new Error(errors.join('\n\n'));
}
