import {valid} from '../shared/common.js'
import assets from '../../dist/server/assets.js'

function insert(db,user,row,sessionHash){
 // A sync already in flight must not recreate data after account deletion.
 if(sessionHash)return db.prepare('INSERT OR IGNORE INTO entries(owner,id,body) SELECT subject,?,? FROM sessions WHERE digest=? AND subject=? AND expires>?')
  .bind(row.id,JSON.stringify(row),sessionHash,user,Date.now())
 return db.prepare('INSERT OR IGNORE INTO entries(owner,id,body) VALUES(?,?,?)').bind(user,row.id,JSON.stringify(row))
}
const types={html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',svg:'image/svg+xml'}
export default {async fetch(req,env){
 const url=new URL(req.url), path=url.pathname
 const user=env.user
 if(path==='/sync'){
   if(!user)return new Response('Sign in',{status:401})
   if(req.method!=='POST'||!req.headers.get('content-type')?.includes('application/json'))return new Response(null,{status:400})
   const {cursor,rows}=await req.json()
   if(!Number.isSafeInteger(cursor)||!Array.isArray(rows)||rows.length>40||!rows.every(valid))return new Response(null,{status:400})
   if(rows.length)await env.DB.batch(rows.map(x=>insert(env.DB,user,x,env.sessionHash)))
   const owner=env.sessionHash?'(SELECT subject FROM sessions WHERE digest=? AND subject=? AND expires>?)':'?'
   const args=env.sessionHash?[env.sessionHash,user,Date.now()]:[user]
   const {results}=await env.DB.prepare('SELECT seq,body FROM entries WHERE owner='+owner+' AND seq>? ORDER BY seq LIMIT 400').bind(...args,cursor).all()
   return Response.json({cursor:results.at(-1)?.seq??cursor,rows:results.map(x=>JSON.parse(x.body)),more:results.length===400},{headers:{'cache-control':'no-store'}})
 }
 const file=path==='/'?'index.html':path.slice(1)
 if(!Object.hasOwn(assets,file))return new Response(null,{status:404})
 if(file==='Stride-Check.shortcut'||file==='Stride-Random.shortcut')return new Response(Uint8Array.from(atob(assets[file]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'application/x-apple-shortcut','Content-Disposition':'attachment; filename="'+file.replace('-',' ')+'"','Cache-Control':'no-cache'}})
 if(file.endsWith('.png')){
  const bytes=Uint8Array.from(atob(assets[file]),c=>c.charCodeAt(0))
  return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'no-cache'}})
 }
 return new Response(assets[file],{headers:{'Content-Type':types[file.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}})
}}
