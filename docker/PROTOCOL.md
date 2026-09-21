# TACO protocol 3

Each adapter reports its **installed** library/runtime version, `protocolVersion: 3`, supported `profiles` and `operations` from `GET /health`. Versioned lockfiles, adapter hashes, image IDs/digests and the corpus hash accompany observations. Native data-model limitations are stated in `fidelity`.

`POST /decode` takes `{hex, profile, options}` and returns `{success:true,result:<typed value>}`. `POST /encode` takes `{value:<typed value>,profile,options}` and returns `{success:true,hex}`. `nativeRoundtrip:true` advertises `/roundtrip`, which decodes and encodes inside the library while retaining its native metadata. Otherwise exact byte roundtrips use the typed encode endpoint.

Every value has a type:

| CBOR type | JSON representation |
| --- | --- |
| Integer | `{"type":"integer","value":"18446744073709551615"}` |
| Float | `{"type":"float","value":"1"}`; `-0`, `Infinity`, `-Infinity` also use strings |
| NaN | `{"type":"float","value":"nan:0:9223372036854775808"}`: sign and significand extended to 64 bits |
| Bytes | `{"type":"bytes","value":"0102"}` |
| Text | `{"type":"text","value":"0102"}` |
| Simple | `{"type":"simple","value":23}` (20 false, 21 true, 22 null, 23 undefined) |
| Array | `{"type":"array","value":[<typed value>,...]}` |
| Map | `{"type":"map","value":[[<typed key>,<typed value>],...]}` |
| Tag | `{"type":"tag","tag":"18446744073709551615","value":<typed content>}` |

Map keys are never object-property names. Integer strings never match text; integral floats never match integers. Floats compare by their IEEE value, so equivalent decimal spellings match. NaN sign and payload are preserved when the native library exposes them. Map order is ignored for semantic comparison; entries and duplicates remain significant. Tags are retained without automatic semantic unwrapping. In particular, bignum tag content is the original **byte string**, not decimal text.

Failures return `{success:false,error:{code,message,origin?}}`. Codes separate `malformed`, `invalid`, `non_deterministic`, `unsupported`, `resource_limit`, `codec_error`, `adapter_limitation` and `bridge_error`. Only a fixture's explicitly allowed failure classes can satisfy a negative expectation. Missing methods, invalid bridge JSON, request errors and unrelated resource limits never count as successful malformed-input rejection.

Operations are scored separately: decode, encode, semantic roundtrip, byte roundtrip, deterministic encoding, incremental stream decoding, CDDL validation, CIP-21 validation and COSE signature verification. Successful encoder output is parsed by the independent reference scanner; no adapter's echoed hex or decoded response serves as its own oracle. Deterministic cases additionally assert exact expected bytes and key-order policy.

Every scheduled case stays in the denominator. Reports include requirement counts and `not_tested` entries in the catalog. Rows with adapter or infrastructure faults are not eligible for ranking. A subset run names its expected libraries explicitly; an unavailable required service fails the run. Native library rejections/mismatches remain observations rather than failing CI, while harness, fixture or infrastructure failures fail CI.

The Node bridge runs each library in a worker with a 2 second codec execution and 256 MB heap budget. Schema operations have a separate 5 second budget, reported in health metadata, to accommodate WASM compilation and ledger-schema evaluation; the policy applies to both CDDL and CIP-21 operations for every Node adapter. The HTTP transport allows 10 seconds so execution limits are returned as classified responses. A timed-out worker is terminated and replaced for the next operation. Docker imposes additional process and memory limits. These resource policies are reported independently of CBOR validity.

## Extension operations

`POST /operation` takes `{operation, hex, profile, options}`. The operation must
be advertised in health metadata; absence is scored as unsupported without
calling an ordinary decoder or encoder. The Nachos adapter exposes:

- `stream-decode`: `options.chunkSizes` is a repeating list of positive chunk
  lengths. Returns a typed array containing each complete sequence item.
- `cddl-validate`: `options.schema` and optional `root` select a CDDL schema.
  Returns typed true for a match or a classified validation failure.
- `cip21-validate`: optional `catalystRegistration` selects that signing workflow.
  Uses the pinned Conway schema and serialized CIP-21 policy checks.
- `cose-verify`: an explicit trusted public JWK in `options.key` verifies Sign1;
  `messageType: "Sign"` and `keys` verify every signer. Optional `externalAAD` and
  `detachedPayload` are hex. Returns typed true or false for the cryptographic
  result; malformed envelopes or incompatible policies return failures.

These operations run in the same terminable codec workers as ordinary decoding.
WASM traps, unavailable algorithms, unsupported operations and resource limits
cannot count as successful rejection of a schema-invalid value. Cryptographic
fixtures use published COSE/CWT vectors and signatures produced independently
with node-cbor and Web Crypto, including RFC 9864 identifiers. Core CBOR fixture
expectations continue to use the independent wire oracle.
