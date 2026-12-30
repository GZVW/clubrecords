const CACHE="wedstrijdkosten-v8";
const FILES=["./","index.html","pagina.js","style.css","app.js","config.js","supabase.js","manifest.json"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"no-cache"})))));self.skipWaiting()});
// Alleen eigen oude versies opruimen; de clubrecords-app staat op hetzelfde adres
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("wedstrijdkosten-")&&n!==CACHE).map(n=>caches.delete(n)))))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin)return; // bedragen komen altijd direct van Supabase
  e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok&&!u.search){const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
