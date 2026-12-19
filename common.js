export function mealKey(name){
  return name.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ')
    .replace(/^(?:i )?(?:just )?(?:had|ate|log|logged|finished) /,'')
    .replace(/^(?:my |a |the )?(?:normal |usual |regular )?/,'').trim()
}
const starterPlans=[
 ['liftA','Workout A',['Hack Squat','Incline DB Press','Chest-Supported Row','Lat Pulldown']],
 ['liftB','Workout B',['Leg Press','Machine Chest Press','Seated Cable Row','Seated Leg Curl']]
].map(([key,name,names],order)=>({key,name,order,moves:names.map(name=>({name,count:3}))}))
export function workoutPlans(log){
 const plans=new Map(starterPlans.map(p=>[p.key,p]))
 for(const p of log.group('routine').reverse()){
  if(p.archived)plans.delete(p.key)
  else plans.set(p.key,p)
 }
 return [...plans.values()].sort((a,b)=>a.order-b.order)
}
function validPlan(r){
 return typeof r.key==='string'&&/^[\w-]{1,100}$/.test(r.key)&&(r.archived===true||
  (typeof r.name==='string'&&r.name.trim()&&Number.isFinite(r.order)&&Array.isArray(r.moves)&&r.moves.length>0&&
  r.moves.every(m=>typeof m?.name==='string'&&m.name.trim()&&Number.isInteger(m.count)&&m.count>0&&m.count<=30)))
}
export function valid(r){
 if(r?.type==='dotSet')return typeof r.id==='string'&&/^dot-[\w-]{8,80}$/.test(r.id)
  &&typeof r.exercise==='string'&&typeof r.sessionId==='string'
  &&Number.isInteger(r.reps)&&r.reps>0&&(r.weight==null||Number.isFinite(r.weight))
  &&Number.isFinite(r.time)&&typeof r.day==='string'
  return r && typeof r.day==='string' && typeof r.id==='string' && /^[\w-]{1,100}$/.test(r.id)
    && /^\d{4}-\d\d-\d\d$/.test(r.day) && Number.isFinite(Date.parse(r.day))
    && Number.isFinite(r.time) && ['meal','saved','weight','liftA','liftB','run','goals','remove','routine'].includes(r.type)
    && (r.type!=='routine'||validPlan(r))
    && ['calories','protein','lb','miles','minutes'].every(k=>r[k]==null || (Number.isFinite(r[k]) && r[k]>=0))
    && (r.exercises==null||Array.isArray(r.exercises)&&r.exercises.every(e=>e&&typeof e.name==='string'&&Array.isArray(e.sets)&&e.sets.every(s=>s&&typeof s==='object')))
    && (r.type!=='weight'||r.lb>0) && (r.type!=='run'||r.miles>0||r.minutes>0||!!r.legacy)
    && (!['meal','saved'].includes(r.type)||typeof r.name==='string'&&!!r.name.trim())
    && (r.type!=='remove'||typeof r.target==='string')
}
export function active(rows){
  const gone=new Set(rows.filter(x=>x.type==='remove').map(x=>x.target))
  return rows.filter(x=>x.type!=='remove'&&!gone.has(x.id)).sort((a,b)=>b.time-a.time)
}
export function localDay(d=new Date()){
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
export function migrate(data){
  if(Array.isArray(data.entries))return data.entries
  if(!Array.isArray(data.workouts))throw Error('Choose a valid Stride backup.')
  return ['workouts','foodLogs','bodyWeights','nutritionGoalHistory'].flatMap((group,i)=>
    (data[group]||[]).map(x=>{
      const time=(x.date+978307200)*1000
      const base={time,day:localDay(new Date(time)),id:x.id,legacy:x,notes:x.notes}
      return {...base,...[
        {type:x.kind?.startsWith('lift')?x.kind:'run',name:x.templateName,miles:x.runDistanceMiles,minutes:x.durationMinutes,exercises:x.exercises},
        {type:'meal',name:x.title,calories:x.calories,protein:x.proteinGrams},
        {type:'weight',lb:x.pounds},
        {type:'goals',calories:x.goals?.dailyCalories,protein:x.goals?.dailyProteinGrams}
      ][i]}
    }))
}

// Set events remain independent so a late offline edit cannot erase them.
// Once a snapshot incorporates an event, its set can be edited or removed normally.
export function applySets(workout,events){
 if(!events?.length)return false
 const seen=new Set(workout.appliedSets||[])
 let changed=false
 for(const event of events){
  if(event.sessionId!==(workout.sessionId||workout.id)||seen.has(event.id))continue
  const ex=workout.exercises?.find(e=>e.name===event.exercise)
  if(!ex)continue
  const empty=ex.sets.find(s=>s.weight==null&&s.reps==null&&!s.notes)
  const set={weight:event.weight,reps:event.reps}
  if(empty)Object.assign(empty,set)
  else ex.sets.push(set)
  seen.add(event.id)
  changed=true
 }
 if(changed)workout.appliedSets=[...seen]
 return changed
}

// Event IDs are immutable. A deletion can arrive before the event it hides.
export class LogIndex {
 byId=new Map()
 removed=new Set()
 dates=new Map()
 groups=new Map()
 sets=new Map()
 dayCache=new Map()
 ordered=new Map()
 histories=new Map()
 byTime=new Map()

 invalidate(row){
  this.dayCache.delete(row.day)
  this.ordered.delete(row.type)
  this.byTime.delete(row.type)
  const mode=row.type==='meal'?'nutrition':row.type==='weight'?'weight':
   ['liftA','liftB','run'].includes(row.type)?'workouts':null
  if(mode)this.histories.get(mode)?.dirty.add(row.day)
 }

 add(batch){
  let changed=false
  for(const row of batch){
   if(row.type==='dotSet'){
    if(this.byId.has(row.id))continue
    this.byId.set(row.id,row)
    if(!this.sets.has(row.sessionId))this.sets.set(row.sessionId,[])
    this.sets.get(row.sessionId).push(row)
    for(const workout of this.dates.get(row.day)||[]){
     if(applySets(workout,[row])){this.invalidate(workout);changed=true}
    }
    continue
   }
   if(row.type==='remove'){
    this.removed.add(row.target)
    const prior=this.byId.get(row.target)
    if(!prior)continue
    this.invalidate(prior)
    this.byId.delete(prior.id)
    this.dates.get(prior.day)?.delete(prior)
    this.groups.get(prior.type)?.delete(prior)
   }else{
    if(this.removed.has(row.id)||this.byId.has(row.id))continue
    this.byId.set(row.id,row)
    this.invalidate(row)
    applySets(row,this.sets.get(row.sessionId||row.id))
    if(!this.dates.has(row.day))this.dates.set(row.day,new Set())
    this.dates.get(row.day).add(row)
    if(!this.groups.has(row.type))this.groups.set(row.type,new Set())
    this.groups.get(row.type).add(row)
   }
   changed=true
  }
  return changed
 }

 day(date){
  if(!this.dates.has(date))return []
  if(!this.dayCache.has(date)){
   const rows=Array.from(this.dates.get(date)).filter(x=>x.type!=='saved'&&x.type!=='routine').sort((a,b)=>b.time-a.time)
   this.dayCache.set(date,rows)
  }
  return this.dayCache.get(date).slice()
 }
 group(type){
  if(!this.byTime.has(type))this.byTime.set(type,Array.from(this.groups.get(type)||[]).sort((a,b)=>b.time-a.time))
  return this.byTime.get(type).slice()
 }
 latest(type,date){
  // Upper bound by calendar day. The last revision on a day wins.
  if(!this.ordered.has(type)){
   const rows=Array.from(this.groups.get(type)||[])
   rows.sort((a,b)=>a.day.localeCompare(b.day)||a.time-b.time)
   this.ordered.set(type,rows)
  }
  const rows=this.ordered.get(type)
  let lo=0,hi=rows.length
  while(lo<hi){
   const mid=(lo+hi)>>>1
   if(rows[mid].day<=date)lo=mid+1
   else hi=mid
  }
  return rows[lo-1]
 }
}

// Use local noon so daylight-saving transitions don't shift a date across midnight.
export function monthDays(month){
 const d=new Date(month+'-01T12:00')
 const offset=(d.getDay()+6)%7
 const days=[]
 while(localDay(d).slice(0,7)===month){
  days.push(localDay(d))
  d.setDate(d.getDate()+1)
 }
 return {offset,days}
}

export function meetsGoal(goal,key,total){
 const target=goal[key]
 if(!(target>0))return false
 return key==='calories'&&goal.calorieMode==='max'?total<=target:total>=target
}

export function monthActivity(log,month){
 const {offset,days}=monthDays(month)
 const changes=log.group('goals').sort((a,b)=>a.day.localeCompare(b.day)||a.time-b.time)
 let goal={},cursor=0
 const cells=days.map(date=>{
  while(cursor<changes.length&&changes[cursor].day<=date)goal=changes[cursor++]
  let lift=false,run=false,calories=0,protein=0,complete=true,meals=0
  for(const row of log.dates.get(date)||[]){
   if(row.type==='run')run=true
   if((row.type==='liftA'||row.type==='liftB')&&row.exercises?.some(e=>e.sets.some(s=>s.reps>0)))lift=true
   if(row.type!=='meal')continue
   meals++
   if(goal.calories>0&&row.calories==null)complete=false
   if(goal.protein>0&&row.protein==null)complete=false
   calories+=row.calories||0
   protein+=row.protein||0
  }
  const nutrition=meals>0&&complete&&(goal.calories>0||goal.protein>0)
    &&(!(goal.calories>0)||meetsGoal(goal,'calories',calories))
    &&(!(goal.protein>0)||meetsGoal(goal,'protein',protein))
  return {date,lift,run,nutrition}
 })
 return {offset,cells}
}

// Use the logged calendar day, even for entries created or corrected later.
export function historyDays(log,mode,limit){
 // Index each history tab lazily. An edit affects only its old and new dates.
 let index=log.histories.get(mode)
 if(!index){
  const types=mode==='weight'?['weight']:mode==='nutrition'?['meal']:['liftA','liftB','run']
  const dates=new Set()
  for(const type of types)for(const entry of log.groups.get(type)||[])dates.add(entry.day)
  index={types,sorted:[...dates].sort().reverse().map(day=>({day})),dirty:new Set()}
  log.histories.set(mode,index)
 }
 const {types,sorted,dirty}=index
 if(!dirty.size&&index.page&&index.limit===limit)return index.page
 for(const day of dirty){
  const rows=log.day(day).filter(row=>types.includes(row.type))
  let lo=0,hi=sorted.length
  while(lo<hi){
   const mid=(lo+hi)>>>1
   if(sorted[mid].day>day)lo=mid+1
   else hi=mid
  }
  const exists=sorted[lo]?.day===day
  if(rows.length){
   if(exists)sorted[lo]={day,rows}
   else sorted.splice(lo,0,{day,rows})
  }else if(exists)sorted.splice(lo,1)
 }
 dirty.clear()
 const days=sorted.slice(0,limit)
 for(const item of days){
  if(item.totals)continue
  const rows=item.rows??=log.day(item.day).filter(row=>types.includes(row.type))
  const totals={}
  if(mode==='nutrition'){
   for(const key of ['calories','protein']){
    let sum=0,count=0
    for(const row of rows)if(row[key]!=null){sum+=row[key];count++}
    totals[key]=count?sum:null
    if(count<rows.length)totals.partial=true
   }
  }
  item.totals=totals
 }
 const page={days,more:sorted.length>limit}
 index.page=page
 index.limit=limit
 return page
}

// Keep fractional minutes in storage for existing clients and exports.
export function runTimes(miles,source,minutes,seconds){
 const duration=Number(minutes)*60+Number(seconds)
 if(!Number.isInteger(Number(minutes))||minutes<0||!Number.isInteger(Number(seconds))||seconds<0||seconds>=60)return null
 if(source==='pace')return {pace:duration,total:miles>0?duration*miles:null}
 return {total:duration,pace:miles>0?duration/miles:null}
}
export function runClock(seconds){
 const n=Math.round(seconds)
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}
export function runDetail({miles,minutes}){
 return [miles&&miles+' mi',minutes&&runClock(minutes*60),miles&&minutes&&runClock(minutes*60/miles)+' /mi'].filter(Boolean).join(' · ')
}
