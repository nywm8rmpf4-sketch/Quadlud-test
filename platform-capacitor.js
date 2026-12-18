/*
 * QUADLUD — Capacitor/iOS platform overlay
 * Copyright © 2026 Serge Benoliel. All rights reserved.
 * Proprietary software.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root){root.QuadludCapacitorPlatform=api;api.install(root)}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION=1;

  function install(root){
    const baseApi=root&&root.QuadludWebPlatform;
    const cap=root&&root.Capacitor;
    if(!baseApi||typeof baseApi.getWebPlatform!=='function'){
      return Object.freeze({active:false,reason:'web-platform-unavailable',plugins:{}})
    }
    const base=baseApi.getWebPlatform();
    const isNative=!!(cap&&typeof cap.isNativePlatform==='function'&&cap.isNativePlatform());
    if(!isNative){
      const diagnostics=Object.freeze({
        active:false,platform:'web',
        plugins:Object.freeze({share:false,clipboard:false,haptics:false,app:false}),
        storage:'web-storage',audio:'web-audio',files:'web-files'
      });
      if(root)root.QuadludIOSPlatformDiagnostics=diagnostics;
      return diagnostics
    }

    function available(name){try{return typeof cap.isPluginAvailable==='function'?!!cap.isPluginAvailable(name):true}catch(_){return false}}
    function plugin(name){
      if(!available(name)||typeof cap.registerPlugin!=='function')return null;
      try{return cap.registerPlugin(name)}catch(_){return null}
    }
    const Share=plugin('Share'),Clipboard=plugin('Clipboard'),Haptics=plugin('Haptics'),App=plugin('App');

    function hasNonNativeFiles(payload){
      return Array.isArray(payload&&payload.files)&&payload.files.some(x=>typeof x!=='string')
    }

    const sharing=Object.freeze({
      canShare(payload){
        if(hasNonNativeFiles(payload))return base.sharing.canShare(payload);
        return !!Share||base.sharing.canShare(payload)
      },
      async share(payload){
        if(hasNonNativeFiles(payload))return base.sharing.share(payload);
        if(Share){
          const options={};
          if(payload&&payload.title!=null)options.title=String(payload.title);
          if(payload&&payload.text!=null)options.text=String(payload.text);
          if(payload&&payload.url!=null)options.url=String(payload.url);
          if(Array.isArray(payload&&payload.files)&&payload.files.every(x=>typeof x==='string'))options.files=payload.files.map(String);
          await Share.share(options);return true
        }
        return base.sharing.share(payload)
      },
      async copyText(text){
        if(Clipboard){await Clipboard.write({string:String(text)});return true}
        return base.sharing.copyText(text)
      }
    });

    const haptics=Object.freeze({
      vibrate(ms=12){
        if(!Haptics)return base.haptics.vibrate(ms);
        const n=Math.max(0,Number(ms)||0),style=n>=30?'HEAVY':n>=18?'MEDIUM':'LIGHT';
        try{
          const p=Haptics.impact({style});
          if(p&&typeof p.catch==='function')p.catch(()=>{});
          return true
        }catch(_){return base.haptics.vibrate(ms)}
      }
    });

    let nativeHidden=base.lifecycle.isHidden();
    if(App&&typeof App.getState==='function'){
      try{
        const p=App.getState();
        if(p&&typeof p.then==='function')p.then(s=>{nativeHidden=!s?.isActive}).catch(()=>{})
      }catch(_){}
    }
    const lifecycle=Object.freeze({
      isHidden(){return App?nativeHidden:base.lifecycle.isHidden()},
      onVisibilityChange(handler){
        if(!App||typeof App.addListener!=='function')return base.lifecycle.onVisibilityChange(handler);
        let removed=false,handle=null;
        try{
          const pending=App.addListener('appStateChange',state=>{nativeHidden=!state?.isActive;try{handler()}catch(_){}});
          if(pending&&typeof pending.then==='function')pending.then(h=>{
            handle=h;
            if(removed&&handle&&typeof handle.remove==='function'){
              try{const p=handle.remove();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch(_){}
            }
          }).catch(()=>{});
          else handle=pending
        }catch(_){return base.lifecycle.onVisibilityChange(handler)}
        return ()=>{
          removed=true;
          try{
            if(handle&&typeof handle.remove==='function'){
              const p=handle.remove();if(p&&typeof p.catch==='function')p.catch(()=>{})
            }
          }catch(_){}
        }
      },
      onPageHide(handler){return base.lifecycle.onPageHide(handler)},
      onLoad(handler){return base.lifecycle.onLoad(handler)}
    });

    const platform=Object.freeze({
      clock:base.clock,locale:base.locale,haptics,sharing,files:base.files,
      lifecycle,workers:base.workers,serviceWorker:base.serviceWorker
    });
    root.QuadludWebPlatform=Object.freeze({createPlatform:baseApi.createPlatform,getWebPlatform:()=>platform});
    const diagnostics=Object.freeze({
      active:true,platform:typeof cap.getPlatform==='function'?String(cap.getPlatform()):'native',
      plugins:Object.freeze({share:!!Share,clipboard:!!Clipboard,haptics:!!Haptics,app:!!App}),
      nativeOverrides:Object.freeze(['sharing','clipboard','haptics','lifecycle']),
      storage:'web-storage',audio:'web-audio',files:'web-files'
    });
    root.QuadludIOSPlatformDiagnostics=diagnostics;
    return diagnostics
  }
  return Object.freeze({VERSION,install})
});
