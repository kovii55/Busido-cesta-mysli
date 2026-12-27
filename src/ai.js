// Tenká vrstva pro AI. Klíč je jen v localStorage, nikdy v kódu.
import { ACTIONS, EVENTS } from './plan.js';

const KEY = 'busido.ai';
export const defaults = { provider: 'offline', geminiKey: '', model: 'gemini-flash-lite-latest', fallback: 'gemma-4-31b-it', baseUrl: '', oaModel: '', oaKey: '' };
export function loadSettings() { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...defaults }; } }
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }

export function buildPrompt(sim, order) {
  const r = v => +v.toFixed(1);
  const snapshot = {
    features: sim.world.features.map(({ id, name, type, side, x, z, radius }) => ({ id, name, type, side, x, z, radius })),
    units: sim.units.filter(u => u.team === 'ally' && u.hp > 0).map(u => ({ id: u.id, weapon: u.weapon, armor: u.armor, hp: u.hp, x: r(u.x), z: r(u.z), hiddenInBush: u.hidden, reloading: u.cooldown > 1, standingSteps: u.queue.slice(u.step) })),
    previousOrders: (sim.orders ?? []).slice(-3),
    enemies: sim.units.filter(u => u.team === 'enemy' && u.hp > 0).map(u => ({ id: u.id, role: u.weapon === 'teppo' ? 'shooter' : 'melee' })),
    recentEvents: sim.log.slice(-6).map(e => e.text),
  };
  return `Jsi taktický překladač rozkazů ve hře o samurajích. Přelož český rozkaz velitele do JSON plánu. Dělej PŘESNĚ to, co říká, nic nepřidávej.
Souřadnice: x -20..20 (záporné = levé křídlo hráče), z -20..20 (kladné = jih, naše strana; záporné = sever, nepřítel).
Formát odpovědi (jen JSON): {"summary":"krátce česky jak jsi rozkaz pochopil","units":{"velitel":{"steps":[...]},"hattori":{"steps":[...]},"takeda":{"steps":[...]}}}
Koho rozkaz nezmiňuje, toho vynech (pokračuje v dosavadním plánu).
Dřívější rozkazy a standingSteps stále platí. Nový rozkaz je jen mění: nepřepisuj, co hráč neruší. Útok jako poslední krok trvá, dokud stojí nějaký nepřítel.
FORMACE: pro seřazení přidej nahoru do JSON "formation":{"shape":"column"(za sebou)|"line"(vedle sebe)|"wedge"(klín neboli trojúhelník),"order":[id od prvního po posledního],"spacing":metry 1.2 až 4}. U klínu je druhý vlevo a třetí vpravo. Pořadí ber přesně z rozkazu. Pohyb pak dej jen prvnímu, ostatní ho následují sami a formace platí i v dalších kolech. Zrušení formace: "formation":"none". Mluví-li hráč jen k jednomu jmenovanému (i k vedoucímu), přidej "solo":["id"] – formace na něj počká a on se vrátí; rozkaz celé formaci dej prvnímu bez "solo". Z formace člen vypadne JEN krokem detach_from_formation (když hráč řekne, ať se oddělí) nebo "formation":"none"; jiný samostatný úkol je dočasný a po něm se sám vrátí. "v této formaci" = formaci neměň (klíč formation vynech). "zaútočit na místo" = move_to tam a potom engage (nepřátele cestou řeší hra). "já" = velitel.
Krok: {"type":T, "feature":id, "point":{"x":0,"z":0}, "side":"left"|"right"|"south"|"north", "target":"shooter"|"nearest"|"weakest"|id nepřítele, "leader":id spojence, "slot":{"back":1.6,"side":1.2}, "until":{"event":E,"value":číslo}, "label":"krátký český popis"} (vyplň jen potřebné)
T: ${ACTIONS.join(', ')}
E: ${EVENTS.join(', ')}
BEZ BOJE: "bez boje", "neútočte", "nebojujte", "utečte" = kroky pohybu dostanou "peace":true a žádný engage ani aim_and_fire. Řekne-li hráč pro tu cestu formaci, dej ji do "march":{"shape","order","spacing"} (ne do "formation") – po příchodu se sama obnoví to, co platilo předtím.
Pravidla: kroky se vykonávají po pořadě. "schovejte se za balvany, až střelec vystřelí zaútočte" = take_cover, wait_until{event:"enemy_fires"}, pak útok. Formace: vůdce má engage, ostatní formation_follow s leader=vůdce a potom engage. "s kopím" = bojovník se zbraní jari/naginata. Léčka v keři = hide_in_bush, ambush_in_bush. Obchvat = flank se side left/right, potom engage.
MÍSTA: hráč se dívá na sever. "levý/vlevo" = menší x (západ), "pravý/vpravo" = větší x (východ), "prostřední" = nejblíž x=0, "vzdálený/jejich" = sever, "náš/bližší" = jih. Každý prvek v SITUACI má pole name ("levý most", "pravá brána") – podle něj vyber id. Nikdy nezaměňuj levý a pravý.
"přes most/brod" = move_to s feature a "cross":true. "obejděte zprava přes pravý most" = flank, side:"right", feature: id toho mostu. "braňte/držte X" = move_to feature, pak hold_position.
PŘÍKLADY (id vždy ber ze SITUACE, ne odsud):
- "Takedo přejdi přes levý most a zaútoč" -> takeda: [{"type":"move_to","feature":"<id levý most>","cross":true},{"type":"engage","target":"nearest"}]
- "Všichni braňte pravou bránu" -> všichni: [{"type":"move_to","feature":"<id pravá brána>"},{"type":"hold_position"}]
- "Hattori střílej na střelce, já půjdu zprava" -> hattori: [{"type":"aim_and_fire","target":"shooter"}], velitel: [{"type":"flank","side":"right"},{"type":"engage","target":"nearest"}]
SITUACE: ${JSON.stringify(snapshot)}
ROZKAZ: ${JSON.stringify(order)}`;
}

export function parseJson(text) {
  let s = String(text).replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Odpověď neobsahuje JSON: ' + text);
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); }
}

async function post(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}\n${text}`);
  return JSON.parse(text);
}

async function gemini(s, model, prompt) {
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
  if (!model.startsWith('gemma')) body.generationConfig = { responseMimeType: 'application/json' }; // bez responseSchema (HTTP 400)
  const data = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s.geminiKey)}`, body);
  const out = (data.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
  return parseJson(out);
}

export async function callTacticalAI(s, prompt) {
  const errors = [];
  const tries = s.provider === 'gemini' ? [s.model, s.fallback].filter(Boolean) : [s.oaModel];
  for (const model of tries) {
    const t0 = Date.now();
    try {
      let json;
      if (s.provider === 'gemini') json = await gemini(s, model, prompt);
      else {
        const d = await post(s.baseUrl.replace(/\/+$/, '') + '/chat/completions', { model, messages: [{ role: 'user', content: prompt }] }, { Authorization: 'Bearer ' + s.oaKey });
        json = parseJson(d.choices?.[0]?.message?.content ?? '');
      }
      return { json, model, ms: Date.now() - t0, errors };
    } catch (e) { errors.push(`[${model}] ${e.message}`); }
  }
  throw new Error(errors.join('\n\n'));
}
