// Spojení dvou hráčů: přímý kanál mezi zařízeními (WebRTC). Veřejný server PeerJS je jen seznámí, bitva přes něj neteče.
import * as pj from 'peerjs';
const Peer = globalThis.BusidoPeer ?? pj.Peer ?? pj.default?.Peer; // zkoušky si dosadí vlastní
const PRE = 'busido-cesta-mysli-v1-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => LETTERS[b % LETTERS.length]).join('');
export const cleanCode = t => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], sdpSemantics: 'unified-plan' } }; // prostředníci z výchozího nastavení PeerJS už neběží
const WHY = { network: 'Nejde se připojit k seznamovacímu serveru. Zkontroluj internet.', 'server-error': 'Seznamovací server teď neodpovídá. Zkus to za chvíli.', 'browser-incompatible': 'Tenhle prohlížeč přímé spojení neumí.', 'unavailable-id': 'Tenhle kód už někdo používá, založ party znovu.', webrtc: 'Zařízení se nedokázala přímo spojit. Zkuste jinou síť.' };

// Kanál mezi dvěma hráči. quit = co uklidit, když ho zavřu já.
function makeLink(conn, host, quit) {
  let closed = false;
  const link = { host, open: true, on: () => {}, gone: () => {},
    send(m) { if (link.open && conn.open) try { conn.send(m); } catch {} },
    close() { if (closed) return; closed = true; link.open = false; setTimeout(() => { try { conn.close(); } catch {} quit(); }, 300); } };
  const end = () => { if (closed) return; closed = true; link.open = false; quit(true); link.gone(); };
  conn.on('data', m => { if (m && typeof m === 'object') link.on(m); });
  conn.on('close', end); conn.on('error', end);
  return link;
}
// Party s kódem: zakladatel ji drží otevřenou, takže se dá přijít kdykoli a po výpadku se vrátit na stejný kód.
// again(meta) = je to ten samý hráč, kterému vypadlo spojení? Jeho nový kanál nahradí starý.
// many = smí se připojit víc hráčů (party pro víc lidí a osobní vrátka)
export function openRoom({ code, say, guest, fail, again = () => false, many = false }) {
  let peer = null, over = false, busy = null, ready = false, timer = 0;
  const stop = () => { over = true; clearInterval(timer); setTimeout(() => { try { peer?.destroy(); } catch {} }, 350); };
  peer = new Peer(PRE + code, OPTS);
  peer.on('open', () => { ready = true; if (!over) say(); });
  peer.on('connection', c => c.on('open', () => {
    if (over) return c.close();
    const back = again(c.metadata);
    if (busy && !back && !many) { try { c.send({ k: 'full' }); } catch {} setTimeout(() => c.close(), 1500); return; }
    busy = c; guest(makeLink(c, true, () => { if (busy === c) busy = null; }), back);
  }));
  peer.on('error', e => { if (over || e.type === 'peer-unavailable' || ready) return; stop(); fail(e.type === 'unavailable-id' ? null : WHY[e.type] ?? 'Party se nepovedlo založit.'); });
  timer = setInterval(() => { if (ready && !over && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch {} }, 4000); // seznamovací server vypadl, kód ale musí platit dál
  // po vlastním výpadku: spojení se seznamovacím serverem se naváže znovu, i když vypadá živě
  const renew = () => { if (!ready || over || peer.destroyed) return; try { if (!peer.disconnected) peer.disconnect(); setTimeout(() => { if (!over && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch {} }, 150); } catch {} };
  return { stop, renew };
}

// mode: 'join' (připojí se kódem), 'random' (kdokoli, kdo zrovna čeká na stejnou velikost)
export function meet({ mode, code, size, say, ready, fail, meta, wait = 15000 }) {
  let peer = null, over = false, timer = 0, tries = 0;
  const stop = () => { over = true; clearTimeout(timer); try { peer?.destroy(); } catch {} };
  const lose = t => { if (!over) { stop(); fail(t); } };
  const fresh = id => { try { peer?.destroy(); } catch {} return peer = id ? new Peer(id, OPTS) : new Peer(OPTS); };
  function won(conn, host) {
    if (over) return;
    over = true; clearTimeout(timer);
    const p = peer;
    try { p.disconnect(); } catch {} // kanál mezi hráči zůstává
    ready(makeLink(conn, host, () => { try { p.destroy(); } catch {} }));
  }
  function host(id) {
    const p = fresh(id); let got = false;
    p.on('open', () => { if (!over) say('host'); });
    p.on('connection', c => { if (got) return c.close(); got = true; const back = setTimeout(() => { got = false; }, 9000); c.on('open', () => { clearTimeout(back); won(c, true); }); });
    p.on('disconnected', () => { if (!over) try { p.reconnect(); } catch {} });
    p.on('error', e => { if (over || p !== peer) return; if (e.type === 'unavailable-id' && mode === 'random') return again(); if (e.type === 'peer-unavailable') return; lose(WHY[e.type] ?? 'Spojení se nepovedlo.'); });
  }
  const again = () => { if (++tries > 6) return lose('Nikdo se teď nenašel. Zkus to za chvíli.'); timer = setTimeout(() => join(lobby()), 500 + Math.random() * 1500); };
  function join(id) {
    if (over) return;
    const p = fresh(); say('join');
    const miss = () => mode === 'random' ? host(id) : lose('Party s tímhle kódem jsem nenašel. Zkontroluj kód a jestli má kamarád hru otevřenou.');
    p.on('open', () => { if (over || p !== peer) return; const c = p.connect(id, { reliable: true, serialization: 'json', ...(meta ? { metadata: meta } : {}) }); c.on('open', () => won(c, false));
      timer = setTimeout(() => { if (mode === 'random') again(); else lose(WHY.webrtc); }, wait); });
    p.on('error', e => { if (over || p !== peer) return; clearTimeout(timer); if (e.type === 'peer-unavailable') miss(); else lose(WHY[e.type] ?? 'Spojení se nepovedlo.'); });
  }
  const lobby = () => `${PRE}nahodny-${size}`;
  join(mode === 'join' ? PRE + code : lobby());
  return { stop };
}
