import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import worker from '../src/server/sync.js'

export function local(path=':memory:'){
 const sqlite=new DatabaseSync(path)
 if(!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='entries'").get()){
   sqlite.exec(readFileSync(new URL('../migrations/0000_entries.sql',import.meta.url),'utf8'))
 }
 sqlite.exec(readFileSync(new URL('../migrations/0001_auth.sql',import.meta.url),'utf8'))
 sqlite.exec(readFileSync(new URL('../migrations/0002_reminders.sql',import.meta.url),'utf8'))
 sqlite.exec(readFileSync(new URL('../migrations/0003_shortcuts.sql',import.meta.url),'utf8'))
 sqlite.exec(readFileSync(new URL('../migrations/0004_slots.sql',import.meta.url),'utf8'))
 sqlite.exec(readFileSync(new URL('../migrations/0005_account_profiles.sql',import.meta.url),'utf8'))
 const DB={
   prepare(sql){
     const stmt=sqlite.prepare(sql)
     return {first:()=>stmt.get()??null,bind(...args){
       return {run:()=>({meta:stmt.run(...args)}),all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args)??null}
     }}
   },
   batch(statements){
     sqlite.exec('BEGIN')
     try{
       const results=statements.map(q=>q.run())
       sqlite.exec('COMMIT')
       return results
     }catch(error){
       sqlite.exec('ROLLBACK')
       throw error
     }
   }
 }
 return {DB}
}
if(process.argv.includes('--serve')){
 const folder=join(homedir(),'Library','Application Support','Stride')
 mkdirSync(folder,{recursive:true,mode:0o700})
 const env=local(join(folder,'stride.sqlite'))
 const host='127.0.0.1:49218'
 createServer(async(req,res)=>{
   try{
     if(req.headers.host!==host||req.url.startsWith('//')||
       (req.method!=='GET'&&(req.headers.origin!=='http://'+host||req.url!=='/sync'))){
       res.writeHead(403).end()
       return
     }
     const chunks=[]
     for await(const c of req)chunks.push(c)
     const r=await worker.fetch(new Request('http://'+host+req.url,{
       method:req.method,headers:req.headers,
       body:chunks.length?Buffer.concat(chunks):undefined
     }),{...env,user:"local"})
     res.writeHead(r.status,{...Object.fromEntries(r.headers),'X-Frame-Options':'DENY'})
     res.end(Buffer.from(await r.arrayBuffer()))
   }catch{
     res.writeHead(500).end()
   }
 }).listen(49218,'127.0.0.1',()=>console.log('Stride is running at http://'+host))
}
