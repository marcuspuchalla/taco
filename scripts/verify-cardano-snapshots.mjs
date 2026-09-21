/** Offline identity checks; --fetch additionally rechecks public Koios snapshots. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as CSL from '@emurgo/cardano-serialization-lib-nodejs';
import * as CML from '@dcspark/cardano-multiplatform-lib-nodejs';
const {testCases}=JSON.parse(await readFile(new URL('../fixtures/roadmap/cardano-transactions.json',import.meta.url),'utf8'));
for(const test of testCases){
  const bytes=Buffer.from(test.inputHex,'hex'),id=test.origin.transactionId;
  if(createHash('sha256').update(bytes).digest('hex')!==test.origin.bytesSha256)throw Error(`Snapshot digest mismatch: ${id}`);
  const csl=CSL.FixedTransaction.from_bytes(bytes), cml=CML.Transaction.from_cbor_bytes(bytes);
  try{
    if(csl.transaction_hash().to_hex()!==id||CML.hash_transaction(cml.body()).to_hex()!==id)throw Error(`Transaction identity mismatch: ${id}`);
  } finally{csl.free();cml.free();}
  if(process.argv.includes('--fetch')&&test.origin.network==='mainnet'){
    const r=await fetch('https://api.koios.rest/api/v1/tx_cbor',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({_tx_hashes:[id]}),signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error(`Koios returned ${r.status}`);
    const rows=await r.json();if(rows[0]?.cbor?.toLowerCase()!==test.inputHex)throw Error(`Provider bytes changed: ${id}`);
  }
}
console.log(`Verified ${testCases.length} transaction hashes with CSL and CML${process.argv.includes('--fetch')?' and refreshed public mainnet bytes':''}`);
