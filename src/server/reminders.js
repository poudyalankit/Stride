import {isLift} from '../shared/common.js'
import {encryptNotification,vapidHeaders} from '@block65/webcrypto-web-push'
export function validEndpoint(value){
 try{
  const u=new URL(value)
  return typeof value==='string'&&value.length<2048&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
   (u.hostname.endsWith('.push.apple.com')||['fcm.googleapis.com','updates.push.services.mozilla.com'].includes(u.hostname))
 }catch{return false}
}



export function clock(now,zone){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now)
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]))
 const day=p.year+'-'+p.month+'-'+p.day
 const monday=new Date(day)
 const weekday=(monday.getUTCDay()+6)%7
 monday.setUTCDate(monday.getUTCDate()-weekday)
 return {day,week:monday.toISOString().slice(0,10),weekday,minute:Number(p.hour)*60+Number(p.minute)}
}
// One stable daily cutoff per window. A check after the cutoff can send.
function slot(date,offset){
 const n=Math.floor(Date.parse(date)/86400000)+offset
 return Math.floor((Math.sin(n*12.9898)*43758.5453%1+1)%1*165)
}
export function windowFor(row,c){
 const {day,week,weekday,minute}=c
 if(minute>=765+slot(day,7)&&minute<1020){
  if(row.lift_week!==week&&weekday>=4)return 'lift'
  if(row.food_day!==day)return 'afternoon'
 }
 if(row.food_day!==day&&minute>=1065+slot(day,2)&&minute<1260)return 'evening'
}
export function notification(kind,rows,day){
 if(kind==='test')return {title:'Reminders are on',body:'Tap to check your goals.'}
 if(kind==='lift'){
  const target=rows.filter(x=>x.type==='weekly'&&x.day<=day).sort((a,b)=>b.day.localeCompare(a.day)||b.time-a.time)[0]
  if(!target)return
  const remaining=[]
  for(const [key,count] of [['lifts',rows.filter(isLift).length],['runs',rows.filter(x=>x.type==='run').length]]){
   const left=target[key]-count
   if(left>0)remaining.push(left+' '+(left===1?key.slice(0,-1):key))
  }
  if(!remaining.length)return
  const title=remaining.join(' and ').replace(/^1 (lift|run)$/,'One more $1')+' to go'
  return {title,body:'Finish your weekly training goals by Sunday.'}
 }
 const goal=rows.filter(x=>x.type==='goals'&&x.day<=day).sort((a,b)=>b.day.localeCompare(a.day)||b.time-a.time)[0]
 if(!goal)return
 const meals=rows.filter(x=>x.day===day&&x.type==='meal')
 const fraction=kind==='afternoon' ? 0.4 : 1
 const fmt=n=>Number(n.toFixed(1)).toLocaleString('en-US')
 const gaps=[]
 for(const key of ['calories','protein']){
  if(key==='calories'&&goal.calorieMode==='max')continue
  const target=goal[key],total=meals.reduce((n,x)=>n+(x[key]||0),0)
  if(!(target>0&&total<target*fraction))continue
  const units=key==='calories'?' calories':' g of protein'
  const gap=Math.ceil(target-total)
  gaps.push({remaining:fmt(gap)+(key==='calories'&&gap===1?' calorie':units),
   logged:fmt(total)+' of '+fmt(target)+units})
 }
 if(gaps.length)return {title:gaps[0].remaining+' to go',body:gaps.length===2?
  'You also have '+gaps[1].remaining+' left for today.':'You’ve logged '+gaps[0].logged+' today.'}
 if(kind==='evening'&&goal.calorieMode==='max'&&goal.calories>0&&!meals.length)
  return {title:'No meals logged today',body:'Add today’s meals to check your progress.'}
}
export const needed=(kind,rows,day)=>!!notification(kind,rows,day)
export async function deliver(env,row,c,kind,send=fetch){
 const db=env.DB
 let message=notification(kind,[],c.day)
 if(kind!=='test'){
  const {results}=await db.prepare(`SELECT body FROM entries WHERE owner=? AND json_extract(body,'$.day')<=?
   AND (json_extract(body,'$.type') IN ('goals','weekly') OR (json_extract(body,'$.day')>=? AND json_extract(body,'$.type') IN ('meal','liftA','liftB','run')))
   AND id NOT IN (SELECT json_extract(body,'$.target') FROM entries WHERE owner=? AND json_extract(body,'$.type')='remove' AND json_extract(body,'$.target') IS NOT NULL)`).bind(row.subject,c.day,c.week,row.subject).all()
  const rows=results.map(x=>JSON.parse(x.body))
  message=notification(kind,rows,c.day)
  if(!message&&kind==='lift'&&row.food_day!==c.day){
   kind='afternoon'
   message=notification(kind,rows,c.day)
  }
  if(!message)return
 }
 const sub=JSON.parse(row.subscription)
 if(!validEndpoint(sub.endpoint)||sub.endpoint!==row.endpoint)throw Error('Invalid subscription')
 const id=crypto.randomUUID()
 const bytes=new TextEncoder().encode(JSON.stringify({...message,kind,id}))
 const body=await encryptNotification(sub,bytes,{pad:false})
 const {headers}=await vapidHeaders(sub,JSON.parse(env.STRIDE_PUSH))
 const payload={method:'POST',body,headers:{...headers,'Content-Type':'application/octet-stream',
  'Content-Encoding':'aes128gcm',TTL:kind==='test'?'120':'1800',Urgency:kind==='test'?'high':'normal'}}
 const [field,value]=kind==='test'?['test',0]:kind==='lift'?['lift_week',c.week]:['food_day',c.day]
 const claim=await db.prepare('UPDATE reminders SET '+field+'=? WHERE session=? AND endpoint=? AND '+field+' IS ?').bind(value,row.session,row.endpoint,row[field]).run()
 if(!claim.meta.changes)return null
 let res
 try{
  res=await send(sub.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(12000)})
 }catch{throw Error('Push service unreachable')}
 if(res.ok)return {id,status:res.status,provider:new URL(sub.endpoint).hostname.endsWith('.push.apple.com')?'Apple':'Push service'}
 if([404,410].includes(res.status)){
  await db.prepare('DELETE FROM reminders WHERE endpoint=?').bind(row.endpoint).run()
  throw Error('Subscription expired')
 }
 else if(!res.ok){
  if(res.status>=500||res.status===429)await db.prepare('UPDATE reminders SET '+field+'=? WHERE session=? AND '+field+'=?').bind(row[field],row.session,value).run()
  const reason=await res.json().then(x=>x.reason).catch(()=>null)
  const safe=['BadJwtToken','BadAuthorizationHeader','BadWebPushRequest','BadWebPushTopic','BadTtl','BadUrgency','BadContentEncoding','BadWebPushPayload','VapidPkHashMismatch','TooManyRequests','PayloadTooLarge','BadDeviceToken']
  throw Error('Push service status '+res.status+(safe.includes(reason)?' '+reason:''))
 }
}
