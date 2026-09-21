import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../docker/shared/server.mjs';

test('a hanging codec is terminated and the next request uses a fresh worker', async () => {
  const { server, port } = await startServer('node-cbor-redux', 0, '127.0.0.1');
  const decode = async hex => (await fetch(`http://127.0.0.1:${port}/decode`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({hex,profile:'permissive'}) })).json();
  try {
    const result = await decode('9f');
    assert.equal(result.success,false); assert.equal(result.error.code,'resource_limit');
    assert.deepEqual((await decode('01')).result,{type:'integer',value:'1'});
  } finally { await new Promise(resolve=>server.close(resolve)); }
});

test('the Nachos validation endpoint reports real schema outcomes', async () => {
  const { server, port } = await startServer('node-nachos', 0, '127.0.0.1');
  const validate = async (operation,hex,options) => (await fetch(`http://127.0.0.1:${port}/operation`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,hex,profile:'permissive',options})})).json();
  try {
    assert.deepEqual((await validate('cddl-validate','01',{schema:'root=uint'})).result,{type:'simple',value:21});
    const bad=await validate('cddl-validate','a101f5',{schema:'root=uint'});assert.equal(bad.success,false);assert.equal(bad.error.code,'invalid');
    assert.deepEqual((await validate('stream-decode','0102',{chunkSizes:[1]})).result,{type:'array',value:[{type:'integer',value:'1'},{type:'integer',value:'2'}]});
    const cip=await validate('cip21-validate','a0',{});assert.equal(cip.success,false);assert.equal(cip.error.code,'invalid');
  } finally {await new Promise(resolve=>server.close(resolve));}
});
