// Příběh bez AI: každá cesta dojde na konec, volby mají následky, stopy se v bitvě vyplní pravdou
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { scout, pool, readScenario } = await import('../src/memory.js');
const S = await import('../src/story.js'), M = await import('../src/memory.js'), P = await import('../src/profile.js');
const { makeWorld } = await import('../src/terrain.js'), { makeSim, applyPlan, step } = await import('../src/sim.js'), { validatePlan } = await import('../src/plan.js');
const { MOODS, ROLES, PROPS } = await import('../src/stageset.js'), { CAMPAIGN, ENDINGS } = await import('../src/campaign.js');
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); };
for (const n of [...CAMPAIGN, ...ENDINGS]) { if (!MOODS[n.mood]) bad('nalada', n.title); for (const p of n.props) if (!PROPS[p]) bad('rekvizita', p); for (const p of n.npcs) if (!ROLES[p.role]) bad('role', p); }
let q = 7; const r = () => (q = (q * 48271) % 2147483647) / 2147483647, ends = {}, twists = {}, stats = {};
for (let g = 0; g < 80; g++) {
  let s = S.fresh(), n = 0;
  while (s.step !== 'done' && n++ < 20) {
    s.scene = S.readScene(S.localScene(s), s); if (JSON.stringify(S.readScene(s.scene, s)) !== JSON.stringify(s.scene)) bad('scenka-neni-stala', s.scene.title);
    if (s.scene.ending) { ends[s.scene.ending] = (ends[s.scene.ending] ?? 0) + 1; s.step = 'done'; break; }
    if (s.scene.clues.length !== 3 || s.scene.decision.options.length < 2) bad('malo-voleb', s.node, s.scene.clues.length);
    s.found = [Math.floor(r() * 3)]; s.found.push((s.found[0] + 1) % 3);
    const o = s.scene.decision.options[Math.floor(r() * s.scene.decision.options.length)]; S.decide(s, o); S.save(s);
    const L = S.load(); if (Object.keys(s.battle).some(k => L.battle[k] !== s.battle[k]) || L.intel.length !== s.intel.length) bad('ulozeni', L.battle, s.battle); s = L;
    const w = makeWorld(s.battle.seed, { size: s.battle.size }); if (w.theme !== s.battle.theme) bad('krajina', w.theme, s.battle.theme);
    const sim = makeSim(w); S.applyStory(sim, s); M.scout(sim); S.carryIntel(sim, s); twists[s.battle.twist] = (twists[s.battle.twist] ?? 0) + 1;
    if (sim.doctrine !== s.battle.doctrine) bad('zamer');
    const got = sim.startFacts.filter(f => f.cat === 'stopa z příběhu'); if (got.length !== s.intel.length) bad('stopa-chybi', s.intel, got.map(f => f.heard));
    if (got.some(f => /undefined|null/.test(f.heard + f.text))) bad('text', got);
    for (const f of got) if (f.points) { const Q = { question: f.q, facts: [f], points: f.points, weight: 1 }; if (M.localGrade(sim, Q, f.text).score < 50) bad('otazka-ze-stopy', f.heard, f.points.map(p => p.label)); }
    M.localQuestion(sim, [], M.brief(sim, [])); M.scenarioPrompt(sim, [], S.storyContext(s)); S.ownPrompt(s, 'Zapálíme jim stan');
    if (g < 12) { applyPlan(sim, validatePlan({ units: { all: { steps: [{ type: 'engage', target: 'nearest' }] } } }, w)); for (let t = 0; t < 2400 && !sim.over; t++) step(sim); const k = s.battle.size + ' ' + s.battle.twist; (stats[k] ??= [0, 0])[sim.over === 'win' ? 0 : 1]++; } else sim.over = r() < 0.5 ? 'win' : 'loss';
    if (!sim.over) sim.over = 'loss';
    S.battleDone(s, sim); S.scenePrompt(s);
  }
  if (s.step !== 'done') bad('nedohrano');
}
// AI: neúplné scénky se odmítnou, cizí klíče se nahradí
const s = S.fresh(), ok = { ...S.localScene(s), theme: 'mars', mood: 'x', props: ['ufo', 'stan'], npcs: [{ id: 'n1', name: 'Jan', role: 'pilot' }] }, A = S.readScene(ok, s);
if (A.theme !== 'ryze' || A.props.join() !== 'stan' || A.npcs[0].role !== 'rolnik') bad('oprava', A);
for (const x of [{}, { lines: ok.lines }, { lines: ok.lines, decision: { options: [ok.decision.options[0]] } }]) try { S.readScene(x, s); bad('prijato', x); } catch {}
for (const x of [null, {}, { v: 1, node: 99, step: 'scene' }, { v: 1, node: 2, step: 'battle' }]) { const c = S.clean(x); if (c && c.step === 'battle') bad('ciste', c); }
// následky úměrné zdržení: krátká výměna nepříteli čas nedá, připravený nepřítel nemá víc životů, jen stojí za kryty
for (const [delay, want] of [[undefined, 'nic'], ['zadne', 'nic'], ['hodiny', 'pripraveni'], ['den', 'pripraveni']]) { const j = structuredClone(ok); j.local = false; j.decision.options[0].battle = { doctrine: 'kleste', twist: 'pripraveni', delay }; const t = S.readScene(j, s).decision.options[0].battle.twist; if (t !== want) bad('zdrzeni', delay, t); }
let near = 0, men = 0;
for (let seed = 1; seed <= 60; seed++) for (const size of [3, 5, 10]) {
  const run = twist => { const sim = makeSim(makeWorld(seed, { size })), st = S.fresh(); st.battle = { twist, doctrine: 'kryti_a_palba', title: 'x', briefing: 'y' }; S.applyStory(sim, st); return sim; }, A = run('nic'), B = run('pripraveni');
  if (A.units.some((u, i) => u.hp !== B.units[i].hp)) bad('zivoty', seed);
  for (const u of B.units.filter(q => q.team === 'enemy')) { men++; if (B.world.features.some(f => f.type === 'boulder' && f.side === 'north' && Math.hypot(f.x - u.x, f.z - u.z) < f.radius + 2)) near++; if (u.z > 0 && !u.lurk) bad('moc-vpredu', seed, size, u.id, u.z); if (B.units.some(o => o !== u && Math.hypot(o.x - u.x, o.z - u.z) < 0.7)) bad('na-sobe', seed, size, u.id); }
}
console.log(`připravení za krytem: ${near} z ${men}`);
s.honor = 77; S.save(s); const z = P.exportData(); S.save(null); P.importData(z); if (S.load()?.honor !== 77) bad('zaloha');
console.log('Konce', ends, 'okolnosti', twists, 'bitvy (výhra, prohra)', stats);
// průzkum odpovídá situaci: narychlo a cestou žádné včerejšky, jen naši lidé, a při bitvě narychlo nikdo nečíhá
{
  const old = /včera|noci|vyhasl|vrátil|připlížil|našel v blátě|slyšel praskat/; let n = 0; const kinds = {};
  for (let node = 0; node < 6; node++) for (let k = 0; k < 25; k++) for (const last of ['win', 'loss']) {
    const s = S.fresh(); Object.assign(s, { node, last, flags: k % 2 ? ['mizuno', 'rin'] : [] }); s.scene = S.readScene(S.localScene(s), s);
    for (const o of s.scene.decision.options) {
      const q = structuredClone(s); S.decide(q, o); const sim = makeSim(makeWorld(q.battle.seed, { size: q.battle.size })); S.applyStory(sim, q); scout(sim); const kind = q.battle.recon; kinds[kind] = (kinds[kind] ?? 0) + 1; n++;
      if (S.clean(JSON.parse(JSON.stringify(q)))?.battle.recon !== kind) bad('recon-ulozeni', kind);
      if (kind === 'zvedove') { if (sim.intel.length < 3) bad('malo', sim.intel); continue; }
      if (sim.intel.some(t => old.test(t))) bad('vcera', kind, sim.intel); if (sim.intel.length < 2 || sim.intel.length > 5) bad('pocet-hlaseni', kind, sim.intel.length);
      if (sim.intel.some(t => !sim.recon.who.some(p => t.startsWith(p + ': „') && t.endsWith('“')))) bad('kdo', sim.intel); if (kind === 'narychlo' && sim.units.some(u => u.lurk)) bad('ciha');
      // AI: včerejší hlášení se zahodí a cizí svědek se vymění
      const id = pool(sim).filter(i => !/^(fama|lecka)/.test(i.id)).map(i => i.id), rep = (who, text, i) => ({ who, text, items: [id[i % id.length]], reliable: true }), sc = readScenario({ title: 'x', briefing: 'y', doctrine: sim.doctrine, ambush: null, reports: [rep('Rybář', 'Včera v noci jsem se vrátil od řeky a slyšel je.', 0), rep('Mnich', 'Vidím nad nimi kouř z doutnáku.', 1), rep('Hattori', 'Jeden z nich napadá na nohu, vidíš to?', 2), rep('Takeda', 'Přešlapují a mají zbraně v rukou.', 3)] }, sim);
      if (sc.reports.length !== 3 || sc.reports.some(t => /Včera/.test(t.text) || t.who === 'Mnich')) bad('ai-prukum', sc.reports);
    }
  }
  console.log('bitvy podle průzkumu', n, kinds);
}
console.log('Selhání:', fail);
