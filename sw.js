const C='stapla-v12';
const FILES=['./','index.html','style.css','app.js','social.js','config.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('stapla-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch(x){}
  e.waitUntil(self.registration.showNotification(d.title||'Study yoooo!',{body:d.body||'メッセージが届きました',icon:'icon-192.png',data:{tab:d.tab||'chat'}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const today=e.notification.data?.tab==='today';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l[0]?l[0].focus().then(c=>c.postMessage(today?'open-today':'open-friend')):self.clients.openWindow(today?'./':'./?open=friend')));
});
// ネット優先（更新がすぐ反映される）、オフライン時はキャッシュ
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r})
    .catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
