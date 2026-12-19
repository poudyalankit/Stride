import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')
const {d:privateKey}=await crypto.subtle.exportKey('jwk',pair.privateKey)
const sub={endpoint:'https://web.push.apple.com/synthetic',keys:{p256dh:publicKey,auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url')}}
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
import {deliver} from './src/server/reminders.js'
export default {async fetch(req,env){
 const sub=JSON.parse(env.SUB)
 env.DB={prepare(){return {bind(){return {run(){return {meta:{changes:1}}}}}}}}
 const r=await deliver(env,{session:'fake',subscription:env.SUB,endpoint:sub.endpoint,test:1},{},'test')
 return Response.json(r)
}}`},write:false,bundle:true,format:'esm'})
let count=0
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'probe',modules:true,compatibilityDate:'2026-12-01',script:built.outputFiles[0].text,
 bindings:{SUB:JSON.stringify(sub),STRIDE_PUSH:JSON.stringify({publicKey,privateKey,subject:'https://stride.ankitpoudyal.com'})},
 outboundService:async req=>{
  assert.equal(req.url,sub.endpoint)
  assert.equal(req.headers.get('urgency'),'high')
  assert.equal(req.headers.get('content-encoding'),'aes128gcm')
  assert.match(req.headers.get('authorization'),/^vapid /)
  count++
  return new Response(null,{status:201})
 }}]}))
try{
 const res=await mf.dispatchFetch('http://localhost/')
 assert.equal(res.status,200)
 assert.equal((await res.json()).status,201)
 assert.equal(count,1)
 console.log('Cloudflare runtime delivered one encrypted test to the mock push service')
}finally{await mf.dispose()}
