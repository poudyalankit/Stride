import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {handle} from '../src/server/cloud.js'

const origin='https://stride.ankitpoudyal.com'
const env={DB:{},GOOGLE_CLIENT_ID:'123-test.apps.googleusercontent.com'}
const fetch=path=>handle(new Request(new URL(path,origin)),env)
const self={addEventListener(){},skipWaiting(){}}
const files=new Map()
const cache={put:(url,response)=>files.set(url,response),match:url=>files.get(url)}
const caches={open:async name=>{
 assert.match(name,/^stride-[a-f0-9]{12}$/)
 return cache
}}
const source=await (await fetch('/sw.js')).text()
const context={self,caches,fetch,URL,location:{origin}}
runInNewContext(source,context)
await new Promise((resolve,reject)=>self.oninstall({waitUntil:p=>p.then(resolve,reject)}))

context.fetch=()=>{throw Error('Network unavailable')}
function offline(path){
 let result
 self.onfetch({request:new Request(origin+path),respondWith:p=>{result=p}})
 return result
}
const shell=await (await offline('/')).text()
assert.match(shell,/src="\/app.js"/)
assert.doesNotMatch(shell,/data-nonce|g_id_signin/)
for(const [,url] of shell.matchAll(/(?:href|src)="(\/[^"]+)"/g)){
 assert.equal((await offline(url))?.status,200,url)
}
assert.doesNotMatch(await (await offline('/app.js')).text(),/\bfrom\s*["']\.\.?\//)
for(const path of ['/signin','/?login=1','/auth/session','/sync'])assert.equal(offline(path),undefined)
console.log('Offline shell, bundled client assets and authentication bypass passed')
