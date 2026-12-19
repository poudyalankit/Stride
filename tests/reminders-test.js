import assert from 'node:assert/strict'
import {clock,needed,windowFor,notification} from '../src/server/reminders.js'
import {preferences,trigger,randomWindow} from '../src/server/push-api.js'
import {local} from '../scripts/local.js'
const zone='America/New_York',day='2026-12-17', now=Date.parse(day+'T20:35:00Z')
const c=clock(now,zone)
assert.equal(c.week,'2026-12-14')
assert.equal(c.minute,935)
assert.equal(windowFor({},c),'afternoon')
assert.equal(windowFor({food_day:day},c),undefined)
assert.equal(windowFor({},{...c,minute:935,weekday:4}),'lift')
assert.equal(windowFor({lift_week:c.week},{...c,minute:935,weekday:4}),'afternoon')
assert.equal(windowFor({},{...c,minute:1240}),'evening')
assert.equal(windowFor({},{...c,minute:1350}),undefined)
const goal={type:'goals',day,calories:2000,protein:100},meal={type:'meal',day,calories:1200,protein:60}
assert(!needed('afternoon',[goal,meal],day))
assert(needed('evening',[goal,meal],day))
assert(!needed('evening',[goal,meal,meal],day))
assert(!needed('evening',[{...goal,calorieMode:'max',protein:50},meal],day))
assert(!needed('evening',[],day))
const lift={type:'liftB',exercises:[{sets:[{reps:5}]}]}
const weekly={type:'weekly',day:c.week,lifts:3,runs:0,time:1}
assert(!needed('lift',[lift],day))
assert(!needed('lift',[weekly,lift,lift,lift],day))
assert(needed('lift',[weekly,lift,lift],day))
assert.equal(notification('lift',[weekly,lift,lift],day).title,'One more lift to go')
const both={...weekly,lifts:2,runs:2,time:2},run={type:'run'}
assert.equal(notification('lift',[weekly,both,lift],day).title,'1 lift and 2 runs to go')
assert.equal(notification('lift',[both,lift,lift,run],day).title,'One more run to go')
assert(!needed('lift',[both,lift,lift,run,run],day))
assert(!needed('lift',[{...both,lifts:0},run,run],day))
assert(!needed('lift',[{...both,lifts:0,runs:0}],day))
const partial={...meal,calories:1500,protein:85}
assert.deepEqual(notification('evening',[goal,partial],day),{title:'500 calories to go',body:'You also have 15 g of protein left for today.'})
assert.equal(notification('evening',[{...goal,calorieMode:'max'},partial],day).title,'15 g of protein to go')
assert.equal(notification('evening',[goal,{...partial,protein:100}],day).body,'You’ve logged 1,500 of 2,000 calories today.')
assert.equal(notification('evening',[{...goal,calorieMode:'max',protein:0}],day).title,'No meals logged today')
const env=local()
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')
const {d:privateKey}=await crypto.subtle.exportKey('jwk',pair.privateKey)
env.STRIDE_PUSH=JSON.stringify({subject:'https://stride.ankitpoudyal.com',publicKey,privateKey})
const sub={endpoint:'https://web.push.apple.com/fake',keys:{p256dh:publicKey,auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url')}}
env.DB.prepare('INSERT INTO sessions VALUES(?,?,?)').bind('hash','owner',Date.now()+999999).run()
let send
const pref=(action,subscription=sub)=>preferences(new Request('https://example.org/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,zone,subscription,endpoint:sub.endpoint})}),env,'hash',send)
assert.equal((await pref('enable',{...sub,endpoint:'https://example.org'})).status,400)
assert.equal((await pref('enable')).status,200)
assert((await (await pref('status')).json()).enabled)
env.DB.prepare('INSERT INTO sessions VALUES(?,?,?)').bind('other','different',Date.now()+999999).run()
const enableOther=await preferences(new Request('https://example.org/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'enable',subscription:sub,zone})}),env,'other')
assert.equal(enableOther.status,409)
assert((await (await pref('status')).json()).enabled)
env.DB.prepare('INSERT INTO entries(owner,id,body) VALUES(?,?,?)').bind('owner','goal',JSON.stringify(goal)).run()
env.DB.prepare('INSERT INTO entries(owner,id,body) VALUES(?,?,?)').bind('owner','weekly',JSON.stringify(weekly)).run()
let sent=0
send=async (url,opts)=>{
 assert.equal(url,sub.endpoint)
 assert(opts.body.byteLength>103&&opts.body.byteLength<512)
 assert.match(opts.headers.authorization,/^vapid /)
 sent++
 return new Response(null,{status:201})
}

const token=(await (await pref('pair')).json()).token
const check=(key,date=now)=>trigger(new Request('https://example.org/api/reminders',{method:'POST',headers:{'X-Stride-Key':key}}),env,send,date)
assert.equal((await check('a'.repeat(64))).status,401)
assert.equal((await check(token)).status,204)
await check(token)
assert.equal(sent,1)
assert.equal((await (await pref('status')).json()).checked,now)
const next=(await (await pref('pair')).json()).token
assert.equal((await check(token)).status,401)
await check(next,now+86400000)
assert.equal(sent,2)
await check(next,now+86400000*2)
assert.equal(sent,3)
await check(next,now+86400000*2)
assert.equal(sent,3)
assert.equal((await (await pref('test')).json()).status,201)
assert.equal(sent,4)
assert.equal((await (await pref('testApple')).json()).provider,'Apple')
send=async()=>Response.json({reason:'BadJwtToken'},{status:403})
assert.equal((await (await pref('test')).json()).error,'Push service status 403 BadJwtToken')
const hits=[]
send=async()=>{hits.push(1);return new Response(null,{status:201})}
const randomCheck=(date,a,b)=>trigger(new Request('https://example.org/api/reminders',{method:'POST',headers:{
 'X-Stride-Key':next,'X-Stride-Afternoon':String(a),'X-Stride-Evening':String(b)
}}),env,send,Date.parse(date))
assert.equal((await randomCheck('2026-12-21T18:00Z',150,0)).status,400)
await randomCheck('2026-12-21T18:00Z',149,50)
await randomCheck('2026-12-21T19:00Z',50,0)
assert.equal(hits.length,0)
await randomCheck('2026-12-21T20:30Z',0,149)
await randomCheck('2026-12-21T20:31Z',0,149)
assert.equal(hits.length,1)
assert.equal((await (await pref('status')).json()).random,true)
await randomCheck('2026-12-22T18:00Z',0,0)
assert.equal(hits.length,2)
for(let i=0;i<3;i++){
 const slots={day,afternoon:i,evening:i}
 const times=[780,840,930,1080,1140,1230]
 assert.deepEqual(times.filter(minute=>randomWindow({},{...c,minute},slots)),[times[i],times[i+3]])
 assert.equal(randomWindow({food_day:day},{...c,minute:times[i+3]},slots),undefined)
}
await pref('disable')
assert.equal((await check(next)).status,401)
assert(!(await (await pref('status')).json()).enabled)
const picks=new Set(Array.from({length:28},(_,i)=>windowFor({},{...c,day:'2026-12-'+String(i+1).padStart(2,'0'),minute:840})))
assert.equal(picks.size,2)
console.log('Time variation, goals, subscription, encrypted delivery, pairing, duplicate suppression and revocation passed')
