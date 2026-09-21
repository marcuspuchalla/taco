import { parentPort, workerData } from 'node:worker_threads';
import { createAdapter } from './node-adapters.mjs';
import { validateValue, classifyError } from './protocol.mjs';
const adapter = await createAdapter(workerData.id);
parentPort.postMessage({ ready: true, capabilities: { profiles: adapter.profiles, operations: adapter.operations, fidelity: adapter.fidelity } });
parentPort.on('message', async ({ id, path, input }) => {
  const respond = body => parentPort.postMessage({ id, body });
  const fail = (error, origin) => {
    const classified = classifyError({ code: error?.code, message: error?.message || String(error) });
    respond({ success: false, error: { code: origin === 'conversion' ? (error.code ?? 'adapter_limitation') : classified === 'bridge_error' ? 'codec_error' : classified, origin, message: error.message || String(error) } });
  };
  const options = input.options ?? {};
  if (path === '/encode') {
    if (!adapter.encode) return respond({ success: false, error: { code: 'unsupported', message: 'Encoding is not exposed by this adapter' } });
    let native;
    try { native = adapter.fromTyped(input.value); } catch (error) { return fail(error, 'conversion'); }
    try { return respond({ success: true, protocolVersion: 3, hex: Buffer.from(await adapter.encode(native, options)).toString('hex') }); } catch (error) { return fail(error, 'codec'); }
  }
  const bytes = new Uint8Array(Buffer.from(input.hex, 'hex'));
  if (path === '/operation') {
    if (!adapter.runOperation || !adapter.operations.includes(input.operation)) return respond({ success: false, error: { code: 'unsupported', message: 'Operation not exposed by this adapter' } });
    try {
      const result = await adapter.runOperation(input.operation, bytes, options);
      const error = validateValue(result);
      if (error) throw Object.assign(new Error(error), { code: 'adapter_limitation' });
      return respond({ success: true, protocolVersion: 3, result });
    } catch (error) { return fail(error, 'codec'); }
  }
  if (path === '/roundtrip') {
    try { return respond({ success: true, protocolVersion: 3, hex: Buffer.from(await adapter.roundtrip(bytes, options)).toString('hex') }); } catch (error) { return fail(error, 'codec'); }
  }
  let native;
  try { native = await adapter.decode(bytes, options); } catch (error) { return fail(error, 'codec'); }
  try {
    const result = adapter.toTyped(native), error = validateValue(result);
    if (error) return respond({ success: false, error: { code: 'codec_error', origin: 'native-output', message: `Native decoded value is outside the CBOR data model: ${error}` } });
    respond({ success: true, protocolVersion: 3, result });
  } catch (error) { fail(error, 'conversion'); }
});
