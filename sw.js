const CACHE='daymark-static-v2';
const ROOT=new URL('./',self.registration.scope);
const CORE=[new URL('./',ROOT).href,new URL('./index.html',ROOT).href,new URL('./manifest.webmanifest',ROOT).href,new URL('./icon.svg',ROOT).href];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(event.request,response.clone()));return response}).catch(()=>caches.match(new URL('./index.html',ROOT).href)));
  }else if(event.request.url.startsWith(ROOT.href)){
    event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response})));
  }
});
self.addEventListener('push',event=>{
  let data={title:'Daymark reminder',body:'You have an upcoming event.',url:'./'};
  try{if(event.data)data={...data,...event.data.json()}}catch{}
  event.waitUntil(self.registration.showNotification(data.title,{
    body:data.body,icon:new URL('./icon.svg',ROOT).href,tag:data.tag||'daymark-push',
    renotify:true,requireInteraction:true,vibrate:[500,250,500],data:{url:data.url}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();const target=new URL(event.notification.data?.url||'./',ROOT).href;
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{for(const client of windows){if(client.url.startsWith(ROOT.href))return client.focus()}return clients.openWindow(target)}));
});
