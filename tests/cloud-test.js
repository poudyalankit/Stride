import assert from 'node:assert/strict'
import {generateKeyPair,SignJWT} from 'jose'
import {local} from '../scripts/local.js'
import {handle} from '../src/server/cloud.js'
const {publicKey,privateKey}=await generateKeyPair('RS256')
const origin='https://stride.ankitpoudyal.com'
const env={...local(),GOOGLE_CLIENT_ID:'123-test.apps.googleusercontent.com'}
const go=(path,options={})=>handle(new Request(origin+path,options),env,publicKey)
const client=env.GOOGLE_CLIENT_ID
const owner='legacy@example.org'
env.DB.prepare('INSERT INTO owner_identity VALUES(1,?)').bind('user1').run()
const login=async(overrides={},csrf='ok')=>{
 const page=await go('/signin')
 const value=page.headers.get('Set-Cookie').split(';')[0]
 const nonce=value.split('=')[1]
 const jwt=await new SignJWT({email:owner,email_verified:true,sub:'user1',nonce,iss:'accounts.google.com',aud:client,exp:Math.floor(Date.now()/1000)+60,...overrides})
 .setIssuedAt().setProtectedHeader({alg:'RS256'}).sign(privateKey)
 const response=await go('/auth/google',{method:'POST',headers:{cookie:value+'; g_csrf_token=ok'},body:new URLSearchParams({credential:jwt,g_csrf_token:csrf})})
 return response.headers.get('Set-Cookie')?.split(';')[0]
}
const session=cookie=>go('/auth/session',{method:'POST',headers:{origin,cookie}})
const profiles=new Map()
const sync=(cookie='',rows=[],site=origin,profile=profiles.get(cookie)||'')=>go('/sync',{method:'POST',headers:{'content-type':'application/json',cookie,'X-Stride-Profile':profile,origin:site,'oai-authenticated-user-id':'forged'},body:JSON.stringify({cursor:0,rows})})
assert.equal((await sync()).status,401)
assert.equal((await go('/mcp')).status,404)
assert.equal((await handle(new Request('https://example.com/'),env)).status,404)
for(const claims of [{sub:''},{email_verified:false},{aud:'wrong'},{iss:'bad'},{nonce:'bad'},{exp:1}])assert(!await login(claims))
assert(!await login({},'bad'))
const mac=await login(),phone=await login()
assert(mac&&phone&&mac!==phone)
assert(!await login({sub:'user2',email:'person@example.org'}))
env.STRIDE_SIGNUPS='open'
const other=await login({sub:'user2',email:'person@example.org'})
for(const token of [mac,phone,other]){
 const res=await session(token)
 assert.equal(res.status,204)
 assert.equal(res.headers.get('x-stride-legacy'),token===other?'no':'yes')
 profiles.set(token,res.headers.get('x-stride-profile'))
}
assert.equal(profiles.get(mac),profiles.get(phone))
assert.notEqual(profiles.get(mac),profiles.get(other))
assert.equal((await sync(mac,[],'https://other.test')).status,403)
const meal={id:'abc',type:'meal',day:'2026-12-18',name:'Test',time:100}
assert.equal((await sync(mac,[meal])).status,200)
assert.deepEqual((await (await sync(phone)).json()).rows,[meal])
assert.equal((await sync(other,[meal],origin,profiles.get(mac))).status,409)
assert.equal((await sync(other,[meal],origin,'')).status,409)
assert.deepEqual((await (await sync(other)).json()).rows,[])
const second={...meal,name:'Different account'}
const plan={id:'plan1',key:'push',name:'Push',type:'routine',day:meal.day,time:101,order:1,moves:[{name:'Press',count:2}]}
assert.deepEqual((await (await sync(other,[second,plan])).json()).rows,[second,plan])
assert.deepEqual((await (await sync(phone)).json()).rows,[meal])
assert.equal((await go('/auth/logout',{method:'POST',headers:{cookie:mac,origin,'X-Stride-Profile':profiles.get(other)}})).status,409)
assert.equal((await go('/auth/logout',{method:'POST',headers:{cookie:mac,origin,'X-Stride-Profile':profiles.get(mac)}})).status,204)
assert.equal((await sync(mac)).status,401)
assert.equal((await sync(phone)).status,200)
console.log('Google token verification with test keys, session isolation, two-device sync and sign-out passed')
for(const path of ['/dot','/dot.js','/dot.html','/dot/action','/dot/logout']){
 assert.equal((await go(path,{method:path.includes('/dot/')?'POST':'GET',headers:{cookie:phone,origin}})).status,404)
}
for(const path of ['/','/signin']){
 assert.match(await (await go(path)).text(),/rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon.png"/)
}
for(const [path,size] of [['/apple-touch-icon.png',180],['/icon-192.png',192],['/icon-512.png',512]]){
 const response=await go(path)
 assert.equal(response.status,200)
 assert.equal(response.headers.get('content-type'),'image/png')
 const png=Buffer.from(await response.arrayBuffer())
 assert.equal(png.readUInt32BE(16),size)
 assert.equal(png.readUInt32BE(20),size)
}
console.log('Home screen icons passed')
assert.equal((await go('/api/reminders',{method:'POST',headers:{cookie:phone}})).status,401)
assert.equal((await go('/api/notification-settings',{method:'POST',headers:{origin}})).status,401)
assert.equal((await go('/api/notification-settings',{method:'POST',headers:{cookie:phone,origin:'https://other.test'}})).status,403)
assert.match((await go('/Stride-Random.shortcut')).headers.get('content-disposition'),/Stride Random/u)
assert.match((await go('/Stride-Check.shortcut')).headers.get('content-disposition'),/attachment/)
for(const path of ['/about','/privacy','/signin']){
 const page=await go(path)
 assert.equal(page.status,200)
 assert.match(await page.text(),/mailto:stride@ankitpoudyal.com/)
}
console.log('Public information and support links passed')

// Only use the in-memory fixture for destructive flows.
const secondDevice=await login()
profiles.set(secondDevice,(await session(secondDevice)).headers.get('x-stride-profile'))
assert.equal(profiles.get(secondDevice),profiles.get(phone))
const erase=(cookie,profile=profiles.get(cookie),site=origin,confirm='DELETE')=>go('/auth/delete',{
 method:'POST',headers:{cookie,origin:site,'X-Stride-Profile':profile,'X-Stride-Confirm':confirm}
})
const verifyRemoval=async(cookie,sub)=>{
 const page=await go('/auth/verify-delete',{headers:{cookie}})
 assert.equal(page.status,200)
 const challenge=page.headers.get('Set-Cookie').split(';')[0]
 const nonce=challenge.split('=')[1]
 assert.match(nonce,/^delete-/)
 const jwt=await new SignJWT({email:owner,email_verified:true,sub,nonce,iss:'accounts.google.com',aud:client,exp:Math.floor(Date.now()/1000)+60})
  .setIssuedAt().setProtectedHeader({alg:'RS256'}).sign(privateKey)
 const response=await go('/auth/google',{method:'POST',headers:{cookie:challenge+'; g_csrf_token=ok'},body:new URLSearchParams({credential:jwt,g_csrf_token:'ok'})})
 return response.headers.get('location')
}
assert.equal((await erase(phone)).status,403)
assert.equal(await verifyRemoval(phone,'user2'),'/?delete-failed=1')
assert.equal((await erase(phone)).status,403)
assert.equal(await verifyRemoval(phone,'user1'),'/?confirm-delete=1')
assert.equal((await erase(secondDevice)).status,403)
assert.equal((await erase(phone,profiles.get(other))).status,409)
assert.equal((await erase(phone,profiles.get(phone),'https://example.com')).status,403)
assert.equal((await erase(phone,profiles.get(phone),origin,'')).status,400)
env.DB.prepare('UPDATE deletion_checks SET expires=0').bind().run()
assert.equal((await erase(phone)).status,403)
assert.equal(await verifyRemoval(phone,'user1'),'/?confirm-delete=1')
for(const [i,{digest}] of env.DB.prepare("SELECT digest FROM sessions WHERE subject=?").bind('user1').all().results.entries()){
 env.DB.prepare("INSERT INTO reminders(endpoint,session,subscription,zone) VALUES(?,?,?,?)").bind('fake'+i,digest,'{}','UTC').run()
 env.DB.prepare('INSERT INTO reminder_keys(session,digest) VALUES(?,?)').bind(digest,'key'+i).run()
 env.DB.prepare('INSERT INTO reminder_slots VALUES(?,?,?,?)').bind(digest,meal.day,1,2).run()
}
assert.equal((await erase(phone,profiles.get(phone),origin,'CANCEL')).status,204)
assert.equal((await erase(phone)).status,403)
assert.deepEqual((await (await sync(phone)).json()).rows,[meal])
assert.equal(await verifyRemoval(phone,'user1'),'/?confirm-delete=1')
const erased=await erase(phone)
assert.equal(erased.status,204)
assert.match(erased.headers.get('set-cookie'),/Max-Age=0/)
for(const table of ['owner_identity','reminders','reminder_keys','reminder_slots','deletion_checks']){
 assert.equal(env.DB.prepare('SELECT COUNT(*) AS n FROM '+table).first().n,0,table)
}
for(const [table,key] of [['sessions','subject'],['account_profiles','subject'],['entries','owner']]){
 assert.equal(env.DB.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE '+key+'=?').bind('user1').first().n,0,table)
}
assert.equal((await erase(phone)).status,401)
assert.equal((await sync(secondDevice,[meal])).status,401)
assert.deepEqual((await (await sync(other)).json()).rows,[second,plan])
const fresh=await login()
profiles.set(fresh,(await session(fresh)).headers.get('x-stride-profile'))
assert.notEqual(profiles.get(fresh),profiles.get(phone))
assert.equal((await sync(fresh,[meal],origin,profiles.get(phone))).status,409)
assert.deepEqual((await (await sync(fresh)).json()).rows,[])
console.log('Account deletion, re-verification, device revocation, isolation and fresh registration passed')

for(const path of ['/','/about','/signin']){
 const welcome=await go(path)
 assert.equal(welcome.status,200)
 assert.match(welcome.headers.get('cache-control'),/no-store/)
 assert.match(welcome.headers.get('set-cookie'),/__Host-nonce=/)
 const html=await welcome.text()
 assert.match(html,/data-shape="pill"/)
 assert.match(html,/href="\/privacy"/)
 assert.doesNotMatch(html,/\/app.js/)
}
assert.match(await (await go('/privacy')).text(),/href="\/"/)
for(const path of ['/index.html','/']){
 const shell=await go(path,{headers:path==='/'?{cookie:phone}:{}})
 assert.equal(shell.headers.get('set-cookie'),null)
 assert.match(await shell.text(),/src="\/app.js"/)
}
console.log('Welcome, Privacy and offline shell routes passed')
