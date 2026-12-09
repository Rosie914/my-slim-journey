// Cache only public static shell. Never cache account/API responses.
const PREFIX='my-slim-journey-shell-';
const CACHE=PREFIX+'v1502-startup', PREVIOUS=PREFIX+'v1501-icon', LEGACY=PREFIX+'v150-rc1';
const SHELL=['/','/manifest.webmanifest','/my-diet-v1501.webmanifest','/my-diet-home-v1501-180.png','/my-diet-home-v1501-192.png','/my-diet-home-v1501-512.png','/diet-icon-180.png','/diet-icon-192.png','/diet-icon-512.png','/diet-mascot.svg','/apple-touch-icon.png','/icon-192.png','/icon-512.png','/boot-croissant.png'];
const isAsset=p=>/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(?:js|css|png|webp|svg|woff2?)$/.test(p);
function correctType(path,response){
 const mime=(response.headers.get('Content-Type')||'').toLowerCase().split(';')[0].trim();
 if(path==='/')return mime==='text/html';
 if(path.endsWith('.js'))return ['text/javascript','application/javascript','application/x-javascript'].includes(mime);
 if(path.endsWith('.css'))return mime==='text/css';
 if(path.endsWith('.png'))return mime==='image/png';
 if(path.endsWith('.svg'))return mime==='image/svg+xml';
 if(path.endsWith('.webp'))return mime==='image/webp';
 if(path.endsWith('.webmanifest'))return ['application/manifest+json','application/json'].includes(mime);
 if(path.endsWith('.woff2'))return ['font/woff2','application/font-woff2','application/octet-stream'].includes(mime);
 if(path.endsWith('.woff'))return ['font/woff','application/font-woff','application/octet-stream'].includes(mime);
 return false;
}
const usable=(path,r)=>r&&r.ok&&!r.redirected&&correctType(path,r)&&!/no-store|private/i.test(r.headers.get('Cache-Control')||'');
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 // Fetch and validate the complete shell before activating. Avoid stale HTTP cache.
 const entries=await Promise.all(SHELL.map(async path=>{const request=new Request(new URL(path,self.location.origin),{cache:'reload'});const response=await fetch(request);if(!response.ok||response.redirected||!correctType(path,response))throw Error('Incomplete app shell');return [request,response];}));
 for(const [request,response] of entries){if(usable(new URL(request.url).pathname,response))await cache.put(request,response);}
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE&&key!==PREVIOUS&&key!==LEGACY)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET'||request.headers.has('Authorization'))return;
 const url=new URL(request.url);if(url.origin!==self.location.origin||url.search)return;
 const navigation=request.mode==='navigate'&&url.pathname==='/',asset=isAsset(url.pathname);
 if(!navigation&&!asset&&!SHELL.includes(url.pathname))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const cached=async()=>{const current=await cache.match(request);if(usable(url.pathname,current))return current;if(asset){const keys=await caches.keys();for(const name of [PREVIOUS,LEGACY]){if(!keys.includes(name))continue;const old=await(await caches.open(name)).match(request);if(usable(url.pathname,old))return old;}}return null;};
  if(asset){const hit=await cached();if(hit)return hit;}
  let timer;
  try{const controller=new AbortController();if(navigation)timer=setTimeout(()=>controller.abort(),10000);const response=await fetch(request,{cache:asset?'default':'no-cache',...(navigation?{signal:controller.signal}:{})});if(usable(url.pathname,response)){try{await cache.put(request,response.clone());}catch{}return response;}
   // An HTML fallback for an asset is not valid JavaScript or an image.
   if(!navigation&&(response.status===404||response.ok&&!correctType(url.pathname,response))){const old=await cached();if(old)return old;return new Response('Resource unavailable',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});}
   return response;
  }catch{const hit=await cached();return hit||new Response(navigation?'目前離線或連線逾時，請連線後重試。':'Offline resource unavailable',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});}finally{clearTimeout(timer);}
 })());
});
