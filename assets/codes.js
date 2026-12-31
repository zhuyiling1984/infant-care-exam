/* Shared invite-code + receipt utilities. No external dependencies. */
(function (global) {
  "use strict";

  var ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // 32 chars, no I L O U

  // ---------- synchronous SHA-256 ----------
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256Bytes(bytes) {
    var l = bytes.length;
    var padded = Math.ceil((l + 9) / 64) * 64;
    var buf = new Uint8Array(padded);
    buf.set(bytes);
    buf[l] = 0x80;
    var bitLen = l * 8;
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    buf[padded - 8] = (hi >>> 24) & 255; buf[padded - 7] = (hi >>> 16) & 255;
    buf[padded - 6] = (hi >>> 8) & 255; buf[padded - 5] = hi & 255;
    buf[padded - 4] = (lo >>> 24) & 255; buf[padded - 3] = (lo >>> 16) & 255;
    buf[padded - 2] = (lo >>> 8) & 255; buf[padded - 1] = lo & 255;

    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Uint32Array(64);
    for (var off = 0; off < padded; off += 64) {
      for (var i = 0; i < 16; i++) {
        w[i] = ((buf[off + i * 4] << 24) | (buf[off + i * 4 + 1] << 16) | (buf[off + i * 4 + 2] << 8) | buf[off + i * 4 + 3]) >>> 0;
      }
      for (var j = 16; j < 64; j++) {
        var s0 = (rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3)) >>> 0;
        var s1 = (rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10)) >>> 0;
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var k = 0; k < 64; k++) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var t1 = (h + S1 + ch + K[k] + w[k]) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = new Uint8Array(32);
    for (var m = 0; m < 8; m++) {
      out[m * 4] = (H[m] >>> 24) & 255; out[m * 4 + 1] = (H[m] >>> 16) & 255;
      out[m * 4 + 2] = (H[m] >>> 8) & 255; out[m * 4 + 3] = H[m] & 255;
    }
    return out;
  }

  function utf8(str) { return new TextEncoder().encode(str); }
  function hex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += ("0" + bytes[i].toString(16)).slice(-2);
    return s;
  }
  function base32(bytes, len) {
    var bits = "";
    for (var i = 0; i < bytes.length; i++) bits += ("00000000" + bytes[i].toString(2)).slice(-8);
    var out = "";
    for (var j = 0; j < len; j++) out += ALPHABET.charAt(parseInt(bits.slice(j * 5, j * 5 + 5), 2));
    return out;
  }

  function secret() {
    var c = global.EXAM_CONFIG || {};
    return c.secret || "YJ-YINGYINGSHI-FALLBACK";
  }

  // ---------- invite codes ----------
  function checkFor(payload) {
    return base32(sha256Bytes(utf8(secret() + "|" + payload)), 4);
  }
  function makeCode(paper, serial) {
    paper = String(paper || "A").toUpperCase();
    serial = String(serial || "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 6);
    var payload = paper + serial;
    return "YB-" + paper + serial + "-" + checkFor(payload);
  }
  function randomSerial() {
    var arr = new Uint8Array(6);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(arr);
    else for (var i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 256);
    var s = "";
    for (var j = 0; j < 6; j++) s += ALPHABET.charAt(arr[j] % 32);
    return s;
  }
  function normalizeCode(raw) {
    return String(raw || "").toUpperCase().replace(/\s+/g, "").replace(/[—–_]/g, "-");
  }
  function verifyCode(raw) {
    var code = normalizeCode(raw);
    var m = code.match(/^YB-?([ABC])([0-9A-Z]{6})-?([0-9A-Z]{4})$/);
    if (!m) return { ok: false, reason: "邀请码格式不正确，应为 YB-AXXXXXX-XXXX 形式" };
    var payload = m[1] + m[2];
    var expect = checkFor(payload);
    if (expect !== m[3]) return { ok: false, reason: "邀请码校验失败，请核对是否输错字符或联系发码人" };
    return { ok: true, code: "YB-" + m[1] + m[2] + "-" + m[3], paper: m[1], serial: m[2] };
  }

  // ---------- receipts ----------
  function b64urlEncode(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlDecode(str) {
    var b64 = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function encodeReceipt(obj) {
    var b = b64urlEncode(utf8(JSON.stringify(obj)));
    return "R1-" + b + "-" + base32(sha256Bytes(utf8(secret() + "|R1-" + b)), 4);
  }
  function decodeReceipt(raw) {
    var s = String(raw || "").replace(/\s+/g, "");
    var m = s.match(/^R1-([A-Za-z0-9_-]+)-([0-9A-Z]{4})$/);
    if (!m) return { ok: false, reason: "回执格式不正确" };
    var expect = base32(sha256Bytes(utf8(secret() + "|R1-" + m[1])), 4);
    if (expect !== m[2]) return { ok: false, reason: "回执校验失败，可能复制不完整" };
    try {
      var json = new TextDecoder().decode(b64urlDecode(m[1]));
      return { ok: true, data: JSON.parse(json) };
    } catch (e) { return { ok: false, reason: "回执内容无法解析" }; }
  }

  global.YBCodes = {
    sha256Hex: function (str) { return hex(sha256Bytes(utf8(str))); },
    makeCode: makeCode,
    randomSerial: randomSerial,
    verifyCode: verifyCode,
    normalizeCode: normalizeCode,
    encodeReceipt: encodeReceipt,
    decodeReceipt: decodeReceipt,
    ALPHABET: ALPHABET
  };
})(window);
