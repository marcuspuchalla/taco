import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTest, summarize } from '../docker/runner/runner.js';
import { deepEqual, legacyToTyped } from '../docker/shared/protocol.mjs';
import { referenceDecode } from '../docker/shared/reference.mjs';
const value = { type: 'integer', value: '1' };
const base = { id: 'one', inputHex: '01', profile: 'permissive', operation: 'decode', expected: { success: true, value }, requirementIds: ['integer'] };
const container = { name: 'test', host: 'test', port: 8080, health: { protocolVersion: 3, profiles: ['permissive', 'deterministic'] } };
const response = result => ({ status: 200, body: { success: true, protocolVersion: 3, result } });
test('typed comparison keeps CBOR types, unknown tags, signed zero and map entries', () => {
  for (const [a, b] of [[{ __cbor_bytes__: '01' }, '01'], [1, '1'], [{ __cbor_tag__: 100, __cbor_value__: 1 }, { __cbor_tag__: 200, __cbor_value__: 1 }], [-0, 0]]) assert.equal(deepEqual(legacyToTyped(a), legacyToTyped(b)), false);
  assert.equal(deepEqual(referenceDecode('a20100613101'), referenceDecode('a26131010100')), true);
  assert.equal(deepEqual(referenceDecode('f97e00'), referenceDecode('f9fe00')), false);
});
test('decode-only operation makes no encoder request', async () => {
  let calls = 0;
  const result = await runTest(container, base, { request: async () => { calls++; return response(value); } });
  assert.equal(result.passed, true); assert.equal(calls, 1);
});
test('a correct decode followed by malformed encoder output fails', async () => {
  const result = await runTest(container, { ...base, operation: 'roundtrip' }, { request: async (_h, _p, _m, path) => path === '/decode' ? response(value) : { status: 200, body: { success: true, hex: 'ff' } } });
  assert.equal(result.passed, false); assert.match(result.error, /malformed CBOR/);
});
test('a well-formed encoder type change also fails', async () => {
  const result = await runTest(container, { ...base, operation: 'roundtrip' }, { request: async (_h, _p, _m, path) => path === '/decode' ? response(value) : { status: 200, body: { success: true, hex: '6131' } } });
  assert.equal(result.passed, false); assert.match(result.error, /type/);
});
test('anyOf rejection cannot accept adapter faults or unsupported features', async () => {
  for (const error of ['TypeError: broken adapter', 'unsupported', { code: 'resource_limit', message: 'depth cap' }]) {
    const result = await runTest(container, { ...base, anyOf: [{ success: false, errorCodes: ['invalid', 'rejected'] }] }, { request: async () => ({ status: 200, body: { success: false, error } }) });
    assert.equal(result.passed, false);
  }
});
test('profiles are transmitted and deterministic encoding checks the specified bytes', async () => {
  let requestOptions;
  const result = await runTest(container, { ...base, operation: 'deterministic', profile: 'deterministic', encodeInput: value, expectedHex: '01' }, { request: async (_h, _p, _m, _path, body) => { requestOptions = body.options; return { status: 200, body: { success: true, hex: '1801' } }; } });
  assert.equal(requestOptions.canonical, true); assert.equal(requestOptions.profile, 'deterministic'); assert.equal(result.passed, false);
});
test('bridge faults remain in denominators and disable ranking; untested requirements stay visible', () => {
  const summary = summarize([{ ...base, passed: true, category: 'pass' }, { ...base, passed: false, category: 'bridge_error' }], [{ id: 'integer' }, { id: 'future' }]);
  assert.equal(summary.groups['permissive/decode'].total, 2); assert.equal(summary.eligibleForRanking, false); assert.equal(summary.requirements[1].status, 'not_tested');
});
test('independent reference checks BOM, chunks, types, NaN payload and truncation', () => {
  assert.deepEqual(referenceDecode('63efbbbf'), { type: 'text', value: '\ufeff' });
  assert.deepEqual(referenceDecode('dbffffffffffffffff00'), { type: 'tag', tag: '18446744073709551615', value: { type: 'integer', value: '0' } });
  assert.deepEqual(referenceDecode('5f41014102ff'), { type: 'bytes', value: '0102' });
  for (const hex of ['5f', '7f6161', 'f818', 'bf01ff', 'd818', '1a0000']) assert.throws(() => referenceDecode(hex));
});
test('equivalent decimal float spellings compare numerically without crossing CBOR types', () => {
  assert.equal(deepEqual({type:'float',value:'1.0'},{type:'float',value:'1'}),true);
  assert.equal(deepEqual({type:'float',value:'0.000001'},{type:'float',value:'1e-6'}),true);
  assert.equal(deepEqual({type:'float',value:'-0'},{type:'float',value:'0'}),false);
  assert.equal(deepEqual({type:'float',value:'1'},{type:'integer',value:'1'}),false);
});
test('extension operations use one dedicated call with all options', async () => {
  const extended={...container,health:{...container.health,operations:['cddl-validate']}};
  let calls=0;
  const result=await runTest(extended,{...base,operation:'cddl-validate',options:{schema:'root=uint'},expected:{success:true,value:{type:'simple',value:21}}},{request:async (_h,_p,_m,path,body)=>{
    calls++;assert.equal(path,'/operation');assert.equal(body.operation,'cddl-validate');assert.equal(body.options.schema,'root=uint');return response({type:'simple',value:21});
  }});
  assert.equal(result.passed,true);assert.equal(calls,1);
});
test('unsupported extensions and backend faults cannot satisfy negative validation cases', async () => {
  const negative={...base,operation:'cip21-validate',expected:{success:false,errorCodes:['invalid']}};
  const unsupported=await runTest({...container,health:{...container.health,operations:['decode']}},negative,{request:async()=>{throw Error('must not call');}});
  assert.equal(unsupported.category,'unsupported');assert.equal(unsupported.passed,false);
  for(const code of ['bridge_error','resource_limit','unsupported','codec_error']){
    const result=await runTest(container,negative,{request:async()=>({status:200,body:{success:false,error:{code,message:'backend failed'}}})});
    assert.equal(result.passed,false,code);
  }
});
test('requirement reports distinguish missing capability, unavailable tests and wrong results', () => {
  const cases = ['unsupported','not_tested','mismatch','pass'].map(category => ({
    ...base, category, passed: category === 'pass', requirementIds: [category]
  }));
  const summary = summarize(cases, cases.map(c => ({ id: c.category })));
  assert.deepEqual(summary.requirements.map(r => r.status), ['unsupported','not_tested','fail','pass']);
  assert.equal(summary.eligibleForRanking, false);
  assert.equal(summary.coveredRequirements, 1);
  assert.equal(summary.requirementDenominator, 4);
});
