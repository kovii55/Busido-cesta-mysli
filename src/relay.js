// Spojení hráčů přes prostředníky: nikdo se nepřipojuje přímo k druhému, takže se hráči navzájem nedozvědí adresu svého zařízení (IP) a spojí se z jakékoli sítě.
// Prostředníci jsou veřejné servery MQTT přes zabezpečený WebSocket. Obsah nepřečtou: všechno je zašifrované klíčem, který si obě hry domluví mezi sebou.
// Relay se chová jako Peer z PeerJS (open, connection, disconnected, error; connect, disconnect, reconnect, destroy), takže zbytek hry o výměně neví.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://public.cloud.shiftr.io:443/', 'wss://demo.tbmq.io:443/mqtt'];
// Dva z nich chtějí jméno; je veřejné a stejné pro všechny (píšou ho na svém webu), žádné tajemství to není
const LOGIN = { 'wss://public.cloud.shiftr.io:443/': ['public', 'public'], 'wss://demo.tbmq.io:443/mqtt': ['demo'] };
export const hello = (url, id) => { const [user, pass] = (globalThis.BusidoLogin ?? LOGIN)[url] ?? []; return packet(0x10, str('MQTT'), [4, 2 | (user ? 128 : 0) | (pass ? 64 : 0), 0, 150], str(id), user ? str(user) : [], pass ? str(pass) : []); };
const ROOT = 'busido3/', te = new TextEncoder(), td = new TextDecoder(), C = () => globalThis.crypto.subtle;
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join(''), rand = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));

// --- MQTT 3.1.1, jen to nejnutnější (QoS 0; o ztracené zprávy se stará Conn) ---
const str = t => { const b = te.encode(t); return [b.length >> 8, b.length & 255, ...b]; };
export function packet(type, ...parts) {
  let n = parts.reduce((a, p) => a + p.length, 0); const head = [type]; do { let b = n % 128; n = Math.floor(n / 128); head.push(n ? b | 128 : b); } while (n);
  const out = new Uint8Array(head.length + parts.reduce((a, p) => a + p.length, 0)); out.set(head); let at = head.length; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
// Jeden server: drží spojení a po výpadku se samo obnoví
class Line {
  constructor(url, pool) { Object.assign(this, { url, pool, ws: null, up: false, buf: new Uint8Array(0), wait: 800, id: 0, heard: 0, ready: new Set() }); this.dial(); }
  dial() {
    if (this.dead) return; clearTimeout(this.timer); let ws; const Sock = globalThis.BusidoSocket ?? WebSocket;
    try { ws = this.ws = new Sock(this.url, 'mqtt'); } catch { return this.later(); }
    ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0); this.heard = Date.now();
    ws.onopen = () => ws === this.ws && this.put(hello(this.url, 'b' + hex(rand(10))));
    ws.onmessage = e => { if (ws === this.ws) { this.heard = Date.now(); this.feed(new Uint8Array(e.data)); } };
    ws.onclose = ws.onerror = () => { if (ws === this.ws) this.drop(); };
  }
  put(b) { try { if (this.ws?.readyState === 1) { this.ws.send(b); return true; } } catch {} return false; }
  drop() { const ws = this.ws; this.ws = null; this.up = false; this.ready.clear(); try { ws?.close(); } catch {} this.later(); this.pool.moved(); }
  later() { if (this.dead) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.dial(), this.wait); this.wait = Math.min(15000, this.wait * 2); }
  feed(b) {
    const all = new Uint8Array(this.buf.length + b.length); all.set(this.buf); all.set(b, this.buf.length); let at = 0;
    for (;;) {
      if (all.length - at < 2) break; let n = 0, k = 1, m = 1, c; do { c = all[at + k++]; n += (c & 127) * m; m *= 128; } while (c & 128 && at + k < all.length && k < 6);
      if (c & 128 || all.length - at - k < n) break; this.got(all[at], all.subarray(at + k, at + k + n)); at += k + n;
    }
    this.buf = all.slice(at);
  }
  got(h, b) {
    const type = h >> 4;
    if (type === 2) { if (b[1]) return this.drop(); this.up = true; this.wait = 800; for (const t of this.pool.topics.keys()) this.join(t); this.pool.moved(); }
    else if (type === 9) { const t = this.asked?.[b[0] << 8 | b[1]]; if (t && this.pool.topics.has(t)) { this.ready.add(t); this.pool.moved(); } }
    else if (type === 3) { const n = b[0] << 8 | b[1], t = td.decode(b.subarray(2, 2 + n)); for (const f of [...this.pool.topics.get(t) ?? []]) f(b.slice(2 + n + (h & 6 ? 2 : 0)), this); }
  }
  join(t) { const id = this.id = this.id % 65000 + 1; (this.asked ??= {})[id] = t; this.put(packet(0x82, [id >> 8, id & 255], str(t), [0])); }
  part(t) { this.ready.delete(t); const id = this.id = this.id % 65000 + 1; if (this.up) this.put(packet(0xa2, [id >> 8, id & 255], str(t))); }
  say(t, b) { return this.up && this.put(packet(0x30, str(t), b)); }
  tick(now) { if (this.up && now - this.heard > 40000) return this.drop(); if (this.ws && !this.up && now - this.heard > 9000) return this.drop(); if (this.up && now - (this.ping ?? 0) > 12000) { this.ping = now; this.put(new Uint8Array([0xc0, 0])); } }
  end() { this.dead = true; clearTimeout(this.timer); const ws = this.ws; this.ws = null; try { ws?.close(); } catch {} }
}
// Všechna spojení hry sdílejí stejné servery. Poslouchá se na všech, mluví se přes ten, který funguje.
const pool = {
  topics: new Map(), lines: null, watch: new Set(), clock: 0,
  hold(t, fn) { const have = this.topics.get(t); if (have) { have.add(fn); return this.moved(); } this.topics.set(t, new Set([fn])); clearTimeout(this.rest); if (!this.lines) { this.lines = (globalThis.BusidoBrokers ?? BROKERS).map(u => new Line(u, this)); this.clock = setInterval(() => { const now = Date.now(); for (const l of this.lines ?? []) l.tick(now); }, 2000); } else for (const l of this.lines) if (l.up) l.join(t); },
  free(t, fn) { const have = this.topics.get(t); if (!have?.delete(fn) || have.size) return; this.topics.delete(t); for (const l of this.lines ?? []) l.part(t); if (!this.topics.size) { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.topics.size) return; for (const l of this.lines ?? []) l.end(); this.lines = null; clearInterval(this.clock); }, 15000); } },
  live(t) { return (this.lines ?? []).filter(l => l.up && (!t || l.ready.has(t))); },
  moved() { for (const f of [...this.watch]) f(); },
  kick() { for (const l of this.lines ?? []) { l.wait = 800; if (!l.ws) l.dial(); else if (l.up) { const was = l.heard; l.ping = Date.now(); l.put(new Uint8Array([0xc0, 0])); setTimeout(() => { if (l.up && l.heard === was) l.drop(); }, 4000); } } },
};
globalThis.addEventListener?.('online', () => pool.kick());
globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pool.kick(); });

// --- šifrování ---
const keys = new Map();
const lobby = id => { // z kódu party vznikne klíč i jméno místa setkání; samotný kód se nikam neposílá
  if (!keys.has(id)) keys.set(id, (async () => { const raw = new Uint8Array(await C().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('busido3'), iterations: 100000 }, await C().importKey('raw', te.encode(id), 'PBKDF2', false, ['deriveBits']), 512)); return { raw: raw.slice(0, 32), key: await C().importKey('raw', raw.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), topic: ROOT + hex(raw.slice(32, 48)) }; })());
  return keys.get(id);
};
async function seal(key, obj) { const iv = rand(12), c = new Uint8Array(await C().encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)))), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out; }
async function unseal(key, b) { try { return JSON.parse(td.decode(await C().decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12)))); } catch { return null; } }
const pair = () => C().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']), pub = async k => b64(await C().exportKey('raw', k.publicKey));
async function agree(mine, theirs, salt, info) { const bits = await C().deriveBits({ name: 'ECDH', public: await C().importKey('raw', un64(theirs), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, mine.privateKey, 256); return C().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode(info) }, await C().importKey('raw', bits, 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }

class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ??= []).push(f); return this; } emit(e, ...a) { for (const f of this.h[e] ?? []) f(...a); } }

// Kanál mezi dvěma hráči. Zprávy mají pořadí: ztracené se pošlou znovu (a jiným serverem), dvojí se zahodí.
const DEAD = 14000;
class Conn extends Emitter {
  constructor(peer, id, host, metadata) { super(); Object.assign(this, { peer, id, host, metadata, open: false, over: false, out: [], queue: [], n: 0, got: 0, early: new Map(), heard: Date.now(), sent: 0, acked: 0, line: null, chain: Promise.resolve(), work: Promise.resolve() }); this.inTopic = `${ROOT}${id}/${host ? 'h' : 'j'}`; this.outTopic = `${ROOT}${id}/${host ? 'j' : 'h'}`; }
  start(key) { this.key = key; pool.hold(this.inTopic, this.ear = (b, l) => { this.chain = this.chain.then(async () => { const f = await unseal(key, b); if (f) this.read(f, l); }); }); this.clock = setInterval(() => this.tick(), 250); }
  ready() { if (this.open || this.over) return; this.open = true; this.emit('open'); }
  best() { const l = pool.live(); return l.includes(this.line) ? this.line : this.line = l[0] ?? null; }
  frame(f, line = this.best()) { this.sent = Date.now(); this.told = this.got; if (!line || !this.key) return; const key = this.key; this.work = this.work.then(async () => { line.say(this.outTopic, await seal(key, { a: this.got, ...f })); }).catch(() => {}); }
  send(m) { if (this.over) return; this.queue.push(m); this.flushing ??= setTimeout(() => this.flush(), 20); }
  flush() { this.flushing = null; if (!this.queue.length || this.over) return; const f = { n: ++this.n, d: this.queue.splice(0, 24) }; this.out.push({ f, t: Date.now() }); this.frame(f); if (this.queue.length) this.flushing = setTimeout(() => this.flush(), 5); }
  read(f, l) {
    if (this.over) return; this.heard = Date.now(); if (l?.up) { if (!this.line?.up) this.line = l; } this.ready();
    if (Number.isInteger(f.a)) while (this.out.length && this.out[0].f.n <= f.a) this.out.shift();
    if (f.bye) return this.finish(false);
    if (f.p) this.frame({});
    if (!Number.isInteger(f.n) || !Array.isArray(f.d)) return;
    if (f.n > this.got && f.n < this.got + 400) this.early.set(f.n, f.d);
    while (this.early.has(this.got + 1)) { const d = this.early.get(++this.got); this.early.delete(this.got); for (const m of d) { this.emit('data', m); if (this.over) return; } }
    if (this.early.size || f.n <= this.told) this.frame({}); // něco chybí, nebo druhý neví, že už to mám
  }
  tick() {
    const now = Date.now(); if (this.over) return;
    if (now - this.heard > DEAD) return this.finish(false);
    const old = this.out[0];
    if (old && now - old.t > 900) { const l = pool.live(), other = l.find(x => x !== this.line); if (now - old.t0 > 1500 || !this.line?.up) this.line = other ?? this.line; for (const q of this.out.slice(0, 12)) { q.t0 ??= q.t; q.t = now; this.frame(q.f, this.best()); } } // bez odpovědi: znovu, příště jiným serverem
    else if (this.got > (this.told ?? 0) && now - this.sent > 200) this.frame({});
    else if (now - this.sent > 2500) this.frame({ p: 1 });
  }
  finish(mine) { if (this.over) return; if (mine) { this.flush(); for (const l of pool.live().slice(0, 2)) this.frame({ bye: 1 }, l); } this.over = true; this.open = false; clearInterval(this.clock); clearTimeout(this.flushing); this.peer.conns.delete(this); setTimeout(() => pool.free(this.inTopic, this.ear), 50); this.emit('close'); }
  close() { this.finish(true); }
}

export class Relay extends Emitter {
  constructor(id) { super(); if (typeof id !== 'string') id = null; Object.assign(this, { id: id ?? hex(rand(8)), named: !!id, conns: new Set(), destroyed: false, away: false, begun: false, seen: new Set() }); this.look = () => this.moved(); pool.watch.add(this.look); queueMicrotask(() => this.begin()); }
  get disconnected() { return this.away || !pool.live().length; }
  async begin() {
    if (!globalThis.crypto?.subtle) return this.fail('browser-incompatible');
    try { this.room = await lobby(this.id); } catch { return this.fail('browser-incompatible'); }
    if (this.destroyed) return; this.nonce = hex(rand(8)); this.listen();
    this.slow = setTimeout(() => { if (!this.begun) this.fail('network'); }, 14000);
  }
  // Pojmenovaný hráč (drží kód) poslouchá na místě setkání; bezejmennému stačí spojení se serverem
  listen() { if (this.away || this.destroyed) return; this.since = Date.now(); this.asked = null; const t = this.named ? this.room.topic : ROOT + this.id; this.topic = t; pool.hold(t, this.ear ??= (b, l) => this.named && this.knock(b, l)); this.moved(); }
  moved() {
    if (this.destroyed || !this.topic || this.away) return; const live = pool.live(this.topic); if (!live.length) { this.lost = true; return; }
    if (this.lost) { this.lost = false; this.since = Date.now(); this.asked = null; } // po výpadku se místo zkouší převzít znovu
    if (!this.named) return this.opened();
    for (const l of live) { if (this.asked?.has(l)) continue; (this.asked ??= new Set()).add(l); this.tellAll({ q: this.nonce }, l); } // nedrží ten samý kód už někdo jiný?
    this.claim ??= setTimeout(() => this.opened(), 1300);
  }
  opened() { if (this.begun || this.destroyed || this.failed) return; this.begun = true; clearTimeout(this.slow); this.emit('open', this.id); }
  async tellAll(m, line = null) { const b = await seal(this.room.key, m); for (const l of line ? [line] : pool.live()) l.say(this.room.topic, b); }
  async knock(b, l) {
    const m = await unseal(this.room.key, b); if (!m || this.destroyed || this.away) return;
    const age = Date.now() - this.since, held = this.begun && age > 1300; // drží ho už ustáleně
    if (typeof m.q === 'string' && m.q !== this.nonce) { if (held || m.q > this.nonce) this.tellAll({ t: m.q, age: held ? age : 0 }, l); return; }
    if (typeof m.t === 'string') { if (m.t !== this.nonce) return; if (!this.begun) this.fail('unavailable-id'); else if (m.age > age) this.disconnect(); return; } // kód mezitím převzal někdo jiný
    if (typeof m.s !== 'string' || !/^[0-9a-f]{32}$/.test(m.s) || typeof m.pk !== 'string' || !held) return;
    let c = this.seen.has(m.s) ? [...this.conns].find(x => x.id === m.s) : null;
    if (!c) {
      if (this.seen.has(m.s) || this.conns.size > 40) return; this.seen.add(m.s); if (this.seen.size > 500) this.seen.clear();
      c = new Conn(this, m.s, true, m.m); this.conns.add(c);
      c.hello = (async () => { const k = await pair(); c.start(await agree(k, m.pk, this.room.raw, m.s)); return seal(this.room.key, { r: m.s, pk: await pub(k) }); })().catch(() => null);
      this.emit('connection', c);
    }
    const back = await c.hello; if (back && !c.over) l.say(`${ROOT}${m.s}/s`, back);
  }
  connect(id, { metadata } = {}) {
    const c = new Conn(this, hex(rand(16)), false, metadata), t = `${ROOT}${c.id}/s`; this.conns.add(c); let done = false, from = 0;
    const stop = () => { done = true; clearInterval(timer); pool.free(t, ear); pool.watch.delete(early); }, asked = new Set(); let hello = null, to = null, ear = null;
    const ask = () => { if (done) return; if (c.over || this.destroyed) return stop(); const live = hello && to ? pool.live(t) : []; if (live.length) from ||= Date.now(); for (const l of live) l.say(to, hello); if (from && Date.now() - from > 6000) { stop(); c.over = true; this.conns.delete(c); this.emit('error', { type: 'peer-unavailable' }); } };
    const timer = setInterval(ask, 900), early = () => { if (done) return pool.watch.delete(early); const l = hello && pool.live(t).find(x => !asked.has(x)); if (l) { asked.add(l); from ||= Date.now(); l.say(to, hello); } }; pool.watch.add(early);
    (async () => {
      const room = await lobby(id), k = await pair(); hello = await seal(room.key, { s: c.id, pk: await pub(k), m: metadata }); to = room.topic;
      pool.hold(t, ear = async (b, l) => { if (done) return; const m = await unseal(room.key, b); if (done || m?.r !== c.id || typeof m.pk !== 'string') return; stop(); const key = await agree(k, m.pk, room.raw, c.id).catch(() => null); if (!key || c.over) return; c.line = l; c.heard = Date.now(); c.start(key); const go = () => { if (c.over || c.open) return; if (pool.live(c.inTopic).length) c.frame({ p: 1 }); setTimeout(go, 400); }; go(); });
      early();
    })().catch(() => { stop(); this.fail('browser-incompatible'); });
    return c;
  }
  fail(type) { if (this.destroyed || this.failed) return; if (!this.begun) { this.failed = true; clearTimeout(this.claim); clearTimeout(this.slow); if (this.topic && !this.away) pool.free(this.topic, this.ear); this.away = true; } this.emit('error', { type }); }
  disconnect() { if (this.away || this.destroyed) return; this.away = true; if (this.topic) pool.free(this.topic, this.ear); this.emit('disconnected'); }
  reconnect() { if (this.destroyed) return; pool.kick(); if (!this.away) return; this.away = false; this.listen(); }
  destroy() { if (this.destroyed) return; for (const c of [...this.conns]) c.close(); this.destroyed = true; clearTimeout(this.slow); clearTimeout(this.claim); pool.watch.delete(this.look); if (this.topic && !this.away) pool.free(this.topic, this.ear); }
}
export const lines = () => (pool.lines ?? []).map(l => ({ url: l.url, up: l.up }));
