// Tenká vrstva pro AI. Klíč je jen v localStorage, nikdy v kódu.
import { ACTIONS, EVENTS, ALLIES, NAMES } from './plan.js';
import { WEAPONS, markNo, anon, formationIn, membersOf } from './sim.js';
import { SHAPES, SQUADS } from './formations.js';
import { note as inLanguage } from './lang.js';
import { LOGIC_RULES, weaponGuide } from './logika.js';

const KEY = 'busido.ai', GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
// Poskytovatelé AI. Každý dotaz hry je úplný sám o sobě, takže při přepnutí na jinou AI se žádný kontext neztratí.
export const PROVIDERS = {
  gemini: { name: 'Google Gemini', key: 'geminiKey', site: 'https://aistudio.google.com/apikey', info: 'Zdarma, dobře rozumí česky. Občas bývá přetížená.' },
  openrouter: { name: 'OpenRouter', key: 'routerKey', site: 'https://openrouter.ai/keys', info: 'Zdarma, bez karty. Jeden klíč k více AI různých firem, 50 dotazů denně.', base: 'https://openrouter.ai/api/v1', models: ['~z-ai/glm-latest:free', 'google/gemma-4-31b-it:free', 'openrouter/free'] },
  groq: { name: 'Groq', key: 'groqKey', site: 'https://console.groq.com/keys', info: 'Zdarma, bez karty, velmi rychlá. Používá otevřený model od tvůrců ChatGPT, zhruba jeden delší dotaz za minutu.', base: 'https://api.groq.com/openai/v1', models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], extra: { reasoning_effort: 'low' } },
  chatgpt: { name: 'ChatGPT (OpenAI)', key: 'gptKey', site: 'https://platform.openai.com/api-keys', info: 'Placené: běžné předplatné ChatGPT nestačí, je potřeba dobít kredit (tarify Pro a Business ho část mají v ceně).', base: 'https://api.openai.com/v1', models: ['gpt-6-luna'] },
  openai: { name: 'Jiné API', key: 'oaKey', info: 'Cokoli, co mluví stejně jako OpenAI.' },
};
export const defaults = { provider: 'offline', geminiKey: '', model: 'gemini-flash-lite-latest', fallback: 'gemma-4-31b-it', middle: 'gemini-flash-latest', endpoint: '', baseUrl: '', oaModel: '', oaKey: '', routerKey: '', groqKey: '', gptKey: '' };
export function loadSettings() { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...defaults }; } }
export function saveSettings(s) { resting.clear(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
export const ready = (s, id) => id === 'openai' ? !!(s.baseUrl && s.oaModel) : !!s[PROVIDERS[id]?.key];
// Hlavní AI první, ostatní s vyplněným klíčem jako záloha
export const lineup = s => s.provider === 'offline' ? [] : [s.provider, ...Object.keys(PROVIDERS)].filter((id, i, l) => l.indexOf(id) === i && ready(s, id));
const modelsOf = (s, id) => id === 'gemini' ? [s.model, s.middle, s.fallback].filter(Boolean) : id === 'openai' ? [s.oaModel] : PROVIDERS[id].models;
// Pořadí dotazů: střídají se firmy, protože přetížená bývá celá služba, ne jeden model
export function runners(s) {
  const lists = lineup(s).map(id => [...new Set(modelsOf(s, id))].map(model => ({ id, model }))), out = [];
  for (let i = 0; lists.some(l => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

// --- situace pro AI: jen to, co ví hráč; skrytého nepřítele si dohledá hra sama ---
export function snapshot(sim, inputType, groups = null) {
  const r = v => +v.toFixed(1);
  const form = k => { const f = formationIn(sim, k); return f ? { shape: f.shape, order: f.order, spacing: f.spacing } : null; };
  const used = SQUADS.map((_, k) => k).filter(k => membersOf(sim, k).some(id => sim.byId[id].hp > 0));
  // vnitřní značky (znamení, odchod, návrat) AI nepotřebuje
  const standing = u => u.queue.slice(u.step).filter(s => !['formation_follow', 'signal', 'leave', 'away'].includes(s.type) && !s.rejoin).map(s => s.type === 'form_up' ? { type: 'form_up', shape: s.f.shape, order: s.f.order } : s.type === 'break_up' ? { type: 'break_up' } : strip(s));
  const strip = ({ type, feature, point, side, target, until, peace, tail, who, gap }) => ({ type, feature, point, side, target, until, peace, tail, who: who?.squad !== undefined ? SQUADS[who.squad] : who?.unit, gap });
  return {
    inputType,
    features: sim.world.features.map(({ id, name, type, side, x, z, radius }) => ({ id, name, type, side, x, z, radius })),
    units: sim.units.filter(u => u.team === 'ally' && u.hp > 0).map(u => {
      const w = WEAPONS[u.weapon];
      return { id: u.id, weapon: u.weapon, weaponName: w.name, role: w.ranged ? 'střelec' : ['jari', 'naginata', 'nagae'].includes(u.weapon) ? 'kopiník' : u.weapon === 'tate' ? 'štít' : 'boj nablízko',
        range: w.range, armor: u.armor, hp: Math.round(u.hp), x: r(u.x), z: r(u.z), hiddenInBush: u.hidden, reloading: u.cooldown > 1, doing: anon(sim, u.status), standingSteps: standing(u) };
    }),
    groups: groups ?? used.map(k => ({ group: SQUADS[k], members: membersOf(sim, k).filter(id => sim.byId[id].hp > 0), formation: form(k) })),
    playerKnownIntel: {
      reportsBeforeBattle: sim.intel ?? [],
      enemies: Object.entries(sim.seen ?? {}).filter(([id]) => sim.byId[id].hp > 0 && !sim.byId[id].lurk).map(([id, s]) => ({ id, number: markNo(sim, id), x: r(s.x), z: r(s.z), seenSecondsAgo: r(sim.t - s.t), weapon: s.armed ? sim.byId[id].weapon : 'neznámá' })),
      note: 'Další nepřátelé mohou být skrytí; jejich počet hráč nezná.',
    },
    lastSeconds: sim.log.filter(e => e.t > sim.t - 5.5).slice(-12).map(e => anon(sim, e.text)),
    previousOrders: (sim.orders ?? []).slice(-3),
  };
}

const FORMAT = `{"summary":"krátce česky, jak jsi rozkaz pochopil",
 "units":{"velitel":{"steps":[KROK,...],"reactions":[REAKCE,...]},"hattori":{...},"takeda":{...}},
 "formations":[{"shape":"TVAR","order":["první","druhý",...],"spacing":číslo}], "release":["id"], "disband":["písmeno oddílu"], "clear":["id"], "skip":["id"],
 "march":{"shape":"...","order":[...],"spacing":1.7}, "suspects":["id porostu"], "solo":["id"], "tail":{"ids":["id"],"gap":3},
 "logicScore":0-100,"logicReason":"jedna krátká věta","memoryScore":0-100,"memoryReason":"jedna krátká věta"}`;

const RULES = `ZÁKLAD
- Dělej PŘESNĚ to, co rozkaz říká. Nic nepřidávej, nikoho neposílej do útoku, když to hráč neřekl.
- Do "units" dej jen toho, koho se rozkaz týká. Ostatní vynech, pokračují podle standingSteps. Stejné kroky pro víc lidí napiš jednou: "hattori,takeda":{...} nebo "all":{...}.
- "steps" = jen NOVÉ kroky z tohohle rozkazu. Hra je přidá na KONEC řady za to, co už bojovník má (standingSteps), stejně jako když hráč ťuká na mapu. Nic ze standingSteps neopakuj a nic sám nenahrazuj, ani když nový rozkaz zní úplně jinak: "Všichni zaútočte" = jen engage.
- "clear" = komu se nejdřív smažou všechny dosavadní rozkazy ("all" = všem). Uveď ho JEN tehdy, když hráč řekne, ať se dosavadní rozkazy zahodí, smažou, zruší, že už neplatí, nebo "místo toho". Chce-li z dosavadních jen něco vypustit nebo změnit, dej ho do clear a do steps napiš celý nový seznam.
- "skip" = kdo má přeskočit to, co právě dělá ("přeskočte to", "už nečekejte").
- Pořadí kroků = pořadí, v jakém to hráč řekl. Nic nepřehazuj.
- "já" = velitel, "my dva" = zbylí dva, "všichni" = celý tým.
- Klíče clear, skip, formations, release, disband, squads, march, solo, tail, reactions, suspects uveď jen tehdy, když je rozkaz potřebuje.
- Kroky se plní po pořadě a žádný se nepřeskočí. Tyhle samy NIKDY neskončí: engage na nearest, hold_position a follow_group. Krok za nimi přijde na řadu, jen když je HNED za nimi wait_until a jeho podmínka se splní, nebo když je hráč přeskočí. Řekne-li hráč po nich další krok, přesto ho tam dej.
- Role podle zbraně ("ten s kopím", "střelec", "ten se štítem") čti z units.weapon a role v SITUACI, ne ze jména.
KROK {"type":T,"feature":id,"point":{"x":0,"z":0},"side":"left|right|south|north","target":"shooter|nearest|weakest|id nepřítele","ally":id,"cross":true,"peace":true,"until":{"event":E,"value":číslo},"label":"krátce česky"} – vyplň jen potřebné.
T: ${ACTIONS.join(', ')}
E: ${EVENTS.join(', ')}
- take_cover = za balvan (stranu odvrácenou od střelce najde hra). hide_in_bush + ambush_in_bush = léčka: bodá z keře a nevychází z něj. Střelec skrytý v keři sám nestřílí; má-li z něj střílet, dej mu engage nebo fire_at, tím se ale prozradí.
- Čekání = wait_until: any_fires (kdokoli vystřelí), enemy_fires (vystřelí nepřítel), ally_fires (vystřelí někdo z našich), enemy_near (nepřítel je skoro na dosah), enemy_fires_or_near (jedno, nebo druhé). "Schovejte se za úkryty (balvany) u nás" = každému take_cover s nejbližším úkrytem na straně south, za jeden nejvýš dva bojovníci. Když hráč jmenuje jeden konkrétní balvan pro víc lidí nebo pro formaci, dej ho všem.
- "Čekej 2,5 sekundy", "po 3 vteřinách" = wait_until s {"event":"after_seconds","value":2.5}, i desetinné číslo.
- "útočte 5 sekund a vraťte se" = engage, wait_until after_seconds 5, retreat_to. "jdi za Kisem, dokud nevystřelí, pak zaútoč" = follow_group, wait_until enemy_fires, engage. engage na určitého nepřítele (id, shooter, weakest) skončí jeho pádem.
- wait_until se vždy váže na krok před sebou, tedy i na poslední krok ze standingSteps. Řekne-li hráč jen „čekejte“, přidej jen wait_until a nic jiného. Má-li po čekání následovat další krok a nikdo před ním nic nemá, dej před wait_until hold_position.
- hold_position = brání místo, kde stojí nebo kam ho dovedl předchozí krok: nikoho nehoní, bije jen toho, kdo přijde na dosah.
- "až X vystřelí / až nabíjí / až budou všichni na místě" = wait_until s enemy_fires / target_reloading / all_allies_in_position a teprve potom další krok.
- Obchvat = flank se side left/right (a feature mostu, jde-li přes něj), potom engage. "zaútoč na místo" = move_to tam a potom engage.
- Řekne-li hráč, že v některém porostu (type bush) je nebo číhá nepřítel, dej id porostu do "suspects" a nikoho tam kvůli tomu neposílej. "Vystřel do keře" = krok fire_at s feature toho porostu, jen střelci.
- type fort = vyvýšená tvrz: vyjde se na ni po schodech (move_to), nahoře hradba chrání před střelami a střelba shora bolí víc. "Obsaďte tvrz", "nahoru na hradby" = move_to feature tvrze a hold_position.
- "braň / drž místo" = move_to feature, potom hold_position. "přes most/brod" = move_to s "cross":true.
REAKCE {"when":{"event":E,"value":číslo},"do":KROK} – jednorázová odpověď na událost, potom se bojovník vrátí k plánu. Příklad: "když vystřelí, zvedni štít" = {"when":{"event":"enemy_fires"},"do":{"type":"shield_wall"}}.
FORMACE
- TVARY: ${Object.entries(SHAPES).filter(([k]) => k !== 'custom').map(([k, v]) => `${k} = ${v.name} (${v.info})`).join(' ')} wedge = i "trojúhelník". řada = line, zástup = column.
- "formations" = jen formace, které mají tímhle rozkazem VZNIKNOUT nebo změnit tvar či sestavu. Každá skupina, které hráč dá tvar, je samostatná položka seznamu, může jich být víc najednou.
- Do "order" dej přesně ty, které hráč do té formace určil: nikoho nepřidávej a nikoho nevynech. "ostatní" = všichni živí, kteří v rozkazu ještě nemají jiný úkol. Neurčí-li nikoho, patří do ní všichni, kterých se věta týká.
- Tvar vezmi doslova z rozkazu, žádný jiný nevymýšlej. Řekne-li jen „utvořte formaci“ bez tvaru, dej k útoku wedge, jinak column. Neřekne-li o formaci nic, netvoř ji.
- Kdy formace vznikne: před všemi kroky z tohohle rozkazu. Mají-li její lidé něco udělat ještě PŘED ní ("zaútočte a pak utvořte klín", "do krytu, a až vystřelí, zaútočte v klínu"), dej ty kroky každému z nich do units a za ně značku {"type":"form_up"}; kroky po formaci dej jen prvnímu z order, za jeho značku.
- První v "order" vede. Pořadí ber doslova ("Takeda první, Hattori druhý", "vede Kiso"). Když ho hráč neurčí, dej dopředu štít, kopí a boj nablízko, střelce dozadu.
- "spacing" uveď jen tehdy, když hráč mluví o rozestupech (0.7 úplně těsně až 4 m).
- Pohyb a útok celé formace dej v "units" JEN prvnímu z "order", ostatní jdou s ním sami. Ostatním kroky nedávej (kromě těch před značkou form_up).
- Formace v groups trvají, dokud je hráč nezruší. Beze zmínky o nich je v "formations" neopakuj. Rozkaz stávající formaci ("klín ať jde na most", "oddíl B") = kroky jejímu prvnímu.
- Přidat někoho k formaci = "formations" s tím samým tvarem a doplněným "order". Odejít z formace ("oddělte se") = "release". Rozpustit = "disband" s písmenem oddílu.
- Vlastní úkol člena ("Hattori ať vystřelí do keře", "Kiso se podívá za balvan") = kroky jen jemu a "solo":["id"]. Hra ho pošle, až formace splní dřívější kroky, a potom se sám vrátí. Formaci kvůli tomu neměň. Má-li to být uprostřed cesty formace, zopakuj mu před tím i potom společné kroky formace (viz příklad); ostatní členy vynech.
- Útok na nejbližšího (engage nearest) dávej celé formaci (jejímu prvnímu) nebo tomu, kdo v žádné není. Pro řadové členy formace samostatně nic neznamená; má-li její člen útočit sám, musí se nejdřív oddělit (release).
- Rozkaz jen tomu, kdo formaci vede ("Velitel sám...") = kroky jemu a "solo":[jeho id]. Odejde sám, formace pokračuje v tom, co dělá, a on se pak vrátí na své místo.
- "Hattori ať jde za formací", "oddíl B za oddílem A, X metrů" = krok {"type":"follow_group","who":"písmeno oddílu" nebo "id bojovníka","gap":metry 2 až 12} tomu, kdo jde vzadu (u formace jejímu prvnímu). Přestat následovat = skip, nebo clear.
- Kroky form_up a break_up ve standingSteps jsou už domluvené, neopisuj je; hra je zachová.
BEZ BOJE
- "bez boje", "neútočte", "utečte" = krokům pohybu dej "peace":true a nepoužij engage ani aim_and_fire. Formace jen pro tu cestu patří do "march"; po příchodu se obnoví původní.
MÍSTA
- Hráč hledí na sever. x: -20 (vlevo, západ) až 20 (vpravo, východ). z: 20 (naše strana, jih) až -20 (nepřítel, sever).
- Místo vybírej podle pole name ("levý most", "pravá brána") a do feature piš jeho id ze SITUACE. Levý a pravý nikdy nezaměň. Bez upřesnění ber místo na naší straně (south), jinak nejbližší tomu, kdo tam jde. Když takové místo na bojišti není, krok vynech a napiš to do summary.
NEPŘÍTEL
- "nepřítel 1" = číslo number v playerKnownIntel.enemies, do target dej jeho id. Koho hráč neviděl, na toho miř přes "shooter" nebo "nearest" a v summary o něm nic neprozrazuj.
HODNOCENÍ (posuzuj jen text rozkazu)
- logicScore: jak rozumný je rozkaz. ${LOGIC_RULES}
- memoryScore: zda hráč správně využil, co viděl nebo slyšel (playerKnownIntel, lastSeconds). Když nic takového nezmínil, dej 50; když si s tím protiřečí, méně.`;

// Vzory: každý ukazuje jednu taktiku, kterou hra umí
const EXAMPLES = [
  ['Všichni za balvany, a až střelec vystřelí, zaútočte v klínu, Takeda první, Hattori druhý.',
    { summary: 'Kryt, po výstřelu útok v klínu vedený Takedou.', units: Object.fromEntries(['velitel', 'hattori'].map(id => [id, { steps: [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires' } }, { type: 'form_up' }] }]).concat([['takeda', { steps: [{ type: 'take_cover' }, { type: 'wait_until', until: { event: 'enemy_fires' } }, { type: 'form_up' }, { type: 'engage', target: 'nearest' }] }]])), formations: [{ shape: 'wedge', order: ['takeda', 'hattori', 'velitel'] }] }],
  ['Takeda do keře a bodá každého, kdo přijde. My dva se oddělíme a obejdeme je zleva.',
    { summary: 'Takeda léčka, Velitel a Hattori obchvat zleva.', units: { takeda: { steps: [{ type: 'hide_in_bush' }, { type: 'ambush_in_bush' }] }, 'velitel,hattori': { steps: [{ type: 'flank', side: 'left' }, { type: 'engage', target: 'nearest' }] } }, release: ['velitel', 'hattori'] }],
  ['Já skočím k pravé bráně a vrátím se, vy počkejte.',
    { summary: 'Velitel sám k pravé bráně, ostatní čekají.', units: { velitel: { steps: [{ type: 'move_to', feature: '<id pravá brána>' }] } }, solo: ['velitel'] }],
  ['Klín ať dojde k levé bráně, tam ať Hattori vystřelí do pravého keře a pak se všichni vraťte. (klín: takeda, velitel, hattori)',
    { summary: 'Klín k levé bráně, tam výstřel Hattoriho, návrat.', units: { takeda: { steps: [{ type: 'move_to', feature: '<id levá brána>' }, { type: 'retreat_to', point: { x: 0, z: 13 } }] }, hattori: { steps: [{ type: 'move_to', feature: '<id levá brána>' }, { type: 'fire_at', feature: '<id pravý keř>' }, { type: 'retreat_to', point: { x: 0, z: 13 } }] } }, solo: ['hattori'] }],
  ['Zahoď všechny dosavadní pokyny, a pak ať Takeda a Hattori utvoří formaci a zaútočí.',
    { summary: 'Vše smazat, Takeda a Hattori ve formaci útočí.', clear: ['all'], formations: [{ shape: 'wedge', order: ['takeda', 'hattori'] }], units: { takeda: { steps: [{ type: 'engage', target: 'nearest' }] } } }],
  ['A pak ať Takeda a Hattori zaútočí a utvoří formaci.',
    { summary: 'Nejdřív útočí každý sám, potom utvoří formaci.', units: { 'takeda,hattori': { steps: [{ type: 'engage', target: 'nearest' }, { type: 'form_up' }] } }, formations: [{ shape: 'wedge', order: ['takeda', 'hattori'] }] }],
  ['V zástupu bez boje přejděte levý most.',
    { summary: 'Přesun bez boje přes levý most v zástupu.', units: Object.fromEntries(['velitel', 'hattori', 'takeda'].map(id => [id, { steps: [{ type: 'move_to', feature: '<id levý most>', cross: true, peace: true }] }])), march: { shape: 'column', order: ['velitel', 'hattori', 'takeda'] } }],
];

// Velké týmy: skupiny podle zbraní a víc formací najednou
const SQUAD_RULES = `ODDÍLY
- "střelci", "kopiníci", "šermíři", "štítonoši" = všichni s odpovídající role v units.
- groups v SITUACI: písmeno oddílu, kdo v něm je a jakou má formaci. "oddíl B", "formace B" = members té skupiny.
- Nová formace dostane vlastní oddíl sama, o písmena se nestarej. "squads":{"B":["id",...]} použij jen tehdy, když hráč mluví o oddílech nebo skupinách a nedává jim tvar.`;
const BIG = [
  ['Takeda, Sanada a Kiso udělají klín, Kiso v čele, a zaútočí zprava. Já s Hattorim v zástupu za balvany.',
    { summary: 'Klín vedený Kisem útočí zprava, Velitel a Hattori v zástupu do krytu.', formations: [{ shape: 'wedge', order: ['kiso', 'takeda', 'sanada'] }, { shape: 'column', order: ['velitel', 'hattori'] }], units: { kiso: { steps: [{ type: 'flank', side: 'right' }, { type: 'engage', target: 'nearest' }] }, velitel: { steps: [{ type: 'take_cover' }] } } }],
];

export function buildPrompt(sim, order, inputType = 'team_order', only = null, draft = null, groups = null) {
  return `Jsi taktický překladač rozkazů ve hře o samurajích. Přelož český rozkaz do JSON plánu. Odpověz POUZE jedním JSON objektem, bez komentářů a bez markdownu.
FORMÁT:
${FORMAT}
${RULES}
${sim.size > 3 ? SQUAD_RULES + '\n' : ''}V TÝMU JSOU: ${ALLIES.map(id => `${id} (${NAMES[id]})`).join(', ')}
PŘÍKLADY (id míst vždy ber ze SITUACE; hodnocení tu není uvedené, ty ho doplň):
${[...EXAMPLES, ...(sim.size > 3 ? BIG : [])].map(([q, a]) => `Rozkaz: ${JSON.stringify(q)}\n${JSON.stringify(a)}`).join('\n')}
ZBRANĚ NA BOJIŠTI: ${JSON.stringify(weaponGuide(sim))}
${only ? `TEĎ VELÍ JEN SÁM SOBĚ: rozkaz platí pouze pro "${only}". Do "units" dej jen "${only}", ostatním nic nedávej. Nepoužij formations, march, squads. Chce-li z formace, dej ho do release.\n` : ''}SITUACE: ${JSON.stringify(snapshot(sim, inputType, groups))}
${draft ? `UŽ ROZPRACOVANÝ ROZKAZ Z TÉHLE PAUZY (už je v řadě, neopakuj ho; nové kroky přijdou za něj): ${JSON.stringify(draft)}\n` : ''}ROZKAZ HRÁČE: ${JSON.stringify(order)}`;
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
      if (json.units || json.plans || json.formation || json.formations || json.ok) return json;
      spare ??= json;
    } catch (e) { error ??= e; }
  }
  if (spare) return spare;
  throw new Error(`Neplatný JSON (${error.message}): ${text}`);
}
export const parseJson = extractAndRepairJson;

// --- volání ---
const running = new Set(); // právě běžící dotazy, aby šly zrušit
let stopped = 0; // kolikrát se rušilo
export function cancelAI() { stopped++; for (const c of running) c.abort('cancel'); }
let patience = 25000; // dlouhé scénky potřebují víc času
export const setPatience = s => { patience = s * 1000; };

async function post(url, body, headers, mine) {
  let res, text;
  const c = new AbortController(), timer = setTimeout(() => c.abort('timeout'), patience);
  if (!mine.keep) running.add(c); mine.add(c); // keep = známka po bitvě, tu odchod do menu nezruší
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: c.signal });
    text = await res.text();
  } catch (e) {
    const why = c.signal.aborted ? c.signal.reason : null;
    throw Object.assign(new Error(why === 'cancel' ? 'Zrušeno.' : why === 'late' ? 'Jiná AI byla rychlejší.' : why === 'timeout' ? 'Model neodpověděl včas.' : `Síťová chyba (fetch): ${e.message}`), { transient: !why || why === 'timeout', cancelled: why === 'cancel' });
  } finally { clearTimeout(timer); running.delete(c); mine.delete(c); }
  if (!res.ok) {
    let msg = text;
    try { const d = JSON.parse(text), e = (Array.isArray(d) ? d[0] : d).error; if (e?.message) msg = `${e.status ? e.status + ': ' : ''}${e.message}`; } catch {}
    throw Object.assign(new Error(`HTTP ${res.status} ${res.statusText}\n${msg}`), { transient: res.status >= 500, status: res.status, text: msg });
  }
  return JSON.parse(text);
}

async function ask(s, { id, model }, prompt, temperature, mine) {
  if (id !== 'gemini') {
    const P = PROVIDERS[id], base = (id === 'openai' ? s.baseUrl : P.base).replace(/\/+$/, ''), head = s[P.key] ? { Authorization: 'Bearer ' + s[P.key] } : {}, plainBody = { model, messages: [{ role: 'user', content: prompt }] };
    let d;
    try { d = await post(base + '/chat/completions', { ...plainBody, temperature, ...P.extra }, head, mine); }
    catch (e) { if (e.status !== 400) throw e; d = await post(base + '/chat/completions', plainBody, head, mine); } // některé modely nedovolí měnit teplotu
    if (d.error) throw Object.assign(new Error(`Chyba služby: ${d.error.message ?? JSON.stringify(d.error)}`), { transient: true, status: +d.error.code || 503, text: String(d.error.message) });
    const out = d.choices?.[0]?.message?.content ?? '';
    if (!out) throw new Error('Prázdná odpověď modelu.');
    return out;
  }
  // bez responseSchema (HTTP 400); Gemma neumí ani responseMimeType
  const generationConfig = model.startsWith('gemma') ? { temperature } : { responseMimeType: 'application/json', temperature };
  const base = (s.endpoint || GOOGLE).replace(/\/+$/, '');
  const d = await post(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s.geminiKey)}`, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }, {}, mine);
  const out = (d.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
  if (!out) throw new Error('Prázdná odpověď modelu: ' + JSON.stringify(d.promptFeedback ?? d.candidates?.[0]?.finishReason ?? d));
  return out;
}

// Kdo je přetížený, vyčerpaný nebo má špatný klíč, chvíli odpočívá a rovnou se ptáme dalšího
const resting = new Map(), nameOf = q => `${q.id}/${q.model}`;
function rest(q, e) {
  const day = /per.?day|daily|tpd|rpd|denn/i.test(e.text ?? ''), ms = [401, 403].includes(e.status) ? 300000 : e.status === 429 ? day ? 1200000 : 25000 : e.status >= 500 ? 45000 : e.status === 404 ? 600000 : 0;
  if (ms) resting.set(nameOf(q), { until: Date.now() + ms, why: `HTTP ${e.status}` });
}

// check(json) vyhodí chybu, když je odpověď nepoužitelná: model dostane jednu šanci ji opravit.
// Když AI do chvíle neodpoví nebo selže, zeptáme se současně další; platí první použitelná odpověď.
export async function callTacticalAI(s, prompt, check = () => {}, temperature = 0.2, keep = false, plain = false) {
  if (!plain) prompt += inLanguage(); // texty pro hráče v jazyce, který si zvolil
  const all = runners(s), errors = [], mine = Object.assign(new Set(), { keep }), epoch = stopped, begun = Date.now(), halted = () => !keep && stopped !== epoch;
  if (!all.length) throw new Error(`Chybí API klíč (Nastavení AI)${s.provider !== 'offline' ? ': ' + PROVIDERS[s.provider].name : ''}.`);
  let list = all.filter(q => (resting.get(nameOf(q))?.until ?? 0) < Date.now());
  if (list.length) { for (const q of all) if (!list.includes(q)) errors.push(`[${nameOf(q)}] odpočívá po ${resting.get(nameOf(q)).why}`); } else list = all;
  const one = async q => {
    let text = prompt;
    for (let repair = 0; ; repair++) {
      const t0 = Date.now(); let raw = null;
      try {
        raw = await ask(s, q, text, temperature, mine);
        const json = extractAndRepairJson(raw); check(json);
        return { json, raw, model: q.model, provider: PROVIDERS[q.id].name, ms: Date.now() - t0, errors };
      } catch (e) {
        errors.push(`[${nameOf(q)}, ${Date.now() - t0} ms] ${e.message}`); rest(q, e);
        if (raw === null || repair) throw e;
        text = `${prompt}\n\nTVOJE PŘEDCHOZÍ ODPOVĚĎ:\n${raw.slice(0, 6000)}\nOprav pouze tuto chybu a vrať celý platný JSON objekt: ${e.message.slice(0, 400)}`;
      }
    }
  };
  const race = queue => new Promise((done, fail) => {
    let i = 0, live = 0, over = false, timer = 0; const again = [];
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(timer); clearTimeout(limit); fn(v); for (const c of [...mine]) c.abort('late'); };
    const limit = setTimeout(() => { errors.push('Celková trpělivost vypršela.'); end(fail, []); }, patience * 1.6);
    const next = () => {
      clearTimeout(timer);
      if (over || i >= queue.length) return;
      const q = queue[i++]; live++;
      if (i < queue.length) timer = setTimeout(next, patience * 0.3);
      one(q).then(r => end(done, r), e => {
        live--;
        if (e.cancelled || halted()) return end(fail, []);
        if (e.transient) again.push(q);
        if (!live) i < queue.length ? next() : end(fail, again);
      });
    };
    next();
  });
  let left;
  try { return await race(list); } catch (e) { if (!Array.isArray(e)) throw e; left = e; }
  if (left.length && !halted() && Date.now() - begun < patience * 0.6) { // všichni jen na chvíli přetížení: ještě jednou
    await new Promise(r => setTimeout(r, 1200));
    if (!halted()) try { return await race(left); } catch (e) { if (!Array.isArray(e)) throw e; }
  }
  throw new Error(errors.join('\n\n'));
}
// zkouška jediné AI, bez záloh
export const testAI = (s, id) => callTacticalAI({ ...s, provider: id, ...Object.fromEntries(Object.entries(PROVIDERS).filter(([k]) => k !== id).map(([, p]) => [p.key, ''])), ...(id !== 'openai' ? { baseUrl: '' } : {}) }, 'Odpověz pouze JSON objektem {"ok":true}.', undefined, undefined, undefined, true);
