/* Only the public offline page and versioned static assets may be cached.
   Never cache authenticated HTML, API responses, tokens, private games or voice. */
const CACHE="cedar-static-v1";
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.add("/cedar-offline.html")).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("cedar-static-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==self.location.origin||request.headers.has("Authorization")||request.headers.has("Range"))return;
 if(request.mode==="navigate"){
  if(url.pathname==="/app")event.respondWith(fetch(request).catch(()=>caches.match("/cedar-offline.html").then(r=>r||Response.error())));
  return;
 }
 if(!/^\/assets\/[\w.-]+-[\w-]{8,}\.[\w.]+$/.test(url.pathname)||url.search)return;
 event.respondWith(caches.open(CACHE).then(async cache=>{
  const cached=await cache.match(request);if(cached)return cached;
  const response=await fetch(request);
  if(response.ok&&response.type==="basic"&&!/private|no-store/i.test(response.headers.get("Cache-Control")||"")){
   try{await cache.put(request,response.clone());const keys=await cache.keys();if(keys.length>80)for(const key of keys.filter(k=>!k.url.endsWith("/cedar-offline.html")).slice(0,keys.length-80))await cache.delete(key);}catch{}
  }
  return response;
 }));
});
