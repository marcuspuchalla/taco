import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { NODE_LIBRARIES } from './node-adapters.mjs';
import { validateValue } from './protocol.mjs';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const require = createRequire(import.meta.url);
export function packageMetadata(packageName) {
  let directory = dirname(fileURLToPath(import.meta.resolve(packageName)));
  for (;;) {
    const manifest = resolve(directory, 'package.json');
    if (existsSync(manifest)) { const data = JSON.parse(readFileSync(manifest, 'utf8')); if (data.name === packageName) return { version: data.version, manifestSha256: sha(readFileSync(manifest)) }; }
    const parent = dirname(directory); if (parent === directory) throw new Error(`Cannot find installed package version: ${packageName}`); directory = parent;
  }
}
export async function startServer(id, port = 8080, host = '0.0.0.0') {
  const metadata = packageMetadata(NODE_LIBRARIES[id]);
  let codec, capabilities, serial = 0;
  const pending = new Map();
  const launch = () => new Promise((resolveReady, reject) => {
    const worker = new Worker(new URL('./codec-worker.mjs', import.meta.url), { workerData: { id }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    codec = worker;
    worker.on('message', message => {
      if (message.ready) { capabilities = message.capabilities; resolveReady(); return; }
      const task = pending.get(message.id); if (task) { clearTimeout(task.timer); pending.delete(message.id); task.resolve(message.body); }
    });
    worker.on('error', error => {
      if (codec === worker) codec = null;
      reject(error);
      const code = error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'resource_limit' : 'codec_error';
      for (const task of pending.values()) { clearTimeout(task.timer); task.resolve({ success: false, error: { code, message: error.message } }); }
      pending.clear();
    });
    worker.on('exit', () => { if (codec === worker) codec = null; });
  });
  await launch();
  const execute = async (path, input) => {
    if (!codec) await launch();
    const taskId = ++serial;
    const budget = path === '/operation' && ['cddl-validate', 'cip21-validate'].includes(input.operation) ? 5000 : 2000;
    return new Promise(resolveResult => {
      const timer = setTimeout(async () => {
        pending.delete(taskId); const stuck = codec; codec = null; await stuck?.terminate();
        resolveResult({ success: false, error: { code: 'resource_limit', origin: 'codec-timeout', message: `Codec exceeded the ${budget / 1000} second execution budget` } });
      }, budget);
      pending.set(taskId, { resolve: resolveResult, timer });
      codec.postMessage({ id: taskId, path, input });
    });
  };
  const lockPath = resolve(process.cwd(), 'package-lock.json');
  const health = { status: 'ok', protocolVersion: 3, nativeRoundtrip: true, library: NODE_LIBRARIES[id], executionBudgetsMs: { codec: 2000, schemaValidation: 5000 }, version: metadata.version, runtime: process.version, ...capabilities, packageManifestSha256: metadata.manifestSha256, lockSha256: existsSync(lockPath) ? sha(readFileSync(lockPath)) : null, adapterSha256: sha(Buffer.concat(['server.mjs','codec-worker.mjs','node-adapters.mjs','protocol.mjs','nachos-extensions.mjs'].map(file => readFileSync(new URL(file, import.meta.url))))) };
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const send = (body, status = 200) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && req.url === '/health') return send(health);
    try {
      let body = '', length = 0;
      for await (const chunk of req) { length += chunk.length; if (length > 10 * 1024 * 1024) return send({ success: false, error: { code: 'resource_limit', message: 'Request exceeds 10 MB' } }, 413); body += chunk; }
      let input; try { input = JSON.parse(body); } catch { return send({ success: false, error: { code: 'bridge_error', message: 'Invalid request JSON' } }, 400); }
      if (!capabilities.profiles.includes(input.profile ?? 'permissive')) return send({ success: false, error: { code: 'unsupported', message: 'Unsupported validation profile' } });
      if (req.url === '/decode' || req.url === '/roundtrip' || req.url === '/operation') {
        if (typeof input.hex !== 'string' || !/^(?:[0-9a-fA-F]{2})*$/.test(input.hex)) return send({ success: false, error: { code: 'malformed', message: 'Invalid hexadecimal input' } });
        return send(await execute(req.url, input));
      }
      if (req.url === '/encode') {
        const error = validateValue(input.value); if (error) return send({ success: false, error: { code: 'bridge_error', message: error } }, 400);
        return send(await execute(req.url, input));
      }
      send({ success: false, error: { code: 'bridge_error', message: 'Unknown endpoint' } }, 404);
    } catch (error) { send({ success: false, error: { code: 'bridge_error', message: error.message } }, 500); }
  });
  await new Promise(resolve => server.listen(port, host, resolve));
  // Long matrices leave pooled connections idle while other adapters run.
  server.keepAliveTimeout = 60000;
  server.on('close', () => { codec?.terminate(); for (const task of pending.values()) clearTimeout(task.timer); });
  return { server, health, port: server.address().port };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) startServer(process.env.LIBRARY_ID ?? 'node-nachos', Number(process.env.PORT ?? 8080)).then(({ health, port }) => { process.send?.({ ready: true, port, health }); console.log(`${health.library} ${health.version} ready`); }).catch(error => { console.error(error); process.exitCode = 1; });
