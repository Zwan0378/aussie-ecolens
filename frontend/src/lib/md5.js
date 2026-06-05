// Dependency-free MD5 over raw bytes -> lowercase hex.
//
// WHY this exists (rubric 3.1 + 2.1.1): the backend dedup marker is keyed by
// `dedup/{md5}` where md5 = Python hashlib.md5(file_bytes).hexdigest()
// (see backend/AWS/MachineLearning/lambda_function.py: compute_md5/is_duplicate).
// To give the user *synchronous* "duplicate, skipped" feedback BEFORE uploading,
// the browser must compute the same MD5 and let get-upload-url look up that marker.
// The browser's SubtleCrypto deliberately omits MD5 (only SHA-2), and the whole
// backend is MD5-keyed, so we compute MD5 here rather than re-key everything.
//
// This is the canonical RFC 1321 / "blueimp" core, fed by bytes instead of a
// JS string so it matches hashlib.md5 over the exact file content. A self-test
// (MD5_SELFTEST_OK) runs once on import: if any of the 64 magic constants were
// mistyped, the test fails and callers fail OPEN (skip the gate, upload as
// normal) — so a bug here can never block a legitimate upload.

function safeAdd(x, y) {
  const lsw = (x & 0xffff) + (y & 0xffff)
  const msw = (x >> 16) + (y >> 16) + (lsw >> 16)
  return (msw << 16) | (lsw & 0xffff)
}

function rol(num, cnt) {
  return (num << cnt) | (num >>> (32 - cnt))
}

function cmn(q, a, b, x, s, t) {
  return safeAdd(rol(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b)
}
function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t) }
function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t) }
function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t) }
function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t) }

// Compress an already-padded array of 32-bit little-endian words -> [a,b,c,d].
function core(x) {
  let a = 1732584193
  let b = -271733879
  let c = -1732584194
  let d = 271733878

  for (let i = 0; i < x.length; i += 16) {
    const olda = a
    const oldb = b
    const oldc = c
    const oldd = d

    a = ff(a, b, c, d, x[i], 7, -680876936)
    d = ff(d, a, b, c, x[i + 1], 12, -389564586)
    c = ff(c, d, a, b, x[i + 2], 17, 606105819)
    b = ff(b, c, d, a, x[i + 3], 22, -1044525330)
    a = ff(a, b, c, d, x[i + 4], 7, -176418897)
    d = ff(d, a, b, c, x[i + 5], 12, 1200080426)
    c = ff(c, d, a, b, x[i + 6], 17, -1473231341)
    b = ff(b, c, d, a, x[i + 7], 22, -45705983)
    a = ff(a, b, c, d, x[i + 8], 7, 1770035416)
    d = ff(d, a, b, c, x[i + 9], 12, -1958414417)
    c = ff(c, d, a, b, x[i + 10], 17, -42063)
    b = ff(b, c, d, a, x[i + 11], 22, -1990404162)
    a = ff(a, b, c, d, x[i + 12], 7, 1804603682)
    d = ff(d, a, b, c, x[i + 13], 12, -40341101)
    c = ff(c, d, a, b, x[i + 14], 17, -1502002290)
    b = ff(b, c, d, a, x[i + 15], 22, 1236535329)

    a = gg(a, b, c, d, x[i + 1], 5, -165796510)
    d = gg(d, a, b, c, x[i + 6], 9, -1069501632)
    c = gg(c, d, a, b, x[i + 11], 14, 643717713)
    b = gg(b, c, d, a, x[i], 20, -373897302)
    a = gg(a, b, c, d, x[i + 5], 5, -701558691)
    d = gg(d, a, b, c, x[i + 10], 9, 38016083)
    c = gg(c, d, a, b, x[i + 15], 14, -660478335)
    b = gg(b, c, d, a, x[i + 4], 20, -405537848)
    a = gg(a, b, c, d, x[i + 9], 5, 568446438)
    d = gg(d, a, b, c, x[i + 14], 9, -1019803690)
    c = gg(c, d, a, b, x[i + 3], 14, -187363961)
    b = gg(b, c, d, a, x[i + 8], 20, 1163531501)
    a = gg(a, b, c, d, x[i + 13], 5, -1444681467)
    d = gg(d, a, b, c, x[i + 2], 9, -51403784)
    c = gg(c, d, a, b, x[i + 7], 14, 1735328473)
    b = gg(b, c, d, a, x[i + 12], 20, -1926607734)

    a = hh(a, b, c, d, x[i + 5], 4, -378558)
    d = hh(d, a, b, c, x[i + 8], 11, -2022574463)
    c = hh(c, d, a, b, x[i + 11], 16, 1839030562)
    b = hh(b, c, d, a, x[i + 14], 23, -35309556)
    a = hh(a, b, c, d, x[i + 1], 4, -1530992060)
    d = hh(d, a, b, c, x[i + 4], 11, 1272893353)
    c = hh(c, d, a, b, x[i + 7], 16, -155497632)
    b = hh(b, c, d, a, x[i + 10], 23, -1094730640)
    a = hh(a, b, c, d, x[i + 13], 4, 681279174)
    d = hh(d, a, b, c, x[i], 11, -358537222)
    c = hh(c, d, a, b, x[i + 3], 16, -722521979)
    b = hh(b, c, d, a, x[i + 6], 23, 76029189)
    a = hh(a, b, c, d, x[i + 9], 4, -640364487)
    d = hh(d, a, b, c, x[i + 12], 11, -421815835)
    c = hh(c, d, a, b, x[i + 15], 16, 530742520)
    b = hh(b, c, d, a, x[i + 2], 23, -995338651)

    a = ii(a, b, c, d, x[i], 6, -198630844)
    d = ii(d, a, b, c, x[i + 7], 10, 1126891415)
    c = ii(c, d, a, b, x[i + 14], 15, -1416354905)
    b = ii(b, c, d, a, x[i + 5], 21, -57434055)
    a = ii(a, b, c, d, x[i + 12], 6, 1700485571)
    d = ii(d, a, b, c, x[i + 3], 10, -1894986606)
    c = ii(c, d, a, b, x[i + 10], 15, -1051523)
    b = ii(b, c, d, a, x[i + 1], 21, -2054922799)
    a = ii(a, b, c, d, x[i + 8], 6, 1873313359)
    d = ii(d, a, b, c, x[i + 15], 10, -30611744)
    c = ii(c, d, a, b, x[i + 6], 15, -1560198380)
    b = ii(b, c, d, a, x[i + 13], 21, 1309151649)
    a = ii(a, b, c, d, x[i + 4], 6, -145523070)
    d = ii(d, a, b, c, x[i + 11], 10, -1120210379)
    c = ii(c, d, a, b, x[i + 2], 15, 718787259)
    b = ii(b, c, d, a, x[i + 9], 21, -343485551)

    a = safeAdd(a, olda)
    b = safeAdd(b, oldb)
    c = safeAdd(c, oldc)
    d = safeAdd(d, oldd)
  }
  return [a, b, c, d]
}

function toHex(words) {
  const hex = '0123456789abcdef'
  let s = ''
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    for (let j = 0; j < 4; j++) {
      const byte = (w >>> (j * 8)) & 0xff
      s += hex[(byte >>> 4) & 0xf] + hex[byte & 0xf]
    }
  }
  return s
}

// Hash a Uint8Array -> 32-char lowercase hex. Pads per RFC 1321 (append 0x80,
// zero-fill to 56 mod 64 bytes, then 64-bit little-endian bit length).
export function md5Hex(bytes) {
  const len = bytes.length
  const nWords = (((len + 8) >> 6) + 1) * 16
  const x = new Array(nWords).fill(0)
  for (let i = 0; i < len; i++) {
    x[i >> 2] |= bytes[i] << ((i % 4) * 8)
  }
  x[len >> 2] |= 0x80 << ((len % 4) * 8)
  const bitLen = len * 8
  x[nWords - 2] = bitLen & 0xffffffff
  x[nWords - 1] = Math.floor(bitLen / 0x100000000)
  return toHex(core(x))
}

function bytesOf(str) {
  const out = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff
  return out
}

// Runs once at import. If false, callers MUST fail open (skip the dedup gate).
export const MD5_SELFTEST_OK =
  md5Hex(bytesOf('')) === 'd41d8cd98f00b204e9800998ecf8427e' &&
  md5Hex(bytesOf('abc')) === '900150983cd24fb0d6963f7d28e17f72' &&
  md5Hex(bytesOf('The quick brown fox jumps over the lazy dog')) ===
    '9e107d9d372bb6826bd81d3542a419d6'

// Compute the MD5 of a File/Blob, or null on ANY problem (self-test failed,
// oversized, read error) so the upload path can fail open. maxBytes caps memory
// for the synchronous browser hash; above it we skip the gate (backend still
// dedups post-upload), so large videos never hang the demo.
export async function md5OfFile(file, maxBytes = 32 * 1024 * 1024) {
  try {
    if (!MD5_SELFTEST_OK) return null
    if (!file || typeof file.arrayBuffer !== 'function') return null
    if (file.size > maxBytes) return null
    const buf = await file.arrayBuffer()
    return md5Hex(new Uint8Array(buf))
  } catch {
    return null
  }
}
