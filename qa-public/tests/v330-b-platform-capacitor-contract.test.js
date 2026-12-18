const assert=require('assert');
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..','GitHub');
const SOURCE=fs.readFileSync(path.join(ROOT,'platform-capacitor.js'),'utf8');
const INDEX=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const SW=fs.readFileSync(path.join(ROOT,'sw.js'),'utf8');
const BUILD=JSON.parse(fs.readFileSync(path.join(ROOT,'build-info.json'),'utf8'));
const api=require(path.join(ROOT,'platform-capacitor.js'));

function fixture(){
  const calls={can:0,share:[],copy:[],vibrate:[],visibility:0,pageHide:0,load:0};
  const clock={id:'clock'},locale={id:'locale'},files={id:'files'},workers={id:'workers'},serviceWorker={id:'sw'};
  const sharing={
    canShare(p){calls.can++;return !!p},
    async share(p){calls.share.push(p);return true},
    async copyText(t){calls.copy.push(String(t));return true}
  };
  const haptics={vibrate(ms){calls.vibrate.push(ms);return false}};
  const lifecycle={
    isHidden(){return false},
    onVisibilityChange(){calls.visibility++;return ()=>{}},
    onPageHide(){calls.pageHide++;return ()=>{}},
    onLoad(){calls.load++;return ()=>{}}
  };
  return {calls,base:Object.freeze({clock,locale,haptics,sharing,files,lifecycle,workers,serviceWorker})};
}

(async()=>{
  {
    const {base}=fixture();
    const baseApi={createPlatform:()=>base,getWebPlatform:()=>base};
    const root={QuadludWebPlatform:baseApi};
    const d=api.install(root);
    assert.equal(d.active,false);
    assert.equal(d.platform,'web');
    assert.strictEqual(root.QuadludWebPlatform,baseApi,'ordinary Web must remain untouched');
  }

  {
    const {base,calls}=fixture();
    const native={share:[],clipboard:[],impact:[],listeners:{},removed:0};
    const plugins={
      Share:{async share(o){native.share.push(o);return {activityType:'qa'}}},
      Clipboard:{async write(o){native.clipboard.push(o)}},
      Haptics:{async impact(o){native.impact.push(o)}},
      App:{
        async getState(){return {isActive:true}},
        async addListener(name,fn){native.listeners[name]=fn;return {remove:async()=>{native.removed++}}}
      }
    };
    const cap={
      isNativePlatform:()=>true,
      isPluginAvailable:n=>Object.prototype.hasOwnProperty.call(plugins,n),
      registerPlugin:n=>plugins[n],
      getPlatform:()=> 'ios'
    };
    const root={Capacitor:cap,QuadludWebPlatform:{createPlatform:()=>base,getWebPlatform:()=>base}};
    const d=api.install(root);
    const p=root.QuadludWebPlatform.getWebPlatform();
    assert.equal(d.active,true);
    assert.equal(d.platform,'ios');
    assert.deepEqual(d.plugins,{share:true,clipboard:true,haptics:true,app:true});
    assert.equal(d.storage,'web-storage');
    assert.equal(d.audio,'web-audio');
    assert.equal(d.files,'web-files');
    assert.strictEqual(p.clock,base.clock);
    assert.strictEqual(p.locale,base.locale);
    assert.strictEqual(p.files,base.files);
    assert.strictEqual(p.workers,base.workers);
    assert.strictEqual(p.serviceWorker,base.serviceWorker);

    assert.equal(p.sharing.canShare({text:'hello'}),true);
    assert.equal(p.sharing.canShare({files:[{}]}),true);
    assert.equal(calls.can,1,'in-memory Web File must delegate canShare to Web');
    await p.sharing.share({files:[{}],text:'svg'});
    assert.equal(calls.share.length,1,'in-memory Web File must delegate share to Web');
    await p.sharing.share({title:'QUADLUD',text:'done'});
    assert.deepEqual(native.share,[{title:'QUADLUD',text:'done'}]);
    await p.sharing.copyText('copy me');
    assert.deepEqual(native.clipboard,[{string:'copy me'}]);

    assert.equal(p.haptics.vibrate(8),true);
    assert.equal(p.haptics.vibrate(20),true);
    assert.equal(p.haptics.vibrate(40),true);
    await Promise.resolve();
    assert.deepEqual(native.impact.map(x=>x.style),['LIGHT','MEDIUM','HEAVY']);

    await Promise.resolve();
    let visibility=0;
    const off=p.lifecycle.onVisibilityChange(()=>visibility++);
    await Promise.resolve();
    assert.equal(typeof native.listeners.appStateChange,'function');
    native.listeners.appStateChange({isActive:false});
    assert.equal(p.lifecycle.isHidden(),true);
    assert.equal(visibility,1);
    off();await Promise.resolve();
    assert.equal(native.removed,1);
    p.lifecycle.onPageHide(()=>{});
    p.lifecycle.onLoad(()=>{});
    assert.equal(calls.pageHide,1);
    assert.equal(calls.load,1);
  }

  assert(!/\blocalStorage\b/.test(SOURCE),'overlay must not own storage');
  assert(!/\bXMLHttpRequest\b|\bWebSocket\b|\bfetch\s*\(/.test(SOURCE),'overlay must not introduce network');
  const webPos=INDEX.indexOf('platform-web.js?v=3.1.8');
  const capPos=INDEX.indexOf('platform-capacitor.js?v=3.3-b-ios-platform-r1');
  const appPos=INDEX.indexOf('app.js?v=3.1.9-g-certification-r1');
  assert(webPos>=0&&capPos>webPos&&appPos>capPos,'platform overlay must load after Web adapter and before app');
  assert(SW.includes("'./platform-capacitor.js?v=3.3-b-ios-platform-r1'"),'overlay must be precached for Web/PWA');
  assert(SW.includes("const CACHE='quadlud-v3.3-b-ios-platform-r1-v1'"),'3.3-B cache identity missing');
  assert.equal(BUILD.version,'3.3-B');
  assert.equal(BUILD.candidate,'IOS-PLATFORM-R1');
  console.log('v3.3-B Capacitor platform contract PASS',JSON.stringify({webNoop:true,native:['Share','Clipboard','Haptics','App'],storage:'web-storage',audio:'web-audio'}));
})().catch(err=>{console.error(err);process.exit(1)});
