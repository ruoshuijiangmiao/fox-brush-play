'use strict';
// This worker owns only the interactive URL, three exact scripts and the
// first optional motion clip. All gesture requests remain cancellable by
// their original caller. Never route the home page or the legacy panorama.
const FILES={"":"cfa93ba33ea45484296c8a8713d3cf0fa750e79a8bd378f03710233d75aee6c3","snow-game-d2367a4c7068.js":"d2367a4c70687c8433aac6cde5c16dc72a410c6c09fe86b91a1b1d50131fdbc7","fox-three-r180-813d638897.js":"813d638897d54e3f338a87d4c80cbd9d2c22f2a36c956ecf7d5bd432ca61cfd6","snow-views-6bc41c422c9d.js":"6bc41c422c9d300685d1681d50c475b6542dd1bfc16b52c2f7c4fd2116949daa","snow/flow-tilt-fe78cec8d3dc.bin":"fe78cec8d3dc5aa79dbdc1182885dfb787e6360b57f600941884c07a442c2983"};
const OFFLINE_HEAD="<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"fox-version\" content=\"23\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<meta name=\"color-scheme\" content=\"light\">\n<meta name=\"theme-color\" content=\"#e3edf2\">\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; connect-src 'self'; worker-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: data:; base-uri 'none';\">\n<title>雪听 · 白狐梳毛室</title>\n<link rel=\"canonical\" href=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/\">\n<meta name=\"description\" content=\"伸手摸摸小白狐，等它抬爪击掌。接雪球、找松果、学动作、梳梳毛，集齐六枚足印，一起看极光。\">\n<meta property=\"og:title\" content=\"雪听 · 白狐梳毛室\">\n<meta property=\"og:type\" content=\"website\"><meta property=\"og:locale\" content=\"zh_CN\">\n<meta property=\"og:url\" content=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/\">\n<meta property=\"og:description\" content=\"摸摸头，等小白狐伸爪击掌。五种雪地小游戏，点开就能玩。\">\n<meta property=\"og:image\" content=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/cover.jpg\">\n<meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\">\n<meta property=\"og:image:alt\" content=\"雪野里歪着头的白狐\">\n<meta name=\"twitter:card\" content=\"summary_large_image\">\n<link rel=\"icon\" href=\"data:,\"><link rel=\"apple-touch-icon\" href=\"./icon.png\">\n";
const startOfGame='<style id="snow-layout">';
const base=new URL('./',self.location.href).href;
const prefix='xue-ting:'+new URL(base).pathname+':';
const store=prefix+FILES[''].slice(0,20);
const address=key=>base+key;
async function remember(cache,key,response){
  if(!response||!response.ok||response.status!==200||response.redirected)return false;
  if((!response.url.startsWith(base)&&!(key&&!response.url&&response.type==='default'))||/\bno-store\b/i.test(response.headers.get('cache-control')||''))return false;
  let data=await response.clone().arrayBuffer();
  if(!key){
    // Build a stable offline document from the authored head and the
    // delivered game only. Response-specific header markup must not be
    // saved between visits. Verify the entire result, not a partial hash.
    const doc=new TextDecoder().decode(data),at=doc.indexOf(startOfGame);
    if(at<0||!doc.slice(0,at).includes('<meta name="fox-version" content="23">'))return false;
    data=new TextEncoder().encode(OFFLINE_HEAD+doc.slice(at));
  }
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  const hex=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
  if(hex!==FILES[key])return false;
  const verified=key?response:new Response(data,{headers:{
    'Content-Type':'text/html; charset=utf-8','X-Snow-Verified':String(Date.now())
  }});
  await cache.put(address(key),verified);
  return true;
}
const pageName=url=>{
  if(!url.startsWith(base))return false;
  const path=url.slice(base.length).split(/[?#]/,1)[0];
  return path===''||path==='index.html';
};
async function complete(cache){
  const core=Object.keys(FILES).filter(key=>!key||key.endsWith('.js'));
  for(const key of core)if(!await cache.match(address(key)))return false;
  return true;
}
async function install(){
  const cache=await caches.open(store);
  // First try every already delivered copy. A fresh installation never
  // re-fetches a missing picture or program in the background.
  const older=(await caches.keys()).filter(n=>n!==store&&n.startsWith(prefix));
  await Promise.all(Object.keys(FILES).map(async key=>{
    // The previous worker may have served a matching immutable file without
    // touching the HTTP cache. Re-verify it against the new manifest.
    if(key)for(const name of older)try{
      const prior=await caches.match(address(key),{cacheName:name});
      if(await remember(cache,key,prior))return;
    }catch{}
    const variants=new Set([address(key)]);
    if(!key){
      // A share sheet may have appended a query to the page. Read only
      // this game's already cached HTTP responses, storing a canonical URL.
      for(const client of await self.clients.matchAll({includeUncontrolled:true,type:'window'})){
        if(pageName(client.url))variants.add(client.url.split('#')[0]);
      }
    }
    for(const url of variants)try{
      const r=await fetch(url,{mode:'same-origin',cache:'only-if-cached'});
      if(await remember(cache,key,r))return;
    }catch{}
  }));
  const game=Object.keys(FILES).find(k=>k.startsWith('snow-game-'));
  if(self.registration.active&&game&&older.length&&!await cache.match(address(game))){
    // The previous worker can win a slow navigation with its old page.
    // In that case no client asks for the new hashed program. Advance
    // only from an installed copy of this game and a verified new page.
    let prior=false;
    for(const name of older){
      if(await caches.match(base,{cacheName:name})){prior=true;break}
    }
    if(prior){
      const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),30000);
      const obtain=async key=>{
        if(await cache.match(address(key)))return true;
        try{
          return await remember(cache,key,await fetch(address(key),{
            mode:'same-origin',redirect:'error',cache:key?'force-cache':'no-cache',signal:ctrl.signal
          }));
        }catch{return false}
      };
      try{
        if(await obtain('')){
          await Promise.all(Object.keys(FILES).filter(k=>k.endsWith('.js')).map(obtain));
        }
      }finally{clearTimeout(timer)}
    }
  }
  if(game&&!await cache.match(address(game)))await cache.delete(base);
  if(self.registration.active&&(!await complete(cache))){
    // A partial rollout must not displace an older, complete offline game.
    const names=await caches.keys();
    for(const name of names){
      if(name!==store&&name.startsWith(prefix)&&(await (await caches.open(name)).match(base))){
        await caches.delete(store);
        throw Error('Waiting for a verified game page');
      }
    }
  }
  await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(install()));
async function activate(){
  const c=await caches.open(store);
  if(await complete(c)){
    for(const name of await caches.keys()){
      if(name.startsWith(prefix)&&name!==store)await caches.delete(name);
    }
  }
  await self.clients.claim();
}
self.addEventListener('activate',e=>e.waitUntil(activate()));
function eligible(req){
  if(req.method!=='GET'||!req.url.startsWith(base)||req.cache==='only-if-cached'||req.headers.has('range'))return;
  const rel=req.url.slice(base.length);
  if(req.mode==='navigate')return pageName(req.url)?'':undefined;
  if(rel&&Object.prototype.hasOwnProperty.call(FILES,rel))return rel;
}
async function respond(e,key){
  const req=e.request;
  let c,cached;
  try{c=await caches.open(store);cached=await c.match(address(key))}catch{}
  // The script and opening clip are content-addressed. For a navigation
  // prefer a current response, but don't leave the player on a blank page.
  if(key&&!cached&&c&&key.endsWith('.js'))try{
    const recovered=await caches.match(address(key),{cacheName:prefix+'repair'});
    if(recovered&&await remember(c,key,recovered.clone()))cached=recovered;
  }catch{}
  if(key&&cached&&req.cache!=='reload')return cached;
  const update=fetch(req).then(r=>{
    if(!r.ok&&cached&&r.status>=500)return cached;
    if(c&&r.ok)e.waitUntil(remember(c,key,r.clone()).catch(()=>{}));
    return r;
  }).catch(err=>{if(cached)return cached;throw err});
  if(!cached||key)return update;
  let timer;
  // Keep an online check on every visit. A recently verified copy can
  // start promptly on a second scan while its new response is in flight.
  // Older installs still get the full window to notice a deployment.
  const age=Date.now()-Number(cached.headers.get('X-Snow-Verified'));
  const wait=age>=0&&age<600000&&req.cache!=='reload'?175:620;
  const grace=new Promise(resolve=>{timer=setTimeout(()=>resolve(cached),wait)});
  e.waitUntil(update.then(()=>{},()=>{}));
  return Promise.race([update,grace]).finally(()=>clearTimeout(timer));
}
self.addEventListener('fetch',event=>{
  const key=eligible(event.request);
  if(key!==undefined)event.respondWith(respond(event,key));
});
