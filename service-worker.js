const PREFIX='htn-consulta-pwa:'+self.registration.scope+':';
const CACHE=PREFIX+'filial34-20261219.5';
const FILES=['index.html','manifest.webmanifest','assets/css/bootstrap-icons.local.css','assets/css/rebuild.css','assets/css/modern27.css','assets/css/consulta29.css','assets/css/refresh296.css','assets/css/produtos308.css','assets/css/header312.css','assets/css/consulta-app.css?v=20261219.5','assets/js/insights.js','assets/js/consulta-data.js','assets/js/contracts.js','assets/js/config.js?v=20261219.5','assets/js/network.js?v=20261219.5','assets/js/api.js?v=20261219.5','assets/js/consulta.js?v=20261219.5','assets/js/pwa.js?v=20261219.5','assets/img/icon-192.png','assets/img/icon-512.png','assets/img/apple-touch-icon.png','assets/img/icon-maskable-192.png','assets/img/icon-maskable-512.png'];
const staticUrls=new Set(FILES.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith(PREFIX)).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope)||u.pathname.includes('/api/'))return;
 if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match('index.html'))));return;}
 if(staticUrls.has(u.href))e.respondWith(caches.open(CACHE).then(c=>c.match(r).then(v=>v||fetch(r))));
});
