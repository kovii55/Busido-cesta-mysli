// Spojení dvou hráčů: přímý kanál mezi zařízeními (WebRTC). Veřejný server PeerJS je jen seznámí, bitva přes něj neteče.
import { Peer as RealPeer } from 'peerjs';
const Peer = globalThis.BusidoPeer ?? RealPeer; // zkoušky si dosadí vlastní
const PRE = 'busido-cesta-mysli-v1-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => LETTERS[b % LETTERS.length]).join('');
export const cleanCode = t => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], sdpSemantics: 'unified-plan' } }; // prostředníci z výchozího nastavení PeerJS už neběží
const WHY = { network: 'Nejde se připojit k seznamovacímu serveru. Zkontroluj internet.', 'server-error': 'Seznamovací server teď neodpovídá. Zkus to za chvíli.', 'browser-incompatible': 'Tenhle prohlížeč přímé spojení neumí.', 'unavailable-id': 'Tenhle kód už někdo používá, založ párty znovu.', webrtc: 'Zařízení se nedokázala přímo spojit. Zkuste jinou síť.' };

// mode: 'host' (založí párty), 'join' (připojí se kódem), 'random' (kdokoli, kdo zrovna čeká na stejnou velikost)
export function meet({ mode, code, size, say, ready, fail }) {
  let peer = null, over = false, timer = 0, tries = 0;
  const stop = () => { over = true; clearTimeout(timer); try { peer?.destroy(); } catch {} };
  const lose = t => { if (!over) { stop(); fail(t); } };
  const fresh = id => { try { peer?.destroy(); } catch {} return peer = id ? new Peer(id, OPTS) : new Peer(OPTS); };
  function won(conn, host) {
    if (over) return;
    over = true; clearTimeout(timer);
    const p = peer; let closed = false;
    try { p.disconnect(); } catch {} // kód se uvolní, kanál mezi hráči zůstává
    const link = { host, open: true, on: () => {}, gone: () => {},
      send(m) { if (link.open && conn.open) try { conn.send(m); } catch {} },
      close() { closed = true; link.open = false; setTimeout(() => { try { conn.close(); p.destroy(); } catch {} }, 300); } };
    const end = () => { if (closed) return; closed = true; link.open = false; link.gone(); };
    conn.on('data', m => { if (m && typeof m === 'object') link.on(m); });
    conn.on('close', end); conn.on('error', end);
    ready(link);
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
    const miss = () => mode === 'random' ? host(id) : lose('Párty s tímhle kódem jsem nenašel. Zkontroluj kód a jestli ji kamarád má otevřenou.');
    p.on('open', () => { if (over || p !== peer) return; const c = p.connect(id, { reliable: true, serialization: 'json' }); c.on('open', () => won(c, false));
      timer = setTimeout(() => { if (mode === 'random') again(); else lose(WHY.webrtc); }, 15000); });
    p.on('error', e => { if (over || p !== peer) return; clearTimeout(timer); if (e.type === 'peer-unavailable') miss(); else lose(WHY[e.type] ?? 'Spojení se nepovedlo.'); });
  }
  const lobby = () => `${PRE}nahodny-${size}`;
  if (mode === 'host') host(PRE + code); else join(mode === 'join' ? PRE + code : lobby());
  return { stop };
}
