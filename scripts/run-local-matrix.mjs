import { fork, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { NODE_LIBRARIES } from '../docker/shared/node-adapters.mjs';
const children = [];
try {
  const addresses = [];
  const selected = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(NODE_LIBRARIES);
  for (const id of selected) {
    if (!NODE_LIBRARIES[id]) throw new Error(`Unknown adapter ${id}`);
    const child = fork(resolve('docker/shared/server.mjs'), [], { env: { ...process.env, LIBRARY_ID: id, PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    children.push(child);
    const ready = await Promise.race([once(child, 'message').then(([value]) => value), once(child, 'exit').then(([code]) => { throw new Error(`${id} exited before ready (${code})`); }), new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error(`${id} startup timeout`)), 30000); timer.unref(); })]);
    addresses.push(`${id}@127.0.0.1:${ready.port}`);
  }
  process.env.GIT_SHA ??= execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  process.env.CONTAINERS = addresses.join(',');
  process.env.REPORT_DIR ??= resolve('docker/reports/local');
  const { main } = await import('../docker/runner/runner.js');
  await main();
} finally { for (const child of children) child.kill(); }
