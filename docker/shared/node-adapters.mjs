/** Library-specific bindings. Conversion uses native values and metadata only. */
import { toTyped, fromTyped } from './protocol.mjs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { EXTENSION_OPERATIONS, runNachosExtension } from './nachos-extensions.mjs';
export const NODE_LIBRARIES = {
  'node-nachos': '@marcuspuchalla/nachos', 'node-cbor2': 'cbor2', 'node-borc': 'borc', 'node-cbor-x': 'cbor-x', 'node-cbor': 'cbor', 'node-cbor-js': 'cbor-js', 'node-cbor-redux': 'cbor-redux', 'node-tiny-cbor': '@levischuck/tiny-cbor', 'node-cbor-sync': 'cbor-sync', 'node-cborg': 'cborg', 'node-dag-cbor': '@ipld/dag-cbor', 'node-harmonic-cbor': '@harmoniclabs/cbor', 'node-stablelib-cbor': '@stablelib/cbor', 'node-oslo-cbor': '@oslojs/cbor', 'node-strica-cbors': '@stricahq/cbors', 'node-cardano-csl': '@emurgo/cardano-serialization-lib-nodejs', 'node-cardano-cml': '@dcspark/cardano-multiplatform-lib-nodejs'
};
export function floatTyped(number, payload) {
  if (Number.isNaN(number) && payload) {
    const width = payload.length, precision = width === 2 ? 10n : width === 4 ? 23n : 52n;
    let bits = 0n; for (const byte of payload) bits = (bits << 8n) | BigInt(byte);
    return { type: 'float', value: `nan:${bits >> BigInt(width * 8 - 1)}:${(bits & ((1n << precision) - 1n)) << (64n - precision)}` };
  }
  return { type: 'float', value: Object.is(number, -0) ? '-0' : String(number) };
}
export async function createAdapter(id) {
  const packageName = NODE_LIBRARIES[id]; if (!packageName) throw new Error(`Unknown Node adapter ${id}`);
  const imported = await import(packageName); const lib = imported.default ?? imported;
  const adapter = { packageName, profiles: ['permissive'], operations: ['decode', 'encode', 'roundtrip', 'byte-roundtrip'], fidelity: 'Native values; integral floats and automatic tag conversions may lose wire distinctions', toTyped, fromTyped };
  if (id === 'node-nachos') {
    let validator;
    const getValidator = async () => validator ??= (await import('@marcuspuchalla/nachos/cddl')).createCddlValidator(await readFile(createRequire(import.meta.url).resolve('@marcuspuchalla/nachos/cddl.wasm')));
    adapter.runOperation = (operation, bytes, options) => runNachosExtension(lib, getValidator, operation, bytes, options);
    Object.assign(adapter, { profiles: ['permissive', 'rfc8949', 'deterministic', 'cardano', 'registered'], operations: [...adapter.operations, 'deterministic'], fidelity: 'Wire types and bytes preserved', decode: (bytes, options) => lib.decodeLossless(bytes, { ...options, profile: options.profile === 'registered' ? 'rfc8949' : options.profile, validateRegisteredTags: options.profile === 'registered', allowTrailingData: false }).node, toTyped: lib.nodeToCborJson, encode: (value, options) => lib.encode(value, options).bytes, fromTyped: value => lib.cborJsonToValue(value, true), roundtrip: (bytes, options) => lib.encodeLossless(adapter.decode(bytes, options)).bytes });
    adapter.operations.push(...EXTENSION_OPERATIONS);
  } else if (id === 'node-cbor2') {
    for (const tag of lib.Tag.getAllDecoders().keys()) lib.Tag.clearDecoder(tag);
    const convert = value => {
      const raw = lib.getEncoded(value);
      if (value instanceof Number) return raw?.[0] >> 5 === 7 ? floatTyped(value.valueOf(), raw.subarray(1)) : toTyped(value.valueOf());
      if (value instanceof String || typeof value?.valueOf?.() === 'bigint') return toTyped(value.valueOf());
      if (value instanceof lib.Simple) return { type: 'simple', value: value.value };
      if (value instanceof lib.Tag) return { type: 'tag', tag: String(value.tag), value: convert(value.contents) };
      if (Array.isArray(value)) return { type: 'array', value: value.map(convert) };
      if (value instanceof Map) return { type: 'map', value: [...value].map(([k, v]) => [convert(k), convert(v)]) };
      return toTyped(value);
    };
    const native = value => {
      if (value.type === 'float') return lib.encodedNumber(value.value.startsWith('nan:') ? NaN : Number(value.value), 'f');
      if (value.type === 'simple' && !(value.value >= 20 && value.value <= 23)) return new lib.Simple(value.value);
      if (value.type === 'array') return value.value.map(native);
      if (value.type === 'map') return new Map(value.value.map(([k, v]) => [native(k), native(v)]));
      if (value.type === 'tag') return new lib.Tag(BigInt(value.tag) <= 9007199254740991n ? Number(value.tag) : BigInt(value.tag), native(value.value));
      return fromTyped(value);
    };
    Object.assign(adapter, { operations: [...adapter.operations, 'deterministic'], fidelity: 'Boxed numbers, original encoding, typed maps and generic tags', decode: bytes => lib.decode(bytes, { boxed: true, preferMap: true, saveOriginal: true }), encode: (value, options) => lib.encode(value, options.canonical ? { ...lib.cdeEncodeOptions, ignoreOriginalEncoding: true } : {}), toTyped: convert, fromTyped: native });
  } else if (id === 'node-harmonic-cbor') {
    const convert = value => {
      if (value instanceof lib.CborUInt || value instanceof lib.CborNegInt) return { type: 'integer', value: String(value.num) };
      if (value instanceof lib.CborBytes) return toTyped(value.bytes);
      if (value instanceof lib.CborText) return toTyped(value.text);
      if (value instanceof lib.CborArray) return { type: 'array', value: value.array.map(convert) };
      if (value instanceof lib.CborMap) return { type: 'map', value: value.map.map(({ k, v }) => [convert(k), convert(v)]) };
      if (value instanceof lib.CborTag) return { type: 'tag', tag: String(value.tag), value: convert(value.data) };
      if (value instanceof lib.CborSimple) return typeof value.simple !== 'number' ? toTyped(value.simple) : value.numAs === 'float' ? floatTyped(value.simple) : { type: 'simple', value: value.simple };
      throw new Error('Unrecognized Harmonic CBOR node');
    };
    const native = value => {
      switch (value.type) {
        case 'integer': return BigInt(value.value) < 0n ? new lib.CborNegInt(BigInt(value.value)) : new lib.CborUInt(BigInt(value.value));
        case 'bytes': return new lib.CborBytes(new Uint8Array(Buffer.from(value.value, 'hex')));
        case 'text': return new lib.CborText(value.value);
        case 'array': return new lib.CborArray(value.value.map(native));
        case 'map': return new lib.CborMap(value.value.map(([k, v]) => ({ k: native(k), v: native(v) })));
        case 'tag': return new lib.CborTag(BigInt(value.tag), native(value.value));
        case 'float': return lib.CborSimple.float(value.value.startsWith('nan:') ? NaN : Number(value.value));
        case 'simple': return new lib.CborSimple(value.value >= 20 && value.value <= 23 ? [false, true, null, undefined][value.value - 20] : value.value, 'simple');
      }
    };
    Object.assign(adapter, { fidelity: 'Typed CBOR AST; native NaN payload handling', decode: bytes => { const result = lib.Cbor.parseWithOffset(bytes, { keepRef: true }); if (result.offset !== bytes.length) throw new Error('Trailing data'); return result.parsed; }, encode: value => lib.Cbor.encode(value).toBuffer(), toTyped: convert, fromTyped: native });
  } else if (id === 'node-oslo-cbor') {
    const convert = value => {
      if (value instanceof lib.CBORPositiveInteger || value instanceof lib.CBORNegativeInteger) return { type: 'integer', value: String(value.value) };
      if (value instanceof lib.CBORByteString) return toTyped(value.value);
      if (value instanceof lib.CBORTextString) return toTyped(value.decodeText());
      if (value instanceof lib.CBORArray) return { type: 'array', value: value.elements.map(convert) };
      if (value instanceof lib.CBORMap) return { type: 'map', value: value.entries.map(([k, v]) => [convert(k), convert(v)]) };
      if (value instanceof lib.CBORTagged) return { type: 'tag', tag: String(value.tagNumber), value: convert(value.value) };
      if (value instanceof lib.CBORSimple) return { type: 'simple', value: value.value };
      if (value instanceof lib.CBORFloat16 || value instanceof lib.CBORFloat32 || value instanceof lib.CBORFloat64) return floatTyped(value.toNumber(), value.value);
      throw new Error('Unrecognized Oslo CBOR node');
    };
    Object.assign(adapter, { operations: ['decode'], fidelity: 'Typed CBOR AST with float payloads and map entries', decode: lib.decodeCBORNoLeftoverBytes, toTyped: convert });
  } else if (id === 'node-stablelib-cbor') {
    Object.assign(adapter, { decode: bytes => lib.decode(bytes, { taggedDecoders: [] }), encode: lib.encode, fromTyped: value => fromTyped(value, (tag, inner) => new lib.Tagged(tag, inner)) });
  } else if (id === 'node-strica-cbors') {
    Object.assign(adapter, { decode: bytes => lib.Decoder.decode(Buffer.from(bytes)).value, encode: lib.Encoder.encode, fromTyped: value => fromTyped(value, (tag, inner) => new lib.CborTag(tag, inner)) });
  } else if (id === 'node-cbor') {
    const tags = new Proxy({}, { get: (_obj, tag) => typeof tag === 'string' && /^\d+$/.test(tag) ? value => new lib.Tagged(Number(tag), value) : undefined });
    Object.assign(adapter, { operations: [...adapter.operations, 'deterministic'], decode: bytes => lib.decodeFirstSync(Buffer.from(bytes), { preferMap: true, tags, preventDuplicateKeys: false }), encode: (value, options) => lib.encodeOne(value, { canonical: options.canonical }), fromTyped: value => fromTyped(value, (tag, inner) => new lib.Tagged(tag, inner)) });
  } else if (id === 'node-borc') {
    const convert = value => {
      if (value?.constructor?.name === 'BigNumber') return value.isInteger() ? { type: 'integer', value: value.toFixed() } : floatTyped(value.toNumber());
      if (Array.isArray(value)) return { type: 'array', value: value.map(convert) };
      if (value instanceof Map) return { type: 'map', value: [...value].map(([k,v]) => [convert(k),convert(v)]) };
      if (value instanceof lib.Tagged) return { type: 'tag', tag: String(value.tag), value: convert(value.value) };
      return toTyped(value);
    };
    Object.assign(adapter, { decode: bytes => lib.decode(Buffer.from(bytes)), encode: lib.encode, toTyped: convert, fromTyped: value => fromTyped(value, (tag, inner) => new lib.Tagged(tag, inner)) });
  } else if (id === 'node-cbor-x') {
    const decoder = new lib.Decoder({ mapsAsObjects: false });
    Object.assign(adapter, { decode: bytes => decoder.decode(bytes), encode: value => lib.encode(value), fromTyped: value => fromTyped(value, (tag, inner) => new lib.Tag(inner, tag)) });
  } else if (id === 'node-cbor-js') {
    Object.assign(adapter, { decode: bytes => lib.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), encode: value => new Uint8Array(lib.encode(value)) });
  } else if (id === 'node-cbor-redux') {
    Object.assign(adapter, { decode: bytes => lib.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), encode: value => new Uint8Array(lib.encode(value)) });
  } else if (id === 'node-tiny-cbor') {
    Object.assign(adapter, { decode: lib.decodeCBOR, encode: lib.encodeCBOR, fromTyped: value => fromTyped(value, (tag, inner) => new lib.CBORTag(tag, inner)) });
  } else if (id === 'node-cbor-sync') {
    Object.assign(adapter, { decode: bytes => lib.decode(Buffer.from(bytes)), encode: value => lib.encode(value) });
  } else if (id === 'node-cborg') {
    Object.assign(adapter, { decode: bytes => lib.decode(bytes, { useMaps: true, allowBigInt: true }), encode: lib.encode });
  } else if (id === 'node-dag-cbor') {
    Object.assign(adapter, { fidelity: 'DAG-CBOR restricted data model; general CBOR rejection is expected', decode: lib.decode, encode: lib.encode });
  } else {
    // Cardano libraries expose PlutusData, not a general-purpose CBOR API.
    const cml = id === 'node-cardano-cml';
    const convert = value => {
      const integer = value.as_integer(); if (integer) return { type: 'integer', value: cml ? integer.to_str() : integer.to_str() };
      const bytes = value.as_bytes(); if (bytes) return toTyped(bytes);
      const list = value.as_list(); if (list) return { type: 'array', value: Array.from({ length: list.len() }, (_, i) => convert(list.get(i))) };
      const map = value.as_map(); if (map) {
        const keys = map.keys(); const pairs = [];
        for (let i = 0; i < keys.len(); i++) { const key = keys.get(i); const values = map.get(key); if (values?.len && !cml) for (let j = 0; j < values.len(); j++) pairs.push([convert(key), convert(values.get(j))]); else pairs.push([convert(key), convert(values)]); }
        return { type: 'map', value: pairs };
      }
      const constr = value.as_constr_plutus_data(); if (constr) {
        const alternative = constr.alternative(); const index = BigInt(typeof alternative === 'bigint' ? alternative : alternative.to_str()); const fields = cml ? constr.fields() : constr.data(); const array = { type: 'array', value: Array.from({ length: fields.len() }, (_, i) => convert(fields.get(i))) };
        return index <= 6n ? { type: 'tag', tag: String(121n + index), value: array } : index <= 127n ? { type: 'tag', tag: String(1280n + index - 7n), value: array } : { type: 'tag', tag: '102', value: { type: 'array', value: [{ type: 'integer', value: String(index) }, array] } };
      }
      throw Object.assign(new Error('Unsupported PlutusData value'), { code: 'unsupported' });
    };
    Object.assign(adapter, { operations: ['decode', 'byte-roundtrip'], fidelity: 'PlutusData only; constructor representations may normalize. Not general CBOR or full transaction validation.', decode: bytes => cml ? lib.PlutusData.from_cbor_bytes(bytes) : lib.PlutusData.from_bytes(bytes), toTyped: convert, roundtrip: bytes => { const value = adapter.decode(bytes); return cml ? value.to_cbor_bytes() : value.to_bytes(); } });
  }
  adapter.roundtrip ??= (bytes, options) => adapter.encode(adapter.decode(bytes, options), options);
  return adapter;
}
