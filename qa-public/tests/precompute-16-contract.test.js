const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const Manifest=require('../GitHub/game-manifest.js');

const ROOT=path.resolve(__dirname,'..','GitHub');
function noop(){}
function classList(){return {add:noop,remove:noop,toggle:noop,contains:()=>false}}
function el(){return new Proxy({innerHTML:'',textContent:'',value:'',checked:false,hidden:false,dataset:{},style:{setProperty:noop,removeProperty:noop},classList:classList(),children:[],appendChild:noop,insertAdjacentHTML:noop,addEventListener:noop,querySelector:()=>el(),querySelectorAll:()=>[],setAttribute:noop,removeAttribute:noop,remove:noop,getBoundingClientRect:()=>({left:0,top:0,width:320,height:320})},{get:(t,p)=>p in t?t[p]:noop,set:(t,p,v)=>(t[p]=v,true)})}

const workerMessages=[];
const ctx={queueMicrotask,console,performance,Date,Set,Map,WeakMap,JSON,Math:Object.create(Math),Intl,URL,TextEncoder,TextDecoder,structuredClone,setTimeout,clearTimeout};
ctx.MutationObserver=class{observe(){} disconnect(){}};
ctx.Option=class Option{constructor(text,value){this.text=text;this.value=value}};
ctx.self=ctx;ctx.globalThis=ctx;ctx.window=ctx;
ctx.document={head:el(),readyState:"loading",getElementById:()=>null,documentElement:{dataset:{},lang:'fr'},body:{dataset:{},classList:classList(),appendChild:noop,insertAdjacentHTML:noop},hidden:false,querySelector:()=>el(),querySelectorAll:()=>[],createElement:()=>el(),addEventListener:noop};
ctx.localStorage={getItem:()=>null,setItem:noop,removeItem:noop,clear:noop};
ctx.navigator={};ctx.addEventListener=noop;ctx.matchMedia=()=>({matches:false,addEventListener:noop});ctx.innerWidth=390;ctx.innerHeight=844;
ctx.requestAnimationFrame=f=>{try{f()}catch(_){}return 0};ctx.cancelAnimationFrame=noop;ctx.setInterval=()=>0;ctx.clearInterval=noop;
// Worker imports and document scripts have separate globals in the product.
const worker=vm.createContext({console,performance,Date,Set,Map,WeakMap,JSON,Math:Object.create(Math),Intl,URL,TextEncoder,TextDecoder,structuredClone,setTimeout,clearTimeout,postMessage:m=>workerMessages.push(m)});
worker.self=worker;
function load(rel,realm){
  assert(/^[\w.-]+\.js$/.test(rel),rel);
  vm.runInContext(fs.readFileSync(path.join(ROOT,rel),'utf8'),realm,{filename:rel});
}
worker.importScripts=(...urls)=>urls.forEach(url=>load(String(url).replace(/^\.\//,'').split('?')[0],worker));
load('precompute-worker.js',worker);
const context=vm.createContext(ctx);
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const urls=Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi),m=>m[1]);
const scripts=urls.map(src=>src.split('?')[0].replace(/^\.\//,''));
assert.strictEqual(new Set(scripts).size,scripts.length,'duplicate script');
for(const rel of ['game-manifest.js','tango-runtime-pool-data.js','tango-precomputed-pool-runtime.js','app-precompute.js','app.js'])assert(scripts.includes(rel),rel);
for(const [i,rel] of scripts.entries()){
  ctx.document.currentScript={src:new URL(urls[i],'http://localhost/').href};
  try{load(rel,context)}finally{ctx.document.currentScript=null}
}

const games=Manifest.IDS.filter(g=>g!=='tango');
assert.strictEqual(games.length,4);
assert(Manifest.IDS.includes('tango'));
assert(scripts.indexOf('tango-runtime-pool-data.js')<scripts.indexOf('tango-precomputed-pool-runtime.js'));
assert(scripts.indexOf('tango-precomputed-pool-runtime.js')<scripts.indexOf('app.js'));
const diffs=['easy','medium','hard','expert'];
const expected=games.flatMap(g=>diffs.map(d=>[g,d]));
assert.deepStrictEqual(JSON.parse(vm.runInContext('JSON.stringify(PRECOMPUTE_COMBOS)',context)),expected,'precompute must expose every Worker-backed game × difficulty combination');
assert.strictEqual(vm.runInContext('PRECOMPUTE_COMBOS.length',context),games.length*diffs.length);
assert.strictEqual(vm.runInContext("PRECOMPUTE_COMBOS.every(([g,d])=>precomputeComboSupported(g,d))",context),true);

const defaultOrder=JSON.parse(vm.runInContext('JSON.stringify(precomputeOrder())',context));
assert.strictEqual(defaultOrder.length,games.length*diffs.length);
assert.strictEqual(defaultOrder.slice(0,games.length*(diffs.length-1)).every(([,d])=>d!=='expert'),true,'non Expert work should run before deferred Expert work');
assert.deepStrictEqual(defaultOrder.slice(games.length*(diffs.length-1)),games.map(g=>[g,'expert']));
for(const game of games){
vm.runInContext('WebPrecompute.setPreferred('+JSON.stringify(game)+',"expert")',context);
const preferredOrder=JSON.parse(vm.runInContext('JSON.stringify(precomputeOrder())',context));
assert.deepStrictEqual(preferredOrder[0],[game,'expert'],'requested Expert must remain first');
assert.strictEqual(preferredOrder.slice(-(games.length-1)).every(([,d])=>d==='expert'),true,'other Expert work remains deferred');
}

class FakeWorker{constructor(url){this.url=url;this.onmessage=null;this.onerror=null}postMessage(){}terminate(){}}
context.Worker=FakeWorker;
vm.runInContext("WebPrecompute.setPreferred(null,null);resetPrecomputeDay('2026-08-17')",context);
const fake=vm.runInContext('ensurePrecomputeWorker()',context);
assert.ok(fake instanceof FakeWorker);
assert.strictEqual(fake.url,'./precompute-worker.js?v=3.2.1-446-v2');
const sw=fs.readFileSync(path.join(ROOT,'sw.js'),'utf8');
assert(sw.split('const ASSETS=[')[1].split(']')[0].includes("'"+fake.url+"'"),'worker URL must match precache');
const pool=context.QuadludTangoPrecomputedPoolRuntime;
const seen=new Set();
for(const diff of diffs){
  assert.strictEqual(vm.runInContext("precomputeComboSupported('tango','"+diff+"')",context),false);
  const ids=pool.ids(diff);
  assert.strictEqual(ids.length,diff==='expert'?86:120);
  for(const id of ids){assert(!seen.has(id));seen.add(id)}
  const candidate=pool.choose(diff,ids[0]);
  assert.strictEqual(candidate.generationStats.poolEntryId,ids[0]);
  assert(pool.matches({...candidate,diff}));
  assert(!pool.matches({...candidate,diff,generationStats:{...candidate.generationStats,poolEntryId:"foreign"}}));
  assert.throws(()=>pool.choose(diff,'foreign'),/Grid unavailable/);
  assert.throws(()=>pool.choose(diff,pool.ids(diff==='easy'?'expert':'easy')[0]),/Grid unavailable/);
}
assert.strictEqual(seen.size,446);
assert.throws(()=>pool.choose('expert','expert-092'),/Grid unavailable/);
vm.runInContext("Math.random=mulberry32(hash32('stage16-cache-valid')); __stage16Valid=queenCandidate('easy')",context);
const valid=context.__stage16Valid;
const bad=structuredClone(valid);bad.difficultyProfile={...bad.difficultyProfile,fingerprint:'qfp1-00000000000000000000000000000000'};
fake.onmessage({data:{ok:true,day:'2026-08-17',game:'queens',diff:'easy',candidate:bad}});
assert.strictEqual(vm.runInContext("precomputeBucket('queens','easy').length",context),0,'uncertified worker payload must not enter cache');
assert.doesNotThrow(()=>fake.onmessage({data:{ok:true,day:'2026-08-17',game:'patches',diff:'expert',candidate:{broken:true}}}),'malformed stale payload must be ignored safely');
assert.strictEqual(vm.runInContext("precomputeBucket('patches','expert').length",context),0,'malformed worker payload must not enter cache');
fake.onmessage({data:{ok:true,day:'2026-08-17',game:'queens',diff:'easy',candidate:valid}});
assert.strictEqual(vm.runInContext("precomputeBucket('queens','easy').length",context),1,'certified worker payload must enter cache');
fake.onmessage({data:{ok:true,day:'2026-08-17',game:'unknown',diff:'easy',candidate:valid}});
assert.strictEqual(vm.runInContext("Object.keys(precomputeStatus()).length",context),games.length*diffs.length,'unknown combination must not create a cache bucket');
workerMessages.length=0;
worker.self.onmessage({data:{cmd:'generate',id:'bad',game:'unknown',diff:'easy',day:'2026-08-17'}});
assert.strictEqual(workerMessages.length,1);assert.strictEqual(workerMessages[0].ok,false);assert.match(workerMessages[0].error,/Unknown game/);
console.log('precompute contract tests: OK (16 Worker combinations + 446 Tango IDs)');
