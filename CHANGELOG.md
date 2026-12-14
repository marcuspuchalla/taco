# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [0.6.0] - 2026-12-14

- Compare 3,252 operations across 55 requirements with Nachos 0.6.0.
- Add 24 cases covering COSE_Mac0, generic URI syntax, rational numbers and five CDDL controls.
- Compare direct decoding with the previous release in the same process. Upgrade ESLint and TypeScript tooling.

## [0.5.0] - 2026-12-14

- Compare 3,228 operations across 52 requirements, including embedded CBOR, base encodings, labeled sequences and selected RFC 9165 and RFC 9741 controls.
- Distinguish unsupported, untested and failed requirements. Add direct Node benchmarks and pin Nachos 0.5.0.

## [1.0.0] - 2025-12-01

### Added
- Initial release of TACO's A CBOR Observer (TACO)
- 358 test cases across core CBOR, Cardano, and edge cases
- Docker-based testing infrastructure
- Support for 18 CBOR libraries across 10 programming languages:
  - Node.js: borc, cbor-x, cbor, cbor-js, cbor-redux, tiny-cbor, cbor-sync, cborg, dag-cbor
  - Python: cbor2
  - Rust: ciborium
  - Go: fxamacker/cbor
  - C: libcbor
  - Java: PeterO.Cbor
  - C#: PeterO.Cbor
  - PHP: spomky-labs/cbor-php
  - Ruby: cbor
  - Perl: CBOR::XS
- HTTP protocol specification for container communication
- Automatic markdown report generation
- Test result rankings and comparison
