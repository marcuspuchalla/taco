/** Fixtures are authoritative. Generation never replaces a reviewed expectation. */
import { readdir, readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
const root = resolve(import.meta.dirname, '..');
const check = process.argv.includes('--check');
const outIndex = process.argv.indexOf('--out');
const output = check ? await mkdtemp(join(tmpdir(), 'taco-vectors-')) : outIndex >= 0 ? resolve(process.argv[outIndex + 1]) : join(root, 'tests');
const files = [];
async function generate(dir) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const source = join(dir, entry.name);
    if (entry.isDirectory()) { await generate(source); continue; }
    if (!entry.name.endsWith('.json')) continue;
    const data = JSON.parse(await readFile(source, 'utf8'));
    if (!data.testCases) continue;
    const testCases = data.testCases.flatMap(test => (test.operations ?? ['decode']).map(operation => {
      const { operations, ...base } = test;
      return { ...base, id: `${test.id}/${operation}`, operation };
    }));
    const rel = relative(join(root, 'fixtures'), source);
    const target = join(output, rel); await mkdir(resolve(target, '..'), { recursive: true });
    const text = JSON.stringify({ schemaVersion: 3, testCases }, null, 2) + '\n';
    await writeFile(target, text); files.push(rel);
    if (check && await readFile(join(root, 'tests', rel), 'utf8').catch(() => '') !== text) throw new Error(`Generated fixture differs: tests/${rel}`);
  }
}
try {
  await generate(join(root, 'fixtures'));
  const list = async dir => { const result = []; for (const e of await readdir(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) result.push(...await list(p)); else if (e.name.endsWith('.json')) result.push(relative(join(root, 'tests'), p)); } return result; };
  if (check) for (const file of await list(join(root, 'tests'))) if (!files.includes(file)) throw new Error(`Generated corpus contains unmaintained file: ${file}`);
  console.log(`${check ? 'Verified' : 'Generated'} ${files.length} fixture files`);
} finally { if (check) await rm(output, { recursive: true, force: true }); }
