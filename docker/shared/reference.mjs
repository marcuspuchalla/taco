/** Independent RFC 8949 wire oracle for fixtures and encoder output. No Nachos dependency. */
export function referenceDecode(hex, { sequence = false, strictUtf8 = false, maxDepth = 1024 } = {}) {
  if (typeof hex !== 'string' || !/^(?:[0-9a-fA-F]{2})*$/.test(hex)) throw new Error('Malformed hexadecimal input');
  const bytes = Buffer.from(hex, 'hex'); let offset = 0;
  const fail = message => { throw new Error(`Malformed CBOR at ${offset}: ${message}`); };
  const read = n => { if (offset + n > bytes.length) fail('truncated input'); const part = bytes.subarray(offset, offset + n); offset += n; return part; };
  const uint = data => { let n = 0n; for (const byte of data) n = n * 256n + BigInt(byte); return n; };
  const parse = (depth = 0) => {
    if (depth > maxDepth) fail('oracle depth limit');
    const initial = read(1)[0], mt = initial >> 5, ai = initial & 31;
    if (ai >= 28 && ai <= 30) fail('reserved additional information');
    if (ai === 31 && ![2, 3, 4, 5].includes(mt)) fail('unexpected break or indefinite item');
    const width = ai < 24 || ai === 31 ? 0 : 1 << (ai - 24);
    const data = read(width), argument = width ? uint(data) : BigInt(ai);
    if (mt === 0 || mt === 1) return { type: 'integer', value: String(mt === 0 ? argument : -1n - argument) };
    if (mt === 7) {
      if (ai < 25) { if (ai === 24 && argument < 32n) fail('invalid simple value'); return { type: 'simple', value: Number(argument) }; }
      const n = width * 8, precision = width === 2 ? 10 : width === 4 ? 23 : 52, exponentBits = n - precision - 1;
      const sign = argument >> BigInt(n - 1), fraction = argument & ((1n << BigInt(precision)) - 1n), exponent = (argument >> BigInt(precision)) & ((1n << BigInt(exponentBits)) - 1n);
      if (exponent === (1n << BigInt(exponentBits)) - 1n && fraction) return { type: 'float', value: `nan:${sign}:${fraction << BigInt(64 - precision)}` };
      const value = width === 4 ? data.readFloatBE() : width === 8 ? data.readDoubleBE() : (sign ? -1 : 1) * (exponent === 31n ? Infinity : exponent === 0n ? Number(fraction) * 2 ** -24 : (1024 + Number(fraction)) * 2 ** (Number(exponent) - 25));
      return { type: 'float', value: Object.is(value, -0) ? '-0' : String(value) };
    }
    if (mt === 6) return { type: 'tag', tag: String(argument), value: parse(depth + 1) };
    if (mt === 2 || mt === 3) {
      const type = mt === 2 ? 'bytes' : 'text';
      if (ai === 31) {
        let value = '';
        for (;;) {
          if (offset >= bytes.length) fail('missing string break');
          if (bytes[offset] === 255) { offset++; break; }
          if (bytes[offset] >> 5 !== mt || (bytes[offset] & 31) === 31) fail('invalid string chunk');
          value += parse(depth + 1).value;
        }
        return { type, value };
      }
      if (argument > BigInt(bytes.length - offset)) fail('truncated string');
      const payload = read(Number(argument));
      return { type, value: mt === 2 ? payload.toString('hex') : new TextDecoder('utf-8', { fatal: strictUtf8, ignoreBOM: true }).decode(payload) };
    }
    const value = [];
    if (ai !== 31 && argument > BigInt(bytes.length - offset)) fail('truncated collection');
    let i = 0n;
    while (ai === 31 || i < argument) {
      if (ai === 31 && bytes[offset] === 255) { offset++; break; }
      const key = parse(depth + 1);
      value.push(mt === 5 ? [key, parse(depth + 1)] : key); i++;
    }
    return { type: mt === 4 ? 'array' : 'map', value };
  };
  if (sequence) { const values = []; while (offset < bytes.length) values.push(parse()); return values; }
  const result = parse();
  if (offset !== bytes.length) fail('trailing data');
  return result;
}
