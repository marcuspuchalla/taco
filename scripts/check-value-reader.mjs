/** Compare the convenience API with the independent wire-tree traversal.
 * TACO expectations remain authoritative for conformance scoring. */
import assert from 'node:assert/strict'
import { decode, decodeLossless } from '@marcuspuchalla/nachos'
import { loadTestCases } from '../docker/runner/runner.js'
import { fileURLToPath } from 'node:url'

const options = { allowTrailingData: false }
let compared = 0
function compare(input, id) {
  let reference
  try {
    reference = decodeLossless(input, options)
  } catch {
    assert.throws(() => decode(input, options), undefined, id)
    compared++
    return
  }
  assert.deepEqual(decode(input, options), { value: reference.value, bytesRead: reference.bytesRead }, id)
  compared++
}

const fixtures = await loadTestCases(fileURLToPath(new URL('../tests', import.meta.url)))
for (const test of fixtures) {
  if (test.inputHex !== undefined) compare(Buffer.from(test.inputHex, 'hex'), test.id)
}

// Seeded and bounded so the same byte strings run in every release.
let state = 24
function randomByte() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return state >>> 24
}
for (let i = 0; i < 10000; i++) {
  const input = Uint8Array.from({ length: randomByte() % 32 + 1 }, randomByte)
  compare(input, 'generated case ' + i)
}
console.log('Decoder equivalence checks passed:', compared)
