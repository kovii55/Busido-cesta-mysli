// Rozkazy ťukáním do mapy: sestaví stejný plán jako parser nebo AI, jen přesně a bez psaní.
import { findPath } from './nav.js';
import { seenByTeam, markNo, anon, membersOf, formationIn, awayIn, spacingFrom, GAP_MIN, suspectsLeft, suspectLimit, WEAPONS } from './sim.js';
import { ALLIES, NAMES } from './plan.js';
import { SHAPES, SQUADS, oval } from './formations.js';

const SHAPE = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, `${v.name} ${v.icon}`]));
const squadOf = (sim, d, id) => d.assign[id] ?? sim.byId[id].squad ?? 0;
const everyone = sim => ALLIES.filter(id => sim.byId[id].hp > 0);
const living = (sim, d) => everyone(sim).filter(id => d.cmd ? id === d.cmd : squadOf(sim, d, id) === d.squad);

// Rozpracovaný rozkaz. Formace, vedení a doprovod má každý oddíl (squad) svoje.
export function newDraft(cmd = null, squad = 0) {
  const d = { cmd, squad, units: {}, per: {}, assign: {}, reactions: {}, soft: [], raw: {}, follow: null, marks: [], spot: null, quiet: false, gap: 3, sel: cmd ? [cmd] : [], used: false, msg: '' };
  for (const key of ['formation', 'march', 'command', 'tail', 'detached'])
    Object.defineProperty(d, key, { get() { return this.per[this.squad]?.[key]; }, set(v) { (this.per[this.squad] ??= {})[key] = v; } });
  return d;
}
// tlačítka blíž a dál: u těsných rozestupů jemnější krok
const gapStep = (v, up) => +Math.max(GAP_MIN, Math.min(4, v + (v < 1.7 || (!up && v <= 1.7) ? 0.2 : 0.5) * (up ? 1 : -1))).toFixed(1);
// Celý zbývající seznam kroků z dřívějška včetně chůze ve formaci
const remaining = (sim, id) => { const u = sim.byId[id]; return u.queue.slice(u.step).filter(s => !s.reaction).map(({ pick, attacking, ...s }) => s); };
const listNow = (sim, d, id) => d.raw[id] ? d.units[id] : d.units[id] ? [] : remaining(sim, id);
// Formace, jaká bude po provedení všech naplánovaných kroků; null = žádná
export function formationOf(sim, d) {
  let best = null;
  for (const id of everyone(sim)) if (squadOf(sim, d, id) === d.squad) for (const s of listNow(sim, d, id)) if (s.after !== undefined && (!best || s.key > best.key)) best = s;
  if (best) { const f = best.after, order = f?.order.filter(id => sim.byId[id].hp > 0) ?? []; return order.length > 1 ? { ...f, order } : null; }
  return d.formation === undefined ? (sim.squads ? formationIn(sim, d.squad) : sim.formation) : d.formation === 'none' ? null : d.formation;
}

// Bojovník přejde na úplný seznam: všechno, co má dělat, a za to se přidá společný krok
function fullList(sim, d, id) {
  if (!d.raw[id]) {
    const f = d.formation && d.formation !== 'none' ? d.formation : null, n = f ? f.order.indexOf(id) : -1;
    const own = d.command === id || d.soft.includes(id) ? d.units[id] : d.units[id]?.map(s => formationIn(sim, squadOf(sim, d, id))?.order[0] === id ? { ...s, own: true } : s);
    d.units[id] = [...(own ?? (n > 0 ? [] : remaining(sim, id))), ...(n > 0 ? [{ type: 'formation_follow', leader: f.order[0] }] : [])];
    d.raw[id] = true;
    d.soft = d.soft.filter(x => x !== id);
  }
  const list = d.units[id];
  while (ENDLESS.includes(list.at(-1)?.type)) list.pop();
  return list;
}
// „stůj“ uprostřed seznamu končí, jakmile za ním přijde další pokyn
const tidy = l => l.filter((s, i) => !ENDLESS.includes(s.type) || s.until || !l.slice(i + 1).some(q => q.type !== 'formation_follow'));
const settle = (d, id) => { if (d.raw[id] && !d.units[id].length) d.units[id].push({ type: 'hold_position' }); };
const groupStep = s => s.key !== undefined;
// má někdo z nich ještě něco rozdělaného?
function pending(sim, d, ids) {
  const f = formationOf(sim, d), all = f && ids.some(id => f.order.includes(id)) ? [...new Set([...ids, f.order[0]])] : ids;
  return all.some(id => d.raw[id] || remaining(sim, id).some(groupStep) || (d.units[id] ?? standing(sim, id, true)).some(s => !ENDLESS.includes(s.type)));
}
function dropKey(sim, d, key) { // společný krok zmizí všem, jinak by na sebe čekali
  for (const id of everyone(sim)) if (listNow(sim, d, id).some(s => s.key === key)) { fullList(sim, d, id); d.units[id] = d.units[id].filter(s => s.key !== key); settle(d, id); }
}

// Utvoření nebo změna formace: hned, když nikdo nic nedělá, jinak jako další krok všech členů
export function setFormation(sim, d, f) {
  const order = f.order;
  if (d.tail) { d.tail.ids = d.tail.ids.filter(id => !order.includes(id)); if (!d.tail.ids.length) d.tail = undefined; }
  if (!pending(sim, d, order)) {
    d.formation = f;
    for (const id of order.slice(1)) delete d.units[id];
    return false;
  }
  const last = order.map(id => listNow(sim, d, id).at(-1)), old = formationOf(sim, d);
  if (last.every(s => s?.type === 'form_up' && s.key === last[0].key) && last[0].f.order.length === order.length) { // jen úprava posledního kroku
    for (const id of order) { const l = fullList(sim, d, id); l[l.length - 1] = { ...l.at(-1), f, after: f }; }
    return true;
  }
  const key = ++sim.seq;
  for (const id of order) fullList(sim, d, id).push({ type: 'form_up', key, f, after: f });
  if (old && !order.includes(old.order[0]) && old.order.some(id => order.includes(id))) fullList(sim, d, old.order[0]).push({ type: 'signal', key });
  return true;
}
function breakUp(sim, d, ids = null) { // ids = jen oddělit, jinak rozpustit celou
  const f = formationOf(sim, d), order = f.order, lead = order[0], key = ++sim.seq;
  if (ids?.includes(lead)) { // odchází vedoucí: zbytek se seřadí za dalším
    const rest = order.filter(id => !ids.includes(id));
    if (rest.length > 1) { const g = { ...f, order: rest }; for (const id of rest) fullList(sim, d, id).push({ type: 'form_up', key, f: g, after: g }); for (const id of ids) fullList(sim, d, id).push(id === lead ? { type: 'signal', key } : { type: 'break_up', key }); return; }
    ids = null;
  }
  const rest = ids ? order.filter(id => !ids.includes(id)) : [], after = rest.length > 1 ? { ...f, order: rest } : null;
  if (rest.length < 2) ids = null;
  for (const id of ids ?? order) fullList(sim, d, id).push({ type: 'break_up', key, all: !ids && id === lead, after });
  if (ids) fullList(sim, d, lead).push({ type: 'signal', key, after });
}

export function buildPlan(d) {
  const parts = Object.entries(d.per), commands = parts.map(([, p]) => p.command), out = parts.flatMap(([, p]) => p.detached ?? []);
  const marchOf = p => p.march && Object.values(d.units).some(s => s.some(q => q.peace)) ? p.march : undefined;
  const plan = { suspects: d.marks, raw: Object.fromEntries(Object.keys(d.raw).map(id => [id, tidy(d.units[id])])), reactions: d.reactions, units: Object.fromEntries(Object.entries(d.units).filter(([id]) => !d.raw[id]).map(([id, steps]) => [id, { steps, reactions: d.reactions[id] ?? [] }])),
    solo: Object.keys(d.units).filter(id => !d.raw[id] && !commands.includes(id) && !out.includes(id) && !d.soft.includes(id)) };
  if (Object.keys(d.assign).length || parts.some(([k]) => k !== '0')) {
    plan.squads = Object.fromEntries(Object.entries(d.assign).map(([id, k]) => [id, SQUADS[k]]));
    plan.per = Object.fromEntries(parts.map(([k, p]) => [k, { formation: p.formation, march: marchOf(p), tail: p.tail }]));
  } else Object.assign(plan, { formation: d.formation, tail: d.tail, march: d.per[0] && marchOf(d.per[0]) });
  return plan;
}
export const isEmpty = d => !d.marks.length && !Object.keys(d.units).length && !Object.keys(d.assign).length && Object.values(d.per).every(p => p.formation === undefined && !p.tail);

// Co bojovníkovi ještě zbývá z dřívějších rozkazů – na to nové pokyny navazují
const INNER = ['pick', 'own', 'attacking', 'reaction', 'rejoin'];
export function standing(sim, id, whole = false) {
  const u = sim.byId[id], left = u.queue.slice(u.step), cut = left.findIndex(s => s.rejoin);
  const mine = whole && cut >= 0 ? left.slice(cut + 1) : cut >= 0 ? left.slice(0, cut) : left;
  return mine.filter(s => s.type !== 'formation_follow' && !s.reaction).map(s => Object.fromEntries(Object.entries(s).filter(([k]) => !INNER.includes(k))));
}

// Přidá do konceptu plán z textu (od AI nebo z češtiny)
// Hlášení „tady je nepřítel“: v konceptu se dá zrušit, po potvrzení se počítá
function mark(sim, d, id, only = false) {
  if (d.marks.includes(id)) { if (!only) { d.marks = d.marks.filter(x => x !== id); d.msg = 'Hlášení zrušeno.'; } return; }
  if (sim.suspects[id]) { d.msg = 'Tohle místo už je nahlášené.'; return; }
  if (suspectsLeft(sim) - d.marks.length <= 0) { d.msg = `V jedné bitvě jdou nahlásit jen ${suspectLimit(sim)} místa.`; return; }
  d.marks.push(id); d.msg = `Nahlášeno: v místě „${featureName(sim, id)}“ je nepřítel. Zbývá ${suspectsLeft(sim) - d.marks.length}.`;
}
export function mergePlan(sim, d, plan, { append = false } = {}) {
  Object.assign(d.assign, plan.squads ?? {});
  for (const id of plan.suspects ?? []) mark(sim, d, id, true);
  const busy = {}; // kdo měl něco rozdělaného už před tímhle textem
  for (const id of everyone(sim)) busy[id] = pending(sim, { ...d, squad: squadOf(sim, d, id), per: d.per, get formation() { return d.per[this.squad]?.formation; } }, [id]);
  const groups = id => listNow(sim, d, id).some(groupStep);
  for (const [id, u] of Object.entries(plan.units)) {
    const add = typeof append === 'function' ? append(id) : append;
    d.reactions[id] = u.reactions;
    if (d.raw[id] || groups(id)) { // má před sebou společný krok: co zůstává, zůstane, nové přijde za to
      const have = listNow(sim, d, id).filter(s => !groupStep(s) && s.type !== 'formation_follow').map(sign);
      let k = 0; while (!add && k < have.length && k < u.steps.length && sign(u.steps[k]) === have[k]) k++;
      if (add || k === have.length) { const l = fullList(sim, d, id); l.push(...u.steps.slice(k)); settle(d, id); continue; }
      delete d.raw[id];
    }
    const old = add ? d.units[id] ?? standing(sim, id) : [];
    while (u.steps.length && ENDLESS.includes(old.at(-1)?.type)) old.pop();
    d.units[id] = [...old, ...u.steps].slice(-12);
    if (!plan.solo?.includes(id) && !d.soft.includes(id)) d.soft.push(id);
  }
  const at = d.squad, part = (k, p) => {
    d.squad = k;
    const now = formationOf(sim, d), f = p.formation;
    if (f === 'none') { if (now && now.order.some(id => busy[id] || d.raw[id])) breakUp(sim, d); else d.formation = 'none'; }
    else if (f && !(f.derived && now)) {
      const order = (f.order ?? now?.order ?? []).filter(id => sim.byId[id].hp > 0 && squadOf(sim, d, id) === k);
      const g = { shape: f.shape ?? now?.shape ?? 'column', order, spacing: spacingFrom(f.spacing, now?.spacing), slots: f.slots };
      if (order.length > 1 && order.some(id => busy[id] || d.raw[id])) { // formace až po tom, co mají rozdělané; nové kroky z textu přijdou za ni
        const key = ++sim.seq;
        for (const id of order) {
          const before = d.raw[id] ? d.units[id] : remaining(sim, id), mine = d.raw[id] ? [] : (d.units[id] ?? []).filter(s => s.type !== 'formation_follow');
          const bare = before.filter(s => s.type !== 'formation_follow').map(sign);
          let k = 0; while (k < bare.length && k < mine.length && sign(mine[k]) === bare[k]) k++;
          const keep = d.units[id] && !d.raw[id] ? (k === bare.length ? before : mine.slice(0, k)) : before, rest = mine.slice(k);
          while (ENDLESS.includes(keep.at(-1)?.type)) keep.pop();
          const early = id === order[0] ? [] : rest.filter(s => ['take_cover', 'wait_until'].includes(s.type));
          d.units[id] = [...keep, ...early, { type: 'form_up', key, f: g, after: g }, ...(id === order[0] ? rest : [])];
          d.raw[id] = true; d.soft = d.soft.filter(x => x !== id);
        }
      } else if (order.length > 1) d.formation = g;
    }
    if (p.march) d.march = p.march;
    if (p.tail?.ids.length) d.tail = p.tail;
    const head = formationOf(sim, d)?.order[0];
    if (head && plan.units[head] && !plan.solo?.includes(head)) d.command = head;
  };
  if (plan.per) for (const [k, p] of Object.entries(plan.per)) part(+k, p);
  else {
    const lead = plan.formation?.order?.[0] ?? Object.keys(plan.units)[0];
    part(lead ? squadOf(sim, d, lead) : at, plan);
  }
  d.squad = at;
  d.sel = []; d.used = false;
}

const ENDLESS = ['hold_position', 'ambush_in_bush'];
const sign = s => JSON.stringify([s.type, s.feature, s.side, s.target, s.point, s.until?.event, s.who]);
const whole = (f, sel) => !!f && f.order.every(id => sel.includes(id));

export function toggle(sim, d, id) {
  if (sim.byId[id].hp <= 0) return;
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; d.msg = id === d.cmd ? '' : `V téhle pauze velíš jen sobě (${NAMES[d.cmd]}). Ostatní plní, co mají.`; return; }
  // k označené formaci se další bojovník přidává
  if (squadOf(sim, d, id) !== d.squad) { d.squad = squadOf(sim, d, id); d.sel = [id]; d.used = false; d.msg = `Oddíl ${SQUADS[d.squad]}, vybrán ${NAMES[id]}.`; return; }
  if (d.used && !(whole(formationOf(sim, d), d.sel) && !d.sel.includes(id))) { d.sel = []; d.used = false; } // po vydaném pokynu začíná nový výběr
  d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : [...d.sel, id];
  d.used = false; d.msg = '';
}

export function selectAll(sim, d) {
  if (d.cmd) { d.sel = [d.cmd]; d.used = false; return; }
  const order = formationOf(sim, d)?.order ?? [];
  d.sel = [...order, ...living(sim, d).filter(id => !order.includes(id))];
  d.used = false; d.msg = '';
}

function leaveFormation(sim, d, ids) {
  const f = formationOf(sim, d);
  if (!f || !ids.some(id => f.order.includes(id))) return;
  const order = f.order.filter(id => !ids.includes(id));
  d.formation = order.length > 1 ? { ...f, order } : 'none';
}

function give(sim, d, steps, label) {
  if (!d.sel.length) { d.msg = 'Nejdřív vyber bojovníka (nahoře v kartě nebo ťuknutím na něj).'; return; }
  const f = formationOf(sim, d);
  let ids = d.sel.filter(id => sim.byId[id].hp > 0), followed = false;
  const all = whole(f, ids);
  // při rozdělané práci (nebo za společným krokem) se jen přidává na konec úplného seznamu
  const calm = d.quiet && ids.every(id => !d.raw[id] && d.units[id]?.length && d.units[id].every(s => s.peace));
  if (!calm && (ids.some(id => d.raw[id] || listNow(sim, d, id).some(groupStep)) || (d.quiet && pending(sim, d, ids)))) {
    const heads = all ? [f.order[0], ...ids.filter(id => !f.order.includes(id))] : ids, order = (d.march?.order.length ? d.march.order : ids).filter(id => sim.byId[id].hp > 0), back = d.quiet && d.march && !d.cmd && order.length > 1 ? { was: f } : null;
    if (back) { const g = { shape: d.march.shape, order: [...order], spacing: d.march.spacing }; setFormation(sim, d, g); }
    (back ? [order[0]] : heads).forEach((id, i) => {
      const off = i ? (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 : 0;
      const list = fullList(sim, d, id), walks = list.at(-1)?.type === 'formation_follow'; // kdo jde ve formaci, udělá svoje a vrátí se do ní
      list.splice(walks ? list.length - 1 : list.length, 0, ...steps.map(s => ({ ...s, ...(s.point ? { point: { x: s.point.x + off, z: s.point.z } } : {}), ...(s.type === 'follow_group' && i ? { side: off } : {}), ...(d.quiet ? { peace: true } : {}) })));
      if (walks && ['take_cover', 'hide_in_bush'].includes(list.at(-2)?.type)) list.splice(-1, 0, { type: 'hold_position' });
    });
    if (back) { d.march = undefined; if (back.was) setFormation(sim, d, back.was); else breakUp(sim, d); }
    d.used = true;
    d.msg = `${all ? 'Formace' : heads.map(id => NAMES[id]).join(', ')}: ${d.quiet ? 'bez boje – ' : ''}${label} (další krok)`;
    return;
  }
  if (all) { // rozkaz celé formaci; kdo je navíc, půjde za ní
    const head = f.order[0], extra = ids.filter(id => !f.order.includes(id));
    d.command = head;
    followed = true;
    for (const id of f.order) if (id !== head) delete d.units[id];
    d.soft = d.soft.filter(id => !ids.includes(id));
    if (d.quiet) { // bez boje jdou společně všichni označení
      for (const id of ids) d.units[id] = [...(d.units[id] ?? []).filter(s => s.peace), ...steps.map(s => ({ ...s, peace: true }))].slice(-8);
      d.used = true;
      d.msg = `Formace bez boje – ${label}`;
      return;
    }
    if (extra.length) { d.tail = { ids: extra, gap: d.gap }; for (const id of extra) delete d.units[id]; }
    ids = [head];
  } else if (ids.includes(d.command)) d.command = null;
  if (d.tail) { d.tail.ids = d.tail.ids.filter(id => !ids.includes(id)); if (!d.tail.ids.length) d.tail = undefined; }
  ids.forEach((id, i) => {
    let list = d.units[id] ??= standing(sim, id, all); // navazuje na to, co má bojovník rozdělané
    d.soft = d.soft.filter(x => x !== id);
    if (d.quiet) list = d.units[id] = list.filter(s => s.peace);
    while (ENDLESS.includes(list.at(-1)?.type)) list.pop(); // nový pokyn nahradí „stůj“
    const off = d.quiet ? 0 : i ? (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 1.1 : 0;
    list.push(...steps.map(s => ({ ...s, ...(s.point ? { point: { x: s.point.x + off, z: s.point.z } } : {}), ...(s.type === 'follow_group' && off ? { side: off } : {}), ...(d.quiet ? { peace: true } : {}) })));
    if (list.length > 8) list.splice(0, list.length - 8);
  });
  d.used = true;
  const who = followed ? 'Formace' : ids.map(id => NAMES[id]).join(', ');
  const behind = followed && d.tail ? ` · ${d.tail.ids.map(id => NAMES[id]).join(', ')} půjde ${d.gap} m za ní` : '';
  d.msg = `${who}: ${d.quiet ? 'bez boje – ' : ''}${label}${behind}`;
}

// Ovály kolem formací všech oddílů; první je ta z právě otevřeného
export function ovals(sim, d) {
  const at = d.squad, out = [];
  for (const k of [at, ...SQUADS.map((_, i) => i).filter(i => i !== at)]) {
    d.squad = k;
    const f = formationOf(sim, d), away = f && awayIn(sim, k) === f.order[0];
    if (f) out.push({ ...oval(f.order.filter((id, i) => !(away && !i)).map(id => sim.byId[id]).filter(u => u.hp > 0)), squad: k, selected: k === at && whole(f, d.sel) });
  }
  d.squad = at;
  return out;
}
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
  if (d.follow) { // vybírá se, za kým jít
    if (hit.unit) return followTarget(sim, d, { unit: hit.unit });
    if (hit.formation !== undefined && hit.formation !== false) return followTarget(sim, d, { squad: hit.squad ?? d.squad });
    d.msg = 'Ťukni na bojovníka nebo do oválu formace, za kterou mají jít.'; return;
  }
  if (d.spot) { // nahlásit nepřítele v porostu, nebo tam vystřelit
    if (hit.feature?.type !== 'bush') { d.msg = 'Ťukni na keř, vysokou trávu nebo bambus.'; return; }
    const id = hit.feature.id, shoot = d.spot === 'shoot'; d.spot = null;
    if (!shoot) return mark(sim, d, id);
    const all = d.sel; d.sel = all.filter(q => WEAPONS[sim.byId[q].weapon].ranged);
    give(sim, d, [{ type: 'fire_at', feature: id }], `výstřel do: ${hit.feature.name}`); d.sel = all; return;
  }
  if (hit.formation && hit.squad !== undefined && hit.squad !== d.squad && !d.sel.length && !d.cmd) d.squad = hit.squad;
  if (hit.unit && !d.cmd && squadOf(sim, d, hit.unit) !== d.squad) return toggle(sim, d, hit.unit);
  const f0 = formationOf(sim, d);
  if (hit.unit && d.cmd) return toggle(sim, d, hit.unit);
  if (hit.unit) { // přímo na člověka = jen on
    if (f0?.order.includes(hit.unit) && !(d.sel.length === 1 && d.sel[0] === hit.unit)) { d.sel = [hit.unit]; d.used = false; d.msg = `Vybrán jen ${NAMES[hit.unit]}.`; return; }
    return toggle(sim, d, hit.unit);
  }
  if (hit.formation && !d.sel.length && !d.cmd) { // jen když není nikdo označený // do kolečka = celá formace
    d.sel = [...f0.order]; d.used = false; d.msg = 'Vybrána celá formace. Ťukni, kam má jít.';
    return;
  }
  if (hit.enemy && d.quiet) { d.msg = 'V režimu „Bez boje“ se neútočí. Ťukni na místo.'; return; }
  if (hit.enemy) return give(sim, d, [{ type: 'engage', target: hit.enemy }], `útok na nepřítele ${markNo(sim, hit.enemy)}`);
  const f = hit.feature;
  if (f?.type === 'boulder') return give(sim, d, [{ type: 'take_cover', feature: f.id }], `do krytu (${f.name})`);
  if (f?.type === 'bush') return give(sim, d, [{ type: 'hide_in_bush', feature: f.id }, ...(d.quiet ? [] : [{ type: 'ambush_in_bush' }])], `${d.quiet ? 'úkryt' : 'léčka'} (${f.name})`);
  if (f) return give(sim, d, [{ type: 'move_to', feature: f.id }], f.name);
  if (hit.point) give(sim, d, [{ type: 'move_to', point: hit.point }], 'přesun na vybrané místo');
}

export function action(sim, d, name) {
  const f = formationOf(sim, d);
  if (name === 'spot') { d.spot = d.spot === 'mark' ? null : 'mark'; d.msg = d.spot ? 'Ťukni na porost, ve kterém je podle tebe nepřítel.' : ''; return; }
  if (name === 'shoot') {
    if (!d.sel.some(id => WEAPONS[sim.byId[id].weapon].ranged)) { d.msg = 'Nejdřív označ bojovníka se střelnou zbraní.'; return; }
    d.spot = d.spot === 'shoot' ? null : 'shoot'; d.msg = d.spot ? 'Ťukni na porost, do kterého má vystřelit.' : ''; return;
  }
  if (name === 'follow') {
    if (!d.sel.length) { d.msg = 'Nejdřív označ, kdo má jít. Potom vybereš, za kým.'; return; }
    d.follow = { ids: [...d.sel], who: null, gap: 4 }; d.msg = ''; return;
  }
  if (name === 'followno') { d.follow = null; d.msg = 'Následování zrušeno.'; return; }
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
    const now = tailOf(sim, d);
    if (now.length) d.tail = { ids: now, gap: d.gap };
    d.msg = `Odstup za formací ${d.gap} m`;
    return;
  }
  if (name === 'quiet') {
    d.quiet = !d.quiet; d.used = false;
    if (d.quiet && !d.sel.length) selectAll(sim, d);
    d.msg = d.quiet ? 'Bez boje: ťukni, kam mají dojít. Chceš-li pro tu cestu zvláštní formaci, vyber ji teď.' : 'Režim bez boje vypnut.';
    return;
  }
  if (name === 'skip' || name === 'fresh') { // vynechá právě plněný pokyn, nebo zahodí všechny
    let ids = d.sel.length ? d.sel : living(sim, d);
    if (f && whole(f, ids)) { d.command = f.order[0]; ids = [f.order[0], ...ids.filter(id => !f.order.includes(id))]; }
    else if (f && ids.length && ids.every(id => f.order.includes(id) && id !== f.order[0] && !(d.units[id] ?? standing(sim, id)).length)) { d.command = f.order[0]; ids = [f.order[0]]; }
    const done = [];
    for (const id of ids) {
      if (d.raw[id] || remaining(sim, id).some(groupStep)) {
        const l = fullList(sim, d, id), walk = l[0]?.type === 'formation_follow' ? l[0] : null, first = walk ? l[1] : l[0];
        if (name === 'fresh') { for (const s of l.filter(groupStep)) dropKey(sim, d, s.key); d.units[id] = walk ? [walk] : []; settle(d, id); done.push(NAMES[id]); continue; }
        if (!first) continue;
        done.push(`${NAMES[id]} (${stepText(sim, first)})`);
        if (groupStep(first)) dropKey(sim, d, first.key); else { d.units[id] = l.filter(s => s !== first); settle(d, id); }
        continue;
      }
      const list = d.units[id] ?? standing(sim, id, d.command === id);
      if (!list.length) continue;
      const gone = name === 'skip' ? list.shift() : null;
      if (gone?.type === 'hide_in_bush' && list[0]?.type === 'ambush_in_bush') list.shift();
      if (name === 'fresh') list.length = 0;
      done.push(`${NAMES[id]}${gone ? ` (${stepText(sim, gone)})` : ''}`);
      d.units[id] = list.length ? list : [{ type: 'hold_position' }];
      d.soft = d.soft.filter(x => x !== id);
    }
    d.msg = !done.length ? 'Tady není co přeskočit.' : name === 'skip' ? `Přeskočeno: ${done.join(', ')}. Pokračuje se dalším pokynem.` : `Dosavadní pokyny zahozeny: ${done.join(', ')}. Ťukni, co mají udělat místo nich.`;
    d.used = false;
    return;
  }
  if (name.startsWith('squad:')) { d.squad = +name.slice(6); d.sel = []; d.used = false; d.msg = ''; return; }
  if (name.startsWith('move:')) { // přesun vybraných do jiného oddílu
    const k = +name.slice(5), ids = [...d.sel];
    if (!ids.length) { d.msg = 'Nejdřív vyber, koho chceš přesunout.'; return; }
    for (const id of ids) { for (const s of listNow(sim, d, id).filter(groupStep)) dropKey(sim, d, s.key); }
    leaveFormation(sim, d, ids);
    for (const id of ids) { d.assign[id] = k; delete d.units[id]; delete d.raw[id]; }
    d.squad = k; d.sel = ids; d.used = false;
    d.msg = `${ids.map(id => NAMES[id]).join(', ')} teď tvoří oddíl ${SQUADS[k]}. Dej jim formaci nebo ťukni na cíl.`;
    return;
  }
  if (['attack', 'hold', 'wait'].includes(name)) d.quiet = !!d.only && d.quiet;
  if (d.quiet && SHAPES[name]) {
    if (d.sel.length < 2) { d.msg = 'Vyber aspoň dva bojovníky v pořadí, v jakém mají jít.'; return; }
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
  if (name === 'attack') give(sim, d, [{ type: 'engage', target: 'nearest' }], 'útok na nejbližšího');
  else if (name === 'hold') give(sim, d, [{ type: 'hold_position' }], 'držet pozici');
  else if (name === 'wait') give(sim, d, [{ type: 'wait_until', until: { event: 'enemy_fires' } }], 'čekat na výstřel, pak další pokyn');
  else if (name === 'undo') {
    const g = d.sel.map(id => d.raw[id] && d.units[id].at(-1)).find(s => s && groupStep(s));
    if (g) { dropKey(sim, d, g.key); d.msg = 'Poslední společný krok zrušen.'; return; }
    for (const id of d.sel) { d.units[id]?.pop(); if (d.raw[id]) { settle(d, id); continue; } if (!d.units[id]?.length) delete d.units[id]; }
    d.msg = 'Poslední pokyn vybraných zrušen.';
  } else if (name === 'reset') Object.assign(d, { units: {}, per: {}, assign: {}, reactions: {}, soft: [], raw: {}, follow: null, marks: [], spot: null, sel: d.cmd ? [d.cmd] : [], used: false, squad: 0, msg: 'Vše smazáno, platí dosavadní rozkazy.' });
  else if (SHAPES[name]) {
    const ids = d.sel.length >= 2 && (!d.used || !f || whole(f, d.sel)) ? d.sel : f?.order ?? d.sel;
    if (ids.length < SHAPES[name].min) { d.msg = `Na tvar ${SHAPES[name].name} vyber aspoň ${SHAPES[name].min} bojovníky v pořadí, v jakém mají jít.`; return; }
    const later = setFormation(sim, d, { shape: name, order: [...ids], spacing: f?.spacing ?? 1.7 });
    d.sel = [...ids]; d.used = false;
    d.msg = `${SHAPE[name]}: ${ids.map((id, i) => `${i + 1}. ${NAMES[id]}`).join(', ')}${later ? ' – až dodělají, co mají teď' : ''}. Teď ťukni, kam má formace jít.`;
  } else if (name === 'wider' || name === 'tighter') {
    if (!f) { d.msg = 'Rozestupy jdou měnit jen ve formaci.'; return; }
    const spacing = gapStep(f.spacing, name === 'wider');
    d.msg = `Rozestupy ${spacing} m${pending(sim, d, f.order) && setFormation(sim, d, { ...f, spacing }) ? ' (další krok)' : ''}`;
    if (!pending(sim, d, f.order)) d.formation = { ...f, spacing };
  } else if (name === 'detach') {
    if (!f || !d.sel.some(id => f.order.includes(id))) { d.msg = 'Vyber člena formace, kterého chceš oddělit.'; return; }
    if (d.sel.length === f.order.length) { d.msg = 'Vyber jen ty, které chceš oddělit, ne celou formaci.'; return; }
    const out = d.sel.filter(id => f.order.includes(id));
    if (!d.cmd && pending(sim, d, f.order)) { breakUp(sim, d, out); d.used = true; d.msg = `${out.map(id => NAMES[id]).join(', ')}: oddělí se, až formace dodělá, co má. Ťukni, kam potom.`; d.used = false; return; }
    d.detached = [...(d.detached ?? []), ...out];
    leaveFormation(sim, d, out);
    for (const id of out) d.units[id] ??= [{ type: 'hold_position' }];
    d.used = true;
    d.msg = `${out.map(id => NAMES[id]).join(', ')} mimo formaci. Ťukni, kam má jít.`;
  } else if (name === 'disband' && f) {
    if (pending(sim, d, f.order)) { breakUp(sim, d); d.msg = 'Formace se rozpustí, až dodělá, co má.'; } else { d.formation = 'none'; d.msg = 'Formace zrušena.'; }
  }
}

// kdo (podle rozpracovaného plánu nebo už teď) jde za formací
export function tailOf(sim, d) {
  if (d.tail) return d.tail.ids;
  return living(sim, d).filter(id => !d.units[id] && sim.byId[id].queue.slice(sim.byId[id].step).some(s => s.tail));
}

const featureName = (sim, id) => sim.world.features.find(f => f.id === id)?.name ?? 'místo';
function stepText(sim, s) {
  if (s.type === 'formation_follow') return 's formací';
  if (s.type === 'form_up') return `utvoří ${SHAPE[s.f.shape]} (${s.f.order.length}, ${s.f.spacing} m)`;
  if (s.type === 'break_up') return s.after ? 'oddělí se' : 'rozpustí formaci';
  if (s.type === 'fire_at') return `výstřel do: ${featureName(sim, s.feature)}`;
  if (s.type === 'follow_group') return `jde za: ${whoName(s.who)} (${s.gap} m)`;
  if (s.peace) return `bez boje ${stepText(sim, { ...s, peace: false })}`;
  if (s.type === 'move_to') return s.feature ? featureName(sim, s.feature) : 'bod na mapě';
  if (s.type === 'take_cover') return s.feature ? `kryt: ${featureName(sim, s.feature)}` : 'do krytu';
  if (s.type === 'hide_in_bush') return s.feature ? featureName(sim, s.feature) : 'do porostu';
  if (s.type === 'ambush_in_bush') return 'léčka';
  if (s.type === 'hold_position') return 'drží';
  if (s.type === 'wait_until') return { enemy_fires: 'čeká na výstřel', all_allies_in_position: 'čeká na ostatní', target_reloading: 'čeká, až nabíjí' }[s.until?.event] ?? 'čeká';
  if (s.type === 'engage') return sim.byId[s.target] ? `útok na ${markNo(sim, s.target)}` : s.target === 'shooter' ? 'útok na střelce' : 'útok';
  return { flank: `obchvat ${s.side === 'right' ? 'zprava' : 'zleva'}`, retreat_to: 'ústup', shield_wall: 'štítová hradba', aim_and_fire: 'střelba', protect_ally: `chrání: ${NAMES[s.ally] ?? ''}`, feint_and_retreat: 'klamný výpad', detach_from_formation: 'oddělit' }[s.type] ?? s.type;
}

// popis celého konceptu, i když je rozdělený na oddíly
export function describeAll(sim, d) {
  const at = d.squad, used = d.cmd ? [at] : [...new Set(everyone(sim).map(id => squadOf(sim, d, id)))].sort();
  const out = used.flatMap(k => { d.squad = k; const l = describe(sim, d); return used.length > 1 ? [`Oddíl ${SQUADS[k]} – ${l.join('; ')}`] : l; });
  d.squad = at;
  if (d.marks.length) out.push(`❗ Nepřítel nahlášen: ${d.marks.map(id => featureName(sim, id)).join(', ')}`);
  return out;
}

export function describe(sim, d) {
  const f = formationOf(sim, d);
  return living(sim, d).map(id => {
    const full = listNow(sim, d, id);
    if (d.raw[id] || full.some(groupStep)) return `${NAMES[id]}: ${full.filter(s => s.type !== 'signal' && !s.rejoin).map(s => stepText(sim, s)).join(' → ') || 'drží'}${d.raw[id] ? '' : ' (platí dál)'}`;
    const n = f ? f.order.indexOf(id) : -1, pre = n >= 0 ? `${n + 1}. ` : '';
    if (d.march?.order.includes(id) && d.units[id]) return `${d.march.order.indexOf(id) + 1}. ${NAMES[id]}: ${d.units[id].map(s => stepText(sim, s)).join(' → ')} (${SHAPE[d.march.shape]} jen na cestu)`;
    if (d.tail?.ids.includes(id)) return `${NAMES[id]}: za formací (${d.tail.gap} m)`;
    if (n > 0 && !d.units[id]) return `${pre}${NAMES[id]}: ${f.order[0] !== d.command && d.units[f.order[0]] ? 'čeká na místě' : 'jde s formací'} (${SHAPE[f.shape]}, ${f.spacing} m)`;
    const rest = d.units[id] ? [] : standing(sim, id);
    const back = d.units[id] && (n > 0 || (n === 0 && d.command !== id)) ? ' → zpět do formace' : '';
    return `${pre}${NAMES[id]}: ${d.units[id] ? d.units[id].map(s => stepText(sim, s)).join(' → ') + back : rest.length ? rest.map(s => stepText(sim, s)).join(' → ') + ' (platí dál)' : 'beze změny (' + anon(sim, sim.byId[id].status) + ')'}`;
  });
}

// Trasy pro vykreslení: skutečná cesta po mapě přes všechny naplánované body
export function routes(sim, d, briefing) {
  return everyone(sim).map(id => {
    const at = d.squad; d.squad = squadOf(sim, d, id);
    const f = formationOf(sim, d), tail = d.tail; d.squad = at;
    const u = sim.byId[id], planned = !!d.units[id];
    if (tail?.ids.includes(id)) return { id, pts: [], stops: [], planned: false };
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

export function cardHtml(sim, d, first) {
  const f = formationOf(sim, d), big = everyone(sim).length > 3 && !d.cmd, mates = living(sim, d);
  const chip = id => {
    const i = d.sel.indexOf(id);
    return `<button data-pick="${id}" class="u-${id}${i >= 0 ? ' on' : ''}">${i >= 0 && d.sel.length > 1 ? `<b>${i + 1}.</b> ` : ''}${NAMES[id]}</button>`;
  };
  const b = (a, t, on) => `<button data-act="${a}"${on ? ' class="on"' : ''}>${t}</button>`;
  if (d.follow) {
    const F = d.follow, on = w => F.who && (w.unit ? F.who.unit === w.unit : F.who.squad === w.squad);
    const groups = SQUADS.map((n, k) => k).filter(k => everyone(sim).some(id => squadOf(sim, d, id) === k && !F.ids.includes(id)));
    return `<p><b>Kdo jde:</b> ${F.ids.map(id => NAMES[id]).join(', ')}</p><p class="small hint">${d.msg || 'Vyber, za kým: tady, nebo ťuknutím na mapě.'}</p>
      <div class="chips"><span class="small">Za oddílem</span>${groups.map(k => b('behind:' + k, SQUADS[k], on({ squad: k }))).join('')}</div>
      <div class="chips"><span class="small">Za bojovníkem</span>${everyone(sim).filter(id => !F.ids.includes(id)).map(id => b('behind:' + id, NAMES[id], on({ unit: id }))).join('')}</div>
      <div class="chips"><span class="small">Vzdálenost ${F.gap} m</span>${b('followless', '− blíž')}${b('followmore', '+ dál')}</div>
      <button class="seal" data-act="followok">✓ Potvrdit${F.who ? `: jít za ${F.who.unit ? NAMES[F.who.unit] : 'oddílem ' + SQUADS[F.who.squad]}` : ' následování'}</button><button class="shout" data-act="followno">Zrušit</button>`;
  }
  const orders = `<div class="chips">${b('attack', '⚔ Útok')}${b('hold', '✋ Drž')}${b('wait', '⏳ Čekat na výstřel')}${d.quiet ? '' : b('follow', '👣 Jít za…')}${first ? '' : b('skip', '⏭ Přeskočit pokyn')}</div>
    <div class="chips">${b('spot', `❗ Tady je nepřítel (${Math.max(0, suspectsLeft(sim) - d.marks.length)}×)`, d.spot === 'mark')}${!d.quiet && d.sel.some(id => WEAPONS[sim.byId[id].weapon].ranged) ? b('shoot', '🏹 Vystřelit do porostu', d.spot === 'shoot') : ''}</div>
    <div class="chips">${b('undo', '↶ Zpět')}${first ? '' : b('fresh', '✂ Zahodit dosavadní')}${b('reset', '🗑 Smazat změny')}`;
  const list = `<ul class="small">${describe(sim, d).map(t => `<li>${t}</li>`).join('')}</ul>`;
  if (d.cmd) return `<div class="chips">${chip(d.cmd)}</div>
    <p class="small hint">${d.msg || 'Velíš jen sobě. Ťukni na zem, místo nebo nepřítele. Nové pokyny navazují na dosavadní.'}</p>
    ${orders}${f?.order.includes(d.cmd) && !d.quiet ? b('detach', 'Oddělit se') : ''}</div>${list}
    <button class="seal stick" id="confirm">Potvrdit a pokračovat</button>`;
  const count = k => everyone(sim).filter(id => squadOf(sim, d, id) === k).length;
  const squads = !big ? '' : `<div class="chips squads"><span class="small">Oddíl</span>${SQUADS.map((n, k) => count(k) || k === d.squad ? b('squad:' + k, `${n} (${count(k)})`, k === d.squad) : '').join('')}${d.sel.length ? `<span class="small">vybrané do</span>${SQUADS.map((n, k) => k === d.squad ? '' : b('move:' + k, '→ ' + n)).join('')}` : ''}</div>`;
  const quick = ['wedge', 'column', 'line'].map(k => b(k, `${SHAPES[k].icon} ${SHAPES[k].name[0].toUpperCase()}${SHAPES[k].name.slice(1)}`, f?.shape === k)).join('');
  return `${squads}<div class="chips">${mates.map(chip).join('')}<button data-all>Všichni</button></div>
    <p class="small hint">${d.msg || 'Vyber bojovníka (víc = v pořadí formace) a ťukni na zem, místo nebo nepřítele. Každý pokyn se přidá na konec seznamu.'}</p>
    ${orders}${d.sel.length ? b('deselect', '✕ Zrušit označení') : ''}</div>
    <div class="chips">${quick}${mates.length > 1 && !d.quiet ? '<button data-form>⛶ Okno formace</button>' : ''}${f || d.quiet ? `${b('tighter', '− blíž')}${b('wider', '+ dál')}${d.quiet ? '' : b('detach', 'Oddělit') + b('disband', 'Rozpustit')}` : ''}</div>
    ${tailOf(sim, d).length || (whole(f, d.sel) && d.sel.length > f.order.length) ? `<div class="chips"><span class="small">Odstup za formací: ${d.gap} m</span>${b('gapless', '− blíž')}${b('gapmore', '+ dál')}</div>` : ''}
    ${list}
    <button class="seal stick" id="confirm">${first ? 'Do boje' : 'Potvrdit a pokračovat'}</button>`;
}
