/**
 * CBOR Test Container - Node.js with nachos library
 * Implements the standard HTTP bridge protocol
 */

import http from 'http';
import { decode, encode } from '@marcuspuchalla/nachos';

const PORT = 8080;
const LIBRARY_NAME = 'nachos';
const LIBRARY_VERSION = '0.3.0';
const LANGUAGE = 'nodejs';
const MAX_BODY_SIZE = 10 * 1024 * 1024; // 10MB limit

/**
 * Convert JavaScript value to JSON-safe format with type markers
 */
function toJsonSafe(value) {
  if (value === undefined) {
    return { __cbor_undefined__: true };
  }

  if (value === null) {
    return null;
  }

  if (value instanceof Uint8Array) {
    return { __cbor_bytes__: Buffer.from(value).toString('hex') };
  }

  if (typeof value === 'number') {
    if (Number.isNaN(value)) {
      return { __cbor_float__: 'NaN' };
    }
    if (value === Infinity) {
      return { __cbor_float__: 'Infinity' };
    }
    if (value === -Infinity) {
      return { __cbor_float__: '-Infinity' };
    }
    return value;
  }

  if (typeof value === 'bigint') {
    const str = value.toString();
    // Keep as string for large values
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      return str;
    }
    return Number(value);
  }

  // Handle nachos indefinite-length string wrappers:
  //   { type: 'cbor-byte-string', bytes: Uint8Array, chunks: [...] }
  //   { type: 'cbor-text-string', text: string, chunks: [...] }
  if (value && typeof value === 'object' && typeof value.type === 'string') {
    if (value.type === 'cbor-byte-string' && value.bytes instanceof Uint8Array) {
      return { __cbor_bytes__: Buffer.from(value.bytes).toString('hex') };
    }
    if (value.type === 'cbor-text-string' && typeof value.text === 'string') {
      return value.text;
    }
  }

  // Handle nachos Tagged values. Shape varies: plain tags are { tag, value },
  // Plutus tags (102, 121-127) are { tag, value, plutus } - so detect by the
  // presence of a numeric `tag` plus `value` own-properties, NOT by key count.
  if (
    value && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.tag === 'number' &&
    Object.prototype.hasOwnProperty.call(value, 'value')
  ) {
    const tag = Number(value.tag);
    // Bignum tags: PROTOCOL requires the decimal string of the unsigned
    // magnitude. nachos returns the SEMANTIC BigInt (negative for tag 3).
    if ((tag === 2 || tag === 3) && typeof value.value === 'bigint') {
      const magnitude = tag === 2 ? value.value : (-1n - value.value);
      return { __cbor_tag__: tag, __cbor_value__: magnitude.toString() };
    }
    return {
      __cbor_tag__: tag,
      __cbor_value__: toJsonSafe(value.value)
    };
  }

  // Handle Map objects. Byte-string keys become bare lowercase hex (PROTOCOL.md).
  if (value instanceof Map) {
    const obj = {};
    for (const [k, v] of value) {
      let key;
      if (k instanceof Uint8Array) {
        key = Buffer.from(k).toString('hex');
      } else if (k && typeof k === 'object' && k.type === 'cbor-byte-string' && k.bytes instanceof Uint8Array) {
        key = Buffer.from(k.bytes).toString('hex');
      } else if (typeof k === 'object' && k !== null) {
        key = JSON.stringify(toJsonSafe(k));
      } else {
        key = String(k);
      }
      obj[key] = toJsonSafe(v);
    }
    return obj;
  }

  if (Array.isArray(value)) {
    return value.map(toJsonSafe);
  }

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

/**
 * Convert JSON value with type markers back to JavaScript
 */
function fromJsonSafe(value) {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'object' && !Array.isArray(value)) {
    if ('__cbor_bytes__' in value) {
      return new Uint8Array(Buffer.from(value.__cbor_bytes__, 'hex'));
    }
    if ('__cbor_float__' in value) {
      switch (value.__cbor_float__) {
        case 'NaN': return NaN;
        case 'Infinity': return Infinity;
        case '-Infinity': return -Infinity;
      }
    }
    if ('__cbor_tag__' in value && '__cbor_value__' in value) {
      const tag = value.__cbor_tag__;
      // Bignum tags carry decimal magnitude strings on the wire; nachos
      // encodes tag 2/3 content as byte strings.
      if ((tag === 2 || tag === 3) && typeof value.__cbor_value__ === 'string' && /^[0-9]+$/.test(value.__cbor_value__)) {
        return { tag, value: decimalToBytes(value.__cbor_value__) };
      }
      return { tag, value: fromJsonSafe(value.__cbor_value__) };
    }
    if ('__cbor_undefined__' in value) {
      return undefined;
    }

    const result = {};
    for (const [k, v] of Object.entries(value)) {
      result[k] = fromJsonSafe(v);
    }
    return result;
  }

  if (Array.isArray(value)) {
    return value.map(fromJsonSafe);
  }

  return value;
}

/**
 * Decode CBOR hex string
 */
function decodeHex(hexString) {
  const startTime = process.hrtime.bigint();

  try {
    const cleanHex = hexString.replace(/\s+/g, '');
    const result = decode(cleanHex);

    // A well-formed CBOR input is exactly ONE data item; trailing bytes
    // (e.g. a stray break after a definite-length array) are an error.
    const inputBytes = cleanHex.length / 2;
    if (typeof result.bytesRead === 'number' && result.bytesRead < inputBytes) {
      return {
        success: false,
        error: `Extraneous bytes after CBOR data item (${result.bytesRead} of ${inputBytes} bytes consumed)`
      };
    }

    const jsonResult = toJsonSafe(result.value);

    const endTime = process.hrtime.bigint();
    const durationMs = Number(endTime - startTime) / 1_000_000;

    return {
      success: true,
      result: jsonResult,
      duration_ms: durationMs
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Encode value to CBOR hex string
 */
function encodeValue(value) {
  const startTime = process.hrtime.bigint();

  try {
    const jsValue = fromJsonSafe(value);
    const encoded = encode(jsValue);

    const endTime = process.hrtime.bigint();
    const durationMs = Number(endTime - startTime) / 1_000_000;

    return {
      success: true,
      hex: encoded.hex,
      duration_ms: durationMs
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Parse request body as JSON with size limit
 */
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
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * HTTP server handler
 */
async function handleRequest(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    // Health check
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200);
      res.end(JSON.stringify({
        status: 'ok',
        library: LIBRARY_NAME,
        version: LIBRARY_VERSION,
        language: LANGUAGE
      }));
      return;
    }

    // Decode endpoint
    if (req.method === 'POST' && req.url === '/decode') {
      const body = await parseBody(req);
      if (!body.hex) {
        res.writeHead(400);
        res.end(JSON.stringify({ success: false, error: 'Missing "hex" field' }));
        return;
      }

      const result = decodeHex(body.hex);
      res.writeHead(200);
      res.end(JSON.stringify(result));
      return;
    }

    // Encode endpoint
    if (req.method === 'POST' && req.url === '/encode') {
      const body = await parseBody(req);
      if (!('value' in body)) {
        res.writeHead(400);
        res.end(JSON.stringify({ success: false, error: 'Missing "value" field' }));
        return;
      }

      const result = encodeValue(body.value);
      res.writeHead(200);
      res.end(JSON.stringify(result));
      return;
    }

    // Not found
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));

  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ success: false, error: error.message }));
  }
}

// Start server
const server = http.createServer(handleRequest);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`CBOR test container (${LIBRARY_NAME} ${LIBRARY_VERSION}) listening on port ${PORT}`);
});
