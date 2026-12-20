import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

test('the Cloudflare runtime assembles private PDF parts with exact size and checksum',async t=>{
 const bytes=Buffer.from('%PDF-1.7\nItalian import fixture\n%%EOF');
 const imports=[{id:'fixture',key:'zirka-it/books/fixture.pdf',parts:['zirka-it/import/a','zirka-it/import/b'],size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}];
 const result=await build({stdin:{contents:"import {importItalianBooks} from './src/italian/storefront.mjs';export default {async fetch(request,env){return Response.json(await importItalianBooks(env));}};",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],plugins:[{name:'fixture-imports',setup(b){b.onLoad({filter:/data\/italian\/imports\.json$/},()=>({contents:JSON.stringify(imports),loader:'json'}));}}]});
 const mf=new Miniflare({telemetry:{enabled:false},logRequests:false,workers:[{config:{name:'italian-import-fixture',compatibilityDate:'2026-12-09',manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:result.outputFiles[0].text}}},env:{BOOK_FILES:{type:'r2',name:'italian-import-fixture'}}}}]});t.after(()=>mf.dispose());
 const bucket=await mf.getR2Bucket('BOOK_FILES');await bucket.put(imports[0].parts[0],bytes.subarray(0,14));await bucket.put(imports[0].parts[1],bytes.subarray(14));
 assert.deepEqual(await(await mf.dispatchFetch('https://local.invalid/')).json(),{imported:'fixture'});
 const file=await bucket.get(imports[0].key);assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);assert.equal(file.customMetadata.source_sha256,imports[0].sha256);
 assert.equal(await bucket.head(imports[0].parts[0]),null);assert.deepEqual(await(await mf.dispatchFetch('https://local.invalid/')).json(),{imported:null});
});
