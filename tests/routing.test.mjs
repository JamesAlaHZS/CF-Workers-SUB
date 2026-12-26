import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../_worker.js',import.meta.url),'utf8');
function instance(){
 const ctx=vm.createContext({console,AbortSignal,AbortController,setTimeout,clearTimeout,
  fetch:async req=>req.url.includes('one.example')?new Response('vmess://dummy'):new Response('error',{status:400}),URL,Request,Response,Headers,TextEncoder,TextDecoder,URLSearchParams,atob,btoa,
  crypto:{subtle:{digest:async(alg,v)=>Uint8Array.from(createHash(alg).update(v).digest()).buffer}}});
 vm.runInContext(source.replace("import { connect } from 'cloudflare:sockets';", '').replace('export default {','globalThis.worker={'),ctx);
 const store=new Map([['LINK.txt','anytls://dummy@test.example:443#one']]);
 const origin='https://test.example';
 const call=(path,data,from=origin)=>ctx.worker.fetch(new Request(origin+path,{
  method:data?'POST':'GET',body:JSON.stringify(data),
  headers:{Origin:from,'User-Agent':'Mozilla/5.0','X-Route-Editor':'1'}
 }),{TOKEN:'owner',GUEST:'reader',KV:{get:async k=>store.get(k)??null,put:async(k,v)=>store.set(k,v)}},{waitUntil(){}});
 return {store,call};
}
test('read-only URL is scoped to rules and preserves local order',async()=>{
 const {call}=instance();
 const page=await(await call('/owner')).text();
 const url=page.match(/data-read="([^"]+)"/)[1].replace('&amp;','&');
 assert.ok(!url.includes('owner'));
 assert.equal((await call(url,{})).status,403);
 assert.equal((await call('/?routing&key=bad')).status,403);
 assert.equal((await call('/?routing&token=reader',{})).status,403);
 assert.equal((await call('/owner?routing',{},'https://other.example')).status,403);
 const res=await call(url);
 assert.match(res.headers.get('Content-Disposition'),/attachment/);
 const list=await res.json();
 assert.equal(list.length,9);
 assert.doesNotMatch(JSON.stringify(list),/gate\.com|HiNet/i);
 assert.equal(list[0].OutboundTag,'block');
 assert.equal(list[1].Domain[0],'full:persistent.oaistatic.com');
 assert.equal(list[8].Domain[0],'geosite:cn');
});
test('rule writes validate drafts, reject stale versions and preserve node data',async()=>{
 const {call,store}=instance();
 const path='/owner?routing';
 const base=await(await call(path)).json();
 const links=store.get('LINK.txt');
 for(const rules of [[],[{}],[{...base[0],Port:'65536'}],[{...base[1],OutboundTag:'bad'}]]){
  assert.equal((await call(path,{base,rules})).status,400);
 }
 assert.equal(store.size,1);
 const rules=base.slice(1);
 assert.equal((await call(path,{base,rules})).status,200);
 assert.equal((await call(path,{base,rules})).status,409);
 assert.deepEqual(await(await call('/sub?token=reader&routing')).json(),rules);
 assert.equal(store.get('LINK.txt'),links);
});

test('dashboard identifies the IP subscription by line without echoing its token in the warning',async()=>{
 const {store,call}=instance();
 store.set('LINK.txt','https://one.example/sub\nvmess://dummy\nhttps://192.0.2.1:5000/sub?token=private');
 const page=await(await call('/owner')).text();
 assert.match(page,/第 3 行[^<]*1003/);
 assert.equal(page.split('token=private').length,2);
});

test('source checks are admin only and report counts without URLs or nodes',async()=>{
 const {store,call}=instance();
 store.set('LINK.txt','vmess://dummy\nhttps://one.example/sub\nhttps://two.example/sub');
 assert.equal((await call('/sub?token=reader&sourceStatus')).status,403);
 assert.deepEqual(await (await call('/owner?sourceStatus')).json(),[
  {line:2,count:1,status:200},{line:3,count:0,status:400}
 ]);
});

test('guest selection is closed by default and tied to source content for all clients',async()=>{
 const {call,store}=instance();
 const links='https://one.example/sub\nanytls://pass@private.example:443#private\nanytls://pass@public.example:443#public';
 store.set('LINK.txt',links);
 const read=async path=>Buffer.from(await (await call(path)).text(),'base64').toString();
 assert.equal(await read('/sub?token=reader&b64'),'');
 assert.equal((await call('/sub?token=reader&fetchSubscription=https://one.example/sub')).status,403);
 assert.equal((await call('/sub?token=reader&guestSources',{base:links,selected:[2]})).status,403);
 assert.equal((await call('/owner?guestSources',{base:links,selected:[2]},'https://other.example')).status,403);
 assert.equal((await call('/owner?guestSources',{base:'old',selected:[2]})).status,409);
 assert.equal((await call('/owner?guestSources',{base:links,selected:[2]})).status,200);
 assert.match(await read('/owner?b64'),/private/);
 assert.match(await read('/sub?token=owner&b64'),/private/);
 assert.equal(await read('/sub?token=reader&b64'),links.split('\n')[2]);
 for(const q of ['clash','sb']){
  const res=await call('/sub?token=reader&'+q);
  const text=await res.text();
  assert.match(text,/public.example/);
  assert.doesNotMatch(text,/private.example/);
 }
 store.set('LINK.txt',links.split('\n').reverse().join('\n'));
 assert.equal(await read('/sub?token=reader'),links.split('\n')[2]);
 store.set('LINK.txt',links.replace('public.example','replacement.example'));
 assert.equal(await read('/sub?token=reader'),'');
});
