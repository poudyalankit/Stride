import {validEndpoint,clock,windowFor,deliver} from './reminders.js'
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
async function digest(token){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')
}
const loadDevice=(db,hash)=>db.prepare('SELECT r.*,s.subject FROM reminders r JOIN sessions s ON s.digest=r.session WHERE r.session=? AND s.expires>?').bind(hash,Date.now()).first()

export function randomWindow(row,c,slots){
 if(slots.day!==c.day)return
 const due=t=>c.minute>=t&&c.minute<t+15
 if(due([780,840,930][slots.afternoon])){
  if(c.weekday>=4&&row.lift_week!==c.week)return 'lift'
  if(row.food_day!==c.day)return 'afternoon'
 }
 if(due([1080,1140,1230][slots.evening])&&row.food_day!==c.day)return 'evening'
}

export async function trigger(req,env,send=fetch,now=Date.now()){
 const token=req.headers.get('X-Stride-Key')
 if(!/^[a-f0-9]{64}$/.test(token||''))return reply({},401)
 const db=env.DB
 const key=await db.prepare('SELECT session FROM reminder_keys WHERE digest=?').bind(await digest(token)).first()
 const row=key&&await loadDevice(db,key.session)
 if(!row)return reply({},401)
 const c=clock(now,row.zone)
 const picks=['Afternoon','Evening'].map(name=>req.headers.get('X-Stride-'+name))
 if(picks.some(x=>x!==null)){
  if(!picks.every(x=>/^\d{1,3}$/.test(x)&&Number(x)<150))return reply({},400)
  // The first draw wins even when two automations overlap. Never store the key.
  const [afternoon,evening]=picks.map(x=>Math.floor(Number(x)/50))
  await db.prepare(`INSERT INTO reminder_slots(session,day,afternoon,evening) VALUES(?,?,?,?)
   ON CONFLICT(session) DO UPDATE SET day=excluded.day,afternoon=excluded.afternoon,evening=excluded.evening
   WHERE reminder_slots.day<>excluded.day`).bind(key.session,c.day,afternoon,evening).run()
 }
 await db.prepare('UPDATE reminder_keys SET checked=? WHERE session=?').bind(now,key.session).run()
 const slots=await db.prepare('SELECT * FROM reminder_slots WHERE session=?').bind(key.session).first()
 if(slots&&picks[0]===null)return new Response(null,{status:204})
 const kind=slots?randomWindow(row,c,slots):windowFor(row,c)
 if(kind)await deliver(env,row,c,kind,send)
 return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
}

export async function preferences(req,env,hash,send=fetch){
 const db=env.DB
 if(!env.STRIDE_PUSH)return reply({},503)
 if(req.headers.get('content-type')!=='application/json')return reply({},415)
 const data=await req.json().catch(()=>null)
 if(data?.action==='disable'){
  await db.prepare('DELETE FROM reminders WHERE session=?').bind(hash).run()
  return reply({enabled:false})
 }
 const zone=data?.zone
 try{
  if(typeof zone!=='string'||zone.length>80)return reply({},400)
  new Intl.DateTimeFormat('en',{timeZone:zone})
 }catch{return reply({},400)}
 if(data.action==='test'||data.action==='testApple'){
  let row
  if(data.action==='testApple'){
   const {results}=await db.prepare(`SELECT r.*,s.subject FROM reminders r JOIN sessions s ON r.session=s.digest
    WHERE s.subject=(SELECT subject FROM sessions WHERE digest=?) AND s.expires>? AND r.endpoint LIKE 'https://%.push.apple.com/%' LIMIT 2`).bind(hash,Date.now()).all()
   if(results.length!==1)return reply({error:'Open Stride on the device you want to test.'},409)
   row=results[0]
  }else{
   row=await loadDevice(db,hash)
   if(!row||row.endpoint!==data.endpoint)return reply({error:'Reopen Reminders and enable notifications again.'},409)
  }
  await db.prepare('UPDATE reminders SET test=1 WHERE session=?').bind(row.session).run()
  try{
   const receipt=await deliver(env,{...row,test:1},clock(Date.now(),zone),'test',send)
   if(!receipt)return reply({error:'Another test is in progress.'},409)
   return reply({enabled:true,...receipt})
  }catch(err){
   const message=err.message||''
   const error=message==='Subscription expired'?'Subscription expired. Turn notifications back on in Stride.':
    /^Push service (status [0-9]{3}( [a-zA-Z]+)?|unreachable)$/.test(message)?message:'Stride could not prepare the notification.'
   return reply({error},502)
  }
 }
 if(data.action!=='enable'){
  const row=await loadDevice(db,hash)
  const enabled=!!row&&row.endpoint===data.endpoint
  if(data.action==='status'){
   if(enabled&&row.zone!==zone)await db.prepare('UPDATE reminders SET zone=? WHERE session=?').bind(zone,hash).run()
   const key=enabled&&await db.prepare('SELECT k.checked, r.day AS picked FROM reminder_keys k LEFT JOIN reminder_slots r ON r.session=k.session WHERE k.session=?').bind(hash).first()
   return reply({enabled,publicKey:JSON.parse(env.STRIDE_PUSH).publicKey,paired:!!key,checked:key?.checked,random:!!key?.picked})
  }
  if(!enabled)return reply({},409)
  if(data.action==='pair'){
   const token=(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-','')
   await db.prepare('INSERT OR REPLACE INTO reminder_keys(session,digest) VALUES(?,?)').bind(hash,await digest(token)).run()
   return reply({token})
  }
  return reply({},400)
 }
 const sub=data?.subscription
 if(!validEndpoint(sub?.endpoint)||!/^[\w-]{87}$/.test(sub.keys?.p256dh)||!/^[\w-]{22}$/.test(sub.keys?.auth))return reply({},400)
 const subscription=JSON.stringify({endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}})
 const result=await db.prepare(`INSERT OR REPLACE INTO reminders(session,endpoint,subscription,zone)
  SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM reminders r JOIN sessions s ON s.digest=r.session
  WHERE r.endpoint=? AND s.subject<>(SELECT subject FROM sessions WHERE digest=?))`)
  .bind(hash,sub.endpoint,subscription,data.zone,sub.endpoint,hash).run()
 if(!result.meta.changes)return reply({},409)
 return reply({enabled:true})
}
