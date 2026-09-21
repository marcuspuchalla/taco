/**
 * CBOR Test Container - Node.js with tiny-cbor library
 *
 * NOTE: @levischuck/tiny-cbor exports { CBORTag, decodeCBOR, decodePartialCBOR,
 * encodeCBOR }. The previous version of this adapter called a non-existent
 * `decodeFirstSync`, which made every test fail with a bridge error.
 * decodeCBOR requires a plain Uint8Array/DataView (a Node Buffer is rejected
 * with "Unsupported data type") and enforces full input consumption.
 */

const http = require('http');
const tinyCbor = require('@levischuck/tiny-cbor');

const PORT = 8080;
const LIBRARY_NAME = 'tiny-cbor';
const LIBRARY_VERSION = '0.3.2';
const MAX_BODY_SIZE = 10 * 1024 * 1024; // 10MB limit

/**
 * Byte-string map keys become bare lowercase hex (see docker/PROTOCOL.md).
 */
function mapKeyToString(k) {
  if (typeof k === 'object' && k !== null) {
    const safe = toJsonSafe(k);
    if (safe && typeof safe === 'object' && typeof safe.__cbor_bytes__ === 'string') {
      return safe.__cbor_bytes__.toLowerCase();
    }
    return JSON.stringify(safe);
  }
  return String(k);
}

/**
 * Emit a tag marker. Bignum tags (2/3) carry the DECIMAL string of the
 * unsigned magnitude on the wire (see docker/PROTOCOL.md "Bignums").
 */
function tagToMarker(tag, inner) {
  const t = Number(tag);
  if (t === 2 || t === 3) {
    let buf = null;
    if (Buffer.isBuffer(inner) || inner instanceof Uint8Array) buf = Buffer.from(inner);
    else if (inner instanceof ArrayBuffer) buf = Buffer.from(inner);
    if (buf !== null) {
      const magnitude = buf.length === 0 ? 0n : BigInt('0x' + buf.toString('hex'));
      return { __cbor_tag__: t, __cbor_value__: magnitude.toString() };
    }
    if (typeof inner === 'bigint') {
      const magnitude = t === 2 ? inner : (-1n - inner);
      return { __cbor_tag__: t, __cbor_value__: magnitude.toString() };
    }
  }
  return { __cbor_tag__: t, __cbor_value__: toJsonSafe(inner) };
}

function toJsonSafe(value) {
  if (value === undefined) return { __cbor_undefined__: true };
  if (value === null) return null;

  if (value instanceof ArrayBuffer) {
    return { __cbor_bytes__: Buffer.from(value).toString('hex') };
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return { __cbor_bytes__: Buffer.from(value).toString('hex') };
  }

  if (typeof value === 'number') {
    if (Number.isNaN(value)) return { __cbor_float__: 'NaN' };
    if (value === Infinity) return { __cbor_float__: 'Infinity' };
    if (value === -Infinity) return { __cbor_float__: '-Infinity' };
    return value;
  }

  if (typeof value === 'bigint') {
    if (value > 9007199254740991n || value < -9007199254740991n) {
      return value.toString();
    }
    return Number(value);
  }

  if (value instanceof tinyCbor.CBORTag) {
    return tagToMarker(value.tag, value.value);
  }

  if (value instanceof Map) {
    const obj = {};
    for (const [k, v] of value) {
      const key = mapKeyToString(k);
      obj[key] = toJsonSafe(v);
    }
    return obj;
  }

  if (Array.isArray(value)) return value.map(toJsonSafe);

  if (typeof value === 'object') {
    const result = {};
    for (const [k, v] of Object.entries(value)) {
      result[k] = toJsonSafe(v);
    }
    return result;
  }

  return value;
}

/**
 * Convert a non-negative decimal string to big-endian magnitude bytes.
 */
function decimalToBytes(decimalStr) {
  let n = BigInt(decimalStr);
  if (n === 0n) return new Uint8Array([0]);
  const bytes = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  return new Uint8Array(bytes);
}

function fromJsonSafe(value) {
  if (value === null || value === undefined) return value;

  if (typeof value === 'object' && !Array.isArray(value)) {
    if ('__cbor_bytes__' in value) {
      return new Uint8Array(Buffer.from(value.__cbor_bytes__, 'hex'));
    }
    if ('__cbor_float__' in value) {
      if (value.__cbor_float__ === 'NaN') return NaN;
      if (value.__cbor_float__ === 'Infinity') return Infinity;
      if (value.__cbor_float__ === '-Infinity') return -Infinity;
    }
    if ('__cbor_tag__' in value && '__cbor_value__' in value) {
      const tag = value.__cbor_tag__;
      if ((tag === 2 || tag === 3) && typeof value.__cbor_value__ === 'string' && /^[0-9]+$/.test(value.__cbor_value__)) {
        return new tinyCbor.CBORTag(tag, decimalToBytes(value.__cbor_value__));
      }
      return new tinyCbor.CBORTag(tag, fromJsonSafe(value.__cbor_value__));
    }
    if ('__cbor_undefined__' in value) return undefined;

    // tiny-cbor encodes maps, not plain objects
    const result = new Map();
    for (const [k, v] of Object.entries(value)) {
      result.set(k, fromJsonSafe(v));
    }
    return result;
  }

  if (Array.isArray(value)) return value.map(fromJsonSafe);
  return value;
}

function hexToUint8Array(hexString) {
  const clean = hexString.replace(/\s+/g, '');
  if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16);
  }
  return out;
}

function decodeHex(hexString) {
  const startTime = process.hrtime.bigint();
  try {
    const bytes = hexToUint8Array(hexString);
    const result = tinyCbor.decodeCBOR(bytes);
    const duration = Number(process.hrtime.bigint() - startTime) / 1_000_000;
    return { success: true, result: toJsonSafe(result), duration_ms: duration };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function encodeValue(value) {
  const startTime = process.hrtime.bigint();
  try {
    const jsValue = fromJsonSafe(value);
    const encoded = tinyCbor.encodeCBOR(jsValue);
    const hex = Buffer.from(encoded).toString('hex');
    const duration = Number(process.hrtime.bigint() - startTime) / 1_000_000;
    return { success: true, hex, duration_ms: duration };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        req.destroy();
        reject(new Error('Request body too large (max 10MB)'));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch (e) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

async function handleRequest(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200);
      res.end(JSON.stringify({ status: 'ok', library: LIBRARY_NAME, version: LIBRARY_VERSION, language: 'nodejs' }));
      return;
    }

    if (req.method === 'POST' && req.url === '/decode') {
      const body = await parseBody(req);
      if (!body.hex) {
        res.writeHead(400);
        res.end(JSON.stringify({ success: false, error: 'Missing "hex" field' }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify(decodeHex(body.hex)));
      return;
    }

    if (req.method === 'POST' && req.url === '/encode') {
      const body = await parseBody(req);
      if (!('value' in body)) {
        res.writeHead(400);
        res.end(JSON.stringify({ success: false, error: 'Missing "value" field' }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify(encodeValue(body.value)));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ success: false, error: error.message }));
  }
}

const server = http.createServer(handleRequest);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`CBOR test container (${LIBRARY_NAME} ${LIBRARY_VERSION}) listening on port ${PORT}`);
});
