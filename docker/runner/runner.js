/** TACO v3: typed, independently checked operations with reproducible evidence. */
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepEqual, validateValue, legacyToTyped, classifyError } from '../shared/protocol.mjs';
import { referenceDecode } from '../shared/reference.mjs';
import { EXTENSION_OPERATIONS } from '../shared/nachos-extensions.mjs';
export { deepEqual } from '../shared/protocol.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RUNNER_VERSION = '3.1.0';
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 10000);
const hash = value => createHash('sha256').update(value).digest('hex');
export const normalizeResult = value => legacyToTyped(value);
const cleanHex = hex => typeof hex === 'string' ? hex.replace(/\s/g, '').toLowerCase() : '';
const rejectionCodes = ['malformed', 'invalid', 'non_deterministic', 'rejected'];

export async function request(host, port, method, path, body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`http://${host}:${port}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    return { status: response.status, body: await response.json() };
  } finally { clearTimeout(timeout); }
}

export async function loadTestCases(directory) {
  const cases = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) cases.push(...await loadTestCases(file));
    else if (entry.name.endsWith('.json')) {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(data.testCases)) throw new Error(`Fixture file has no testCases: ${file}`);
      for (const test of data.testCases) {
        if (test.schemaVersion !== 3 || !test.requirementIds?.length || !test.operation || !test.profile || !test.origin) throw new Error(`Fixture schema/provenance missing: ${test.id}`);
        if (!test.expected && !test.anyOf) throw new Error(`Fixture expectation missing: ${test.id}`);
        cases.push({ ...test, sourceFile: file });
      }
    }
  }
  return cases;
}

function typedResponse(body, container) {
  const value = body.protocolVersion === 3 || container.health?.protocolVersion === 3 ? body.result : legacyToTyped(body.result);
  const error = validateValue(value);
  if (error) throw new Error(`Invalid adapter protocol: ${error}`);
  return value;
}

export async function runTest(container, test, dependencies = {}) {
  const transport = dependencies.request ?? request;
  const start = Date.now();
  const operation = test.operation ?? 'roundtrip';
  const profile = test.profile === 'strict' || test.profile === 'lenient' ? 'permissive' : test.profile ?? 'permissive';
  const result = (category, fields = {}) => ({ testId: test.id, operation, profile, requirementIds: test.requirementIds ?? [], passed: category === 'pass', category, duration: Date.now() - start, ...fields });
  const health = container.health;
  if (health?.profiles && !health.profiles.includes(profile)) return result('unsupported', { error: `Adapter does not support profile ${profile}` });
  if (health?.operations && !health.operations.includes(operation)) return result('unsupported', { error: `Adapter does not support operation ${operation}` });
  if (health?.protocolVersion !== 3 && profile !== 'permissive') return result('unsupported', { error: 'Legacy bridge cannot negotiate validation profiles' });
  const options = { profile, ...(test.options ?? {}) };
  const call = (path, body) => transport(container.host, container.port, 'POST', path, { ...body, protocolVersion: 3, operation, profile, options: { ...options, ...body.options } });
  const outcome = test.expected ?? { success: test.shouldSucceed, value: legacyToTyped(test.expectedOutput) };
  const outcomes = test.anyOf ?? [outcome];
  const failure = response => {
    const body = response.body;
    if (!body || typeof body.success !== 'boolean') return result('bridge_error', { error: 'Malformed adapter response' });
    if (response.status >= 500) return result('bridge_error', { error: `HTTP ${response.status}: ${JSON.stringify(body.error)}` });
    if (body.success) return null;
    const error = body.error;
    if (!error || (typeof error !== 'string' && typeof error.message !== 'string')) return result('bridge_error', { error: 'Rejection has no error message' });
    const category = classifyError(error, response.status);
    const matched = outcomes.some(expected => expected.success === false && (expected.errorCodes ?? rejectionCodes).includes(category));
    return result(matched ? 'pass' : category, { error, expectedFailure: matched });
  };
  try {
    if (EXTENSION_OPERATIONS.includes(operation)) {
      const response = await call('/operation', { hex: cleanHex(test.inputHex) });
      const failed = failure(response); if (failed) return failed;
      const actual = typedResponse(response.body, container);
      return outcomes.some(expected => expected.success && deepEqual(actual, expected.value))
        ? result('pass') : result('mismatch', { actualOutput: actual, expectedOutcomes: outcomes, error: 'Extension result did not match' });
    }
    let expectedValue, decoded;
    if (operation !== 'encode' && operation !== 'deterministic') {
      const response = await call('/decode', { hex: cleanHex(test.inputHex) });
      const failed = failure(response); if (failed) return failed;
      decoded = response.body;
      const actual = typedResponse(decoded, container);
      const matched = outcomes.find(expected => expected.success && deepEqual(actual, expected.value ?? legacyToTyped(expected.output)));
      if (!matched) return result('mismatch', { actualOutput: actual, expectedOutcomes: outcomes, error: 'Decoded typed value did not match' });
      expectedValue = actual;
      if (operation === 'decode') return result('pass');
    } else expectedValue = test.encodeInput ?? outcome.value;

    const encoded = operation === 'byte-roundtrip' && health?.nativeRoundtrip
      ? await call('/roundtrip', { hex: cleanHex(test.inputHex) })
      : await call('/encode', { value: decoded?.result ?? expectedValue, options: { ...options, canonical: operation === 'deterministic', mapKeyOrder: test.mapKeyOrder ?? 'bytewise' } });
    if (encoded.status >= 500 || !encoded.body || typeof encoded.body.success !== 'boolean') return result('bridge_error', { error: 'Malformed encoder response' });
    if (!encoded.body.success) return result(classifyError(encoded.body.error, encoded.status), { error: encoded.body.error });
    const hex = cleanHex(encoded.body.hex);
    if (!hex) return result('mismatch', { error: 'Encoder returned no data' });
    let actual;
    try { actual = referenceDecode(hex); } catch (error) { return result('mismatch', { error: `Encoder produced malformed CBOR: ${error.message}`, roundTripHex: hex }); }
    if (!deepEqual(actual, expectedValue)) return result('mismatch', { error: 'Encoder changed the CBOR value or type', actualOutput: actual, expectedOutput: expectedValue, roundTripHex: hex });
    if (operation === 'byte-roundtrip' && hex !== cleanHex(test.inputHex)) return result('mismatch', { error: 'Original bytes were not preserved', roundTripHex: hex });
    if (operation === 'deterministic' && hex !== test.expectedHex) return result('mismatch', { error: 'Deterministic bytes do not match the specified profile', roundTripHex: hex, expectedHex: test.expectedHex });
    return result('pass', { roundTripHex: hex });
  } catch (error) { return result('bridge_error', { error: error.message }); }
}

export function summarize(tests, catalog = []) {
  const groups = {};
  for (const test of tests) {
    const key = `${test.profile}/${test.operation}`;
    const group = groups[key] ??= { total: 0, passed: 0, categories: {} };
    group.total++; if (test.passed) group.passed++;
    group.categories[test.category] = (group.categories[test.category] ?? 0) + 1;
  }
  const requirements = catalog.map(requirement => {
    const cases = tests.filter(test => test.requirementIds.includes(requirement.id));
    const passed = cases.filter(test => test.passed).length;
    const unsupported = cases.filter(test => test.category === 'unsupported').length;
    const notTested = cases.filter(test => test.category === 'not_tested').length;
    const status = notTested === cases.length ? 'not_tested'
      : unsupported === cases.length ? 'unsupported'
      : passed === cases.length ? 'pass' : passed ? 'partial' : 'fail';
    return { ...requirement, total: cases.length, passed, unsupported, notTested, status };
  });
  const bridgeErrors = tests.filter(test => test.category === 'bridge_error').length;
  const adapterLimitations = tests.filter(test => test.category === 'adapter_limitation').length;
  return { total: tests.length, passed: tests.filter(test => test.passed).length, bridgeErrors, adapterLimitations, eligibleForRanking: tests.length > 0 && bridgeErrors === 0 && adapterLimitations === 0 && !tests.some(test => test.category === 'not_tested'), groups, requirements, coveredRequirements: requirements.filter(r => r.status === 'pass').length, requirementDenominator: requirements.length };
}

async function waitForContainer(container) {
  for (let i = 0; i < 30; i++) {
    try { const response = await request(container.host, container.port, 'GET', '/health'); if (response.status === 200 && response.body.status === 'ok') return response.body; } catch {}
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`Required container unavailable: ${container.name}`);
}

export async function runTestsForContainer(container, tests, provenance = {}, catalog = []) {
  const health = container.health ?? await waitForContainer(container);
  container = { ...container, health };
  const gate = await runTest(container, { id: 'adapter-integer-self-test', operation: 'decode', profile: 'permissive', inputHex: '01', expected: { success: true, value: { type: 'integer', value: '1' } } });
  const untested = (test, error) => ({ testId: test.id, operation: test.operation, profile: test.profile, requirementIds: test.requirementIds, passed: false, category: 'not_tested', error });
  if (!gate.passed) { const results = tests.map(test => untested(test, 'Adapter self-test failed')); return { container: container.name, health, provenance, adapterInvalid: true, gate, tests: results, summary: { ...summarize(results, catalog), eligibleForRanking: false } }; }
  const results = [];
  let consecutiveTransportFailures = 0;
  for (const test of tests) {
    if (consecutiveTransportFailures >= 3) { results.push(untested(test, 'Adapter unavailable after three consecutive transport failures')); continue; }
    const result = await runTest(container, test); results.push(result);
    consecutiveTransportFailures = result.category === 'bridge_error' && /fetch failed|abort|timeout|ECONN/i.test(String(result.error)) ? consecutiveTransportFailures + 1 : 0;
  }
  return { container: container.name, health, provenance, adapterInvalid: false, tests: results, summary: { ...summarize(results, catalog), eligibleForRanking: health.protocolVersion === 3 && summarize(results, catalog).eligibleForRanking } };
}

async function mapBounded(items, concurrency, fn) {
  const results = new Array(items.length); let index = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => { for (;;) { const i = index++; if (i >= items.length) return; results[i] = await fn(items[i]); } }));
  return results;
}

export async function main() {
  const testDir = process.env.TEST_DIR ?? resolve(__dirname, '../../tests');
  const reportDir = process.env.REPORT_DIR ?? resolve(__dirname, '../reports');
  if (!process.env.CONTAINERS) throw new Error('CONTAINERS must explicitly name the expected matrix');
  const containers = process.env.CONTAINERS.split(',').map(address => { const [identity, location] = address.includes('@') ? address.split('@') : [address.split(':')[0], address]; const [host, port] = location.split(':'); return { name: identity, host, port: Number(port || 8080) }; });
  const tests = await loadTestCases(testDir);
  if (!tests.length || new Set(tests.map(t => t.id)).size !== tests.length) throw new Error('Empty corpus or duplicate fixture IDs');
  const catalog = JSON.parse(await readFile(process.env.REQUIREMENTS_FILE ?? resolve(__dirname, '../../fixtures/requirements.json'), 'utf8'));
  const provenance = { runnerVersion: RUNNER_VERSION, gitSha: process.env.GIT_SHA ?? 'unknown', sourceDiffSha256: process.env.SOURCE_DIFF_SHA256 ?? null, runtime: process.version, corpusSha256: hash(JSON.stringify(tests.map(({ sourceFile, ...test }) => test))), runnerSha256: hash(await readFile(fileURLToPath(import.meta.url))), protocolSha256: hash(await readFile(resolve(__dirname, '../shared/protocol.mjs'))), referenceSha256: hash(await readFile(resolve(__dirname, '../shared/reference.mjs'))), requirementsSha256: hash(JSON.stringify(catalog)), expectedContainers: containers.map(c => c.name), imageManifest: 'runtime-images.json (captured by host runner)' };
  console.log(`TACO ${RUNNER_VERSION}: ${tests.length} vectors, ${containers.length} required libraries`);
  await mkdir(reportDir, { recursive: true });
  await writeFile(join(reportDir, 'summary.json'), JSON.stringify({ status: 'running', provenance }) + '\n');
  await writeFile(join(reportDir, 'TEST_RESULTS.md'), '# Run in progress\n\nCurrent observations are incomplete.\n');
  const results = await mapBounded(containers, Math.max(1, Math.min(8, Number(process.env.CONCURRENCY || 4))), async container => {
    let result;
    try { result = await runTestsForContainer(container, tests, provenance, catalog); }
    catch (error) { const skipped = tests.map(test => ({testId:test.id,operation:test.operation,profile:test.profile,requirementIds:test.requirementIds,passed:false,category:'not_tested',error:'Required adapter unavailable'})); result = {container:container.name,health:{version:'unavailable'},provenance,adapterInvalid:true,gate:{error:error.message},tests:skipped,summary:{...summarize(skipped,catalog),eligibleForRanking:false}}; }
    await writeFile(join(reportDir, `${container.name}-results.json`), JSON.stringify(result, null, 2) + '\n');
    console.log(`${container.name}: ${result.summary.passed}/${result.summary.total}; bridge errors ${result.summary.bridgeErrors}`);
    // Per-case evidence is on disk. Retaining every library's full CBOR trees
    // here makes matrix memory grow with library count rather than concurrency.
    const { tests: completedTests, ...overview } = result;
    return overview;
  });
  const summary = { status: results.some(row => row.adapterInvalid || row.summary.bridgeErrors) ? 'infrastructure_failed' : 'completed', timestamp: new Date().toISOString(), provenance, results: results.map(({ tests, ...rest }) => rest) };
  await writeFile(join(reportDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  let markdown = `# CBOR coverage observations\n\nCorpus: \`${provenance.corpusSha256}\`\n\nOperations and profiles are scored separately. Every scheduled case remains in its denominator. Unsupported features, adapter limitations, and failures are visible. Rows with adapter or infrastructure faults are ineligible for ranking. These are observed adapter results, not claims of full protocol or cryptographic validity.\n\n| Library | Actual version | Passed / scheduled | Complete requirements / catalog | Ranking eligible |\n| --- | --- | --- | --- | --- |\n`;
  for (const row of results) markdown += `| ${row.container} | ${row.health.version ?? 'unknown'} | ${row.summary.passed}/${row.summary.total} | ${row.summary.coveredRequirements}/${catalog.length} | ${!row.adapterInvalid && row.summary.eligibleForRanking ? 'yes' : 'no'} |\n`;
  markdown += '\n## Requirement comparison\n\nPass means every scheduled assertion passed. Partial means some did. Unsupported describes the adapter interface.\n';
  for (const row of results) {
    markdown += '\n### ' + row.container + '\n\n';
    for (const status of ['pass','partial','fail','unsupported','not_tested']) {
      const matching = row.summary.requirements.filter(r => r.status === status);
      if (matching.length) markdown += '- ' + status + ' (' + matching.length + ') ' + matching.map(r => r.id).join(', ') + '\n';
    }
  }
  for (const row of results) { markdown += `\n## ${row.container}\n\n| Profile / operation | Passed | Scheduled | Categories |\n| --- | --- | --- | --- |\n`; for (const [name, group] of Object.entries(row.summary.groups)) markdown += `| ${name} | ${group.passed} | ${group.total} | ${JSON.stringify(group.categories)} |\n`; }
  await writeFile(join(reportDir, 'TEST_RESULTS.md'), markdown);
  await writeFile(join(reportDir, 'README_TABLE.md'), markdown.slice(0, markdown.indexOf('\n## ')));
  if (results.some(row => row.adapterInvalid || row.summary.bridgeErrors)) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error); process.exitCode = 1; });
