import { writeFile, readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { referenceDecode } from '../docker/shared/reference.mjs';
const root = resolve(import.meta.dirname, '..'), testCases = [];
function add(id, hex, requirement, { profile = 'permissive', success = true, operations = ['decode'], options, expectedHex, encodeInput, source = 'https://www.rfc-editor.org/rfc/rfc8949.html', errorCodes = ['malformed', 'invalid', 'rejected', 'non_deterministic'] } = {}) {
  testCases.push({ schemaVersion: 3, id, description: id, category: 'regressions', inputHex: hex, profile, layer: requirement.startsWith('cardano') ? 'cardano-structure' : requirement.startsWith('resource') ? 'robustness' : 'core', requirementIds: [requirement], origin: { kind: 'synthetic-regression', source, revision: '2026-09 audit', bytesSha256: createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex') }, expected: success ? { success: true, value: referenceDecode(hex) } : { success: false, errorCodes }, operations, ...(options ? { options } : {}), ...(expectedHex ? { expectedHex } : {}), ...(encodeInput ? { encodeInput } : {}) });
}
for (let byte = 0; byte < 256; byte++) {
  const mt = byte >> 5, ai = byte & 31;
  let hex = byte.toString(16).padStart(2, '0'), valid = !(ai >= 28 && ai <= 30) && !(ai === 31 && (mt < 2 || mt > 5));
  const length = ai < 24 ? ai : 0;
  if (valid) {
    if (ai === 31) hex += 'ff';
    else {
      if (ai >= 24) hex += mt === 7 && ai === 24 ? '20' : '00'.repeat(1 << (ai - 24));
      if (mt === 2 || mt === 3 || mt === 4) hex += '00'.repeat(length);
      if (mt === 5) for (let i = 0; i < length; i++) hex += i.toString(16).padStart(2, '0') + '00';
      if (mt === 6) hex += '00';
    }
  }
  add(`initial-byte-${byte.toString(16).padStart(2, '0')}`, hex, 'rfc8949.initial-byte-families', { success: valid });
  if (valid) for (let n = 1; n < hex.length / 2; n++) add(`truncation-${byte.toString(16)}-${n}`, hex.slice(0, n * 2), 'rfc8949.truncation', { success: false });
}
for (const [id, hex] of Object.entries({ bom: '63efbbbf', 'uint64-tag': 'dbfffffffffffffffff6', 'typed-map-keys': 'a20100613101', 'nested-map-keys': 'a2a1010100a1010201', 'nan-sign-keys': 'a2f97e0000f9fe0001', 'integral-float': 'f93c00', 'empty-chunks': '5fff', 'simple-42': 'f82a' })) add(`audit-${id}`, hex, `rfc8949.${id}`, { operations: ['decode', 'roundtrip', 'byte-roundtrip'] });
for (const hex of ['5f', '5f4101', '7f', '7f6161']) add(`missing-break-${hex}`, hex, 'rfc8949.indefinite-termination', { success: false });
for (const hex of ['c24101', 'c48200c249010000000000000000', 'd8184101']) add(`tag-valid-${hex}`, hex, 'rfc8949.tag-semantics', { profile: 'rfc8949' });
for (const hex of ['c201', 'c482f9000001', 'd81800', 'd81841ff', 'd818420102', 'd8216141']) add(`tag-invalid-${hex}`, hex, 'rfc8949.tag-semantics', { profile: 'rfc8949', success: false });
for (const hex of ['fa3fc00000', '980100', 'a202000100']) add(`non-deterministic-${hex}`, hex, 'rfc8949.deterministic-validation', { profile: 'deterministic', success: false });
for (const hex of ['d879816161', 'd879815841' + '00'.repeat(65)]) add(`invalid-plutus-${hex.slice(0, 20)}`, hex, 'cardano.plutus-recursive', { profile: 'cardano', success: false, source: 'https://github.com/IntersectMBO/cardano-ledger/blob/ae2c8912b204d11e102faeb617b6faa6a8c9f934/eras/conway/impl/cddl/data/conway.cddl' });
add('plutus-uint64-index', 'd866821b002000000000000080', 'cardano.plutus-recursive', { profile: 'cardano' });
add('mixed-depth-budget', '81d86481d8648100', 'resource.bounded-decoding', { success: false, options: { limits: { maxDepth: 2, maxTagDepth: 2 } }, errorCodes: ['resource_limit'] });
add('output-budget', '4401020304', 'resource.bounded-decoding', { success: false, options: { limits: { maxOutputSize: 1 } }, errorCodes: ['resource_limit'] });
for (const hex of ['00', '20', '6131', '4101', 'f93c00', 'f98000', 'f82a', 'f7', 'a20100613101', 'dbffffffffffffffff00']) add(`independent-encode-${hex}`, hex, 'rfc8949.independent-encoding', { operations: ['encode'], encodeInput: referenceDecode(hex) });
add('deterministic-map-bytewise', 'a22000181800', 'rfc8949.deterministic-encoding', { operations: ['deterministic'], encodeInput: referenceDecode('a22000181800'), expectedHex: 'a21818002000' });
for (const hex of ['d8414400010100', 'd82882820203d8414c000200040008000400100100', 'd86f49608648016503040201', 'd903ec6a323032342d30322d3239']) add(`registered-valid-${hex.slice(0, 16)}`, hex, 'extensions.registered-validation', { profile: 'registered' });
for (const hex of ['d8414100', 'd84c40', 'd86f40', 'd86e428000', 'd903ec6a323032332d30322d3239']) add(`registered-invalid-${hex.slice(0, 16)}`, hex, 'extensions.registered-validation', { profile: 'registered', success: false });
await writeFile(join(root, 'fixtures/regressions/audit-2026-09.json'), JSON.stringify({ schemaVersion: 3, testCases }, null, 2) + '\n');
const requirements = new Map();
async function catalog(dir) { for (const e of await readdir(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) await catalog(p); else if (e.name.endsWith('.json')) for (const test of JSON.parse(await readFile(p, 'utf8')).testCases ?? []) for (const id of test.requirementIds) requirements.set(id, { id, source: test.origin.source, layer: test.layer, claim: 'All associated assertions and operations must pass; does not imply entire RFC compliance' }); } }
await catalog(join(root, 'fixtures'));
for (const [id, source] of [['rfc8742.incremental-streaming','https://www.rfc-editor.org/rfc/rfc8742.html'], ['rfc9581.extended-time','https://www.rfc-editor.org/rfc/rfc9581.html'], ['rfc9164.ip-addresses','https://www.rfc-editor.org/rfc/rfc9164.html'], ['cddl.schema-validation','https://www.rfc-editor.org/rfc/rfc8610.html'], ['cardano.cip21-validation','https://cips.cardano.org/cip/CIP-0021'], ['cose.signature-verification','https://www.rfc-editor.org/rfc/rfc9052.html']]) requirements.set(id, { id, source, layer: 'extension', claim: 'Not yet tested; retained in breadth denominator' });
await writeFile(join(root, 'fixtures/requirements.json'), JSON.stringify([...requirements.values()].sort((a, b) => a.id.localeCompare(b.id)), null, 2) + '\n');
console.log(`Added ${testCases.length} regression and encoder vectors; ${requirements.size} requirements catalogued`);
