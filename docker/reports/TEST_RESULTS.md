# CBOR coverage observations

Corpus: `2b1fdbe4881e618dec1b06931e890542b2a0d85d8c6e09f3aa150a4cfefebf40`

Operations and profiles are scored separately. Every scheduled case remains in its denominator. Unsupported features, adapter limitations, and failures are visible. Rows with adapter or infrastructure faults are ineligible for ranking. These are observed adapter results, not claims of full protocol or cryptographic validity.

| Library | Actual version | Passed / scheduled | Complete requirements / catalog | Ranking eligible |
| --- | --- | --- | --- | --- |
| node-nachos | 0.4.0 | 3195/3195 | 46/46 | yes |
| node-cbor2 | 2.0.1 | 2787/3195 | 26/46 | yes |
| node-borc | 3.0.0 | 2675/3195 | 14/46 | no |
| node-cbor-x | 1.6.0 | 2359/3195 | 1/46 | no |
| node-cbor | 10.0.11 | 2546/3195 | 7/46 | no |
| node-cbor-js | 0.1.0 | 2311/3195 | 6/46 | yes |
| node-cbor-redux | 1.0.0 | 2351/3195 | 3/46 | yes |
| node-tiny-cbor | 0.3.2 | 1504/3195 | 7/46 | yes |
| node-cbor-sync | 1.0.4 | 752/3195 | 2/46 | no |
| node-cborg | 4.2.18 | 2416/3195 | 8/46 | yes |
| node-dag-cbor | 9.2.5 | 1661/3195 | 2/46 | yes |
| node-harmonic-cbor | 1.6.6 | 2650/3195 | 15/46 | no |
| node-stablelib-cbor | 2.0.1 | 2461/3195 | 9/46 | yes |
| node-oslo-cbor | 1.0.0 | 2256/3195 | 2/46 | no |
| node-strica-cbors | 1.0.3 | 2593/3195 | 11/46 | no |
| node-cardano-csl | 15.0.1 | 2034/3195 | 2/46 | yes |
| node-cardano-cml | 6.2.0 | 2031/3195 | 2/46 | yes |
| python-cbor2 | 5.6.5 | 2646/3195 | 16/46 | no |
| rust-ciborium | 0.2.2 | 2767/3195 | 25/46 | yes |
| go-cbor | v2.7.0 | 2693/3195 | 18/46 | no |
| c-libcbor | 0.11.0 | 2718/3195 | 24/46 | yes |
| java-cbor | 4.5.5 | 2796/3195 | 27/46 | yes |
| csharp-cbor | 4.5.5 | 2796/3195 | 27/46 | yes |
| php-cbor | 3.1.0 | 2697/3195 | 15/46 | yes |
| ruby-cbor | 0.5.9.0 | 2746/3195 | 20/46 | no |
| perl-cbor | 1.87 | 2420/3195 | 7/46 | no |

## node-nachos

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2277 | 2277 | {"pass":2277} |
| permissive/roundtrip | 423 | 423 | {"pass":423} |
| permissive/byte-roundtrip | 127 | 127 | {"pass":127} |
| rfc8949/decode | 9 | 9 | {"pass":9} |
| deterministic/decode | 3 | 3 | {"pass":3} |
| cardano/decode | 3 | 3 | {"pass":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 1 | 1 | {"pass":1} |
| registered/decode | 74 | 74 | {"pass":74} |
| permissive/cddl-validate | 126 | 126 | {"pass":126} |
| permissive/cip21-validate | 68 | 68 | {"pass":68} |
| permissive/cose-verify | 48 | 48 | {"pass":48} |
| permissive/stream-decode | 12 | 12 | {"pass":12} |
| rfc8949/stream-decode | 14 | 14 | {"pass":14} |

## node-cbor2

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2236 | 2277 | {"pass":2236,"unsupported":34,"mismatch":3,"rejected":4} |
| permissive/roundtrip | 415 | 423 | {"pass":415,"mismatch":4,"rejected":4} |
| permissive/byte-roundtrip | 125 | 127 | {"pass":125,"mismatch":2} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 1 | 1 | {"pass":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-borc

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2209 | 2277 | {"pass":2209,"mismatch":44,"adapter_limitation":14,"codec_error":7,"rejected":3} |
| permissive/roundtrip | 378 | 423 | {"pass":378,"mismatch":29,"rejected":8,"adapter_limitation":5,"unsupported":3} |
| permissive/byte-roundtrip | 82 | 127 | {"pass":82,"rejected":1,"mismatch":41,"adapter_limitation":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 6 | 10 | {"pass":6,"mismatch":2,"unsupported":1,"adapter_limitation":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cbor-x

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2141 | 2277 | {"pass":2141,"mismatch":42,"adapter_limitation":49,"unsupported":18,"resource_limit":2,"rejected":25} |
| permissive/roundtrip | 177 | 423 | {"mismatch":203,"pass":177,"adapter_limitation":32,"unsupported":7,"rejected":4} |
| permissive/byte-roundtrip | 37 | 127 | {"pass":37,"rejected":4,"mismatch":52,"unsupported":3,"adapter_limitation":31} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 4 | 10 | {"pass":4,"mismatch":4,"unsupported":1,"rejected":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2215 | 2277 | {"pass":2215,"unsupported":34,"mismatch":23,"rejected":5} |
| permissive/roundtrip | 229 | 423 | {"mismatch":186,"pass":229,"rejected":5,"unsupported":3} |
| permissive/byte-roundtrip | 95 | 127 | {"pass":95,"rejected":1,"mismatch":31} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 6 | 10 | {"pass":6,"mismatch":2,"unsupported":1,"adapter_limitation":1} |
| permissive/deterministic | 1 | 1 | {"pass":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cbor-js

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2022 | 2277 | {"pass":2022,"mismatch":254,"rejected":1} |
| permissive/roundtrip | 244 | 423 | {"pass":244,"mismatch":178,"rejected":1} |
| permissive/byte-roundtrip | 40 | 127 | {"mismatch":87,"pass":40} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 5 | 10 | {"pass":5,"mismatch":4,"unsupported":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cbor-redux

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2117 | 2277 | {"pass":2117,"mismatch":153,"rejected":6,"resource_limit":1} |
| permissive/roundtrip | 181 | 423 | {"mismatch":236,"pass":181,"rejected":6} |
| permissive/byte-roundtrip | 47 | 127 | {"pass":47,"rejected":3,"mismatch":77} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 6 | 10 | {"pass":6,"mismatch":3,"unsupported":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-tiny-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 1117 | 2277 | {"pass":1117,"unsupported":1145,"mismatch":13,"resource_limit":2} |
| permissive/roundtrip | 319 | 423 | {"pass":319,"unsupported":82,"mismatch":22} |
| permissive/byte-roundtrip | 61 | 127 | {"mismatch":13,"pass":61,"unsupported":53} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 7 | 10 | {"pass":7,"mismatch":2,"unsupported":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cbor-sync

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 550 | 2277 | {"pass":550,"mismatch":1638,"unsupported":34,"rejected":33,"adapter_limitation":20,"resource_limit":2} |
| permissive/roundtrip | 157 | 423 | {"mismatch":250,"pass":157,"rejected":10,"adapter_limitation":5,"resource_limit":1} |
| permissive/byte-roundtrip | 41 | 127 | {"pass":41,"mismatch":77,"rejected":6,"adapter_limitation":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 4 | 10 | {"pass":4,"mismatch":4,"unsupported":2} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cborg

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2052 | 2277 | {"pass":2052,"unsupported":202,"mismatch":23} |
| permissive/roundtrip | 308 | 423 | {"pass":308,"unsupported":97,"mismatch":18} |
| permissive/byte-roundtrip | 50 | 127 | {"pass":50,"unsupported":50,"mismatch":27} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 6 | 10 | {"pass":6,"mismatch":3,"unsupported":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-dag-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 1393 | 2277 | {"pass":1393,"unsupported":807,"rejected":61,"mismatch":16} |
| permissive/roundtrip | 224 | 423 | {"pass":224,"unsupported":157,"rejected":31,"mismatch":11} |
| permissive/byte-roundtrip | 40 | 127 | {"pass":40,"unsupported":66,"mismatch":12,"rejected":9} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 4 | 10 | {"pass":4,"mismatch":3,"unsupported":3} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-harmonic-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2213 | 2277 | {"pass":2213,"mismatch":39,"rejected":24,"codec_error":1} |
| permissive/roundtrip | 334 | 423 | {"pass":334,"adapter_limitation":38,"mismatch":47,"codec_error":1,"rejected":3} |
| permissive/byte-roundtrip | 96 | 127 | {"pass":96,"codec_error":1,"mismatch":27,"rejected":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 7 | 10 | {"pass":7,"mismatch":2,"adapter_limitation":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-stablelib-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2097 | 2277 | {"pass":2097,"mismatch":130,"resource_limit":8,"unsupported":37,"rejected":4,"codec_error":1} |
| permissive/roundtrip | 302 | 423 | {"pass":302,"mismatch":106,"resource_limit":8,"rejected":4,"unsupported":3} |
| permissive/byte-roundtrip | 56 | 127 | {"pass":56,"resource_limit":3,"mismatch":68} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 6 | 10 | {"pass":6,"mismatch":2,"unsupported":1,"rejected":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-oslo-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2256 | 2277 | {"pass":2256,"codec_error":11,"adapter_limitation":7,"mismatch":3} |
| permissive/roundtrip | 0 | 423 | {"unsupported":423} |
| permissive/byte-roundtrip | 0 | 127 | {"unsupported":127} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 0 | 10 | {"unsupported":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-strica-cbors

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2211 | 2277 | {"pass":2211,"adapter_limitation":8,"mismatch":49,"rejected":9} |
| permissive/roundtrip | 288 | 423 | {"pass":288,"mismatch":118,"adapter_limitation":8,"rejected":9} |
| permissive/byte-roundtrip | 87 | 127 | {"pass":87,"rejected":5,"mismatch":33,"adapter_limitation":2} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 7 | 10 | {"pass":7,"mismatch":2,"unsupported":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cardano-csl

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2001 | 2277 | {"pass":2001,"rejected":253,"mismatch":23} |
| permissive/roundtrip | 0 | 423 | {"unsupported":423} |
| permissive/byte-roundtrip | 33 | 127 | {"rejected":92,"pass":33,"mismatch":2} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 0 | 10 | {"unsupported":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## node-cardano-cml

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 1998 | 2277 | {"pass":1998,"rejected":260,"mismatch":16,"unsupported":3} |
| permissive/roundtrip | 0 | 423 | {"unsupported":423} |
| permissive/byte-roundtrip | 33 | 127 | {"rejected":92,"pass":33,"mismatch":2} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 0 | 10 | {"unsupported":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## python-cbor2

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2200 | 2277 | {"pass":2200,"mismatch":15,"adapter_limitation":45,"codec_error":2,"invalid":15} |
| permissive/roundtrip | 373 | 423 | {"pass":373,"mismatch":12,"adapter_limitation":33,"invalid":5} |
| permissive/byte-roundtrip | 63 | 127 | {"pass":63,"adapter_limitation":32,"mismatch":32} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 0 | 1 | {"mismatch":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## rust-ciborium

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2241 | 2277 | {"pass":2241,"mismatch":8,"rejected":28} |
| permissive/roundtrip | 413 | 423 | {"pass":413,"mismatch":2,"resource_limit":1,"rejected":7} |
| permissive/byte-roundtrip | 105 | 127 | {"pass":105,"mismatch":19,"rejected":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 8 | 10 | {"pass":8,"unsupported":2} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## go-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2226 | 2277 | {"pass":2226,"mismatch":17,"invalid":27,"adapter_limitation":6,"codec_error":1} |
| permissive/roundtrip | 392 | 423 | {"pass":392,"mismatch":13,"invalid":12,"adapter_limitation":5,"codec_error":1} |
| permissive/byte-roundtrip | 64 | 127 | {"pass":64,"mismatch":46,"invalid":13,"codec_error":1,"adapter_limitation":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 1 | 1 | {"pass":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## c-libcbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2251 | 2277 | {"pass":2251,"malformed":24,"mismatch":2} |
| permissive/roundtrip | 420 | 423 | {"pass":420,"malformed":3} |
| permissive/byte-roundtrip | 37 | 127 | {"pass":37,"mismatch":87,"malformed":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## java-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2269 | 2277 | {"pass":2269,"invalid":6,"mismatch":2} |
| permissive/roundtrip | 417 | 423 | {"pass":417,"invalid":6} |
| permissive/byte-roundtrip | 100 | 127 | {"pass":100,"mismatch":27} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## csharp-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2269 | 2277 | {"pass":2269,"invalid":6,"mismatch":2} |
| permissive/roundtrip | 417 | 423 | {"pass":417,"invalid":6} |
| permissive/byte-roundtrip | 100 | 127 | {"pass":100,"mismatch":27} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 10 | 10 | {"pass":10} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## php-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2238 | 2277 | {"pass":2238,"codec_error":21,"mismatch":7,"invalid":11} |
| permissive/roundtrip | 378 | 423 | {"pass":378,"unsupported":28,"codec_error":11,"mismatch":4,"invalid":2} |
| permissive/byte-roundtrip | 72 | 127 | {"pass":72,"invalid":1,"mismatch":31,"codec_error":13,"unsupported":10} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 9 | 10 | {"pass":9,"mismatch":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## ruby-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2242 | 2277 | {"pass":2242,"mismatch":15,"adapter_limitation":4,"codec_error":11,"malformed":5} |
| permissive/roundtrip | 393 | 423 | {"pass":393,"mismatch":18,"adapter_limitation":3,"codec_error":4,"malformed":5} |
| permissive/byte-roundtrip | 102 | 127 | {"pass":102,"mismatch":18,"adapter_limitation":2,"malformed":5} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 9 | 10 | {"pass":9,"mismatch":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |

## perl-cbor

| Profile / operation | Passed | Scheduled | Categories |
| --- | --- | --- | --- |
| permissive/decode | 2062 | 2277 | {"pass":2062,"adapter_limitation":143,"unsupported":34,"mismatch":11,"rejected":3,"invalid":24} |
| permissive/roundtrip | 304 | 423 | {"pass":304,"adapter_limitation":103,"mismatch":10,"rejected":3,"invalid":3} |
| permissive/byte-roundtrip | 46 | 127 | {"pass":46,"adapter_limitation":51,"mismatch":27,"invalid":3} |
| rfc8949/decode | 0 | 9 | {"unsupported":9} |
| deterministic/decode | 0 | 3 | {"unsupported":3} |
| cardano/decode | 0 | 3 | {"unsupported":3} |
| permissive/encode | 8 | 10 | {"pass":8,"mismatch":1,"adapter_limitation":1} |
| permissive/deterministic | 0 | 1 | {"unsupported":1} |
| registered/decode | 0 | 74 | {"unsupported":74} |
| permissive/cddl-validate | 0 | 126 | {"unsupported":126} |
| permissive/cip21-validate | 0 | 68 | {"unsupported":68} |
| permissive/cose-verify | 0 | 48 | {"unsupported":48} |
| permissive/stream-decode | 0 | 12 | {"unsupported":12} |
| rfc8949/stream-decode | 0 | 14 | {"unsupported":14} |
