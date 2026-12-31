// Spojení přes prostředníky: náhradní servery MQTT v paměti, které zprávy ztrácejí, zdržují a padají
import { packet, hello } from '../src/relay.js';
const fail = {}, bad = (k, ...x) => { fail[k] = (fail[k] ?? 0) + 1; if (fail[k] < 4) console.log(k, ...x); }, W = ms => new Promise(r => setTimeout(r, ms)), td = new TextDecoder();
{ const t = u => td.decode(hello(u, 'bX')), f = u => hello(u, 'bX')[9]; if (f('wss://broker.emqx.io:8084/mqtt') !== 2 || f('wss://demo.tbmq.io:443/mqtt') !== 130 || !t('wss://demo.tbmq.io:443/mqtt').endsWith('demo') || f('wss://public.cloud.shiftr.io:443/') !== 194) bad('přihlášení k serveru'); }
const net = {}, heard = []; let loss = 0;
const server = u => net[u] ??= { up: true, socks: new Set() };
globalThis.BusidoBrokers = ['wss://a', 'wss://b', 'wss://c'];
globalThis.BusidoSocket = class {
  constructor(u) { Object.assign(this, { u, readyState: 0, subs: new Set() }); setTimeout(() => { if (!server(u).up) { this.readyState = 3; return this.onclose?.(); } this.readyState = 1; server(u).socks.add(this); this.onopen?.(); }, 5); }
  tell(b) { if (this.readyState === 1) this.onmessage?.({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }); }
  send(b) {
    let k = 1, n = 0, m = 1, c; do { c = b[k++]; n += (c & 127) * m; m *= 128; } while (c & 128); const p = b.subarray(k, k + n), type = b[0] >> 4, back = q => setTimeout(() => this.tell(q), 2);
    if (type === 1) back(packet(0x20, [0, 0])); if (type === 12) back(packet(0xd0, []));
    if (type === 8) { this.subs.add(td.decode(p.subarray(4, 4 + (p[2] << 8 | p[3])))); back(packet(0x90, p.subarray(0, 2), [0])); }
    if (type === 10) this.subs.delete(td.decode(p.subarray(4, 4 + (p[2] << 8 | p[3]))));
    if (type === 3) { const t = td.decode(p.subarray(2, 2 + (p[0] << 8 | p[1]))); heard.push(td.decode(p)); const copy = b.slice(); for (const s of server(this.u).socks) if (s.subs.has(t) && Math.random() >= loss) setTimeout(() => { const half = Math.floor(copy.length / 2); if (Math.random() < 0.3 && loss) { s.tell(copy.slice(0, half)); s.tell(copy.slice(half)); } else s.tell(copy); }, 3 + Math.random() * (loss ? 40 : 2)); } // občas přijde zpráva nadvakrát nebo ve špatném pořadí
  }
  close() { if (this.readyState === 3) return; this.readyState = 3; server(this.u).socks.delete(this); setTimeout(() => this.onclose?.(), 1); }
};
const down = u => { server(u).up = false; for (const s of [...server(u).socks]) s.close(); }, up = u => { server(u).up = true; };
const N = await import('../src/net.js');
const join = (code, meta) => new Promise(r => N.meet({ mode: 'join', code, meta, say() {}, ready: r, fail: t => r({ fail: t }) }));
const listen = l => { l.got = []; l.on = m => l.got.push(m); l.gone = () => { l.ended = Date.now(); }; return l; };
const room = (code, o = {}) => new Promise(r => { const g = [], R = N.openRoom({ code, many: true, say: () => r({ R, g }), guest: (l, back) => { listen(l).back = back; g.push(l); }, fail: t => r({ fail: t }), ...o }); });
const fine = (l, n) => l.got.length === n && l.got.every((m, i) => m.i === i);

const A = await room('ABCDEF', { again: m => m?.r === 'klíč' }); if (!A.R) bad('party nevznikla', A);
const l = listen(await join('ABCDEF', { r: 'klíč' })); await W(300); const h = A.g[0]; if (!h) bad('host o hráči neví'); if (!h.back) bad('údaje se ztratily');
const run = async (n, during) => { l.got = []; h.got = []; for (let i = 0; i < n; i++) { l.send({ i }); h.send({ i, x: 'žluťoučký '.repeat(8) }); if (i === n >> 1) during?.(); if (i % 5 === 0) await W(8); } };
await run(300); await W(300); if (!fine(l, 300) || !fine(h, 300)) bad('pořadí', l.got.length, h.got.length);
if (heard.some(t => /žluťoučký|ABCDEF|klíč/.test(t))) bad('obsah je čitelný');
loss = 0.25; await run(300); loss = 0; await W(2500); if (!fine(l, 300) || !fine(h, 300)) bad('po ztrátách', l.got.length, h.got.length);
await run(300, () => { down('wss://a'); down('wss://b'); }); await W(3500); if (!fine(l, 300) || !fine(h, 300) || l.ended || h.ended) bad('po pádu serverů', l.got.length, h.got.length);
down('wss://c'); l.got = []; h.got = []; for (let i = 0; i < 20; i++) { l.send({ i }); h.send({ i }); } await W(1500); up('wss://b'); await W(5000); if (!fine(l, 20) || !fine(h, 20)) bad('po úplném výpadku', l.got.length, h.got.length); up('wss://a'); up('wss://c'); await W(3000);
const two = await room('ABCDEF'); if (two.fail !== null) bad('stejný kód dvakrát', two); const none = await join('QQQQQQ'); if (!/nenašel/.test(none.fail ?? '')) bad('neznámý kód', none);
l.close(); await W(900); if (!h.ended) bad('zavření nepřišlo'); A.R.stop(); await W(700); const next = await room('ABCDEF'); if (!next.R) bad('uvolněný kód nejde převzít', next);
const rnd = () => new Promise(r => N.meet({ mode: 'random', size: 3, say() {}, ready: r, fail: t => r({ fail: t }) })), [x, y] = await Promise.all([rnd(), rnd()]); if (x.host === y.host) bad('náhodný soupeř', x, y);
{ // cizí, který kód nezná, se do místnosti nedostane ani se správným místem: zprávy s jiným klíčem hra zahodí
  const n = next.g.length, t = heard.map(q => /busido3\/[0-9a-f]{32}(?!\/)/.exec(q)?.[0]).filter(Boolean).at(-1); for (const s of server('wss://a').socks) if (t) s.tell(packet(0x30, [0, t.length], new TextEncoder().encode(t), new Uint8Array(80).fill(7))); await W(300); if (next.g.length !== n) bad('vpustil cizího'); }
console.log('zpráv přes servery', heard.length, 'Selhání:', fail); process.exit(Object.keys(fail).length ? 1 : 0);
