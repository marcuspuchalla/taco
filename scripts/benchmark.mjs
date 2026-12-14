// Direct synchronous APIs, no HTTP, fixtures generated outside timed sections.
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { cpus } from 'node:os'
import { decode as nachos } from '@marcuspuchalla/nachos'
import { decode as cborX } from 'cbor-x'
import { decode as cborg } from 'cborg'
import { decode as cbor2 } from 'cbor2'
import cbor from 'cbor'
// Compare against the previous shipped codec on the same host and process.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
const dir = mkdtempSync(join(tmpdir(), 'taco-baseline-'))
let baseline
try {
  execFileSync('tar', ['-xzf', fileURLToPath(new URL('../vendor/marcuspuchalla-nachos-0.5.0.tgz', import.meta.url)), '-C', dir, 'package/dist', 'package/package.json'])
  baseline = (await import(pathToFileURL(join(dir, 'package/dist/index.js')).href)).decode
} finally {
  rmSync(dir, { recursive: true, force: true })
}
const codecs = {
  'Nachos baseline': bytes => baseline(bytes, {allowTrailingData:false}).value,
  '@marcuspuchalla/nachos': bytes => nachos(bytes, {allowTrailingData:false}).value,
  'cbor-x': cborX, cborg, cbor2, cbor: bytes => cbor.decodeFirstSync(bytes)
}
const version = name => {
  if (name === 'Nachos baseline') return '0.5.0'
  let dir = dirname(fileURLToPath(import.meta.resolve(name)))
  while (dirname(dir) !== dir) {
    try {
      const pkg = JSON.parse(readFileSync(join(dir,'package.json')))
      if (pkg.name === name) return pkg.version
    } catch (e) { if (e.code !== 'ENOENT') throw e }
    dir = dirname(dir)
  }
  throw Error('Package version unavailable')
}
const cases = {
  small: ['83010203', [1,2,3], 5000],
  integers: ['990100'+'1903e8'.repeat(256), Array(256).fill(1000), 300],
  strings: ['9840'+'6568656c6c6f'.repeat(64), Array(64).fill('hello'), 300],
  mixed: ['84016568656c6c6ff58220f6',[1,'hello',true,[-1,null]],3000]
}
console.log('# Direct decode observations\n')
console.log(process.version, cpus()[0].model, process.arch)
console.log('\nMedian items per second across seven timed batches after warm-up. Input is a Uint8Array. All adapters must reproduce each expected JS value before timing. These four array workloads exclude validation profiles, source maps, Cardano analysis, I/O and encoding.\n')
console.log('| Package | Version | '+Object.keys(cases).join(' | ')+' |\n|---|---|---:|---:|---:|---:|')
for (const [name,decode] of Object.entries(codecs)) {
  const rates=[]
  for (const [hex, expected, count] of Object.values(cases)) {
    const bytes=Uint8Array.from(Buffer.from(hex,'hex'))
    assert.deepEqual(decode(bytes),expected)
    const batch = () => {
      let sum=0
      const start=performance.now()
      for(let i=0;i<count;i++) sum += decode(bytes).length
      const elapsed=performance.now()-start
      assert.equal(sum,count*expected.length)
      return count*1000/elapsed
    }
    // Let quick decoders warm up too. Short batches otherwise measure JIT startup.
    for (let i=0; i<3; i++) batch()
    rates.push(Math.round(Array.from({length:7},batch).sort((a,b)=>a-b)[3]))
  }
  console.log('| '+[name,version(name),...rates].join(' | ')+' |')
}
