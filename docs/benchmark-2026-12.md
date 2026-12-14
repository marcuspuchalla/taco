# Direct decode observations

v24.13.1 Intel(R) Core(TM) i9-9900K CPU @ 3.60GHz x64

Median items per second across seven timed batches after warm-up. Input is a Uint8Array. All adapters must reproduce each expected JS value before timing. These four array workloads exclude validation profiles, source maps, Cardano analysis, I/O and encoding.

| Package | Version | small | integers | strings | mixed |
|---|---|---:|---:|---:|---:|
| @marcuspuchalla/nachos | 0.5.0 | 180817 | 5997 | 16943 | 110359 |
| cbor-x | 1.6.0 | 3632612 | 147169 | 165570 | 2260474 |
| cborg | 4.2.18 | 1901315 | 56933 | 65900 | 896012 |
| cbor2 | 2.0.1 | 248412 | 8520 | 16186 | 114524 |
| cbor | 10.0.11 | 59253 | 2783 | 8116 | 46072 |

On this machine cbor-x led all four workloads. A separate baseline run with Nachos 0.4.0 on the same host measured 108,696, 4,032, 10,518 and 76,724 items/s respectively. These are individual runs subject to host load and runtime variance. They do not measure throughput for arbitrary documents or establish an ecosystem ranking.

Reproduce with Node 24, `npm ci --ignore-scripts` and `npm run benchmark`. The [script](../scripts/benchmark.mjs) specifies exact inputs, iteration counts and adapter calls.
