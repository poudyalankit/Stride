const version='stride-BUILD_ID'
const files=['/','/app.js','/common.js','/style.css','/icon.svg','/apple-touch-icon.png','/icon-192.png','/icon-512.png','/manifest.webmanifest']
self.oninstall=e=>e.waitUntil((async()=>{
 const cache=await caches.open(version)
 await Promise.all(files.map(async path=>{
  const res=await fetch(path==='/'?'/index.html':path,{cache:'reload'})
  if(!res.ok||res.redirected)throw Error('Cannot save app')
  await cache.put(path,res)
 }))
 await self.skipWaiting()
})())
self.onactivate=e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('stride-')&&key!==version)await caches.delete(key)
 await clients.claim()
})())
self.onfetch=e=>{
 const url=new URL(e.request.url)
 if(e.request.method==='GET'&&url.origin===location.origin&&!url.search&&files.includes(url.pathname))
   e.respondWith(caches.open(version).then(async c=>(await c.match(url.pathname))||fetch(e.request)))
}
self.addEventListener('push',event=>{
 let message
 try{message=event.data.json()}catch{}
 event.waitUntil(self.registration.showNotification(message?.title||'Goal check',{
  body:message?.body||'Check your progress in Stride.',
  icon:'/icon-192.png',tag:'stride-'+(message?.kind==='test'?message.id:message?.kind||'reminder')
 }).then(async()=>{
  if(message?.kind!=='test')return
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true}))
   client.postMessage({type:'testDisplayed',id:message.id})
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const home=windows.find(w=>new URL(w.url).pathname==='/')
  return home?home.focus():self.clients.openWindow('/')
 })())
})
