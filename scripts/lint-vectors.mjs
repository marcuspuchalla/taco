#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { referenceDecode } from '../docker/shared/reference.mjs';
import { validateValue, deepEqual } from '../docker/shared/protocol.mjs';
import { EXTENSION_OPERATIONS } from '../docker/shared/nachos-extensions.mjs';
const root = resolve(import.meta.dirname, '..');
const catalog = JSON.parse(await readFile(join(root, 'fixtures/requirements.json'), 'utf8'));
const requirements = new Set(catalog.map(r => r.id));
const ids = new Set(), errors = [], byInput = new Map();
async function lint(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name); if (entry.isDirectory()) { await lint(path); continue; }
    if (!entry.name.endsWith('.json')) continue;
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (!Array.isArray(data.testCases)) { errors.push(`Missing testCases in ${path}`); continue; }
    for (const test of data.testCases) {
      const fail = message => errors.push(`${test.id}: ${message}`);
      if (test.schemaVersion !== 3 || !test.id || ids.has(test.id)) fail('Invalid schema or duplicate ID'); ids.add(test.id);
      if (!test.origin?.source || !test.requirementIds?.length || test.requirementIds.some(id => !requirements.has(id))) fail('Missing source or unknown requirement');
      if (!['decode', 'roundtrip', 'byte-roundtrip', 'encode', 'deterministic', ...EXTENSION_OPERATIONS].includes(test.operation)) fail('Unknown operation');
      if (!test.profile || !/^(?:[0-9a-f]{2})*$/.test(test.inputHex)) fail('Invalid profile or hexadecimal input');
      if (test.origin?.bytesSha256 !== createHash('sha256').update(Buffer.from(test.inputHex, 'hex')).digest('hex')) fail('Fixture bytes do not match provenance hash');
      const outcomes = test.anyOf ?? [test.expected];
      if (!outcomes.length) fail('Missing outcome');
      for (const outcome of outcomes) {
        if (outcome?.success === true) { const error = validateValue(outcome.value); if (error) fail(error); }
        else if (outcome?.success === false) { if (!outcome.errorCodes?.length || outcome.errorCodes.some(code => !['malformed', 'invalid', 'rejected', 'resource_limit', 'non_deterministic'].includes(code))) fail('Invalid allowed rejection class'); }
        else fail('Outcome must declare success');
      }
      let reference;
      try { reference = referenceDecode(test.inputHex); } catch {}
      if (!EXTENSION_OPERATIONS.includes(test.operation)) for (const outcome of outcomes) if (outcome.success && (!reference || !deepEqual(reference, outcome.value))) fail('Positive expected value disagrees with independent wire oracle');
      if (test.operation === 'cddl-validate' && typeof test.options?.schema !== 'string') fail('CDDL operation requires a schema');
      if (test.operation === 'cose-verify' && !test.options?.key && !test.options?.keys) fail('COSE verification requires explicit trusted keys');
      if (test.operation === 'stream-decode' && !test.options?.chunkSizes?.length) fail('Streaming operation requires chunk boundaries');
      if (test.operation === 'encode' || test.operation === 'deterministic') { const error = validateValue(test.encodeInput); if (error) fail(`Encoder input: ${error}`); }
      if (test.operation === 'deterministic' && !test.expectedHex) fail('Deterministic vector has no exact expected bytes');
      const key = JSON.stringify([test.inputHex, test.profile, test.operation, test.options]);
      const previous = byInput.get(key);
      if (previous && !outcomes.some(a => previous.some(b => a.success === b.success && (a.success ? deepEqual(a.value, b.value) : a.errorCodes.some(code => b.errorCodes.includes(code)))))) fail('Contradictory outcomes for the same input, profile and operation');
      byInput.set(key, outcomes);
    }
  }
}
await lint(join(root, 'tests'));
for (const error of errors) console.error(error);
console.log(`lint-vectors: ${ids.size} vectors, ${errors.length} errors`);
if (errors.length) process.exitCode = 1;
