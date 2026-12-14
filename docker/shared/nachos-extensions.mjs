/** Same extension calls in the Docker adapter and app integration tests. */
export const EXTENSION_OPERATIONS = ['stream-decode', 'cddl-validate', 'cip21-validate', 'cose-verify'];
const fromHex = hex => Uint8Array.from((hex || '').match(/../g) ?? [], pair => parseInt(pair, 16));
export async function runNachosExtension(lib, getValidator, operation, bytes, options = {}) {
  if (operation === 'stream-decode') {
    const decoder = lib.createSequenceDecoder(options), values = [];
    const sizes = options.chunkSizes ?? [1];
    if (!sizes.length || sizes.some(n => !Number.isSafeInteger(n) || n <= 0)) throw new Error('Invalid chunk sizes');
    let offset = 0, index = 0;
    while (offset < bytes.length) {
      const end = Math.min(bytes.length, offset + sizes[index++ % sizes.length]);
      values.push(...decoder.write(bytes.subarray(offset, end)).map(item => lib.nodeToCborJson(item.node)));
      offset = end;
    }
    decoder.finish();
    return { type: 'array', value: values };
  }
  if (operation === 'cddl-validate' || operation === 'cip21-validate') {
    const validator = await getValidator();
    const result = operation === 'cddl-validate' ? validator.validate(bytes, options.schema, options) : validator.validateCip21(bytes, options);
    if (!result.valid) throw Object.assign(new Error(JSON.stringify(result.errors ?? result.issues)), { code: 'invalid' });
    return { type: 'simple', value: 21 };
  }
  if (operation === 'cose-verify') {
    const verifyOptions = { ...options, externalAAD: fromHex(options.externalAAD), ...(options.detachedPayload === undefined ? {} : { detachedPayload: fromHex(options.detachedPayload) }) };
    const result = options.messageType === 'Mac0'
      ? await lib.verifyCoseMac0(bytes, fromHex(options.key), verifyOptions)
      : options.messageType === 'Sign' ? await lib.verifyCoseSign(bytes, options.keys, verifyOptions) : await lib.verifyCoseSign1(bytes, options.key, verifyOptions);
    return { type: 'simple', value: result.verified ? 21 : 20 };
  }
  throw Object.assign(new Error(`Unknown extension operation ${operation}`), { code: 'unsupported' });
}
