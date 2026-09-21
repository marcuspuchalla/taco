/** TACO protocol v3. Typed values are compared without coercion or tag unwrapping. */
export const PROTOCOL_VERSION = 3;
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  if (typeof a !== 'object') return false;
  if (a.type === 'map' && b.type === 'map') {
    if (!Array.isArray(a.value) || !Array.isArray(b.value) || a.value.length !== b.value.length) return false;
    const used = new Set();
    return a.value.every(pair => {
      const index = b.value.findIndex((candidate, i) => !used.has(i) && deepEqual(pair, candidate));
      if (index < 0) return false;
      used.add(index); return true;
    });
  }
  if (a.type === 'float' && b.type === 'float' && typeof a.value === 'string' && typeof b.value === 'string' && !/nan/i.test(a.value + b.value)) return Object.is(Number(a.value), Number(b.value));
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
}

export function validateValue(item, depth = 0) {
  if (depth > 512) return 'Protocol value nesting exceeds limit';
  if (!item || typeof item !== 'object' || !Object.hasOwn(item, 'type') || !Object.hasOwn(item, 'value')) return 'Expected typed CBOR value';
  const next = value => validateValue(value, depth + 1);
  if (item.type === 'integer') return typeof item.value === 'string' && /^-?(0|[1-9][0-9]*)$/.test(item.value) ? null : 'Invalid integer';
  if (item.type === 'float') return typeof item.value === 'string' && /^(?:-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?|-?Infinity|NaN|nan:[01]:[0-9]+)$/i.test(item.value) ? null : 'Invalid float';
  if (item.type === 'bytes') return typeof item.value === 'string' && /^(?:[0-9a-f]{2})*$/.test(item.value) ? null : 'Invalid bytes';
  if (item.type === 'text') return typeof item.value === 'string' ? null : 'Invalid text';
  if (item.type === 'simple') return Number.isInteger(item.value) && item.value >= 0 && item.value <= 255 && !(item.value >= 24 && item.value <= 31) ? null : 'Invalid simple value';
  if (item.type === 'tag') {
    if (typeof item.tag !== 'string' || !/^(0|[1-9][0-9]*)$/.test(item.tag) || item.tag.length > 20 || BigInt(item.tag) > 18446744073709551615n) return 'Invalid uint64 tag';
    return next(item.value);
  }
  if (item.type === 'array') return Array.isArray(item.value) ? item.value.map(next).find(Boolean) ?? null : 'Invalid array';
  if (item.type === 'map') {
    if (!Array.isArray(item.value)) return 'Map must contain entry pairs';
    for (const pair of item.value) {
      if (!Array.isArray(pair) || pair.length !== 2) return 'Invalid map entry';
      const error = next(pair[0]) || next(pair[1]);
      if (error) return error;
    }
    return null;
  }
  return `Unknown protocol type: ${item.type}`;
}

/** Native adapter conversion. It never uses input bytes to invent missing types. */
export function toTyped(value) {
  if (value === undefined || value === null || typeof value === 'boolean') return { type: 'simple', value: value === false ? 20 : value === true ? 21 : value === null ? 22 : 23 };
  if (typeof value === 'bigint') return { type: 'integer', value: String(value) };
  if (typeof value === 'number') return { type: Number.isSafeInteger(value) && !Object.is(value, -0) ? 'integer' : 'float', value: Object.is(value, -0) ? '-0' : String(value) };
  if (typeof value === 'string') return { type: 'text', value: value };
  if (value instanceof Uint8Array) return { type: 'bytes', value: Buffer.from(value).toString('hex') };
  if (value instanceof ArrayBuffer) return toTyped(new Uint8Array(value));
  if (Array.isArray(value)) return { type: 'array', value: value.map(toTyped) };
  if (value instanceof Map) return { type: 'map', value: [...value].map(([k, v]) => [toTyped(k), toTyped(v)]) };
  if (value && typeof value === 'object') {
    if (Object.getPrototypeOf(value) !== Object.prototype && 'tag' in value && ('value' in value || 'contents' in value)) return { type: 'tag', tag: String(value.tag), value: toTyped('value' in value ? value.value : value.contents) };
    if (value.constructor?.name === 'Simple' && typeof value.value === 'number') return { type: 'simple', value: value.value };
    if (Object.getPrototypeOf(value) !== Object.prototype && 'simpleValue' in value) return { type: 'simple', value: value.simpleValue };
    if (value instanceof Date || value instanceof RegExp || value instanceof Set || ArrayBuffer.isView(value)) throw Object.assign(new Error(`Native ${value.constructor.name} conversion cannot preserve its original CBOR tag`), { code: 'adapter_limitation' });
    return { type: 'map', value: Object.entries(value).map(([k, v]) => [toTyped(k), toTyped(v)]) };
  }
  throw Object.assign(new Error('Unsupported native adapter value'), { code: 'adapter_limitation' });
}

export function fromTyped(item, tagFactory = (tag, value) => ({ tag, value })) {
  const error = validateValue(item); if (error) throw Object.assign(new Error(error), { code: 'bridge_error' });
  const convert = value => {
    switch (value.type) {
      case 'integer': { const big = BigInt(value.value); return big >= -9007199254740991n && big <= 9007199254740991n ? Number(big) : big; }
      case 'float': return value.value.startsWith('nan:') ? NaN : Number(value.value);
      case 'bytes': return new Uint8Array(Buffer.from(value.value, 'hex'));
      case 'text': return value.value;
      case 'simple': if (value.value >= 20 && value.value <= 23) return [false, true, null, undefined][value.value - 20]; throw Object.assign(new Error('Unassigned simple encoding requires a library-specific adapter'), { code: 'unsupported' });
      case 'array': return value.value.map(convert);
      case 'map': return new Map(value.value.map(([k, v]) => [convert(k), convert(v)]));
      case 'tag': return tagFactory(BigInt(value.tag) <= 9007199254740991n ? Number(value.tag) : BigInt(value.tag), convert(value.value));
    }
  };
  return convert(item);
}

/** Legacy outputs stay explicitly typed as observed. Ambiguous strings are text. */
export function legacyToTyped(value) {
  if (Array.isArray(value)) return { type: 'array', value: value.map(legacyToTyped) };
  if (value && typeof value === 'object') {
    if ('__cbor_bytes__' in value) return { type: 'bytes', value: String(value.__cbor_bytes__).toLowerCase() };
    if ('__cbor_float__' in value) return { type: 'float', value: String(value.__cbor_float__) };
    if ('__cbor_integer__' in value) return { type: 'integer', value: String(value.__cbor_integer__) };
    if ('__cbor_undefined__' in value) return { type: 'simple', value: 23 };
    if ('__cbor_simple__' in value) return { type: 'simple', value: Number(value.__cbor_simple__) };
    if ('__cbor_map__' in value) return { type: 'map', value: value.__cbor_map__.map(([k, v]) => [legacyToTyped(k), legacyToTyped(v)]) };
    if ('__cbor_tag__' in value) return { type: 'tag', tag: String(value.__cbor_tag__), value: legacyToTyped(value.__cbor_value__) };
    return { type: 'map', value: Object.entries(value).map(([k, v]) => [{ type: 'text', value: k }, legacyToTyped(v)]) };
  }
  return toTyped(value);
}

export function classifyError(error, status = 200) {
  const code = typeof error === 'object' ? error?.code : undefined;
  const message = typeof error === 'string' ? error : error?.message ?? '';
  if (status < 500 && ['codec_error', 'adapter_limitation'].includes(code)) return code;
  if (status >= 500 || /TypeError|ReferenceError|is not a function|is not defined|Cannot read propert|fetch failed|ECONN|ENOTFOUND|timeout.*request/i.test(message)) return 'bridge_error';
  if (['bridge_error', 'adapter_limitation', 'unsupported', 'resource_limit', 'malformed', 'invalid', 'non_deterministic'].includes(code)) return code;
  if (/unsupported|not supported|not implemented/i.test(message)) return 'unsupported';
  if (/limit|maximum.*depth|too deep|stack|too large|exceed|out of memory/i.test(message)) return 'resource_limit';
  return 'rejected';
}
