// Rozkazy ťukáním do mapy: sestaví stejný plán jako parser nebo AI, jen přesně a bez psaní.
import { findPath } from './nav.js';
import { seenByTeam, markNo, anon, formationIn, awayIn, busyAlone, spacingFrom, GAP_MIN, suspectsLeft, suspectLimit, WEAPONS, WAITS, SHOT, blockedBy, terrainBlocked } from './sim.js';
import { ALLIES, NAMES } from './plan.js';
import { SHAPES, SQUADS, oval, numbers, without, crown } from './formations.js';

const SHAPE = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, `${v.name} ${v.icon}`]));
const everyone = sim => ALLIES.filter(id => sim.byId[id].hp > 0);
// Oddíl, ve kterém bojovník bude po všech naplánovaných krocích
export function squadOf(sim, d, id) {
  const s = listNow(sim, d, id).findLast(q => q.squad !== undefined);
  return s ? s.squad : d.assign[id] ?? sim.byId[id].squad ?? 0;
}
const inSquad = (sim, d, k) => everyone(sim).filter(id => squadOf(sim, d, id) === k);
const living = (sim, d) => d.cmd ? everyone(sim).filter(id => id === d.cmd) : inSquad(sim, d, d.squad);
const usedSquads = (sim, d) => [...new Set(everyone(sim).map(id => squadOf(sim, d, id)))].sort((a, b) => a - b);
// Oddíly vidět u jmen: od A po poslední, ve kterém někdo je. Prázdný zmizí, až když je poslední v abecedě; A je vidět vždycky.
const seenSquads = (sim, d) => SQUADS.slice(0, Math.max(0, ...usedSquads(sim, d)) + 1).map((_, k) => k);

// Rozpracovaný rozkaz. Každá formace má vlastní oddíl; d.squad je ten, se kterým hráč právě pracuje.
export function newDraft(cmd = null, squad = 0) {
  const d = { cmd, squad, units: {}, per: {}, assign: {}, reactions: {}, soft: [], raw: {}, follow: null, marks: [], spot: null, quiet: false, gap: 3, sel: cmd ? [cmd] : [], used: false, msg: '', past: [] };
  for (const key of ['formation', 'march', 'command', 'detached'])
    Object.defineProperty(d, key, { get() { return this.per[this.squad]?.[key]; }, set(v) { part(this, this.squad)[key] = v; } });
  return d;
}
const part = (d, k) => d.per[k] ??= {};
// kroky zpět: před každou změnou se uloží celý koncept
const state = ({ units, per, assign, reactions, soft, raw, marks, squad }) => JSON.stringify({ units, per, assign, reactions, soft, raw, marks, squad });
export function snap(d) { const now = state(d); if (d.past.at(-1) !== now) d.past.push(now); if (d.past.length > 40) d.past.shift(); }
// tlačítka blíž a dál: u těsných rozestupů jemnější krok
const gapStep = (v, up) => +Math.max(GAP_MIN, Math.min(4, v + (v < 1.7 || (!up && v <= 1.7) ? 0.2 : 0.5) * (up ? 1 : -1))).toFixed(1);
// Celý zbývající seznam kroků z dřívějška včetně chůze ve formaci
const remaining = (sim, id) => { const u = sim.byId[id]; return u.queue.slice(u.step).filter(s => !s.reaction).map(({ pick, attacking, ...s }) => s); };
const listNow = (sim, d, id) => d.raw[id] ? d.units[id] : d.units[id] ? [] : remaining(sim, id);
// Formace oddílu, jaká bude po provedení všech naplánovaných kroků; null = žádná
export function formationOf(sim, d, k = d.squad) {
  let best = null;
  for (const id of everyone(sim)) for (const s of listNow(sim, d, id)) if (s.after !== undefined && s.of === k && (!best || s.key > best.key)) best = s;
  const set = d.per[k]?.formation, f = best ? best.after : set === undefined ? formationIn(sim, k) : set === 'none' ? null : set;
  const order = f?.order.filter(id => sim.byId[id].hp > 0 && squadOf(sim, d, id) === k) ?? [];
  return order.length < 2 ? null : order.length === f.order.length ? f : { ...f, order };
}
const formed = (sim, d) => usedSquads(sim, d).filter(k => formationOf(sim, d, k));
// oddíl s formací, do které bojovník patří
const formOf = (sim, d, id) => { const k = squadOf(sim, d, id), f = formationOf(sim, d, k); return f?.order.includes(id) ? f : null; };
// Formace, kterých se týká označení: celé označené mají přednost před těmi, ze kterých je označený jen někdo
function marked(sim, d, sel = d.sel) {
  const list = formed(sim, d), all = list.filter(k => whole(formationOf(sim, d, k), sel));
  return all.length ? all : list.filter(k => formationOf(sim, d, k).order.some(id => sel.includes(id)));
}
export const selFormation = (sim, d) => { const k = marked(sim, d); return k.length ? formationOf(sim, d, k[0]) : null; };
// Kam patří nová formace: rozšiřuje-li stávající, zůstane v jejím oddílu; jinak dostane vlastní
function home(sim, d, order) {
  const used = [...new Set([d.squad, ...usedSquads(sim, d)])], inside = l => l.length && l.every(id => order.includes(id));
  return used.find(k => inside(formationOf(sim, d, k)?.order ?? [])) ?? used.find(k => !formationOf(sim, d, k) && inside(inSquad(sim, d, k))) ?? freeSquad(sim, d);
}
function freeSquad(sim, d) {
  const taken = new Set(everyone(sim).flatMap(id => [sim.byId[id].squad, d.assign[id], ...listNow(sim, d, id).flatMap(s => [s.squad, s.of])]));
  return SQUADS.findIndex((_, k) => !taken.has(k));
}
// „+ nový oddíl“ je za posledním, který je u jmen vidět; do prázdného uprostřed jde přesunout jeho písmenem
const newSquad = (sim, d) => { const k = seenSquads(sim, d).length; return k < SQUADS.length && !everyone(sim).some(id => listNow(sim, d, id).some(s => s.squad === k || s.of === k)) ? k : freeSquad(sim, d); };
// oddíl pro ty, kdo z formace odešli: k ostatním volným, jinak nový
const looseSquad = (sim, d, not) => usedSquads(sim, d).find(k => k !== not && !formationOf(sim, d, k)) ?? freeSquad(sim, d);

// Bojovník přejde na úplný seznam: všechno, co má dělat, a za to se přidá společný krok
// „stůj“ na konci nahradí další pokyn; jen za „Drž“ se „Čekat…“ přidává jako jeho konec
function dropStill(list, next) {
  if (list.at(-1)?.guard && next?.type === 'wait_until') return;
  while (ENDLESS.includes(list.at(-1)?.type)) list.pop();
}
function fullList(sim, d, id, next) {
  if (!d.raw[id]) {
    const set = d.per[squadOf(sim, d, id)]?.formation, f = set && set !== 'none' ? set : null, n = f ? f.order.indexOf(id) : -1;
    const own = d.per[squadOf(sim, d, id)]?.command === id || d.soft.includes(id) ? d.units[id] : d.units[id]?.map(s => formationIn(sim, squadOf(sim, d, id))?.order[0] === id ? { ...s, own: true } : s);
    d.units[id] = [...(own ?? (n > 0 ? [] : remaining(sim, id))), ...(n > 0 && d.units[id]?.at(-1)?.type !== 'formation_follow' ? [{ type: 'formation_follow', leader: f.order[0] }] : [])];
    d.raw[id] = true;
    d.soft = d.soft.filter(x => x !== id);
  }
  if (next !== null) dropStill(d.units[id], next);
  return d.units[id];
}
// „stůj“ uprostřed seznamu končí, jakmile za ním přijde další pokyn
const tidy = l => l.filter((s, i) => {
  if (!ENDLESS.includes(s.type) || s.until || (s.guard && l[i + 1]?.type === 'wait_until')) return true;
  if (s.together) return !l.slice(i + 1).some(q => q.type !== 'formation_follow' && !q.rejoin && q.type !== 'signal'); // každý do svého úkrytu: s dalším rozkazem formace skončí
  const later = l.slice(i + 1), back = s.own ? later.findIndex(q => q.rejoin) : -1; // co formace dělá dál bez svého vedoucího, jeho vlastní „drž“ neruší
  return !(back < 0 ? later : later.filter((q, k) => k < back || q.own || ['form_up', 'break_up'].includes(q.type))).some(q => q.type !== 'formation_follow' && !q.rejoin);
}).filter((s, i, a) => s.type !== 'formation_follow' || a[i + 1]?.type !== 'formation_follow');
const settle = (d, id) => { if (d.raw[id] && !d.units[id].length) d.units[id].push({ type: 'hold_position' }); };
const groupStep = s => s.key !== undefined;
const linked = s => groupStep(s) || s.own || s.rejoin; // krok, který se nesmí ztratit při přepisu na prostý seznam
// má někdo z nich (nebo vedoucí jejich formace) ještě něco rozdělaného?
function pending(sim, d, ids) {
  const all = new Set(ids);
  for (const id of ids) { const f = formOf(sim, d, id); if (f) all.add(f.order[0]); }
  return [...all].some(id => d.raw[id] || remaining(sim, id).some(linked) || (d.units[id] ?? standing(sim, id, true)).some(s => !ENDLESS.includes(s.type)));
}
function dropKey(sim, d, key) { // společný krok zmizí všem, jinak by na sebe čekali
  for (const id of everyone(sim)) if (listNow(sim, d, id).some(s => s.key === key || s.exc === key)) { fullList(sim, d, id); d.units[id] = tidy(d.units[id].filter(s => s.key !== key && s.exc !== key)); settle(d, id); }
}
// společný krok vedoucích, jejichž lidé odcházejí jinam: dají znamení, až dodělají svoje
function letGo(sim, d, ids, key, except) {
  for (const k of formed(sim, d)) { const f = formationOf(sim, d, k); if (k !== except && !ids.includes(f.order[0]) && f.order.some(id => ids.includes(id))) atEnd(sim, d, f.order[0], { type: 'signal', key }); }
}
// kroky, které samy neskončí: „drž“, léčka a útok na nejbližšího
const lasting = s => ENDLESS.includes(s.type) || (charge(s) && !s.until);
function cutLasting(list) { const end = []; while (list.length && lasting(list.at(-1))) end.unshift(list.pop()); return end; }
// přidá krok na konec seznamu, ale před závěrečné „stůj“, léčku nebo útok
function atEnd(sim, d, id, ...steps) { const list = fullList(sim, d, id, null), end = cutLasting(list); list.push(...steps, ...end); }

export const headOf = (sim, f) => crown(f, id => !!WEAPONS[sim.byId[id].weapon].ranged, sim.world.seed);
// Utvoření nebo změna formace: hned, když nikdo nic nedělá, jinak jako další krok všech členů
export function setFormation(sim, d, was, to) {
  const f = headOf(sim, was), first = was.order[0];
  const order = f.order, k = to ?? home(sim, d, order);
  if (!pending(sim, d, order)) {
    quit(sim, d, order, k);
    for (const id of order) if (squadOf(sim, d, id) !== k) d.assign[id] = k;
    part(d, k).formation = f; d.squad = k;
    if (order[0] !== first && d.units[first]) d.units[order[0]] = d.units[first]; // co má dělat formace, dělá ten v čele
    for (const id of order.slice(1)) delete d.units[id];
    return false;
  }
  const last = order.map(id => listNow(sim, d, id).at(-1)); d.squad = k;
  if (last.every(s => s?.type === 'form_up' && s.key === last[0].key) && last[0].f.order.length === order.length && last[0].squad === k) { // jen úprava posledního kroku
    for (const id of order) { const l = fullList(sim, d, id); l[l.length - 1] = { ...l.at(-1), f, after: f }; }
    return true;
  }
  const key = ++sim.seq;
  letGo(sim, d, order, key, k);
  for (const id of order) fullList(sim, d, id).push({ type: 'form_up', key, f, after: f, squad: k, of: k });
  return true;
}
// Hned opustí dosavadní formace (kromě té v oddílu „stay“); ty trvají dál ve zmenšené sestavě
function quit(sim, d, ids, stay) {
  for (const k of formed(sim, d)) {
    const f = formationOf(sim, d, k), order = f.order.filter(id => !ids.includes(id));
    if (k !== stay && order.length < f.order.length && d.per[k]?.formation) d.per[k].formation = without(f, ids) ?? 'none';
  }
}
// ids = jen tihle odejdou (do oddílu „to“), jinak se formace oddílu rozpustí celá
function breakUp(sim, d, k, ids = null, to) {
  const f = formationOf(sim, d, k), order = f.order, lead = order[0];
  if (ids) to ??= looseSquad(sim, d, k);
  if (!pending(sim, d, order)) {
    if (!ids) { part(d, k).formation = 'none'; return false; }
    quit(sim, d, ids);
    for (const id of ids) { d.assign[id] = to; d.units[id] ??= [{ type: 'hold_position' }]; (part(d, to).detached ??= []).push(id); }
    return false;
  }
  const key = ++sim.seq, g = ids && without(f, ids);
  if (g && ids.includes(lead)) { // odchází vedoucí: vede další
    for (const id of g.order) fullList(sim, d, id).push({ type: 'form_up', key, f: g, after: g, squad: k, of: k });
    fullList(sim, d, lead).push({ type: 'signal', key });
  } else if (g) atEnd(sim, d, lead, { type: 'signal', key });
  for (const id of g ? ids : order) fullList(sim, d, id).push({ type: 'break_up', key, all: !g && id === lead, after: g, of: k, ...(ids?.includes(id) ? { squad: to } : {}) });
  return true;
}
// Přesun do jiného oddílu: rozkazy zůstanou, ostatních se nic netýká. Do oddílu s formací = přidat se k ní.
function moveTo(sim, d, ids, k) {
  const g = formationOf(sim, d, k), come = ids.filter(id => squadOf(sim, d, id) !== k);
  if (!come.length) { d.msg = `Už tam ${ids.length > 1 ? 'jsou' : 'je'}.`; return; }
  const names = come.map(id => NAMES[id]).join(', ');
  if (g) { const gun = id => !!WEAPONS[sim.byId[id].weapon].ranged, later = setFormation(sim, d, { ...g, head: g.head ?? (gun(g.order[0]) && !come.every(gun) ? undefined : g.order[0]), order: [...g.order, ...come], // kdo se jen přidá, nebere vedení tomu, kdo je vepředu stejně
      slots: g.shape === 'custom' ? undefined : g.slots, shape: g.shape === 'custom' ? 'wedge' : g.shape }, k); d.msg = `${names} se ${come.length > 1 ? 'přidají' : 'přidá'} k formaci oddílu ${SQUADS[k]}${later ? ', až dodělají, co mají' : ''}.`; return; }
  const full = formed(sim, d).filter(q => whole(formationOf(sim, d, q), come)), left = come.filter(id => !full.includes(squadOf(sim, d, id)));
  for (const q of formed(sim, d)) { const out = left.filter(id => formOf(sim, d, id) && squadOf(sim, d, id) === q); if (out.length) breakUp(sim, d, q, out, k); }
  for (const id of left) if (squadOf(sim, d, id) !== k) { if (listNow(sim, d, id).some(s => s.squad !== undefined)) fullList(sim, d, id).push({ type: 'break_up', key: ++sim.seq, squad: k }); else d.assign[id] = k; }
  d.squad = left.length ? k : d.squad;
  d.msg = left.length ? `${left.map(id => NAMES[id]).join(', ')} → oddíl ${SQUADS[k]}. Rozkazy ${left.length > 1 ? 'jim' : 'mu'} zůstávají.` : 'Formace má vždy svůj vlastní oddíl.';
}

// --- vlastní úkoly členů formace: přijdou na řadu až po krocích, které formace dostala dřív; potom se vrátí ---
const stay = steps => ['take_cover', 'hide_in_bush'].includes(steps.at(-1)?.type) ? [...steps, { type: 'hold_position' }] : steps;
function trip(list, steps, all = false) { // vedoucí jde sám; formace pokračuje v tom svém a vede ji zatím další
  const end = cutLasting(list), back = list.at(-1)?.rejoin ? list.pop() : null;
  if (back) dropStill(list, steps[0]); else list.push({ type: 'away', own: true });
  list.push(...stay(steps).map(s => ({ ...s, own: true, ...(all && s.type === 'hold_position' && !s.guard ? { together: true } : {}) })), back ?? { type: 'move_to', rejoin: true }, ...end);
}
// Naposledy šel každý z formace sám do svého úkrytu: „Čekat…“ patří k tomuhle úkolu, teprve po něm se sejdou a pokračují
function waitApart(sim, d, f, step) {
  const lead = f.order[0], l = listNow(sim, d, lead), sig = l.at(-1), still = l.findIndex(s => s.together), others = f.order.slice(1);
  if (sig?.type !== 'signal' || !sig.wait || still < 0 || !l[still + 1]?.rejoin || !others.every(id => { const q = listNow(sim, d, id); return q.at(-1)?.type === 'formation_follow' && q.at(-2)?.exc === sig.key && ENDLESS.includes(q.at(-2).type); })) return false;
  const q = fullList(sim, d, lead, null); q[q.findIndex(s => s.together)] = { ...step, own: true, crew: sig.key };
  for (const id of others) { const m = fullList(sim, d, id, null); m[m.length - 2] = { ...step, exc: sig.key, crew: sig.key }; }
  return true;
}
// právě je pryč sám za sebe a nic dalšího s formací už naplánované nemá
const isOut = (sim, d, id) => { const u = sim.byId[id], exc = u.queue[u.step]?.exc, l = listNow(sim, d, id); return exc !== undefined && l.at(-1)?.type === 'formation_follow' && l.at(-2)?.exc === exc; };
function errand(sim, d, f, tasks) { // tasks = { id: kroky }
  const lead = f.order[0];
  for (const id of Object.keys(tasks)) if (id !== lead && isOut(sim, d, id)) { // naváže na to, co už sám dělá
    const list = fullList(sim, d, id, null), walk = list.pop(), exc = list.at(-1).exc, own = tasks[id];
    dropStill(list, own[0]); list.push(...stay(own).map(s => ({ ...s, exc })), walk); tasks = Object.fromEntries(Object.entries(tasks).filter(([k]) => k !== id));
  }
  const ids = Object.keys(tasks).filter(id => id !== lead);
  if (!ids.length) { if (tasks[lead]) trip(fullList(sim, d, lead, null), tasks[lead]); return; }
  const old = (d.units[lead] ?? remaining(sim, lead)).findLast(s => !lasting(s));
  const again = !tasks[lead] && old?.type === 'signal' && old.wait?.join() === ids.join() && ids.every(id => listNow(sim, d, id).at(-2)?.exc === old.key), key = again ? old.key : ++sim.seq;
  if (!again) {
    if (tasks[lead]) { const l = fullList(sim, d, lead, null), end = cutLasting(l); l.push({ type: 'signal', key }); trip(l, tasks[lead], ids.length === f.order.length - 1); l.push({ type: 'signal', key, wait: ids }, ...end); }
    else atEnd(sim, d, lead, { type: 'signal', key, wait: ids });
  }
  for (const id of ids) {
    const list = fullList(sim, d, id, tasks[id][0]), walk = { type: 'formation_follow', leader: lead };
    if (again) { list.pop(); dropStill(list, tasks[id][0]); } else list.push({ type: 'leave', key, exc: key });
    list.push(...stay(tasks[id]).map(s => ({ ...s, exc: key, ...(ENDLESS.includes(s.type) && !s.guard ? { back: lead } : {}) })), walk);
  }
}

export function buildPlan(d) {
  const parts = Object.entries(d.per), commands = parts.map(([, p]) => p.command), out = parts.flatMap(([, p]) => p.detached ?? []);
  const marchOf = p => p.march && Object.values(d.units).some(s => s.some(q => q.peace)) ? p.march : undefined;
  const plan = { suspects: d.marks, raw: Object.fromEntries(Object.keys(d.raw).map(id => [id, tidy(d.units[id])])), reactions: d.reactions, units: Object.fromEntries(Object.entries(d.units).filter(([id]) => !d.raw[id]).map(([id, steps]) => [id, { steps, reactions: d.reactions[id] ?? [] }])),
    solo: Object.keys(d.units).filter(id => !d.raw[id] && !commands.includes(id) && !out.includes(id) && !d.soft.includes(id)) };
  if (Object.keys(d.assign).length) plan.squads = Object.fromEntries(Object.entries(d.assign).map(([id, k]) => [id, SQUADS[k]]));
  if (parts.length) plan.per = Object.fromEntries(parts.map(([k, p]) => [k, { formation: p.formation, march: marchOf(p) }]));
  return plan;
}
export const isEmpty = d => !d.marks.length && !Object.keys(d.units).length && !Object.keys(d.assign).length && Object.values(d.per).every(p => p.formation === undefined);

// Co bojovníkovi ještě zbývá z dřívějších rozkazů – na to nové pokyny navazují
const INNER = ['pick', 'own', 'attacking', 'reaction', 'rejoin', 'exc', 'back', 'together', 'crew'];
// Útok na nejbližšího platí celé formaci, tomu v jejím čele (oddělí se a jde sám), nebo tomu, kdo v žádné není. Ostatním členům neříká nic: drží svá místa a střelci z nich střílejí.
const isHead = (f, id) => f.order[0] === id || f.chief === id;
const charge = s => s.type === 'engage' && (!s.target || s.target === 'nearest');
const muteText = (d, ids) => d.cmd ? 'Jsi ve formaci: samotný Útok platí jen celé formaci. Chceš-li útočit sám, nejdřív se odděl.' : `${ids.map(id => NAMES[id]).join(', ')}: ve formaci samotný Útok nic neznamená. Dej ho celé formaci, nebo ${ids.length > 1 ? 'je' : 'ho'} nejdřív odděl.`;
export function standing(sim, id, whole = false) {
  const u = sim.byId[id], left = u.queue.slice(u.step), cut = left.findIndex(s => s.rejoin);
  const mine = whole && cut >= 0 ? left.slice(cut + 1) : cut >= 0 ? left.slice(0, cut) : left;
  return mine.filter(s => !['formation_follow', 'away', 'leave', 'signal'].includes(s.type) && !s.reaction).map(s => Object.fromEntries(Object.entries(s).filter(([k]) => !INNER.includes(k))));
}

// Přidá do konceptu plán z textu (od AI nebo z češtiny)
// Hlášení „tady je nepřítel“: v konceptu se dá zrušit, po potvrzení se počítá
function mark(sim, d, id, only = false) {
  if (d.marks.includes(id)) { if (!only) { d.marks = d.marks.filter(x => x !== id); d.msg = 'Hlášení zrušeno.'; } return; }
  if (sim.suspects[id]) { d.msg = 'Tohle místo už je nahlášené.'; return; }
  if (suspectsLeft(sim) - d.marks.length <= 0) { d.msg = `V téhle bitvě ${suspectLimit(sim) === 1 ? 'jde nahlásit jen jeden keř' : `jdou nahlásit nejvýš ${suspectLimit(sim) === 2 ? 'dva' : 'tři'} keře`}.`; return; }
  d.marks.push(id); d.msg = `Nahlášeno: v místě „${featureName(sim, id)}“ je nepřítel. Zbývá ${suspectsLeft(sim) - d.marks.length}.`;
}
const bare = s => !['formation_follow', 'detach_from_formation'].includes(s.type);
export function mergePlan(sim, d, plan, { append = false } = {}) {
  snap(d);
  const add = id => typeof append === 'function' ? append(id) : append, sq = id => squadOf(sim, d, id), mute = new Set(); d.muted = '';
  for (const id of plan.suspects ?? []) mark(sim, d, id, true);
  const forms = [...(plan.forms ?? [])], change = [], end = [], marches = [], tails = [];
  const read = (p, k) => {
    const f = p.formation;
    if (f === 'none') end.push(...(k !== undefined ? [k] : plan.said?.length ? plan.said : formed(sim, d))); else if (f?.order) forms.push(f); else if (f) change.push([k, f]);
    if (p.march) marches.push(p.march); if (p.tail?.ids.length) tails.push(p.tail);
  };
  if (plan.per) for (const [k, p] of Object.entries(plan.per)) read(p, +k); else read(plan);
  for (const x of plan.end ?? []) end.push(typeof x === 'number' ? x : sq(x));
  const inForm = new Set(forms.flatMap(f => f.order));
  // přesuny mezi oddíly
  const moves = {};
  for (const [id, k] of Object.entries(plan.squads ?? {})) if (sim.byId[id].hp > 0 && !inForm.has(id) && sq(id) !== k) (moves[k] ??= []).push(id);
  for (const [k, ids] of Object.entries(moves)) moveTo(sim, d, ids, +k);
  for (const k of new Set(end)) if (formationOf(sim, d, k)) breakUp(sim, d, k);
  for (const [k, f] of change) { // jen jiný tvar nebo rozestupy
    const q = k ?? plan.said?.find(x => formationOf(sim, d, x)) ?? (formationOf(sim, d) ? d.squad : formed(sim, d)[0]), now = q === undefined ? null : formationOf(sim, d, q);
    if (now) setFormation(sim, d, { ...now, order: f.shape && !now.chief ? numbers(now) : now.order, shape: f.shape ?? now.shape, spacing: spacingFrom(f.spacing, now.spacing), slots: f.shape && f.shape !== 'custom' ? undefined : now.slots }, q);
    else if (f.shape && !f.derived) forms.push({ ...f, order: living(sim, d) });
  }
  // co je v seznamu nového proti tomu, co už bojovník má
  const fresh = (id, steps) => {
    const have = (d.units[id] ?? remaining(sim, id)).filter(s => !groupStep(s) && bare(s) && s.type !== 'away' && !s.rejoin).map(sign);
    let k = 0; while (k < have.length && k < steps.length && sign(steps[k]) === have[k]) k++;
    return { k, all: k === have.length, rest: steps.slice(k), kept: have.slice(0, k) };
  };
  // má společné kroky: ty zůstanou, zbytek se podle rozkazu doplní nebo vymění
  const into = (id, steps) => {
    if (add(id)) return fullList(sim, d, id, steps[0]).push(...steps), d.units[id];
    const n = fresh(id, steps), l = fullList(sim, d, id);
    if (!n.all) { const kept = [...n.kept]; d.units[id] = l.filter(s => linked(s) || s.exc !== undefined || !bare(s) || (kept[0] === sign(s) && kept.shift())); }
    d.units[id].push(...n.rest); return d.units[id];
  };
  const plainList = (id, steps) => {
    if (d.raw[id] || remaining(sim, id).some(linked) && !d.units[id]) { into(id, steps); settle(d, id); return; }
    const old = add(id) ? d.units[id] ?? standing(sim, id) : [];
    if (steps.length) dropStill(old, steps[0]);
    d.units[id] = [...old, ...steps].slice(-14);
    if (!plan.solo?.includes(id) && !d.soft.includes(id)) d.soft.push(id);
  };
  for (const [id, u] of Object.entries(plan.units)) { // nikdo nejde sám za sebou ani za svou formací
    d.reactions[id] = u.reactions; const f = formOf(sim, d, id);
    u.steps = u.steps.filter(s => s.type !== 'follow_group' || (s.who.unit ? !f?.order.includes(s.who.unit) : !f || s.who.squad !== sq(id)));
    if (!u.steps.length) delete plan.units[id];
  }
  // nové formace: hned, nebo až po tom, co mají rozdělané; kroky z textu přijdou za ně
  for (const f of forms) {
    const said = f.order.filter(id => sim.byId[id].hp > 0), now = formOf(sim, d, said[0]);
    if (said.length < 2 || (f.derived && now)) { said.forEach(id => inForm.delete(id)); continue; }
    const g = headOf(sim, { shape: f.shape ?? now?.shape ?? 'column', order: said, head: f.head, spacing: spacingFrom(f.spacing, now?.spacing), slots: f.slots }), order = g.order, u = plan.units;
    if (order[0] !== said[0] && u[said[0]] && !plan.solo?.includes(said[0])) { u[order[0]] = u[said[0]]; delete u[said[0]]; } // kroky formace patří tomu, kdo ji vede
    const steps = id => plan.units[id]?.steps.filter(bare) ?? [];
    if (!pending(sim, d, order)) {
      const k = home(sim, d, order);
      const first = (plan.units[order[0]]?.steps ?? []).map(s => s.type);
      for (const id of order) { // členové se kryjí a čekají jen spolu s vedoucím; ostatní jejich kroky by formaci rozházely
        delete d.units[id]; const u = plan.units[id]; if (!u) continue;
        const cut = u.steps.findIndex(s => ['formation_follow', 'engage', 'move_to', 'flank', 'retreat_to'].includes(s.type)), l = plan.solo?.includes(id) || id === order[0] || !first.length ? u.steps : u.steps.slice(0, cut < 0 ? undefined : cut).filter(s => ['take_cover', 'wait_until'].includes(s.type) && first.includes(s.type));
        if (l.length) plainList(id, l);
      }
      quit(sim, d, order, k);
      for (const id of order) if (sq(id) !== k) d.assign[id] = k;
      Object.assign(part(d, k), { formation: g }, plan.units[order[0]] && !plan.solo?.includes(order[0]) ? { command: order[0] } : {});
      d.squad = k; continue;
    }
    const k = home(sim, d, order), key = ++sim.seq;
    letGo(sim, d, order, key, k);
    for (const id of order) {
      const mine = steps(id), n = add(id) ? { all: true, rest: mine } : mine.length ? fresh(id, mine) : { all: true, rest: [] }, l = fullList(sim, d, id);
      if (!n.all) { const kept = [...n.kept]; d.units[id] = l.filter(s => linked(s) || s.exc !== undefined || !bare(s) || (kept[0] === sign(s) && kept.shift())); }
      d.units[id].push(...(id === order[0] ? [] : n.rest.filter(s => ['take_cover', 'wait_until'].includes(s.type))), { type: 'form_up', key, f: g, after: g, squad: k, of: k }, ...(id === order[0] ? n.rest : []));
    }
    d.squad = k;
  }
  // ostatní: členové formace mají vlastní úkol jako odbočku, vedoucí vede celou formaci
  const out = {}, rest = Object.entries(plan.units).filter(([id]) => !inForm.has(id)), ready = new Set();
  for (const [id, u] of rest) if (formOf(sim, d, id) && u.steps.some(s => s.type === 'detach_from_formation')) (out[sq(id)] ??= []).push(id);
  for (const [k, ids] of Object.entries(out)) breakUp(sim, d, +k, ids);
  const gone = Object.values(out).flat(), names = rest.map(([id]) => id), solo = id => plan.solo?.includes(id) || d.cmd === id;
  const alike = (a, b) => sign(a) === sign(b) || (a.type === b.type && ['retreat_to', 'engage', 'hold_position'].includes(a.type));
  for (const [id, u] of rest) {
    const f = formOf(sim, d, id), k = sq(id), lead = f?.order[0];
    if (gone.includes(id)) { const l = u.steps.filter(bare); if (d.raw[id]) { d.units[id].push(...l); settle(d, id); } else d.units[id] = l.length ? l : [{ type: 'hold_position' }]; continue; }
    if (!f) { plainList(id, u.steps); continue; }
    if (ready.has(k)) continue;
    ready.add(k);
    const mates = names.filter(o => o !== lead && f.order.includes(o) && !gone.includes(o)), text = o => JSON.stringify(plan.units[o]?.steps.filter(bare).map(sign));
    const leads = names.includes(lead) && (!solo(lead) || (!d.cmd && f.order.slice(1).every(o => text(o) === text(lead))));
    const theirs = leads ? plan.units[lead].steps.filter(bare) : [], tasks = {}; // tasks[i] = co kdo dělá sám před i-tým krokem formace
    for (const o of mates) {
      const mine = plan.units[o].steps.filter(bare);
      if (!leads) { const l = add(o) ? mine : fresh(o, mine).rest; if (l.length) (tasks[0] ??= {})[o] = l; continue; }
      const met = mine.some(s => theirs.some(q => alike(s, q))); let at = met || names.indexOf(o) < names.indexOf(lead) ? 0 : theirs.length;
      for (const s of mine) {
        const j = theirs.findIndex((q, i) => i >= at && alike(s, q));
        if (j >= 0) at = j + 1; // tohle dělá společně s formací
        else if (solo(o) || ['fire_at', 'take_cover', 'hide_in_bush', 'follow_group'].includes(s.type)) ((tasks[at] ??= {})[o] ??= []).push(s);
      }
    }
    if (!leads && names.includes(lead)) { const l = add(lead) ? plan.units[lead].steps.filter(bare) : fresh(lead, plan.units[lead].steps.filter(bare)).rest; if (l.length) (tasks[0] ??= {})[lead] = l; }
    if (leads) part(d, k).command = lead;
    for (const at in tasks) { // útok jen pro část formace nic neznamená, ostatní její úkoly platí
      for (const o in tasks[at]) { if (isHead(f, o)) continue; const l = tasks[at][o].filter((s, i, a) => !charge(s) && !(s.type === 'wait_until' && a[i - 1] && charge(a[i - 1]))); if (l.length === tasks[at][o].length) continue; mute.add(o); if (l.length) tasks[at][o] = l; else delete tasks[at][o]; }
      if (!Object.keys(tasks[at]).length) delete tasks[at];
    }
    const stops = Object.keys(tasks).map(Number).sort((a, b) => a - b), taken = new Set();
    if (leads) for (const at of stops) if (['take_cover', 'hide_in_bush'].includes(theirs[at]?.type) && f.order.slice(1).every(o => ['take_cover', 'hide_in_bush'].includes(tasks[at][o]?.at(-1)?.type))) { tasks[at][lead] = [theirs[at]]; taken.add(at); }
    if (leads && stops[0] !== 0) plainList(lead, theirs.slice(0, stops[0]));
    stops.forEach((at, i) => {
      errand(sim, d, formationOf(sim, d, k), tasks[at]); let next = theirs.slice(at + (taken.has(at) ? 1 : 0), stops[i + 1]);
      if (taken.has(at) && next[0]?.type === 'wait_until' && waitApart(sim, d, formationOf(sim, d, k), next[0])) next = next.slice(1);
      if (next.length) fullList(sim, d, lead).push(...next);
    });
  }
  for (const t of tails) { const f = forms[0] ?? selFormation(sim, d) ?? formationOf(sim, d); if (f) behind(sim, d, t.ids.filter(id => !f.order.includes(id)), sq(f.order[0]), t.gap); }
  for (const m of marches) {
    const lead = m.order?.[0] ?? Object.keys(plan.units)[0]; if (!lead) continue;
    part(d, sq(lead)).march = m;
  }
  d.sel = []; d.used = false;
  if (mute.size) d.muted = muteText(d, [...mute]);
}
// kdo jde navíc za formací, má to jako poslední krok
function behind(sim, d, ids, k, gap) {
  ids.forEach((id, i) => {
    const f = formOf(sim, d, id), step = { type: 'follow_group', who: { squad: k }, gap, ...(i ? { side: (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 } : {}) }, l = d.units[id] ?? standing(sim, id);
    const at = l.findLast(s => !ENDLESS.includes(s.type));
    if (at?.type === 'follow_group' && at.who.squad === k) { const i = l.lastIndexOf(at); if (d.raw[id] || linkedNow(sim, d, id)) { const q = fullList(sim, d, id); q[q.findLastIndex(s => s.type === 'follow_group')] = { ...at, gap }; } else (d.units[id] = l)[i] = { ...at, gap }; return; }
    if (f) errand(sim, d, f, { [id]: [step] }); else addTo(sim, d, id, [step]);
  });
}
const linkedNow = (sim, d, id) => d.raw[id] || (!d.units[id] && remaining(sim, id).some(linked));
function addTo(sim, d, id, steps, all = false) {
  if (linkedNow(sim, d, id)) { fullList(sim, d, id, steps[0]).push(...steps); return; }
  const list = d.units[id] ??= standing(sim, id, all); // navazuje na to, co má bojovník rozdělané
  d.soft = d.soft.filter(x => x !== id);
  dropStill(list, steps[0]); // nový pokyn nahradí „stůj“
  list.push(...steps);
}

const ENDLESS = ['hold_position', 'ambush_in_bush'];
const sign = s => JSON.stringify([s.type, s.feature, s.side, s.target, s.point, s.until?.event, s.who, s.until?.event === 'after_seconds' ? s.until.value : undefined]);
const whole = (f, sel) => !!f && f.order.every(id => sel.includes(id) || (id === f.chief && sel.length > 0)); // bez čela, které je zrovna pryč, je to pořád celá formace

export function toggle(sim, d, id) {
  if (sim.byId[id].hp <= 0) return;
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; d.msg = id === d.cmd ? '' : `V téhle pauze velíš jen sobě (${NAMES[d.cmd]}). Ostatní plní, co mají.`; return; }
  // po vydaném pokynu začíná nový výběr, jen k celé označené formaci se další bojovník přidává
  if (d.used && !(!d.sel.includes(id) && formed(sim, d).some(k => whole(formationOf(sim, d, k), d.sel)))) d.sel = [];
  d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : [...d.sel, id];
  if (d.sel.length) d.squad = squadOf(sim, d, d.sel.includes(id) ? id : d.sel.at(-1));
  d.used = false; d.msg = '';
}

const groupIds = (sim, d, k) => { const f = formationOf(sim, d, k), order = f ? numbers(f) : []; return [...order, ...inSquad(sim, d, k).filter(id => !order.includes(id))]; };
export function selectAll(sim, d, every = false) {
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; return; }
  d.sel = every ? [d.squad, ...usedSquads(sim, d).filter(k => k !== d.squad)].flatMap(k => groupIds(sim, d, k)) : groupIds(sim, d, d.squad);
  d.used = false; d.msg = '';
}

// each = úkol pro každého zvlášť (výstřel), i když je označená celá formace
function give(sim, d, steps, label, each = false) {
  if (!d.sel.length) { d.msg = 'Nejdřív vyber bojovníka (nahoře v kartě nebo ťuknutím na něj).'; return; }
  const ids = d.sel.filter(id => sim.byId[id].hp > 0), hush = l => d.quiet ? l.map(s => ({ ...s, peace: true })) : l;
  if (d.quiet && !each) {
    const f = formationOf(sim, d), one = new Set(ids.map(id => squadOf(sim, d, id))).size === 1, order = (d.march?.order.length ? d.march.order : ids).filter(id => sim.byId[id].hp > 0);
    const calm = ids.every(id => !linkedNow(sim, d, id) && d.units[id]?.length && d.units[id].every(s => s.peace));
    if (one && (calm || !pending(sim, d, ids))) { // hned: společná cesta s dočasnou formací
      if (whole(f, ids)) d.command = f.order[0];
      for (const id of ids) { d.units[id] = [...(d.units[id] ?? []).filter(s => s.peace), ...hush(steps)].slice(-14); d.soft = d.soft.filter(x => x !== id); }
      d.used = true; d.msg = `${whole(f, ids) ? 'Formace' : ids.map(id => NAMES[id]).join(', ')}: bez boje – ${label}`; return;
    }
    if (d.march && !d.cmd && order.length > 1) { // jako další kroky: seřadit na cestu, dojít, vrátit se k původní formaci
      const m = d.march, was = marked(sim, d, order).map(k => formationOf(sim, d, k)).find(q => whole(q, order));
      d.march = undefined;
      setFormation(sim, d, { shape: m.shape, order: [...order], spacing: m.spacing }); const k = d.squad;
      addTo(sim, d, order[0], hush(steps), true);
      const extra = was ? order.filter(id => !was.order.includes(id)) : [];
      if (!was) breakUp(sim, d, k); else { if (extra.length) breakUp(sim, d, k, extra); setFormation(sim, d, was, k); }
      d.used = true; d.msg = `Bez boje ve společné formaci – ${label} (další krok)`; return;
    }
  }
  const later = pending(sim, d, ids), full = each ? [] : formed(sim, d).filter(k => whole(formationOf(sim, d, k), ids)), heads = full.map(k => formationOf(sim, d, k).order[0]);
  const inFull = id => full.some(k => formationOf(sim, d, k).order.includes(id)), rest = ids.filter(id => !inFull(id));
  const alone = ['engage', 'hold_position'].includes(steps[0]?.type) || (steps[0]?.type === 'wait_until' && rest.some(id => !formOf(sim, d, id) && ['engage', 'hold_position'].includes((d.units[id] ?? remaining(sim, id)).at(-1)?.type))); // útočí a brání každý sám za sebe, nejde za formací
  const tail = !alone && full.length === 1 && rest.length && rest.every(id => !formOf(sim, d, id)) && !each && steps[0].type !== 'follow_group' && !d.quiet;
  const goers = tail ? heads : [...heads, ...rest], tasks = {};
  const apart = steps[0]?.type === 'wait_until' ? heads.filter(id => waitApart(sim, d, formOf(sim, d, id), hush(steps)[0])) : [];
  goers.forEach((id, i) => {
    if (apart.includes(id)) { part(d, squadOf(sim, d, id)).command = id; return; }
    const off = i ? (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 * (full.length > 1 ? 3 : 1) : 0, f = formOf(sim, d, id);
    const mine = hush(typeof steps === 'function' ? steps(id) : steps).map(s => ({ ...s, ...(s.point ? { point: { x: s.point.x + off, z: s.point.z }, ...(off ? { core: s.point } : {}) } : {}), ...(s.type === 'follow_group' && off ? { side: off } : {}) }));
    if (f && !heads.includes(id)) { (tasks[squadOf(sim, d, id)] ??= {})[id] = mine; return; }
    if (f) {
      part(d, squadOf(sim, d, id)).command = id;
      // rozdělané úkoly členů se nemažou, formace na ně počká
      if (f.order.some(o => o !== id && !d.raw[o] && remaining(sim, o).some(s => s.type !== 'formation_follow'))) fullList(sim, d, id);
      for (const o of f.order) if (o !== id && !d.raw[o]) delete d.units[o];
      d.soft = d.soft.filter(o => !f.order.includes(o));
    }
    addTo(sim, d, id, mine, !!f);
  });
  for (const k in tasks) errand(sim, d, formationOf(sim, d, +k), tasks[k]);
  if (tail) behind(sim, d, rest, full[0], d.gap);
  d.used = true;
  const who = [...full.map(k => formed(sim, d).length > 1 ? `Formace ${SQUADS[k]}` : 'Formace'), ...(tail ? [] : rest.map(id => NAMES[id]))].join(', ');
  d.msg = `${who}: ${d.quiet ? 'bez boje – ' : ''}${label}${tail ? ` · ${rest.map(id => NAMES[id]).join(', ')} půjde ${d.gap} m za ní` : ''}${later ? ' (další krok)' : ''}`;
}

// Ovály kolem formací všech oddílů; první je ta z právě otevřeného
export function ovals(sim, d) {
  return [...new Set([d.squad, ...usedSquads(sim, d)])].flatMap(k => {
    const f = formationOf(sim, d, k); if (!f) return [];
    const away = sim.byId[f.order[0]].squad === k && awayIn(sim, k) === f.order[0];
    return [{ ...oval((l => l.length ? l : f.order)(f.order.filter((id, i) => !(away && !i) && !busyAlone(sim, id))).map(id => sim.byId[id])), squad: k, selected: whole(f, d.sel) }];
  });
}
// jak teď tým vypadá i s rozpracovaným rozkazem (pro AI)
export const groups = (sim, d) => usedSquads(sim, d).map(k => { const f = formationOf(sim, d, k); return { group: SQUADS[k], members: groupIds(sim, d, k), formation: f && { shape: f.shape, order: f.order, spacing: f.spacing } }; });
export const formationCircle = (sim, d) => ovals(sim, d).find(o => o.squad === d.squad) ?? null;

// Za kým jde vybraná skupina: vybírá se cíl a vzdálenost, platí až po potvrzení
function followTarget(sim, d, who) {
  const F = d.follow;
  if (who.unit && F.ids.includes(who.unit)) { d.msg = 'Nikdo nemůže jít sám za sebou. Vyber někoho jiného.'; return; }
  if (who.squad !== undefined && everyone(sim).filter(id => squadOf(sim, d, id) === who.squad).every(id => F.ids.includes(id))) { d.msg = 'To je oddíl, který má jít. Vyber jiný.'; return; }
  F.who = who; d.msg = '';
}
const whoName = who => who.unit ? NAMES[who.unit] : `oddíl ${SQUADS[who.squad]}`;
// kdo (i přes prostředníky) jde za kým – kruh by nikam nedošel
function leadsBack(sim, d, who, ids, depth = 0) {
  if (depth > 9) return true;
  const front = who.unit ? [who.unit] : everyone(sim).filter(id => squadOf(sim, d, id) === who.squad);
  if (front.some(id => ids.includes(id))) return !who.squad && who.unit ? true : front.every(id => ids.includes(id)) || ids.includes(front[0]);
  return front.some(id => (d.units[id] ?? remaining(sim, id)).some(s => s.type === 'follow_group' && leadsBack(sim, d, s.who, ids, depth + 1)));
}

export function tap(sim, d, hit) {
  snap(d);
  if (d.follow) { // vybírá se, za kým jít
    if (hit.unit) return followTarget(sim, d, { unit: hit.unit });
    if (hit.formation !== undefined && hit.formation !== false) return followTarget(sim, d, { squad: hit.squad ?? d.squad });
    d.msg = 'Ťukni na bojovníka nebo do oválu formace, za kterou mají jít.'; return;
  }
  if (d.spot) { // nahlásit nepřítele v porostu, nebo tam vystřelit
    if (hit.feature?.type !== 'bush') { d.msg = 'Ťukni na keř, vysokou trávu nebo bambus.'; return; }
    const id = hit.feature.id, shoot = d.spot === 'shoot', aim = shoot && reach(sim, d); d.spot = null;
    if (!shoot) return mark(sim, d, id);
    const all = d.sel; d.sel = all.filter(q => WEAPONS[sim.byId[q].weapon].ranged);
    give(sim, d, [{ type: 'fire_at', feature: id }], `výstřel do: ${hit.feature.name}`, true); d.sel = all;
    const warn = shotWarnings(sim, aim.guns, hit.feature); if (warn.length) d.msg = `⚠ ${warn.join('. ')}. Nechceš-li to, dej ↶ Zpět.`; return;
  }
  if (hit.unit) return toggle(sim, d, hit.unit); // každé ťuknutí na člověka ho k označeným přidá (nebo odznačí)
  if (hit.formation && !d.sel.length && !d.cmd) { // do kolečka = celá formace, jen když není nikdo označený
    d.squad = hit.squad ?? d.squad;
    d.sel = [...(formationOf(sim, d)?.order ?? [])]; d.used = false; d.msg = 'Vybrána celá formace. Ťukni, kam má jít.';
    return;
  }
  if (hit.enemy && d.quiet) { d.msg = 'V režimu „Bez boje“ se neútočí. Ťukni na místo.'; return; }
  if (hit.enemy) return give(sim, d, [{ type: 'engage', target: hit.enemy }], `útok na nepřítele ${markNo(sim, hit.enemy)}`);
  const f = hit.feature;
  if (f?.type === 'boulder') return give(sim, d, [{ type: 'take_cover', feature: f.id }], `do krytu (${f.name})`);
  if (f?.type === 'bush') return give(sim, d, [{ type: 'hide_in_bush', feature: f.id }, ...(d.quiet ? [] : [{ type: 'ambush_in_bush' }])], `${d.quiet ? 'úkryt' : 'léčka'} (${f.name})`);
  if (f?.type === 'fort') return give(sim, d, [{ type: 'move_to', feature: f.id }], `obsadit: ${f.name}`);
  if (f) return give(sim, d, [{ type: 'move_to', feature: f.id }], f.name);
  if (hit.point) give(sim, d, [{ type: 'move_to', point: hit.point }], 'přesun na vybrané místo');
}

export function action(sim, d, name) {
  if (name === 'undo') {
    while (d.past.length && d.past.at(-1) === state(d)) d.past.pop();
    if (!d.past.length) { d.msg = 'Není co vracet.'; return; }
    Object.assign(d, { reactions: {}, soft: [] }, JSON.parse(d.past.pop())); d.used = false; d.msg = 'Poslední změna vrácena.'; return;
  }
  if (name.startsWith('open:')) { panel = panel === name.slice(5) ? '' : name.slice(5); return; }
  snap(d);
  if (['follow', 'shoot'].includes(name)) d.quiet = false; // tohle se bez boje nedělá
  const hot = marked(sim, d), f = hot.length ? formationOf(sim, d, hot[0]) : null;
  if (hot.length) d.squad = hot[0];
  if (name === 'spot') { d.spot = d.spot === 'mark' ? null : 'mark'; d.msg = d.spot ? 'Ťukni na porost, ve kterém je podle tebe nepřítel.' : ''; return; }
  if (name === 'shoot') {
    if (!d.sel.some(id => WEAPONS[sim.byId[id].weapon].ranged)) { d.msg = 'Nejdřív označ bojovníka se střelnou zbraní.'; return; }
    d.spot = d.spot === 'shoot' ? null : 'shoot'; d.msg = ''; return;
  }
  if (name === 'follow') {
    if (!d.sel.length) { d.msg = 'Nejdřív označ, kdo má jít. Potom vybereš, za kým.'; return; }
    d.follow = { ids: [...d.sel], who: null, gap: 4 }; d.msg = ''; return;
  }
  if (name === 'followno') { d.follow = null; d.msg = 'Výběr zrušen, nic se nemění.'; return; }
  if (name === 'unfollow') { // jen označení; za formaci odpovídá její vedoucí
    const ids = chasers(sim, d);
    if (!ids.length) { d.msg = 'Nikdo z označených za nikým nejde.'; return; }
    for (const id of ids) {
      if (linkedNow(sim, d, id)) { d.units[id] = fullList(sim, d, id).filter(s => s.type !== 'follow_group'); settle(d, id); }
      else { const l = (d.units[id] ?? standing(sim, id, true)).filter(s => s.type !== 'follow_group'); d.units[id] = l.length ? l : [{ type: 'hold_position' }]; const own = formOf(sim, d, id); if (own) part(d, squadOf(sim, d, id)).command = id; d.soft = d.soft.filter(x => x !== id); }
    }
    d.msg = `Následování zrušeno: ${ids.map(id => NAMES[id]).join(', ')}. Ostatní pokyny platí.`; return;
  }
  if (name === 'followless' || name === 'followmore') { d.follow.gap = Math.max(2, Math.min(12, d.follow.gap + (name === 'followmore' ? 1 : -1))); return; }
  if (name.startsWith('behind:')) { const v = name.slice(7); return followTarget(sim, d, ALLIES.includes(v) ? { unit: v } : { squad: +v }); }
  if (name === 'followok') {
    const { who, gap, ids } = d.follow;
    if (!who) { d.msg = 'Ještě vyber, za kým mají jít.'; return; }
    if (leadsBack(sim, d, who, ids)) { d.msg = `Nejde to: ${whoName(who)} už jde za nimi. Šli by dokola.`; return; }
    d.follow = null; d.sel = ids; d.used = false;
    return give(sim, d, [{ type: 'follow_group', who, gap }], `půjde za: ${whoName(who)}, ${gap} m`);
  }
  if (name === 'deselect') { d.sel = []; d.used = false; d.msg = 'Označení zrušeno. Dosavadní pokyny platí.'; return; }
  if (name === 'gapless' || name === 'gapmore') {
    d.gap = Math.max(2, Math.min(10, d.gap + (name === 'gapmore' ? 1 : -1)));
    for (const id of chasers(sim, d)) behind(sim, d, [id], (d.units[id] ?? remaining(sim, id)).findLast(s => s.type === 'follow_group').who.squad, d.gap);
    d.msg = `Odstup za formací ${d.gap} m`;
    return;
  }
  if (name === 'quiet') {
    d.quiet = !d.quiet; d.used = false;
    if (d.quiet && !d.sel.length) selectAll(sim, d, true);
    d.msg = d.quiet ? 'Bez boje: ťukni, kam mají dojít. Chceš-li pro tu cestu zvláštní formaci, vyber ji teď.' : 'Režim bez boje vypnut.';
    return;
  }
  if (name === 'skip' || name === 'fresh') { // vynechá právě plněný pokyn, nebo zahodí všechny
    let ids = d.sel.length ? [...d.sel] : living(sim, d);
    const f = ids.length ? formOf(sim, d, ids[0]) : null, all = whole(f, ids), lead = f?.order[0];
    if (name === 'skip' && (all || (f && ids.every(id => f.order.includes(id) && id !== lead && !(d.units[id] ?? standing(sim, id)).some(s => s.type !== 'formation_follow'))))) ids = [lead, ...ids.filter(id => !f.order.includes(id))];
    const done = [];
    for (const id of ids) {
      if (id === lead) part(d, squadOf(sim, d, id)).command = id;
      if (linkedNow(sim, d, id)) {
        const l = fullList(sim, d, id), walk = l[0]?.type === 'formation_follow' ? l[0] : null;
        if (name === 'fresh') { // společný krok s někým dalším zůstane, jinak by se rozpadl i jemu
          const shared = key => everyone(sim).some(o => !ids.includes(o) && listNow(sim, d, o).some(s => s.key === key));
          for (const s of l.filter(s => ['form_up', 'break_up'].includes(s.type) && !shared(s.key))) dropKey(sim, d, s.key);
          const keep = d.units[id].filter(s => ['form_up', 'break_up'].includes(s.type) || (s.type === 'signal' && shared(s.key))), head = formOf(sim, d, id)?.order[0], member = head && id !== head; // vedoucí jeho vlastní formace, ne té první označené
          d.units[id] = [...(walk ? [walk] : []), ...keep, ...(member && keep.length && keep.at(-1).type !== 'form_up' ? [{ type: 'formation_follow', leader: head }] : [])];
          if (!walk && !keep.length && member) d.units[id].push({ type: 'formation_follow', leader: head });
          settle(d, id); done.push(NAMES[id]); continue;
        }
        const first = l.find(s => !['formation_follow', 'signal', 'away'].includes(s.type));
        if (!first) continue;
        if (first.type === 'leave') { done.push(`${NAMES[id]} (vlastní úkol)`); d.units[id] = tidy(l.filter(s => s.exc !== first.exc)); settle(d, id); continue; }
        done.push(`${NAMES[id]} (${stepText(sim, first)})`);
        if (groupStep(first)) dropKey(sim, d, first.key); else { d.units[id] = l.filter(s => s !== first && !(first.type === 'hide_in_bush' && s === l[l.indexOf(first) + 1] && s.type === 'ambush_in_bush')); settle(d, id); }
        continue;
      }
      const list = d.units[id] ?? standing(sim, id, id === lead);
      if (!list.length) continue;
      const gone = name === 'skip' ? list.shift() : null;
      if (gone?.type === 'hide_in_bush' && list[0]?.type === 'ambush_in_bush') list.shift();
      if (name === 'fresh') list.length = 0;
      done.push(`${NAMES[id]}${gone ? ` (${stepText(sim, gone)})` : ''}`);
      d.units[id] = list.length ? list : [{ type: 'hold_position' }];
      d.soft = d.soft.filter(x => x !== id);
    }
    d.msg = !done.length ? name === 'skip' ? 'Tady není co přeskočit.' : 'Tady není co zahodit.' : name === 'skip' ? `Přeskočeno: ${done.join(', ')}. Pokračuje se dalším pokynem.` : `Dosavadní pokyny zahozeny: ${done.join(', ')}. Ťukni, co mají udělat místo nich.`;
    d.used = false;
    return;
  }
  if (name.startsWith('squad:')) { d.squad = +name.slice(6); d.sel = groupIds(sim, d, d.squad); d.used = false; d.msg = !d.sel.length ? `V oddílu ${SQUADS[d.squad]} teď nikdo není.` : formationOf(sim, d) ? `Označena formace oddílu ${SQUADS[d.squad]}.` : `Označen oddíl ${SQUADS[d.squad]}.`; return; }
  if (name.startsWith('move:')) { // přesun označených; „new“ = nový oddíl
    if (!d.sel.length) { d.msg = 'Nejdřív vyber, koho chceš přesunout.'; return; }
    moveTo(sim, d, [...d.sel], name === 'move:new' ? newSquad(sim, d) : +name.slice(5)); d.used = false; return;
  }
  if ((['attack', 'hold', 'rocks'].includes(name) || name.startsWith('wait:'))) d.quiet = !!d.only && d.quiet;
  if (d.quiet && SHAPES[name]) {
    if (d.sel.length < 2) { d.msg = `Na tvar ${SHAPES[name].name} vyber aspoň dva bojovníky v pořadí, v jakém mají jít.`; return; }
    d.march = { shape: name, order: [...d.sel], spacing: d.march?.spacing ?? f?.spacing ?? 1.7 };
    d.used = false;
    d.msg = `Jen pro tuto cestu ${SHAPE[name]}: ${d.sel.map((id, i) => `${i + 1}. ${NAMES[id]}`).join(', ')}. Teď ťukni na cíl.`;
    return;
  }
  if (d.quiet && ['wider', 'tighter'].includes(name)) {
    d.march ??= { shape: 'column', order: [], spacing: f?.spacing ?? 1.7 };
    d.march.spacing = gapStep(d.march.spacing, name === 'wider');
    d.msg = `Rozestupy na cestě ${d.march.spacing} m`;
    return;
  }
  if (name === 'attack') { // celé formace a ti, kdo v žádné nejsou
    const all = d.sel, part = all.filter(id => { const g = formOf(sim, d, id); return g && !whole(g, all) && !isHead(g, id); });
    if (part.length && part.length === all.length) { d.msg = muteText(d, part); return; }
    d.sel = all.filter(id => !part.includes(id)); give(sim, d, [{ type: 'engage', target: 'nearest' }], 'útok na nejbližšího'); d.sel = all;
    if (part.length) d.msg += `. ${muteText(d, part)}`;
  }
  else if (name === 'hold') give(sim, d, [{ type: 'hold_position', guard: true }], 'bránit místo');
  else if (name.startsWith('wait:after_seconds:')) { const n = seconds(name.slice(19)); if (!n) { d.msg = 'Napiš, kolik sekund se má čekat, třeba 2,5.'; return; } d.secs = n; give(sim, d, [{ type: 'wait_until', until: { event: 'after_seconds', value: n } }], `čekat ${secText(n)}, pak další pokyn`); }
  else if (name.startsWith('wait:')) give(sim, d, [{ type: 'wait_until', until: { event: name.slice(5) } }], `${WAITS[name.slice(5)].toLowerCase()}, pak další pokyn`);
  else if (name === 'rocks') { // nejbližší úkryty na naší straně, za každý nejvýš dva
    const rocks = sim.world.features.filter(q => q.type === 'boulder' && q.side === 'south'), ids = d.sel.filter(id => sim.byId[id].hp > 0), took = {}, plan = {};
    if (!rocks.length) { d.msg = 'Na naší straně žádný úkryt není.'; return; }
    for (const id of everyone(sim)) if (!ids.includes(id)) { const f = d.units[id]?.findLast(s => s.type === 'take_cover')?.feature ?? sim.byId[id].hide?.id; if (f) took[f] = (took[f] ?? 0) + 1; }
    const left = [...ids], far = (id, q) => Math.hypot(sim.byId[id].x - q.x, sim.byId[id].z - q.z);
    while (left.length) { // vždy nejkratší cesta ze všech, ať se nikdo nekříží
      const room = Math.max(2, 1 + Math.min(...rocks.map(q => took[q.id] ?? 0))), [id, q] = left.flatMap(id => rocks.filter(q => (took[q.id] ?? 0) < room).map(q => [id, q])).sort((a, b) => far(...a) - far(...b))[0];
      plan[id] = q; took[q.id] = (took[q.id] ?? 0) + 1; left.splice(left.indexOf(id), 1);
    }
    give(sim, d, id => [{ type: 'take_cover', feature: plan[id].id }], 'schovat za úkryty u nás', true);
  }
  else if (name === 'reset') Object.assign(d, { units: {}, per: {}, assign: {}, reactions: {}, soft: [], raw: {}, follow: null, marks: [], spot: null, sel: d.cmd ? [d.cmd] : [], used: false, squad: 0, msg: 'Vše smazáno, platí dosavadní rozkazy.' });
  else if (SHAPES[name]) {
    const ids = d.sel.length >= 2 && (!d.used || !f || whole(f, d.sel)) ? d.sel : f?.order ?? d.sel;
    if (ids.length < 2) { d.msg = `Na tvar ${SHAPES[name].name} vyber aspoň dva bojovníky v pořadí, v jakém mají jít.`; return; }
    const later = setFormation(sim, d, { shape: name, order: [...ids], spacing: f?.spacing ?? 1.7 });
    d.sel = [...ids]; d.used = false;
    d.msg = `${SHAPE[name]}: ${ids.map((id, i) => `${i + 1}. ${NAMES[id]}`).join(', ')}${later ? ' – až dodělají, co mají teď' : ''}. Teď ťukni, kam má formace jít.`;
  } else if (name === 'wider' || name === 'tighter') {
    if (!f) { d.msg = 'Rozestupy jdou měnit jen ve formaci.'; return; }
    const spacing = gapStep(f.spacing, name === 'wider');
    const later = setFormation(sim, d, { ...f, spacing }, hot[0]);
    d.msg = `Rozestupy ${spacing} m${later ? ' (další krok)' : ''}`;
  } else if (name === 'detach') {
    const out = f ? d.sel.filter(id => f.order.includes(id)) : [];
    if (!out.length) { d.msg = 'Vyber člena formace, kterého chceš oddělit.'; return; }
    if (out.length === f.order.length) { d.msg = 'Vyber jen ty, které chceš oddělit, ne celou formaci.'; return; }
    const later = breakUp(sim, d, hot[0], out), names = out.map(id => NAMES[id]).join(', ');
    d.sel = out; d.squad = squadOf(sim, d, out[0]); d.used = false;
    d.msg = later ? `${names}: oddělí se, až formace dodělá, co má. Ťukni, kam potom.` : `${names} mimo formaci. Ťukni, kam má jít.`;
  } else if (name === 'disband') {
    if (!f) { d.msg = 'Označ formaci, kterou chceš rozpustit.'; return; }
    const later = hot.map(k => breakUp(sim, d, k)).some(Boolean);
    d.msg = `${hot.map(k => `Formace ${SQUADS[k]}`).join(', ')}: ${later ? 'rozpustí se, až dodělá, co má.' : 'rozpuštěna.'}`;
  }
}

// kdo z označených (u celé formace její vedoucí) má v seznamu následování
function chasers(sim, d) {
  const full = formed(sim, d).map(k => formationOf(sim, d, k)).filter(f => whole(f, d.sel));
  return d.sel.filter(id => !full.some(f => f.order.includes(id) && f.order[0] !== id) && (d.units[id] ?? remaining(sim, id)).some(s => s.type === 'follow_group'));
}

export const seconds = t => { const n = Math.round(parseFloat(String(t).replace(',', '.')) * 10) / 10; return n >= 0.1 && n <= 300 ? n : null; };
export const secText = n => `${String(n).replace('.', ',')} s`;
const featureName = (sim, id) => sim.world.features.find(f => f.id === id)?.name ?? 'místo';
function stepText(sim, s) {
  if (s.type === 'formation_follow') return 'jde s formací';
  if (s.type === 'form_up') return `utvoří ${SHAPE[s.f.shape]} (${s.f.order.length}, ${s.f.spacing} m)`;
  if (s.type === 'break_up') return s.of === undefined ? `do oddílu ${SQUADS[s.squad]}` : s.squad !== undefined ? 'oddělí se' : 'rozpustí formaci';
  if (s.type === 'fire_at') return s.feature ? `vystřelí do: ${featureName(sim, s.feature)}` : 'vystřelí do nejbližšího porostu';
  if (s.type === 'follow_group') return s.who.unit ? `jde za: ${NAMES[s.who.unit]} (${s.gap} m)` : `jde za oddílem ${SQUADS[s.who.squad]} (${s.gap} m)`;
  if (s.peace) return `bez boje ${stepText(sim, { ...s, peace: false })}`;
  if (s.type === 'move_to') return s.feature ? `jde na: ${featureName(sim, s.feature)}` : 'jde na bod na mapě';
  if (s.type === 'take_cover') return s.feature ? `kryje se: ${featureName(sim, s.feature)}` : 'kryje se';
  if (s.type === 'hide_in_bush') return s.feature ? `schová se: ${featureName(sim, s.feature)}` : 'schová se v porostu';
  if (s.type === 'ambush_in_bush') return 'číhá';
  if (s.type === 'hold_position') return s.guard ? 'brání místo' : 'drží';
  if (s.type === 'wait_until' && s.until?.event === 'after_seconds') return `čeká ${secText(s.until.value ?? 3)}`;
  if (s.type === 'wait_until') return (WAITS[s.until?.event] ? WAITS[s.until.event][0].toLowerCase() + WAITS[s.until.event].slice(1) : null) ?? { all_allies_in_position: 'čeká na ostatní', target_reloading: 'čeká, až nabíjí' }[s.until?.event] ?? 'čeká';
  if (s.type === 'engage') return sim.byId[s.target] ? `útočí na ${markNo(sim, s.target)}` : s.target === 'shooter' ? 'útočí na střelce' : 'útočí';
  return { flank: `obchází ${s.side === 'right' ? 'zprava' : 'zleva'}`, retreat_to: 'ustupuje', shield_wall: 'staví štítovou hradbu', aim_and_fire: 'střílí', protect_ally: `chrání: ${NAMES[s.ally] ?? ''}`, feint_and_retreat: 'předstírá ústup', detach_from_formation: 'oddělí se' }[s.type] ?? s.type;
}

// popis celého konceptu, i když je rozdělený na oddíly
export function describeAll(sim, d) {
  const at = d.squad, used = d.cmd ? [at] : usedSquads(sim, d);
  const out = used.flatMap(k => { const l = describe(sim, d, k); return used.length > 1 ? [`Oddíl ${SQUADS[k]} – ${l.join('; ')}`] : l; });
  if (d.marks.length) out.push(`❗ Nepřítel nahlášen: ${d.marks.map(id => featureName(sim, id)).join(', ')}`);
  return out;
}
const HIDDEN = ['signal', 'leave', 'away'];

// Co má bojovník udělat. Rozkaz celé formace je napsaný jen u toho v čele („formace A jde na…“), ostatní jdou s ní.
function told(sim, d, id, k, f) {
  const full = listNow(sim, d, id), p = d.per[k] ?? {}, n = f ? f.order.indexOf(id) : -1, all = (q, text) => `formace ${SQUADS[q]} ${text}`, list = l => l.map(s => stepText(sim, s)).join(' → ');
  if (d.raw[id] || full.some(linked)) { // formace vzniká nebo se mění až cestou: u každého kroku je jasné, jestli ho dělá sám, nebo s celou formací
    const from = d.assign[id] ?? sim.byId[id].squad ?? 0, set = d.per[from]?.formation, was = set === undefined ? formationIn(sim, from) : set === 'none' ? null : set; let lead = was?.order[0] === id ? from : null, last = null;
    const out = tidy(full).filter(s => !HIDDEN.includes(s.type)).map(s => {
      const group = s.type === 'form_up' || s.type === 'break_up', own = group || s.own || s.rejoin || s.type === 'formation_follow', q = own ? null : lead, text = s.rejoin ? 'zpět k formaci' : (s.own ? 'sám: ' : '') + stepText(sim, s), named = q !== null && q !== last ? all(q, text) : text;
      last = q; if (group) lead = s.after?.order[0] === id ? s.of : null; return named;
    });
    return `${out.join(' → ') || 'drží'}${d.raw[id] ? '' : ' (platí dál)'}`;
  }
  if (p.march?.order.includes(id) && d.units[id]) return `${list(d.units[id])} (${SHAPE[p.march.shape]} jen na cestu)`;
  if (n > 0 && !d.units[id]) return `${f.order[0] !== p.command && d.units[f.order[0]] ? 'zůstává s formací' : 'jde s formací'} (${SHAPE[f.shape]}, ${f.spacing} m)`;
  const rest = d.units[id] ? [] : standing(sim, id), alone = d.units[id] && (n > 0 || (n === 0 && p.command !== id)); // z formace si jen odskočí a vrátí se
  const text = d.units[id] ? list(d.units[id]) + (alone ? ' → zpět do formace' : '') : rest.length ? `${list(rest)} (platí dál)` : `beze změny (${anon(sim, sim.byId[id].status)})`;
  return n === 0 && !alone ? all(k, text) : text;
}
// Jeden řádek za každého bojovníka oddílu: { id, name, text }
function orderRows(sim, d, k) {
  const f = formationOf(sim, d, k), march = d.per[k]?.march;
  return (d.cmd === null || d.cmd === undefined ? groupIds(sim, d, k) : [d.cmd]).map(id => {
    const n = f ? f.order.indexOf(id) : -1, no = n >= 0 ? numbers(f).indexOf(id) : d.units[id] && march ? march.order.indexOf(id) : -1;
    return { id, name: `${no >= 0 ? `${no + 1}. ` : ''}${NAMES[id]}${n === 0 ? ', v čele' : ''}`, text: told(sim, d, id, k, f) };
  });
}
export const describe = (sim, d, k = d.squad) => orderRows(sim, d, k).map(r => `${r.name}: ${r.text}`);
// Písmeno oddílu, u formace i její tvar
const tagOf = (sim, d, k) => { const g = formationOf(sim, d, k); return `${SQUADS[k]}${g ? ` ${SHAPES[g.shape].icon}` : ''}`; };
// Část „Rozkazy“, stejná v „Psát“ i v „Klikat na mapě“: každý bojovník, vlevo jeho oddíl, vpravo co má dělat
export function ordersHtml(sim, d) {
  const team = { ...d, cmd: null }, rows = usedSquads(sim, d).flatMap(k => orderRows(sim, team, k).map(r => `<li><b class="sq">${tagOf(sim, d, k)}</b><span><b>${r.name}:</b> ${r.text}</span></li>`));
  return `<div class="orders"><b class="small">📜 Rozkazy</b><ul class="small">${rows.join('')}${d.marks.length ? `<li>❗ Nepřítel nahlášen: ${d.marks.map(id => featureName(sim, id)).join(', ')}</li>` : ''}</ul></div>`;
}

// Dostřel označených střelců při „Vystřelit do porostu“: kruh leží kolem místa, odkud budou střílet (konec jejich naplánované cesty)
export const shooters = (sim, d) => d.sel.filter(id => WEAPONS[sim.byId[id].weapon].ranged);
const shotHint = (sim, d) => {
  const guns = shooters(sim, d), flat = [...new Set(guns.map(id => sim.byId[id].weapon).filter(k => !WEAPONS[k].arc))].map(k => WEAPONS[k].name);
  return guns.length ? `Kruh = dostřel: ${guns.map(id => `${NAMES[id]} ${Math.round(WEAPONS[sim.byId[id].weapon].range * SHOT)} m`).join(', ')}. Ťukni na porost: zelený je v dostřelu${guns.length > 1 ? ', žlutý jen pro někoho' : ''}, k oranžovému by museli dojít.${flat.length ? ` ${flat.join(' a ')} nestřílí přes objekty (balvan, zeď, kopec).` : ''}` : 'Označ bojovníka se střelnou zbraní.';
};
export function reach(sim, d) {
  if (d.spot !== 'shoot') return null;
  const all = routes(sim, d, false), guns = shooters(sim, d).map(id => {
    const f = formationOf(sim, d, squadOf(sim, d, id)), head = f?.order.includes(id) && !d.units[id] ? f.order[0] : id, r = all.find(q => q.id === (d.units[head] ? head : id)), p = d.units[head] ? r.pts.at(-1) : sim.byId[id], w = WEAPONS[sim.byId[id].weapon];
    return { id, x: p.x, z: p.z, r: w.range * SHOT, arc: !!w.arc, moved: !!d.units[head] };
  });
  const goals = sim.world.features.filter(f => f.type === 'bush').map(f => ({ id: f.id, x: f.x, z: f.z, radius: f.radius, ok: guns.filter(g => Math.hypot(g.x - f.x, g.z - f.z) <= g.r).length, all: guns.length }));
  return { guns, goals };
}
// Kdo na vybraný porost nedostřelí nebo mu něco stojí v cestě
function shotWarnings(sim, list, f) {
  return list.map(g => {
    const far = Math.hypot(g.x - f.x, g.z - f.z) - g.r, rock = blockedBy(sim, g, f, g.arc), hill = !g.arc && terrainBlocked(sim, g, f), name = `${NAMES[g.id]} (${WEAPONS[sim.byId[g.id].weapon].name})`;
    const stop = rock ? `v cestě stojí ${rock.feature.name}` : hill ? 'v cestě je kopec nebo zeď' : '';
    return far > 0.5 ? `${name} tam nedostřelí a popojde asi o ${Math.ceil(far)} m dopředu${stop ? `, navíc ${stop}` : ''}` : stop ? `${name}: ${stop}, popojde, dokud neuvidí` : '';
  }).filter(Boolean);
}

// Trasy pro vykreslení: skutečná cesta po mapě přes všechny naplánované body
export function routes(sim, d, briefing) {
  return everyone(sim).map(id => {
    const f = formationOf(sim, d, squadOf(sim, d, id)), u = sim.byId[id], planned = !!d.units[id];
    const steps = d.units[id] ?? (f && f.order.indexOf(id) > 0 ? [] : standing(sim, id));
    const pts = [{ x: u.x, z: u.z }], stops = [];
    for (const s of steps) {
      let p = s.point;
      if (s.type === 'follow_group') { const t = s.who.unit ?? everyone(sim).find(o => squadOf(sim, d, o) === s.who.squad); if (t) p = sim.byId[t]; }
      const ft = s.feature && sim.world.features.find(x => x.id === s.feature);
      if (ft) p = { x: ft.x, z: ft.type === 'bridge' || ft.type === 'ford' ? sim.world.riverZ(ft.x) : ft.z };
      const foe = s.type === 'engage' && sim.byId[s.target];
      if (foe && foe.hp > 0 && seenByTeam(sim, foe, briefing)) p = foe;
      if (!p) continue;
      pts.push(...findPath(sim.grid, pts.at(-1), p));
      stops.push(pts.at(-1));
    }
    return { id, pts, stops, planned };
  });
}

let panel = ''; // který díl karty je rozbalený (pamatuje se mezi pauzami)
export function cardHtml(sim, d, first) {
  const hot = marked(sim, d), f = hot.length ? formationOf(sim, d, hot[0]) : null, used = usedSquads(sim, d), chase = chasers(sim, d);
  if (chase.length) d.gap = (d.units[chase[0]] ?? remaining(sim, chase[0])).findLast(s => s.type === 'follow_group').gap;
  const chip = id => {
    const i = d.sel.indexOf(id);
    return `<button data-pick="${id}" class="u-${id}${i >= 0 ? ' on' : ''}">${i >= 0 && d.sel.length > 1 ? `<b>${i + 1}.</b> ` : ''}${NAMES[id]}</button>`;
  };
  const b = (a, t, on) => `<button data-act="${a}"${on ? ' class="on"' : ''}>${t}</button>`;
  const tag = k => tagOf(sim, d, k);
  if (d.follow) {
    const F = d.follow, on = w => F.who && (w.unit ? F.who.unit === w.unit : F.who.squad === w.squad);
    const groups = used.filter(k => inSquad(sim, d, k).some(id => !F.ids.includes(id)));
    return `<p><b>Kdo jde:</b> ${F.ids.map(id => NAMES[id]).join(', ')}</p><p class="small hint">${d.msg || 'Vyber, za kým: tady, nebo ťuknutím na mapě.'}</p>
      <div class="chips"><span class="small">Za oddílem</span>${groups.map(k => b('behind:' + k, tag(k), on({ squad: k }))).join('')}</div>
      <div class="chips"><span class="small">Za bojovníkem</span>${everyone(sim).filter(id => !F.ids.includes(id)).map(id => b('behind:' + id, NAMES[id], on({ unit: id }))).join('')}</div>
      <div class="chips"><span class="small">Vzdálenost ${F.gap} m</span>${b('followless', '− blíž')}${b('followmore', '+ dál')}</div>
      <button class="seal" data-act="followok">✓ Potvrdit${F.who ? `: jít za ${F.who.unit ? NAMES[F.who.unit] : 'oddílem ' + SQUADS[F.who.squad]}` : ' následování'}</button><button class="shout" data-act="followno">Zrušit</button>`;
  }
  // hlavní možnosti jsou vidět pořád, otevřený díl se ukáže jako okno pod nimi
  const menu = (hint, main, parts) => {
    const list = parts.filter(p => p && p[2]), now = list.find(p => p[0] === panel);
    return `<p class="small hint">${d.msg || (d.spot === 'shoot' ? shotHint(sim, d) : hint)}</p><div class="chips">${main}${list.map(([k, t]) => b('open:' + k, `${k === now?.[0] ? '▾' : '▸'} ${t}`, k === now?.[0])).join('')}</div>${now ? `<div class="drawer">${now[2]}</div>` : ''}`;
  };
  const row = (...l) => `<div class="chips">${l.join('')}</div>`;
  const waits = ['any_fires', 'enemy_fires', 'ally_fires', 'enemy_near', 'enemy_fires_or_near'].map((e, i) => b('wait:' + e, ['na výstřel', 'na výstřel nepřítele', 'na výstřel spolubojovníka', 'dokud nebude nepřítel skoro na dosah', 'na výstřel nepřítele nebo dokud nebude skoro na dosah'][i])).join('') + `<span class="secs">Čekat <input id="secs" inputmode="decimal" maxlength="5" value="${String(d.secs ?? 3).replace('.', ',')}" aria-label="Kolik sekund čekat"> s <button data-secs>+ Přidat</button></span>`;
  const main = [b('undo', '↶ Zpět'), b('reset', '🔄 Smazat změny'), b('skip', '⏭ Přeskočit pokyn'), b('fresh', '✂ Zahodit dosavadní'), b('attack', '⚔ Útok'), b('hold', '✋ Drž'), b('rocks', '🪨 Schovat za úkryty u nás'), b('quiet', '🏃 Bez boje na místo', d.quiet),
    b('follow', '👣 Jít za…'), chase.length ? b('unfollow', '✖ Zrušit následování') + `<span class="small gap">Odstup ${d.gap} m</span>${b('gapless', '− blíž')}${b('gapmore', '+ dál')}` : '',
    b('shoot', '🏹 Vystřelit do porostu', d.spot === 'shoot'), b('spot', `❗ Tady je nepřítel (${Math.max(0, suspectsLeft(sim) - d.marks.length)}×)`, d.spot === 'mark')].join('');
  const orders = ordersHtml(sim, d);
  if (d.cmd) return `<div class="chips">${chip(d.cmd)}</div>
    ${menu('Velíš jen sobě. Ťukni na mapu, nebo vyber pokyn.', main + (formOf(sim, d, d.cmd) && !d.quiet ? b('detach', 'Oddělit se') : ''), [['wait', '⏳ Čekat', row(waits)]])}
    ${orders}
    <button class="seal stick" id="confirm">Potvrdit a pokračovat</button>`;
  // každá skupina má svůj řádek: písmeno označí celou skupinu
  const rowIds = k => { const f = formationOf(sim, d, k), g = f ? numbers(f) : []; return [...g, ...sim.lineup.filter(id => !g.includes(id) && groupIds(sim, d, k).includes(id))]; };
  const split = used.length > 1, seen = seenSquads(sim, d), rows = seen.map(k => `<div class="chips squads">${b('squad:' + k, `<b>${tag(k)}</b>`, used.includes(k) && inSquad(sim, d, k).every(id => d.sel.includes(id)))}${rowIds(k).map(chip).join('')}</div>`).join('') + `<div class="chips marks"><button data-all>Všichni</button>${d.sel.length ? b('deselect', '✕ Zrušit označení') : ''}</div>`; // vlastní řádek pod jmény, ať nepatří k žádné skupině
  const goal = d.sel.length && everyone(sim).length > 2 ? seen.filter(k => !d.sel.every(id => squadOf(sim, d, id) === k)) : [];
  const shift = d.sel.length ? `<div class="chips"><span class="small">Označené přesunout do</span>${goal.map(k => b('move:' + k, tag(k))).join('')}${b('move:new', '+ nový oddíl')}</div>` : '<p class="small hint">Nejdřív označ, koho chceš přesunout do jiného oddílu.</p>';
  const quick = Object.keys(SHAPES).filter(k => k !== 'custom').map(k => b(k, `${SHAPES[k].icon} ${SHAPES[k].name[0].toUpperCase()}${SHAPES[k].name.slice(1)}`, f?.shape === k)).join('');
  return `${rows}
    ${menu(d.sel.length ? 'Ťukni na mapu, kam mají jít, nebo vyber pokyn.' : 'Vyber bojovníky (v pořadí, v jakém půjdou).', main, [
    ['form', '▲ Formace', `<div class="chips">${quick}${d.quiet ? '' : '<button data-form>⛶ Okno formace</button>'}${f || d.quiet ? `${b('tighter', '− blíž')}${b('wider', '+ dál')}${d.quiet ? '' : b('detach', 'Oddělit') + b('disband', `Rozpustit${split ? ' ' + hot.map(k => SQUADS[k]).join(', ') : ''}`)}` : ''}</div>`],
    ['wait', '⏳ Čekat', row(waits)], ['squads', '⛺ Oddíly', shift]])}
    ${orders}
    <button class="seal stick" id="confirm">${first ? 'Do boje' : 'Potvrdit a pokračovat'}</button>`;
}
