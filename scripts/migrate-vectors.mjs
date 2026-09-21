/** One-time v2 → v3 migration, retained to document how historical vectors changed. */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { referenceDecode } from '../docker/shared/reference.mjs';
const root = resolve(import.meta.dirname, '../fixtures');
const section = { 'unsigned-integers': '3.1', 'negative-integers': '3.1', 'byte-strings': '3.1', 'text-strings': '3.1', arrays: '3.1', maps: '5.6.1', tags: '3.4', 'simple-floats': '3.3', malformed: 'F.1', canonical: '4.2', limits: '10' };
const walk = async dir => { for (const entry of await readdir(dir, { withFileTypes: true })) { const file = join(dir, entry.name); if (entry.isDirectory()) await walk(file); else if (file.endsWith('.json')) {
  const data = JSON.parse(await readFile(file, 'utf8')); if (!data.testCases || data.testCases[0]?.schemaVersion === 3) continue;
  const cardano = file.includes('/cardano/');
  const testCases = data.testCases.map(test => {
    const hex = test.inputHex.replace(/\s/g, '').toLowerCase();
    let value; try { value = referenceDecode(hex); } catch {}
    const isResource = test.profile === 'lenient' || test.errorType === 'excessive-nesting';
    let profile = 'permissive';
    if (!test.shouldSucceed && value && ['invalid-tag-content', 'invalid-utf8', 'duplicate-keys'].includes(test.errorType)) profile = test.id.includes('plutus') ? 'cardano' : 'rfc8949';
    if (!test.shouldSucceed && value && ['non-canonical', 'unsorted-keys'].includes(test.errorType)) profile = 'deterministic';
    const expected = test.shouldSucceed && value ? { success: true, value } : { success: false, errorCodes: ['malformed', 'invalid', 'non_deterministic', 'rejected'] };
    const anyOf = test.anyOf?.map(outcome => outcome.success && value ? { success: true, value } : { success: false, errorCodes: ['malformed', 'invalid', 'rejected'] });
    if (isResource && value) { expected.success = true; expected.value = value; delete expected.errorCodes; }
    const requirementId = isResource ? 'resource.bounded-decoding' : cardano ? `cardano.${test.category}` : `rfc8949.${test.category}`;
    return { schemaVersion: 3, id: test.id, category: test.category, description: test.description, inputHex: hex, profile, layer: isResource ? 'robustness' : cardano ? 'cardano-structure' : 'core', requirementIds: [requirementId], origin: { kind: 'synthetic', source: cardano ? 'https://github.com/IntersectMBO/cardano-ledger' : `https://www.rfc-editor.org/rfc/rfc8949.html#section-${section[test.category] ?? '3'}`, revision: cardano ? 'ae2c8912b204d11e102faeb617b6faa6a8c9f934' : 'RFC8949+verified-erratum-8589', bytesSha256: createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex'), oracle: 'Independent TACO RFC 8949 wire oracle; does not assert ledger validity' }, expected, ...(anyOf ? { anyOf } : {}), ...(isResource ? { anyOf: [{ success: true, value }, { success: false, errorCodes: ['resource_limit'] }] } : {}), operations: expected.success && !anyOf && !isResource ? ['decode', 'roundtrip'] : ['decode'] };
  });
  await writeFile(file, JSON.stringify({ schemaVersion: 3, testCases }, null, 2) + '\n');
} } };
for (const name of ['core', 'cardano', 'edge_cases']) await walk(join(root, name));
