# Direct decoding comparison for 0.6.0

Run `npm ci --ignore-scripts` followed by `node scripts/benchmark.mjs` under Node 24 with tar installed. Each [CI run](https://github.com/marcuspuchalla/taco/actions/workflows/ci.yml) displays the measured rates in its summary. The Node observations artifact includes the same table as `benchmarks.md`.

The [benchmark](../scripts/benchmark.mjs) compares the installed Nachos archive with the previous 0.5.0 archive and four independent JavaScript packages in the same process. Each decoder must reproduce the expected values. Higher rates indicate more complete arrays decoded per second. It measures the median of seven batches after three warm-up batches per workload. Hardware, load, JIT compilation and garbage collection affect the results.

The four inputs are a three-integer array, a 256-integer array, a 64-string array and a mixed nested array. They do not measure tag validation, Cardano analysis, browser rendering or source map construction. Check those workloads separately. For functional verification, `node scripts/check-value-reader.mjs` compares the convenience API with the wire scanner across the pinned corpus and 10,000 seeded inputs. It does not award conformance points.

## Local release run on December 14, 2026

v24.13.1 Intel(R) Core(TM) i9-9900K CPU @ 3.60GHz x64

Median items per second across seven timed batches after warm-up. Input is a Uint8Array. All adapters must reproduce each expected JS value before timing. These four array workloads exclude validation profiles, source maps, Cardano analysis, I/O and encoding.

| Package | Version | small | integers | strings | mixed |
|---|---|---:|---:|---:|---:|
| Nachos baseline | 0.5.0 | 174033 | 8796 | 19100 | 150924 |
| @marcuspuchalla/nachos | 0.6.0 | 3296687 | 573752 | 178294 | 2287979 |
| cbor-x | 1.6.0 | 3941660 | 159424 | 219990 | 2480120 |
| cborg | 4.2.18 | 2021453 | 58973 | 55279 | 1222815 |
| cbor2 | 2.0.1 | 266513 | 11988 | 14774 | 142249 |
| cbor | 10.0.11 | 87732 | 3419 | 10282 | 68117 |
