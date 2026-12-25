/* Dilia Scan: records -> bytes and back. Used for the password on the scan library and for the backup file. Encryption: AES-256-GCM, the key comes from the password with PBKDF2 (SHA-256, 600,000 rounds). Everything happens in this browser. */
window.ScanVault = (() => {
'use strict';
const enc = new TextEncoder(), dec = new TextDecoder(), ROUNDS = 600000, MAGIC = 'DILIASCAN1\n', u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; }, rnd = n => crypto.getRandomValues(new Uint8Array(n));
const join = l => { let n = 0; for (const p of l) n += p.length; const o = new Uint8Array(n); n = 0; for (const p of l) { o.set(p, n); n += p.length; } return o; };
async function pack(rec) {                              // pictures inside the record go behind its text part
  const pics = [], text = enc.encode(JSON.stringify(rec, (k, v) => v instanceof Blob ? { $pic: pics.push(v) - 1 } : v)), out = [u32(text.length), text, u32(pics.length)];
  for (const b of pics) { const t = enc.encode(b.type || ''), d = new Uint8Array(await b.arrayBuffer()); out.push(u32(t.length), t, u32(d.length), d); } return join(out);
}
function unpack(u) {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength); let at = 0; const num = () => { if (at + 4 > u.length) throw new Error('short'); const n = v.getUint32(at); at += 4; return n; }, take = n => { if (at + n > u.length) throw new Error('short'); at += n; return u.subarray(at - n, at); };
  const text = dec.decode(take(num())), n = num(), pics = []; if (n > 500) throw new Error('pictures'); for (let i = 0; i < n; i++) { const type = dec.decode(take(num())); pics.push(new Blob([take(num()).slice()], { type })); }
  return JSON.parse(text, (k, x) => x && typeof x === 'object' && Number.isInteger(x.$pic) ? pics[x.$pic] : x);
}
async function key(password, salt, rounds = ROUNDS) { const k = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
const lock = async (k, u, about) => { const iv = rnd(12); return { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(about) }, k, u)) }; };
const open = async (k, iv, data, about) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(about) }, k, data));

/* ---------- the library in this browser: a sealed record keeps only its number in the clear ---------- */
const seal = async (k, store, rec) => { const { iv, data } = await lock(k, await pack(rec), store + rec.id); return { id: rec.id, sealed: 1, iv, data }; };
const unseal = async (k, store, rec) => unpack(await open(k, rec.iv, rec.data, store + rec.id));
async function newLock(password) { const salt = rnd(16), k = await key(password, salt), t = await lock(k, enc.encode('dilia'), 'check'); return { k, meta: { id: 'lock', salt, rounds: ROUNDS, iv: t.iv, test: t.data } }; }
async function tryLock(password, m) { const k = await key(password, m.salt, m.rounds); try { return dec.decode(await open(k, m.iv, m.test, 'check')) === 'dilia' ? k : null; } catch (e) { return null; } }

/* ---------- one backup file: a head, then record after record ---------- */
async function backup(records, password, tell) {        // records: async generator of { store, rec }
  const salt = rnd(16), k = password ? await key(password, salt) : null, parts = [enc.encode(MAGIC), new Uint8Array([k ? 1 : 0]), salt, u32(k ? ROUNDS : 0)]; let n = 0;
  for await (const r of records) { let u = await pack(r); if (k) { const c = await lock(k, u, 'backup' + n); u = join([c.iv, c.data]); } parts.push(new Blob([u32(u.length), u])); n++; if (tell) tell(n); }
  const end = enc.encode('END' + n); let last = end; if (k) { const c = await lock(k, end, 'end'); last = join([c.iv, c.data]); } parts.push(u32(0), u32(last.length), last); return new Blob(parts, { type: 'application/octet-stream' });
}
const bytes = async (f, a, n) => { const u = new Uint8Array(await f.slice(a, a + n).arrayBuffer()); if (u.length !== n) throw new Error('short'); return u; }, count = u => new DataView(u.buffer).getUint32(0);
async function head(f) { const m = MAGIC.length; if (f.size < m + 21 || dec.decode(await bytes(f, 0, m)) !== MAGIC) throw new Error('type'); const u = await bytes(f, m, 21); return { locked: u[0] === 1, salt: u.slice(1, 17), rounds: count(u.slice(17, 21)), at: m + 21 }; }
async function* restore(f, password) {                  // gives { store, rec }; throws 'password', or 'short' for a damaged or cut file
  const h = await head(f); if (h.locked && !(h.rounds >= 1 && h.rounds <= 5000000)) throw new Error('short'); const k = h.locked ? await key(password || '', h.salt, h.rounds) : null; let at = h.at, n = 0;
  for (;;) { const len = count(await bytes(f, at, 4)); at += 4; if (!len) break; if (len > 400e6) throw new Error('short'); let u = await bytes(f, at, len); at += len; if (k) try { u = await open(k, u.slice(0, 12), u.slice(12), 'backup' + n); } catch (e) { throw new Error(n ? 'short' : 'password'); } n++; yield unpack(u); }
  const len = count(await bytes(f, at, 4)); if (len > 100) throw new Error('short'); let u = await bytes(f, at + 4, len); if (k) try { u = await open(k, u.slice(0, 12), u.slice(12), 'end'); } catch (e) { throw new Error(n ? 'short' : 'password'); } if (dec.decode(u) !== 'END' + n) throw new Error('short');
}
return { pack, unpack, seal, unseal, newLock, tryLock, backup, restore, head };
})();
