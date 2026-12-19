import {notice} from './components/ui.js'

export async function openStorage(storageName){
 const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open(storageName,1)
  r.onupgradeneeded=()=>['entries','queue','meta'].forEach(k=>r.result.createObjectStore(k))
  r.onsuccess=()=>resolve(r.result)
  r.onerror=()=>reject(r.error)
 }).catch(()=>{notice('Local storage unavailable. Enable storage and reopen Stride.');throw Error('Storage blocked')})
 db.onversionchange=()=>db.close()
 function read(table,key){
  return new Promise((resolve,reject)=>{
    const store=db.transaction(table).objectStore(table)
    const req=key?store.get(key):table==='queue'?store.getAll(undefined,40):store.getAll()
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
 }
 function write(items,sent,cursor){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(['entries','queue','meta'],'readwrite')
   const queue=tx.objectStore('queue')
   for(const r of items){
     tx.objectStore('entries').put(r,r.id)
     if(!sent)queue.put(r,r.id)
   }
   if(sent){
     sent.forEach(r=>queue.delete(r.id))
     tx.objectStore('meta').put(cursor,'cursor')
   }
   tx.oncomplete=resolve
   tx.onabort=()=>reject(tx.error)
  })
 }
 return {db,read,write}
}
