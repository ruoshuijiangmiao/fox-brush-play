'use strict';
// This worker owns only the interactive URL, three exact scripts and the
// first optional motion clip. All gesture requests remain cancellable by
// their original caller. Never route the home page or the legacy panorama.
const FILES={"":"1cb5840169169b2e758c3b13291507260b82f28cf0b3154429bad5344c048304","snow-game-8828e256b006.js":"8828e256b0064b4185f9da7365bbeaae2d13402a686f22e6346d3671e44d710d","fox-three-r180-a9249cb309.js":"a9249cb3090f6bbff6dbd7bffcc76e5f4dec03fbbef03dde9db19b8ff1d3a1e9","snow-views-e62bce096363.js":"e62bce0963630cc32447de857ce4f36073efcca84f25d2bc2cb0c89f4c2657f3","snow/hello-6ea93fa1adcb.bin":"6ea93fa1adcb33bcb959eb8a016b7634298f45ecb57d17be7f7d13bdc4eec5b5"};
const OFFLINE_HEAD="<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"fox-version\" content=\"22\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<meta name=\"color-scheme\" content=\"light\">\n<meta name=\"theme-color\" content=\"#e3edf2\">\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; connect-src 'self'; worker-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: data:; base-uri 'none';\">\n<title>雪听 · 白狐梳毛室</title>\n<link rel=\"canonical\" href=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/\">\n<meta name=\"description\" content=\"伸手摸摸小白狐，等它抬爪击掌。接雪球、找松果、学动作、梳梳毛，集齐六枚足印，一起看极光。\">\n<meta property=\"og:title\" content=\"雪听 · 白狐梳毛室\">\n<meta property=\"og:type\" content=\"website\"><meta property=\"og:locale\" content=\"zh_CN\">\n<meta property=\"og:url\" content=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/\">\n<meta property=\"og:description\" content=\"摸摸头，等小白狐伸爪击掌。五种雪地小游戏，点开就能玩。\">\n<meta property=\"og:image\" content=\"https://ruoshuijiangmiao.github.io/fox-brush-play/play/cover.jpg\">\n<meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\">\n<meta property=\"og:image:alt\" content=\"雪野里歪着头的白狐\">\n<meta name=\"twitter:card\" content=\"summary_large_image\">\n<link rel=\"icon\" href=\"data:,\"><link rel=\"apple-touch-icon\" href=\"./icon.png\">\n";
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
    if(at<0||!doc.slice(0,at).includes('<meta name="fox-version" content="22">'))return false;
    data=new TextEncoder().encode(OFFLINE_HEAD+doc.slice(at));
  }
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  const hex=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
  if(hex!==FILES[key])return false;
  const verified=key?response:new Response(data,{headers:{'Content-Type':'text/html; charset=utf-8'}});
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
  // Use the bytes already delivered to this browser. Installing an offline
  // copy on a metered connection never fetches a second copy of the game.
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
  const grace=new Promise(resolve=>{timer=setTimeout(()=>resolve(cached),620)});
  e.waitUntil(update.then(()=>{},()=>{}));
  return Promise.race([update,grace]).finally(()=>clearTimeout(timer));
}
self.addEventListener('fetch',event=>{
  const key=eligible(event.request);
  if(key!==undefined)event.respondWith(respond(event,key));
});
