import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { referenceDecode } from '../docker/shared/reference.mjs';
import * as csl from '@emurgo/cardano-serialization-lib-nodejs';
import * as cml from '@dcspark/cardano-multiplatform-lib-nodejs';
const root = resolve(import.meta.dirname, '..');
const hash = data => createHash('sha256').update(data).digest('hex');
const fixture = (id, hex, origin, requirementIds, layer = 'core') => ({ schemaVersion: 3, id, description: id, category: 'upstream', inputHex: hex.toLowerCase(), profile: 'permissive', layer, requirementIds, origin: { ...origin, bytesSha256: hash(Buffer.from(hex, 'hex')) }, expected: { success: true, value: referenceDecode(hex) }, operations: ['decode', 'roundtrip', 'byte-roundtrip'] });
const coreSha = 'aba89b653e484bc8573c22f3ff35641d79dfd8c1';
const coreUrl = `https://raw.githubusercontent.com/cbor/test-vectors/${coreSha}/appendix_a.json`;
const coreSource = await fetch(coreUrl).then(r => { if (!r.ok) throw new Error(coreUrl); return r.text(); });
const core = JSON.parse(coreSource).map((test, i) => {
  if (test.hex === 'f818') return { schemaVersion: 3, id: `upstream-rfc-appendix-a-${i}`, description: 'RFC 7049 simple(24) example is not well formed under RFC 8949 §3.3', category: 'upstream', inputHex: test.hex, profile: 'permissive', layer: 'core', requirementIds: ['rfc8949.appendix-a'], origin: { kind: 'standards-example', source: coreUrl, revision: coreSha, bytesSha256: hash(Buffer.from(test.hex, 'hex')), correction: 'RFC 8949 §3.3 forbids two-byte simple values below 32' }, expected: { success: false, errorCodes: ['malformed', 'invalid', 'rejected'] }, operations: ['decode'] };
  return fixture(`upstream-rfc-appendix-a-${i}`, test.hex, { kind: 'standards-example', source: coreUrl, revision: coreSha, sourceSha256: hash(coreSource), diagnostic: test.diagnostic }, ['rfc8949.appendix-a']);
});
await writeFile(join(root, 'fixtures/upstream/rfc-appendix-a.json'), JSON.stringify({ schemaVersion: 3, testCases: core }, null, 2) + '\n');
const coseSha = '53c9d634333bb4f529d78f5980fffa2667ee2c12';
const cose = [];
for (const name of ['CWT/A_3.json', 'CWT/A_4.json', 'CWT/A_5.json', 'RFC8152/Appendix_C_1_1.json', 'RFC8152/Appendix_C_2_1.json', 'RFC8152/Appendix_C_3_1.json']) {
  const url = `https://raw.githubusercontent.com/cose-wg/Examples/${coseSha}/${name}`;
  const source = await fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.text(); });
  const data = JSON.parse(source); const hex = data.output?.cbor;
  if (!hex) throw new Error(`No CBOR output in ${url}`);
  cose.push(fixture(`upstream-cose-${name.replaceAll('/', '-').replace('.json', '')}`, hex, { kind: 'upstream-protocol-fixture', source: url, revision: coseSha, sourceSha256: hash(source), license: 'Unlicense', claim: 'Structural preservation only; no signature verification' }, ['cose.structural-preservation'], 'extension'));
}
await writeFile(join(root, 'fixtures/upstream/cose.json'), JSON.stringify({ schemaVersion: 3, testCases: cose }, null, 2) + '\n');
const scraped = resolve(root, '../cbor_decoder/src/__tests__/fixtures/scraped-data');
const seen = new Set(), cardano = [];
const cslVersion = JSON.parse(await readFile(join(root, 'node_modules/@emurgo/cardano-serialization-lib-nodejs/package.json'), 'utf8')).version;
const cmlVersion = JSON.parse(await readFile(join(root, 'node_modules/@dcspark/cardano-multiplatform-lib-nodejs/package.json'), 'utf8')).version;
for (const name of (await readdir(scraped)).filter(name => name.startsWith('batch-')).sort()) {
  for (const sample of JSON.parse(await readFile(join(scraped, name), 'utf8'))) {
    if (seen.has(sample.hash) || cardano.length >= 24) continue;
    seen.add(sample.hash);
    try {
      const fixed = csl.FixedTransaction.from_hex(sample.cbor);
      const cslHash = fixed.transaction_hash().to_hex();
      const tx = cml.Transaction.from_cbor_hex(sample.cbor);
      const cmlHash = cml.hash_transaction(tx.body()).to_hex();
      if (cslHash !== sample.hash || cmlHash !== sample.hash) throw new Error('Transaction hash mismatch');
      cardano.push(fixture(`preprod-${sample.hash}`, sample.cbor, { kind: 'public-chain-transaction', source: `https://cardano-preprod.blockfrost.io/api/v0/txs/${sample.hash}/cbor`, network: 'preprod', transactionId: sample.hash, blockHeight: sample.blockHeight, retrieved: sample.fetchedAt, originalBatch: name, verifiedBy: { csl: { version: cslVersion, bodyHash: cslHash }, cml: { version: cmlVersion, bodyHash: cmlHash } }, claim: 'Historical transaction bytes; hash checked with two independent Cardano implementations. No current-ledger validation.' }, ['cardano.public-transactions'], 'cardano-structure'));
      fixed.free(); tx.free();
    } catch (error) { console.error(`Excluded ${sample.hash}: ${error.message}`); }
  }
  if (cardano.length >= 24) break;
}
if (cardano.length < 8) throw new Error(`Too few independently verified transactions: ${cardano.length}`);
await writeFile(join(root, 'fixtures/upstream/cardano-preprod.json'), JSON.stringify({ schemaVersion: 3, testCases: cardano }, null, 2) + '\n');
console.log(`Imported ${core.length} RFC examples, ${cose.length} COSE/CWT fixtures, ${cardano.length} verified preprod transactions`);
