// Přátelé: kódy hráčů, žádosti, vizitky (hodnost, jestli hraje) a pozvánky do party. Data drží Firestore, pravidla jsou ve firestore.rules.
import { onSaved } from './saves.js';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', BEAT = 120000, FRESH = 210000, CALL = 180000, MAX = 60;
export const newTag = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => LETTERS[b % LETTERS.length]).join('');
export const cleanTag = t => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const showTag = t => t ? `#${t.slice(0, 4)} ${t.slice(4)}` : '';
export const pairOf = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;

// kit() → { S, db, uid } přihlášeného hráče nebo null; card() → { jmeno, body, vyhry, bitvy }; where() → 'menu' | 'bitva' | 'party'
export function createSocial({ kit, card, where, changed = () => {}, now = () => Date.now(), beat = BEAT }) {
  let K = null, uid = '', stops = [], cards = {}, pairs = {}, calls = {}, skew = 0, last = '', lastAt = 0, timer = 0, soon = 0, ask = null, gone = false;
  const st = { on: false, tag: '', error: '', invited: null };
  const F = () => K.S.db, at = (c, id) => F().doc(K.db, c, id), tell = what => changed(what);
  const failed = e => { st.error = e?.code === 'permission-denied' ? 'Přátelé ještě nejsou v úložišti hry povolení (chybí nová pravidla).' : /unavailable|offline|network/i.test(`${e?.code} ${e?.message}`) ? 'Přátelé teď nejsou dostupní. Zkontroluj internet.' : e?.code === 'resource-exhausted' ? 'Úložiště je pro dnešek plné, přátelé se vrátí zítra.' : `Nepovedlo se: ${e?.message ?? e}`; tell(); };

  async function publish(state = where(), force = false) {
    if (!K || !st.tag) return;
    const c = card(), body = { jmeno: String(c.jmeno || 'Velitel').slice(0, 18), kod: st.tag, body: c.body | 0, vyhry: Math.min(c.vyhry, c.bitvy) | 0, bitvy: c.bitvy | 0, stav: state }, text = JSON.stringify(body);
    if (!force && text === last && now() - lastAt < beat * 0.9) return;
    last = text; lastAt = now(); await F().setDoc(at('vizitky', uid), { ...body, at: F().serverTimestamp() });
  }
  function watch(other) {
    if (cards[other] || Object.keys(cards).length >= MAX) return;
    const c = cards[other] = { data: null, stop: () => {} };
    c.stop = F().onSnapshot(at('vizitky', other), s => { c.data = s.exists() ? s.data({ serverTimestamps: 'estimate' }) : null; tell(); }, () => { delete cards[other]; });
  }
  async function start() {
    const k = kit(); if (!k || K) return;
    K = k; uid = k.uid; gone = false; const mine = K, alive = () => K === mine; st.on = true; st.error = ''; tell();
    try {
      const own = await F().getDoc(at('vizitky', uid)); if (!alive()) return;
      st.tag = own.exists() ? own.data().kod : '';
      for (let i = 0; !st.tag && i < 4; i++) { const t = newTag(); try { await F().setDoc(at('kody', t), { uid }); st.tag = t; } catch (e) { if (i === 3) throw e; } }
      if (!alive()) return;
      const sent = now(); await publish(where(), true); const back = await F().getDoc(at('vizitky', uid)); if (!alive()) return;
      const t = back.data()?.at?.toMillis?.(); if (t) skew = t - sent; // hodiny telefonu se můžou lišit od serveru
      stops.push(F().onSnapshot(F().query(F().collection(K.db, 'pratele'), F().where('kdo', 'array-contains', uid)), s => {
        pairs = {}; s.forEach(d => { const v = d.data(), other = v.kdo.find(x => x !== uid); pairs[other] = { from: v.od, ok: v.stav === 'ano' }; });
        for (const o in cards) if (!pairs[o]) { cards[o].stop(); delete cards[o]; }
        Object.keys(pairs).forEach(watch); tell('pratele');
      }, failed));
      stops.push(F().onSnapshot(F().query(F().collection(K.db, 'pozvanky'), F().where('komu', '==', uid)), s => { calls = {}; s.forEach(d => { const v = d.data({ serverTimestamps: 'estimate' }); calls[v.od] = { code: v.parta, no: v.ne, at: v.at?.toMillis?.() ?? now() + skew }; }); tell('pozvanka'); }, failed));
      timer = setInterval(() => { if (globalThis.document?.visibilityState !== 'hidden') publish().catch(failed); tell(); }, beat / 4);
      tell();
    } catch (e) { if (alive()) { stop(); failed(e); } }
  }
  function stop() { stops.forEach(f => f()); stops = []; for (const o in cards) cards[o].stop(); ask?.stop(); ask = null; cards = {}; pairs = {}; calls = {}; clearInterval(timer); clearTimeout(soon); K = null; uid = ''; last = ''; Object.assign(st, { on: false, tag: '', invited: null }); }
  const poke = () => { clearTimeout(soon); soon = setTimeout(() => publish().catch(failed), 1500); };
  onSaved(() => { if (K) poke(); });
  globalThis.document?.addEventListener('visibilitychange', () => { if (!K) return; publish(document.visibilityState === 'hidden' ? 'pryc' : where()).catch(() => {}); });
  const man = o => { const c = cards[o]?.data, p = pairs[o]; return { uid: o, name: c?.jmeno || 'Neznámý hráč', tag: c?.kod ?? '', points: c?.body ?? 0, wins: c?.vyhry ?? 0, battles: c?.bitvy ?? 0, known: !!c, from: p.from, ok: p.ok, state: c && c.stav !== 'pryc' && now() + skew - (c.at?.toMillis?.() ?? 0) < FRESH ? c.stav : 'pryc' }; };
  const all = () => Object.keys(pairs).map(man), need = () => { if (!K) throw new Error('Nejdřív se přihlas k účtu.'); };
  const api = {
    get state() { return st; }, start, poke,
    // odhlášení: ostatní hned uvidí, že jsem pryč
    async off() { if (!K) return; const p = st.tag ? publish('pryc', true).catch(() => {}) : null; await Promise.race([p, new Promise(r => setTimeout(r, 1500))]); stop(); tell(); },
    // spolu s účtem zmizí i vizitka, kód, přátelství a pozvánky
    async wipe() { if (!K) return; const { deleteDoc } = F(), l = [...Object.keys(pairs).map(o => at('pratele', pairOf(uid, o))), ...Object.keys(calls).map(o => at('pozvanky', `${uid}_${o}`)), at('vizitky', uid), ...(st.tag ? [at('kody', st.tag)] : [])]; for (const f of stops) f(); stops = []; await Promise.all(l.map(d => deleteDoc(d).catch(() => {}))); stop(); tell(); },
    friends: () => all().filter(f => f.ok).sort((a, b) => (b.state !== 'pryc') - (a.state !== 'pryc') || a.name.localeCompare(b.name, 'cs')),
    asks: () => all().filter(f => !f.ok && f.from !== uid), sent: () => all().filter(f => !f.ok && f.from === uid),
    ranking: () => { const c = card(); return [...(K ? all().filter(f => f.ok && f.known) : []), { me: true, uid, name: c.jmeno || 'Velitel', points: c.body, wins: c.vyhry, battles: c.bitvy }].sort((a, b) => b.points - a.points || b.wins - a.wins); },
    knows: tag => tag === st.tag || all().some(f => f.tag === tag),
    async add(tag) {
      need(); tag = cleanTag(tag); if (tag.length !== 8) throw new Error('Kód hráče má osm znaků.'); if (tag === st.tag) throw new Error('To je tvůj vlastní kód.');
      const d = await F().getDoc(at('kody', tag)); if (!d.exists()) throw new Error('Hráče s tímhle kódem jsem nenašel.');
      const o = d.data().uid, p = pairs[o]; if (p?.ok) throw new Error(`${man(o).name} už je tvůj přítel.`); if (p?.from === uid) throw new Error('Žádost už jsi poslal, čeká na přijetí.');
      if (p) { await api.accept(o); return 'Jste přátelé.'; }
      if (Object.keys(pairs).length >= MAX) throw new Error(`Přátel může být nejvýš ${MAX}.`);
      await F().setDoc(at('pratele', pairOf(uid, o)), { kdo: [uid, o].sort((a, b) => a < b ? -1 : 1), od: uid, stav: 'ceka', at: F().serverTimestamp() }); return 'Žádost je odeslaná.';
    },
    async accept(o) { need(); await F().updateDoc(at('pratele', pairOf(uid, o)), { stav: 'ano' }); },
    async remove(o) { need(); await F().deleteDoc(at('pratele', pairOf(uid, o))); },
    async invite(o, code) {
      need(); api.uninvite(); const ref = at('pozvanky', `${o}_${uid}`), mine = st.invited = { uid: o, name: man(o).name, no: false, at: now() };
      await F().setDoc(ref, { komu: o, od: uid, parta: code, ne: false, at: F().serverTimestamp() }); if (st.invited !== mine) return;
      const drop = F().onSnapshot(ref, s => { if (st.invited === mine && s.exists() && s.data().ne) { mine.no = true; ask?.stop(); ask = null; F().deleteDoc(ref).catch(() => {}); tell('odmitl'); } }, () => {});
      ask = { ref, stop: drop }; tell();
    },
    uninvite() { if (ask) { ask.stop(); F().deleteDoc(ask.ref).catch(() => {}); ask = null; } st.invited = null; }, // přišel, nebo už ho nezvu
    calls: () => Object.entries(calls).filter(([o, c]) => !c.no && pairs[o]?.ok && now() + skew - c.at < CALL).map(([o, c]) => ({ ...man(o), code: c.code })),
    async reply(o, yes) { need(); const ref = at('pozvanky', `${uid}_${o}`); delete calls[o]; tell(); if (yes) await F().deleteDoc(ref); else await F().updateDoc(ref, { ne: true }); },
  };
  return api;
}
