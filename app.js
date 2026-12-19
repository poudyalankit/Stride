import {weekStart,isLift,workoutPlans,mealKey,localDay,valid,active,migrate,LogIndex,monthActivity,meetsGoal,historyDays,runClock,runTimes,runDetail} from './common.js'
const onMac=location.hostname==='127.0.0.1'
const hosted=location.hostname==='stride.ankitpoudyal.com'
// Only the installed phone app owns touch gestures. Keep browser zoom available.
const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone
if(installed&&navigator.maxTouchPoints>0){
 document.documentElement.classList.add('installed')
 const preventPinch=e=>{if(e.touches.length>1&&e.cancelable)e.preventDefault()}
 document.addEventListener('touchstart',preventPinch,{passive:false})
 document.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false})
 document.addEventListener('gesturechange',e=>e.preventDefault(),{passive:false})
}
// Text inputs match :focus-visible even on a tap. Track navigation separately
// so software keyboard typing doesn't suddenly draw a keyboard focus ring.
const root=document.documentElement
function setInput(kind){
 if(root.dataset.input!==kind)root.dataset.input=kind
}
document.addEventListener('pointerdown',e=>setInput(e.pointerType==='mouse'?'mouse':'touch'),true)
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'||e.key.startsWith('Arrow')||e.key==='Escape'||e.metaKey||e.ctrlKey)setInput('keyboard')
},true)
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)')
const transitions=new WeakMap()
function glide(el,direction=1){
 if(!el?.animate||reduceMotion.matches)return
 transitions.get(el)?.cancel()
 const animation=el.animate([{opacity:.6,transform:'translate3d('+direction*16+'px,0,0)'},{opacity:1,transform:'none'}],
  {id:'glide',duration:230,easing:'cubic-bezier(.18,.84,.24,1)'})
 transitions.set(el,animation)
}
function swipe(el,move){
 let start
 el.addEventListener('touchstart',e=>{
  start=e.touches.length===1&&!e.target.closest('input,textarea,select')?e.touches[0]:null
 },{passive:true})
 el.addEventListener('touchcancel',()=>start=null,{passive:true})
 el.addEventListener('touchend',e=>{
  if(!start)return
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
  start=null
  if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*2)move(dx<0?1:-1)
 },{passive:true})
}
// Leave identical content mounted so input focus and horizontal scroll survive sync.
const painted=new WeakMap()
function paintHTML(el,html){
 if(painted.get(el)===html)return false
 painted.set(el,html)
 el.innerHTML=html
 return true
}

const launchParams=new URLSearchParams(location.search)
let sessionExpired=false,leaving=false
let profile='',storageName='stride',legacy=true
if(hosted){
 const cached=localStorage.getItem('strideProfile')
 const response=await fetch('/auth/session',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(4500)}).catch(()=>null)
 if(response?.status===204){
  profile=response.headers.get('X-Stride-Profile')
  legacy=response.headers.get('X-Stride-Legacy')==='yes'
 }else if(!response&&cached&&!location.search){
  profile=cached
  legacy=localStorage.getItem('strideLegacy')===cached
 }
 if(!/^[a-f0-9]{64}$/.test(profile||'')){
  if(response?.status===401){
   localStorage.removeItem('strideProfile')
   location.replace('/signin')
  }
  else document.body.textContent='Connect to the internet and reopen Stride to sign in.'
  throw Error('Account unavailable')
 }
 if(!legacy)storageName='stride-'+profile
 else localStorage.setItem('strideLegacy',profile)
 localStorage.removeItem('strideOffline')
 localStorage.setItem('strideProfile',profile)
 if(location.search)history.replaceState(null,'','/')
 const checkAccount=()=>{
  if(localStorage.getItem('strideProfile')!==profile){
   document.body.replaceChildren()
   document.body.textContent='The account changed in another tab. Reopen Stride to continue.'
  }
 }
 addEventListener('storage',checkAccount)
 addEventListener('pageshow',checkAccount)
 document.addEventListener('visibilitychange',checkAccount)
}
const accountHeaders=hosted?{'X-Stride-Profile':profile}:{}
const draftKey=legacy?'liftDraft':storageName+'-draft',positionKey=legacy?'liftPosition':storageName+'-position'
const $=s=>document.querySelector(s), editor=$('#editor'), dialog=$('dialog')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const labels={meal:'Meal',weight:'Weight',liftA:'Workout A',liftB:'Workout B',run:'Run',goals:'Goals',saved:'Saved meal'}
const templates=Object.assign(Object.create(null),{liftA:true,liftB:true})
const uid=()=>crypto.randomUUID()
const indexLog=new LogIndex()
let timer,syncAgain=false,syncing=false,canOpen=false
function say(s){
 clearTimeout(timer)
 $('output').textContent=s
 $('output').hidden=false
 timer=setTimeout(()=>$('output').hidden=true,3800)
}
let currentDay=localDay()
let selectedDay=currentDay
const db=await new Promise((resolve,reject)=>{
 const r=indexedDB.open(storageName,1)
 r.onupgradeneeded=()=>['entries','queue','meta'].forEach(k=>r.result.createObjectStore(k))
 r.onsuccess=()=>resolve(r.result)
 r.onerror=()=>reject(r.error)
}).catch(()=>{notice('Local storage unavailable. Enable storage and reopen Stride.');throw Error('Storage blocked')})
db.onversionchange=()=>db.close()
async function signOut(){
 if((await read('queue')).length||localStorage.getItem(draftKey)){
  notice('Sync pending changes before signing out.')
  return
 }
 if(!await ask('Sign out?','The offline copy on this device will be removed. Your synced log will stay in your account.','Sign Out'))return
 const r=await fetch('/auth/logout',{method:'POST',headers:accountHeaders}).catch(()=>null)
 if(r?.status!==204&&r?.status!==401){notice('Connect to the internet to sign out.');return}
 await clearLocalAccount(false)
}
async function clearLocalAccount(deleted){
 leaving=true
 if(localStorage.getItem('strideProfile')===profile)localStorage.removeItem('strideProfile')
 if(localStorage.getItem('strideLegacy')===profile)localStorage.removeItem('strideLegacy')
 localStorage.removeItem(draftKey)
 localStorage.removeItem(positionKey)
 document.body.replaceChildren()
 await navigator.serviceWorker?.getRegistration().then(async reg=>{
  for(const n of await reg?.getNotifications()||[])n.close()
  await (await reg?.pushManager.getSubscription())?.unsubscribe()
 }).catch(()=>{})
 db.close()
 const deletion=indexedDB.deleteDatabase(storageName)
 deletion.onblocked=()=>notice('Close other Stride tabs to finish signing out.')
 deletion.onsuccess=()=>location.replace(deleted?'/signin?deleted=1':'/signin')
 deletion.onerror=()=>notice('Clear site data on this device to remove your offline copy.')
}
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
const updates=typeof BroadcastChannel==='function'?new BroadcastChannel(storageName+'-updates'):null
function merge(items){
 if(indexLog.add(items)){
  render()
  updates?.postMessage(items)
 }
}
if(updates)updates.onmessage=e=>{if(indexLog.add(e.data)){render()}}
async function save(items){
 if(!items.every(valid))throw Error('Check the date and values before saving.')
 await write(items)
 merge(items)
 sync()
}
async function sync(){
 if(leaving)return
 if(syncing){syncAgain=true;return}
 syncing=true
 const status=$('#status')
 try{
  let more=true
  while(more){
   syncAgain=false
   const [batch,position]=await Promise.all([read('queue'),read('meta','cursor')])
   const cursor=position||0
   if(batch.length)status.textContent='Syncing…'
   const res=await fetch('/sync',{method:'POST',headers:{...accountHeaders,'Content-Type':'application/json'},body:JSON.stringify({cursor,rows:batch}),signal:AbortSignal.timeout(12000)})
   if(hosted&&res.status===409){document.body.textContent='The account changed. Reopen Stride to continue.';return}
   if(hosted&&res.status===401){
    sessionExpired=true
    status.textContent='Sign in to sync'
    return
   }
   if(!res.ok||res.redirected)throw Error()
   sessionExpired=false
   const page=await res.json()
   if(!Array.isArray(page.rows)||!Number.isSafeInteger(page.cursor))throw Error()
   if(batch.length||page.rows.length){
    await write(page.rows,batch,page.cursor)
    merge(page.rows)
   }
   more=page.more||batch.length===40||syncAgain
  }
  status.textContent=onMac?'Saved on Mac':'Synced'
 }catch{
  const n=await new Promise(resolve=>{
   const request=db.transaction('queue').objectStore('queue').count()
   request.onsuccess=()=>resolve(request.result)
   request.onerror=()=>resolve(0)
  })
  status.textContent=n?n+' pending':onMac?'Browser only':navigator.onLine?'Retry sync':'Offline'
 }finally{syncing=false}
}
const paths={
 pulse:'M1 12h6l3-7 4 14 3-7h6',
 bell:'M5 11V9a7 7 0 0 1 14 0v2c0 3 2 4 2 6H3c0-2 2-3 2-6M10 20q2 3 4 0',
 archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
 exportFile:'M4 11v9h16v-9M12 15V3M7 8l5-5 5 5',
 importFile:'M4 13v7h16v-7M12 3v12M7 10l5 5 5-5',

 historyLink:'M3 4v6h6M3.4 10a9 9 0 1 1 1.1 7M12 7v5l3.5 2',
 meal:'M4 3v6q3 4 6 0V3M7 3v18M19 21V3q-5 3-5 10h5',
 liftA:'M2 10v4m3-8v12m3-10v8m0-4h8m0-4v8m3-10v12m3-8v4',
 run:'M14 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M4 11l4-4 5 1 4 4h4M13 8l-4 6 6 2-1 5M9 14l-2 5H2',
 weight:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M7 9q5-5 10 0m-5 3 2-4',
 settings:'M2 6h10m5 0h5M2 12h3m5 0h12M2 18h11m5 0h4M17 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',check:'M4 12l5 5L20 6',
 goals:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 flame:'M12 2c1 6-6 6-4 12-2-1-3-3-3-4-4 10 8 16 13 8 4-6-1-12-6-16Z'
}
function icon(k,size=21){
 return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${paths[k==='liftB'?'liftA':k]}"/></svg>`
}
for(const key of ['prev','next'])$('#'+key).innerHTML=icon(key,18)
for(const b of document.querySelectorAll('#dock button'))b.insertAdjacentHTML('afterbegin',icon(b.id==='homeLink'?'pulse':b.id,23))
const settingsPageRoot=$('#settingsPage')
function tab(id){
 const buttons=[...document.querySelectorAll('#dock button')]
 buttons.forEach((b,i)=>{
  if(b.id===id){
   b.setAttribute('aria-current','page')
   $('#dock').style.setProperty('--tab',i)
  }else b.removeAttribute('aria-current')
 })
 settingsPageRoot.hidden=id!=='settings'
 $('#dashboard').hidden=id!=='homeLink'
 historyPage.hidden=id!=='historyLink'
}
const favorites=()=>indexLog.group('saved')
const goals=()=>indexLog.latest('goals',selectedDay)||{}
const numberFormat=new Intl.NumberFormat(undefined,{maximumFractionDigits:1})
const fmt=n=>numberFormat.format(n)
const setCount=x=>(x.exercises||[]).reduce((s,e)=>s+e.sets.filter(v=>v.reps>0).length,0)
function detail(x){
 if(x.type==='weight')return x.lb+' lb'
 if(x.type==='run')return runDetail(x)
 if(templates[x.type])return setCount(x)+(setCount(x)===1?' set':' sets')
 if(x.type==='goals')return [x.calories>0&&(x.calorieMode==='max'?'Cut · ≤ ':'Bulk · ≥ ')+x.calories+' kcal',x.protein>0&&'≥ '+x.protein+' g protein'].filter(Boolean).join(' · ')
 return [x.calories!=null&&x.calories+' kcal',x.protein!=null&&x.protein+' g protein'].filter(Boolean).join(' · ')
}
function item(x,action='edit'){
 return `<button class="row" type="button" data-${action}="${x.id}"><span class="symbol ${x.type}">${icon(x.type==='saved'?'meal':x.type)}</span><span class="grow">${esc(x.name||labels[x.type])}<small>${esc(detail(x))}</small>${x.notes?'<small>'+esc(x.notes)+'</small>':''}</span>${action==='log'?icon('plus'):icon('next',15)}</button>`
}
let selectedLift
const weekdayLabel=new Intl.DateTimeFormat('en-US',{weekday:'long'})
const dateLabels=[false,true].map(year=>new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',...(year?{year:'numeric'}:{})}))
const dateFull=new Intl.DateTimeFormat('en-US',{dateStyle:'full'})
const dateShort=new Intl.DateTimeFormat('en-US',{weekday:'short'})
const monthLabel=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'})
let month=null
const calendar=$('#calendar'),grid=$('#days'),toggle=$('#dateLabel')
function renderCalendar(){
 const now=localDay()
 const key=selectedDay+now+(month||'')
 if(!month&&grid.dataset.selection===key)return
 grid.dataset.selection=key
 const d=new Date(selectedDay+'T12:00')
 const expanded=!!month
 $('#today').hidden=selectedDay===now&&(!month||month===now.slice(0,7))
 $('#title').textContent=selectedDay===now?'Today':weekdayLabel.format(d)
 toggle.innerHTML=dateLabels[Number(d.getFullYear()!==new Date().getFullYear())].format(d)+icon('down',16)
 toggle.setAttribute('aria-expanded',expanded)
 toggle.setAttribute('aria-label',dateFull.format(d)+(expanded?', show week':', show month'))
 calendar.classList.toggle('expanded',expanded)
 calendar.setAttribute('aria-label',expanded?'Month':'Week')
 $('#prev').setAttribute('aria-label',expanded?'Previous month':'Previous week')
 $('#next').setAttribute('aria-label',expanded?'Next month':'Next week')
 function button(date,extra='',marks='',description=''){
  const when=new Date(date+'T12:00')
  return `<button data-day="${date}" aria-label="${dateFull.format(when)}${description}" aria-pressed="${date===selectedDay}" class="${date===now?'current':''}">${extra}<span>${when.getDate()}</span>${marks}</button>`
 }
 if(!expanded){
  d.setDate(d.getDate()-(d.getDay()+6)%7)
  const existing=grid.querySelector('[data-day="'+selectedDay+'"]')
  if(existing&&grid.dataset.week===localDay(d)+now){
   grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
   existing.setAttribute('aria-pressed','true')
   return
  }
  grid.dataset.week=localDay(d)+now
  grid.innerHTML=Array.from({length:7},()=>{
   const html=button(localDay(d),'<small>'+dateShort.format(d)+'</small>')
   d.setDate(d.getDate()+1)
   return html
  }).join('')
  return
 }
 delete grid.dataset.week
 $('#monthTitle').textContent=monthLabel.format(new Date(month+'-01T12:00'))
 const {offset,cells}=monthActivity(indexLog,month)
 const headings=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(s=>'<small>'+s+'</small>').join('')
 grid.innerHTML=headings+'<i></i>'.repeat(offset)+cells.map(cell=>{
  const marks=['lift','run','nutrition'].filter(k=>cell[k])
  const dots=marks.map(k=>'<i class="'+k+'"></i>').join('')
  return button(cell.date,'','<div class="markers">'+dots+'</div>',marks.map(k=>', '+(k==='nutrition'?'nutrition goals met':k)).join(''))
 }).join('')
}
function calendarChange(change){
 const before=reduceMotion.matches?0:calendar.offsetHeight
 change()
 if(!before)return
 const shift=before-calendar.offsetHeight
 if(shift)$('#dashboard main').animate?.([{transform:'translateY('+shift+'px)'},{transform:'none'}],{duration:225,easing:'cubic-bezier(.2,.82,.28,1)'})
}
toggle.onclick=()=>calendarChange(()=>{
 month=month?null:selectedDay.slice(0,7)
 renderCalendar()
})
const historyDate=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})
let historyMode='workouts',historyLimit=20
const historyPage=$('#historyPage')
function historyLift(row){
 const exercises=(row.exercises||[]).map(ex=>{
  const sets=ex.sets.filter(s=>s.reps||s.weight!=null).map(s=>
   s.weight==null?esc(s.reps)+' reps':esc(s.weight)+' lb × '+esc(s.reps??'–'))
  return sets.length?'<div><b>'+esc(ex.name)+'</b><small>'+sets.join(' · ')+'</small></div>':''
 }).join('')
 return `<details data-session="${esc(row.sessionId||row.id)}">
  <summary class="row"><span class="symbol ${row.type}">${icon(row.type)}</span>
   <span class="grow">${esc(row.name||labels[row.type])}<small>${detail(row)}${row.inProgress?' · In progress':''}</small></span>${icon('down',17)}
  </summary>
  <div class="review">${exercises||'<small>No sets recorded</small>'}
   ${row.notes?'<small>'+esc(row.notes)+'</small>':''}
   <button data-edit="${row.id}">${row.inProgress?'Resume':'Edit workout'}</button>
  </div></details>`
}
// Keep one panel per history tab. Inactive panels cannot receive taps or focus.
const historyPanels=new Map()
let visiblePanel
function activatePanel(panel){
 if(visiblePanel===panel)return
 if(visiblePanel)visiblePanel.setAttribute('aria-hidden','true')
 visiblePanel=panel
 panel.removeAttribute('aria-hidden')
}
function renderHistory(){
 const records=$('#records')
 const page=historyDays(indexLog,historyMode,historyLimit)
 const previous=historyPanels.get(historyMode)
 for(const b of document.querySelectorAll('[data-history]'))b.setAttribute('aria-pressed',b.dataset.history===historyMode)
 $('#older').hidden=!page.more
 if(previous?.page===page){
  activatePanel(previous.panel)
  return
 }
 const panel=document.createElement('div')
 const expanded=new Set([...(previous?.panel.querySelectorAll('details[open]')||[])].map(el=>el.dataset.session))
 const nutrition=historyMode==='nutrition'
 const {days}=page
 panel.innerHTML=days.map(({day,rows,totals})=>{
  const total=nutrition?[
   totals.calories!=null&&fmt(totals.calories)+' kcal',
   totals.protein!=null&&fmt(totals.protein)+' g protein',
   totals.partial&&'Incomplete'
  ].filter(Boolean).join(' · '):''
  return `<section><button class="historyDate" data-visit="${esc(day)}">${historyDate.format(new Date(day+'T12:00'))}${icon('next',13)}</button>
   <div class="group">${total?'<div class="dayTotal">'+total+'</div>':''}
   ${rows.map(row=>templates[row.type]?historyLift(row):item(row)).join('')}</div></section>`
 }).join('')||'<p class="empty">No '+(nutrition?'meals':historyMode==='weight'?'weigh-ins':'workouts')+' logged yet</p>'
 for(const el of panel.querySelectorAll('details'))el.open=expanded.has(el.dataset.session)
 if(previous)previous.panel.remove()
 records.append(panel)
 activatePanel(panel)
 historyPanels.set(historyMode,{page,panel})
}
function showHistory(mode){
 const entering=historyPage.hidden
 historyMode=mode
 historyLimit=20
 tab('historyLink')
 renderHistory()

 glide(entering?historyPage:$('#records'))
 window.scrollTo(0,0)
}
function closeHistory(){
 historyPage.hidden=true
 // Release offscreen DOM when leaving History.
 $('#records').replaceChildren()
 historyPanels.clear()
 visiblePanel=null
 tab('homeLink')
 render()

 glide($('#dashboard'),-1)
 window.scrollTo(0,0)
}
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||$('dialog[open]')||e.key!=='Escape')return
 if(!historyPage.hidden||!settingsPageRoot.hidden)closeHistory()
 else if(month){toggle.click();toggle.focus()}
})
$('#historyLink').onclick=()=>showHistory(historyMode)
$('#homeLink').onclick=closeHistory
$('#historyTabs').onclick=e=>{
 const mode=e.target.closest('button')?.dataset.history
 if(mode&&mode!==historyMode)showHistory(mode)
}
$('#records').onclick=e=>{
 const day=e.target.closest('button')?.dataset.visit
 if(day){selectedDay=day;selectedLift=null;month=null;closeHistory()}
}
$('#older').onclick=()=>{historyLimit+=20;renderHistory()}

function setText(el,text){
 if(el.textContent!==text)el.textContent=text
}
// Keep the underlying editor and its unsaved values mounted while confirming.
// Drag only from the sheet grip or title bar so vertical scrolling and
// text editing elsewhere keep the browser's native gesture handling.
let pull=null,dirty=false
editor.addEventListener('input',()=>{dirty=true})
function dismissSheet(){
 if(editor.busy||!dialog.open)return
 if(dialog.classList.contains('lift'))return dialog.dispatchEvent(new Event('cancel',{cancelable:true}))
 if($('#close'))$('#close').click()
 else dialog.close()
}
dialog.addEventListener('cancel',e=>{
 if(dialog.classList.contains('lift'))return
 e.preventDefault()
 dismissSheet()
})
dialog.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||editor.busy||e.target.closest('button,input,textarea,a'))return
 const handle=e.target.closest('.grip,.entryBar,.sheetbar,.prefsBar')
 if(!handle||!matchMedia('(max-width:799px)').matches)return
 handle.setPointerCapture(e.pointerId)
 pull={id:e.pointerId,y:e.clientY,at:e.timeStamp,offset:0}
})
dialog.addEventListener('pointermove',e=>{
 if(e.pointerId!==pull?.id)return
 pull.offset=Math.max(0,e.clientY-pull.y)
 dialog.style.translate='0 '+pull.offset+'px'
})
async function stopPull(e){
 if(e.pointerId!==pull?.id)return
 const {offset,at}=pull
 pull=null
 const dismiss=e.type==='pointerup'&&(offset>Math.min(112,dialog.offsetHeight*.28)||(offset>40&&offset/(e.timeStamp-at)>.6))
 const distance=dismiss?dialog.offsetHeight:0
 if(!reduceMotion.matches&&offset){
  const anim=dialog.animate([{translate:'0 '+offset+'px'},{translate:'0 '+distance+'px'}],{duration:dismiss?145:205,easing:'cubic-bezier(.22,.8,.24,1)'})
  await anim.finished.catch(()=>{})
 }
 dialog.style.translate=''
 if(dismiss)dismissSheet()
}
dialog.addEventListener('pointerup',stopPull)
dialog.addEventListener('pointercancel',stopPull)
dialog.addEventListener('close',()=>{pull=null;dialog.style.translate='';dirty=false})
dialog.addEventListener('click',e=>{
 if(e.target!==dialog)return
 const r=dialog.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismissSheet()
})
function notice(message){return ask('Stride',message,'OK')}

function ask(title,message,action='Delete'){
 const prompt=document.createElement('dialog')
 prompt.className='decision'
 prompt.setAttribute('aria-labelledby','question')
 prompt.setAttribute('aria-describedby','context')
 prompt.innerHTML=`<form method="dialog"><h2 id="question">${esc(title)}</h2><p id="context">${esc(message)}</p>
 <div>${action==='OK'?'':'<button autofocus value="cancel">Cancel</button>'}<button class="${['Import','OK'].includes(action)?'':'danger'}" value="yes">${esc(action)}</button></div></form>`
 document.body.append(prompt)
 return new Promise(resolve=>{
  prompt.onclose=()=>{prompt.remove();resolve(prompt.returnValue==='yes')}
  prompt.showModal()
 })
}
async function deleteEntry(x,done){
 const saved=x.type==='saved'
 const title=saved?'Delete saved meal?':templates[x.type]?'Delete workout?':'Delete '+labels[x.type].toLowerCase()+'?'
 const context=saved?x.name+' will be removed from Saved Meals. Your past logs will stay.':
  (x.name||labels[x.type])+' · '+detail(x)+' · '+dateFull.format(new Date(x.day+'T12:00'))
 if(!await ask(title,context))return
 try{
  if(indexLog.byId.has(x.id))await save([remove(x)])
  done?.()
 }catch{say('Couldn’t delete entry. Try again.')}
}

// Only mount the trailing action during a drag. Keep normal vertical scrolling.
let reveal,drag,blockedRow
function closeReveal(){
 if(reveal){
  reveal.row.style.removeProperty('transform')
  reveal.row.classList.remove('dragging')
  reveal.button.remove()
 }
 reveal=drag=null
}
function slideRow(row,width){
 if(!reveal){
  const button=document.createElement('button')
  button.type='button'
  button.className='swipeDelete'
  button.textContent='Delete'
  button.style.top=row.offsetTop+'px'
  button.style.height=row.offsetHeight+'px'
  const id=row.dataset.manage||row.dataset.edit
  button.onclick=()=>{
   const x=indexLog.byId.get(id)
   closeReveal()
   if(!x)return
   const search=$('#mealSearch')?.value||'',position=dialog.scrollTop
   deleteEntry(x,row.dataset.manage?()=>manageMeals(search,position):null)
  }
  row.parentElement.append(button)
  reveal={row,button}
 }
 row.style.transform='translate3d(-'+width+'px,0,0)'
 reveal.button.style.transform='translate3d('+(84-width)+'px,0,0)'
}
document.addEventListener('pointerdown',e=>{
 blockedRow=null
 if(e.target===reveal?.button)return
 const row=e.target.closest('#list .row,#library .row')
 if(row!==reveal?.row)closeReveal()
 if(!row||!e.isPrimary||e.button!==0)return
 drag={row,id:e.pointerId,x:e.clientX,y:e.clientY,open:!!reveal}
},true)
document.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId)return
 const {row,x,y,open}=drag,delta=x-e.clientX
 if(!drag.started){
  if(Math.abs(delta)<9&&Math.abs(y-e.clientY)<9)return
  if(Math.abs(delta)<Math.abs(y-e.clientY)*1.4||(!open&&delta<0)){drag=null;return}
  row.setPointerCapture(e.pointerId)
  row.classList.add('dragging')
  drag.started=true
 }
 drag.width=Math.max(0,Math.min(84,(open?84:0)+delta))
 slideRow(row,drag.width)
},{passive:true})
document.addEventListener('pointerup',e=>{
 if(!drag||drag.id!==e.pointerId)return
 const {row,started,width,open}=drag
 drag=null
 if(!started&&!open)return
 blockedRow=row
 row.classList.remove('dragging')
 if(width>=38)slideRow(row,84)
 else closeReveal()
})
document.addEventListener('click',e=>{
 if(blockedRow?.contains(e.target)&&e.detail){e.preventDefault();e.stopPropagation()}
 blockedRow=null
},true)
document.addEventListener('pointercancel',()=>{if(drag)closeReveal()})
document.addEventListener('keydown',e=>{
 if(!reveal)return
 if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation()}
 closeReveal()
},true)
dialog.addEventListener('close',()=>{
 closeReveal()
 if(!settingsPageRoot.hidden&&!dialog.open)openSettings()
})

function renderLog(rows){
 if(reveal||drag)closeReveal()
 const list=$('#list')
 if(!rows.length){
  if(!list.querySelector('.empty'))list.innerHTML='<p class="empty">No entries yet</p>'
  return
 }
 if(list.firstElementChild?.classList.contains('empty'))list.replaceChildren()
 for(let i=0;i<rows.length;i++){
  const row=rows[i],button=list.children[i]
  if(!button){
   list.insertAdjacentHTML('beforeend',rows.slice(i).map(r=>item(r)).join(''))
   break
  }
  if(button.dataset.edit===row.id&&!templates[row.type])continue
  button.dataset.edit=row.id
  const glyph=button.firstElementChild
  if(!glyph.classList.contains(row.type)){
   glyph.className='symbol '+row.type
   glyph.innerHTML=icon(row.type)
  }
  const body=glyph.nextElementSibling
  const name=row.name||labels[row.type]
  if(body.firstChild.nodeType===3){
   if(body.firstChild.nodeValue!==name)body.firstChild.nodeValue=name
  }else body.prepend(document.createTextNode(name))
  setText(body.firstElementChild,detail(row))
  if(row.notes){
   if(!body.children[1])body.append(document.createElement('small'))
   setText(body.children[1],row.notes)
  }else body.children[1]?.remove()
 }
 while(list.children.length>rows.length)list.lastElementChild.remove()
}
function render(){
 if(dialog.open&&dialog.classList.contains('lift'))return
 if(!historyPage.hidden){renderHistory();return}
 if(!settingsPageRoot.hidden&&!dialog.open)openSettings()
 renderCalendar()
 const today=indexLog.day(selectedDay)
 const meal=today.filter(x=>x.type==='meal'),goal=goals()
 const monday=weekStart(selectedDay)
 const d=new Date(monday+'T12:00')
 let lifts=0,runs=0
 for(let i=0;i<7;i++){
  for(const row of indexLog.dates.get(localDay(d))||[]){
   if(isLift(row))lifts++
   if(row.type==='run')runs++
  }
  d.setDate(d.getDate()+1)
 }
 const latest=['liftA','liftB'].map(t=>indexLog.latest(t,selectedDay)).filter(Boolean).sort((a,b)=>b.day.localeCompare(a.day)||b.time-a.time)[0]
 const ongoing=today.find(x=>templates[x.type]&&x.inProgress)
 const plans=workoutPlans(indexLog)
 const last=plans.findIndex(p=>p.key===(latest?.routineId||latest?.type))
 const plan=plans.find(p=>p.key===(selectedLift||ongoing?.routineId||ongoing?.type))||(plans.length?plans[(last+1)%plans.length]:null)
 const session=today.find(x=>templates[x.type]&&x.inProgress&&(x.routineId||x.type)===plan?.key)
 const type=plan?.key==='liftB'?'liftB':'liftA'
 const training=$('#training')
 if(!training.firstChild){
  training.innerHTML=`<div class="work"><span class="tile">${icon(type,25)}</span><div class="grow"><b></b><small></small></div>
   <button class="primary"></button></div>
   <div class="pair"><button class="weekProgress" aria-label="Weekly goals"></button><button data-new="run">${icon('run',18)}Log Run</button></div>`
  $('.weekProgress').onclick=()=>weeklyEditor()
 }
 const weekly=indexLog.latest('weekly',monday)
 const targets=currentTargets()
 const setup=!targets&&!plan
 const runOnly=!plan&&!targets?.lifts&&!!targets?.runs
 $('#choose').hidden=!plan&&!runOnly
 setText($('#choose'),plan?'Switch':'New Workout')
 setText($('.work b'),session?.name||plan?.name||(setup?'Your training':runOnly?'Running':'Create a workout'))
 setText($('.work small'),session?detail(session)+' logged':plan?plan.moves.length+(plan.moves.length===1?' exercise':' exercises'):setup?'Set goals and add workouts':runOnly?'Track distance and pace':'Add exercises and sets')
 paintHTML($('.work .tile'),icon(runOnly?'run':type,25))
 const start=$('.work button')
 start.onclick=()=>plan?startLift(type,session||{},plan):setup?weeklyEditor():runOnly?edit('run'):planEditor(null,()=>dialog.close())
 setText(start,session?'Resume':plan?'Start':setup?'Set Up':runOnly?'Log Run':'Create')
 $('#training [data-new="run"]').hidden=!!runOnly
 const progress=(label,count,target)=>`<span class="weeklyStat${target&&count>=target?' reached':''}">${count}${target?' / '+target:''} ${(target||count)===1?label:label+'s'}${target&&count>=target?icon('check',14):''}</span>`
 const summary=progress('lift',lifts,weekly?.lifts)+progress('run',runs,weekly?.runs)
 const progressButton=$('.weekProgress')
 progressButton.hidden=setup
 paintHTML(progressButton,'<span class="weekCaption" aria-hidden="true">This week</span>'+summary)
 progressButton.setAttribute('aria-label',Array.from(progressButton.querySelectorAll('.weeklyStat'),s=>s.textContent).join(', ')+ ' this week. Edit weekly goals')
 function stat(key,label,unit,symbol){
  const value=meal.reduce((s,m)=>s+(m[key]||0),0),target=goal[key]
  const hit=meal.length>0&&meal.every(m=>m[key]!=null)&&meetsGoal(goal,key,value)
  const badge=hit?'<span class="hit" role="img" aria-label="Goal met">'+icon('check',13)+'</span>':''
  const progress=target?Math.min(value/target,1):0
  const node=$('#stats .'+key)
  paintHTML(node.querySelector('b'),icon(symbol,16)+label+badge)
  const number=node.querySelector('strong')
  const amount=fmt(value)
  if(number.textContent!==amount)number.textContent=amount
  const caption=node.querySelector('small')
  const hint=target?'of '+fmt(target)+' '+unit:unit
  if(caption.textContent!==hint)caption.textContent=hint
  node.querySelector('.track').hidden=!target
  node.style.setProperty('--progress',progress)
 }
 stat('calories',goal.calories?(goal.calorieMode==='max'?'Calories · Cut':'Calories · Bulk'):'Calories','kcal','flame')
 stat('protein','Protein','g','meal')
 setText($('#targets'),goal.id?'Edit Goals':'Set Goals')
 paintHTML($('#favorites'),favorites().slice(0,4).map(x=>`<button data-log="${x.id}">${icon('plus',16)}<span>${esc(x.name)}</span></button>`).join(''))
 renderLog(today)
}
function dateChange(date){
 const collapse=!!month
 month=null
 selectedLift=null
 const last=selectedDay
 selectedDay=date||localDay()
 render()
 if(!collapse&&last!==selectedDay&&historyPage.hidden)glide($('#dashboard main'),last<selectedDay?1:-1)
}
function move(n){
 if(month){
  const d=new Date(month+'-01T12:00')
  d.setMonth(d.getMonth()+Math.sign(n))
  month=localDay(d).slice(0,7)
  renderCalendar()
  glide(grid,Math.sign(n))
  return
 }
 const d=new Date(selectedDay+'T12:00')
 d.setDate(d.getDate()+n)
 dateChange(localDay(d))
}
swipe(calendar,direction=>move(direction*7))
$('#prev').onclick=()=>move(-7)
$('#next').onclick=()=>move(7)
$('#today').onclick=()=>dateChange(localDay())
// Arrow keys browse the month without committing until Enter or Space.
grid.onkeydown=e=>{
 const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key]
 if(!step||!e.target.dataset.day||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
 e.preventDefault()
 const d=new Date(e.target.dataset.day+'T12:00')
 d.setDate(d.getDate()+step)
 const day=localDay(d)
 if(!month)dateChange(day)
 else if(month!==day.slice(0,7)){month=day.slice(0,7);renderCalendar()}
 grid.querySelector('[data-day="'+day+'"]')?.focus()
}
grid.onclick=e=>{
 const date=e.target.closest('button')?.dataset.day
 if(!date)return
 if(month)calendarChange(()=>dateChange(date))
 else dateChange(date)
 if(root.dataset.input==='keyboard')grid.querySelector('[aria-pressed=true]')?.focus()
}
function setGoals(){
 const {calories,protein,calorieMode}=goals()
 edit('goals',{calories,protein,calorieMode})
}
$('#targets').onclick=setGoals
function chooseWorkout(){
 const routines=workoutPlans(indexLog)
 const ongoing=indexLog.day(selectedDay).filter(x=>x.inProgress&&templates[x.type])
 show('Choose Workout','<div class="group">'+routines.map(p=>{
  const active=ongoing.some(x=>(x.routineId||x.type)===p.key)
  return `<button type="button" class="row" data-select="${p.key}"><span class="symbol">${icon('liftA')}</span><span class="grow">${esc(p.name)}<small>${active?'In progress · ':''}${esc(p.moves.map(m=>m.name).join(' · '))}</small></span>${icon('next',16)}</button>`
 }).join('')+'</div><div class="buttons"><button type="button" id="editPlans">Edit Workouts</button><button type="button" class="primary" id="quickPlan">New Workout</button></div>')
 $('#editPlans').onclick=()=>manageWorkouts(chooseWorkout)
 $('#quickPlan').onclick=()=>planEditor(null,chooseWorkout)
}
function manageWorkouts(back){
 const plans=workoutPlans(indexLog)
 show('My Workouts',`<div class="group">${plans.map(p=>`<button type="button" class="row" data-plan="${p.key}"><span class="symbol">${icon('liftA')}</span><span class="grow">${esc(p.name)}<small>${esc(p.moves.map(m=>m.name).join(' · '))}</small></span>${icon('next',15)}</button>`).join('')}</div>
 <button class="newPlan" type="button">${icon('plus',18)} New Workout</button>
 <p class="prefFooter">Workouts rotate in this order. Changes apply to new sessions. Past and in-progress workouts keep their exercises.</p>` ,null,'',back)
 const again=()=>manageWorkouts(back)
 for(const b of editor.querySelectorAll('[data-plan]'))b.onclick=()=>planEditor(plans.find(p=>p.key===b.dataset.plan),again)
 $('.newPlan').onclick=()=>planEditor(null,again)
}
function planEditor(plan,back){
 const key=plan?.key||uid()
 const row=(m={name:'',count:3})=>`<div class="moveRow">
  <input aria-label="Exercise name" placeholder="Exercise name" maxlength="80" value="${esc(m.name)}" required>
  <input aria-label="Sets" type="number" min="1" max="30" inputmode="numeric" value="${m.count}" required>
  <button type="button" data-up aria-label="Move up">${icon('prev',17)}</button>
  <button type="button" data-remove aria-label="Remove exercise">${icon('minus',17)}</button></div>`
 show(plan?'Edit Workout':'New Workout',field('name','Workout name',plan?.name,'text','required maxlength="60" placeholder="e.g. Upper body"')+
 `<div class="moveLabels"><span>Exercises</span><span>Sets</span></div><div id="moves">${plan?plan.moves.map(row).join(''):row()}</div>
 <button class="newPlan" type="button">${icon('plus',18)} Add Exercise</button>
 ${plan?'<button type="button" id="delete" class="danger">Delete Workout</button>':''}`,async f=>{
  const name=f.get('name').trim()
  const moves=[...editor.querySelectorAll('.moveRow')].map(r=>({name:r.children[0].value.trim(),count:r.children[1].valueAsNumber}))
  if(!name||moves.some(m=>!m.name))throw Error('Enter a workout name and an exercise for each row.')
  if(workoutPlans(indexLog).some(p=>p.key!==key&&p.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a different workout name.')
  if(new Set(moves.map(m=>m.name.toLowerCase())).size!==moves.length)throw Error('Combine repeated exercises into one row or give them different names.')
  await save([{...base('routine'),key,name,moves,order:plan?.order??Date.now()}])
  selectedLift=key
  render()
 },'Save',back)
 const moves=$('#moves')
 $('.newPlan').onclick=()=>{
  dirty=true
  moves.insertAdjacentHTML('beforeend',row())
  moves.lastElementChild.firstElementChild.focus()
 }
 moves.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  const r=button.parentElement
  dirty=true
  if(button.hasAttribute('data-up')&&r.previousElementSibling){moves.insertBefore(r,r.previousElementSibling);glide(r)}
  if(button.hasAttribute('data-remove')&&moves.children.length>1)r.remove()
 }
 if(plan)$('#delete').onclick=async()=>{
  if(!await ask('Delete workout template?',plan.name+' will leave your rotation. Logged workouts will stay.'))return
  try{
   await save([{...base('routine'),key,archived:true}])
   selectedLift=null
   render()
   back()
  }catch(err){notice(err.message)}
 }
}
const currentTargets=()=>indexLog.latest('weekly',weekStart(localDay()))
function weeklyEditor(back=()=>dialog.close()){
 const current=currentTargets()
 let create=false
 const input=(key,title)=>`<label>${title}<input type="number" name="${key}" value="${current?.[key]||''}" min="0" max="99" step="1" inputmode="numeric" placeholder="Off"></label>`
 show('Weekly Goals',`<div class="weeklyFields group">${input('lifts','Lifting sessions')}${input('runs','Runs')}</div>
 <p class="prefFooter">Weeks start on Monday. Leave a goal blank to turn it off. A lift counts once you log a set.</p>`,async f=>{
  if(!current&&!f.get('lifts')&&!f.get('runs'))throw Error('Enter a weekly goal, or use 0 to track without a target.')
  const lifts=Number(f.get('lifts')),runs=Number(f.get('runs'))
  await save([{...base('weekly'),day:weekStart(localDay()),lifts,runs}])
  create=lifts>0&&!workoutPlans(indexLog).length
 },'Save',()=>create?planEditor(null,back):back())
}
$('#choose').onclick=()=>workoutPlans(indexLog).length?chooseWorkout():planEditor(null,()=>dialog.close())
$('#meals').onclick=()=>{
 show('Saved Meals','<div class="group">'+(favorites().map(x=>item(x,'log')).join('')||'<p class="empty">No saved meals yet</p>')+'</div><div class="buttons"><button type="button" data-new="saved">Save a meal</button></div>')
}
$('#status').onclick=()=>sessionExpired?location.assign('/signin'):sync()
function show(title,html,submit,button='Save',onReturn){
 const leave=onReturn||(()=>dialog.close())
 editor.innerHTML=`<div class="entry">
  <div class="entryBar"><button type="button" id="close">${submit?'Cancel':'Done'}</button>
   <h2 id="sheetTitle">${title}</h2>${submit?'<button type="submit">'+button+'</button>':'<span></span>'}</div>
  ${html}</div>`
 dirty=false
 $('#close').onclick=async()=>{
  if(editor.busy)return
  if(dirty&&submit&&!await ask('Discard changes?','Your edits haven’t been saved.','Discard'))return
  leave()
 }
 editor.onsubmit=async e=>{
  e.preventDefault()
  if(!submit||editor.busy)return
  const invalid=editor.querySelector('input:invalid,textarea:invalid,select:invalid')
  if(invalid){
   await notice(invalid.validationMessage||'Check the highlighted field.')
   invalid.focus()
   return
  }
  editor.busy=true
  try{await submit(new FormData(editor));leave();if(!onReturn)say('Saved')}catch(err){notice(err.message)}finally{editor.busy=false}
 }
 if(!dialog.open)dialog.showModal()
 else glide(editor)
 dialog.scrollTop=0
}
const base=type=>({type,day:selectedDay,time:Date.now(),id:uid()})
const remove=x=>({...base('remove'),target:x.id})
function field(key,title,value='',type='number',extra=''){
 return `<label>${title}<input type="${type}" name="${key}" value="${esc(value)}" ${type==='number'?'min="0" step="any" inputmode="decimal"':''} ${extra}></label>`
}
function startLift(type,x,plan){
 const existing=x.id?x:null
 function exercise(name,count=3){
  return {name,sets:Array.from({length:count},()=>({}))}
 }
 const workout=existing?structuredClone(existing):{...base(type),routineId:plan.key,name:plan.name,exercises:plan.moves.map(m=>exercise(m.name,m.count)),inProgress:true}
 if(!workout.exercises?.length)workout.exercises=[exercise('Exercise 1')]
 for(const e of workout.exercises)if(!e.sets.length)e.sets=exercise(e.name).sets
 let index=Number.isInteger(workout.position)?Math.max(0,Math.min(workout.position,workout.exercises.length-1)):0
 try{
  const position=JSON.parse(localStorage.getItem(positionKey)||'null')
  if(position?.id===(workout.sessionId||workout.id)&&Number.isInteger(position.index)&&workout.exercises[position.index])index=position.index
 }catch{}
 const history=indexLog.group(type)
   .filter(r=>(r.routineId||r.type)===(workout.routineId||type)&&r.id!==existing?.id&&r.day<=workout.day&&(r.day<workout.day||r.time<workout.time))
   .sort((a,b)=>b.day.localeCompare(a.day))
 const options=type==='liftA'?['Dumbbell Lateral Raise','Rope Triceps Pushdown']:['Rear Delt Fly (Machine)','Hammer Curl']
 options.push('Machine Crunch')
 let last=existing,delay,pending=false,writing=Promise.resolve(),error
 const state=()=>{if($('#autosave'))$('#autosave').textContent=error?'Save failed':pending?'Saving…':last?'Saved':'Autosave on'}
 function flush(){
  clearTimeout(delay)
  if(!pending)return writing
  pending=false
  const snapshot=structuredClone(workout)
  snapshot.id=uid()
  writing=writing.then(async()=>{
   try{
    const updates=last?[remove(last),snapshot]:[snapshot]
    await save(updates)
    last=snapshot
    error=null
    try{
     if(!pending&&JSON.parse(localStorage.getItem(draftKey)||'null')?.revision===snapshot.revision)localStorage.removeItem(draftKey)
    }catch{/* IndexedDB succeeded even if the optional draft cache is disabled. */}
   }catch(err){error=err;pending=true}
   state()
  })
  return writing
 }
 function change(){
  if(!workout.sessionId){
   workout.sessionId=workout.id
  }
  if(workout.position!==index){
   try{localStorage.removeItem(positionKey)}catch{}
  }
  workout.position=index
  workout.revision=uid()
  pending=true
  error=null
  clearTimeout(delay)
  // A synchronous draft survives an immediate reload, even before the database transaction.
  try{
   localStorage.setItem(draftKey,JSON.stringify({...workout,previous:last?.id}))
   delay=setTimeout(flush,450)
  }catch{flush()}
  state()
 }
 async function leave(finish=false){
  if(finish){
   if(!setCount(workout)){notice('Enter reps for at least one set before finishing.');return}
   workout.inProgress=false
   change()
  }
  await flush()
  if(error){notice('Unable to save. Keep this workout open and try again.');return}
  selectedLift=null
  dialog.close()
  render()
 }
 dialog.classList.add('lift')
 editor.onsubmit=ev=>ev.preventDefault()
 const background=()=>{if(document.hidden)flush()}
 document.addEventListener('visibilitychange',background)
 dialog.addEventListener('close',()=>{
   document.removeEventListener('visibilitychange',background)
   dialog.oncancel=editor.onclick=editor.oninput=editor.onkeydown=null
   dialog.setAttribute('aria-labelledby','sheetTitle')
  dialog.classList.remove('lift')
 },{once:true})
 // Keep the set inputs alive between visits. Only build a table when first shown
 // or when the user changes its number of sets.
 const tables=new WeakMap(), previousByName=new Map()
 function previousSets(name){
  if(!previousByName.has(name)){
   let sets=[]
   for(const session of history){
    const match=session.exercises?.find(e=>e.name===name)
    if(match){sets=match.sets;break}
   }
   previousByName.set(name,sets)
  }
  return previousByName.get(name)
 }
 function tableFor(ex){
  if(tables.has(ex))return tables.get(ex)
  const table=document.createElement('div')
  const prior=previousSets(ex.name)
  table.innerHTML=ex.sets.map((s,i)=>{
   const prev=prior[i]
   return `<div class="set"><b>${i+1}</b><span>${prev?.reps?esc([prev.weight,prev.reps].filter(v=>v!=null).join(' × ')):'—'}</span>
    ${['weight','reps'].map(k=>`<input aria-label="Set ${i+1} ${k}" data-key="${k}" data-set="${i}" type="text" inputmode="${k==='weight'?'decimal':'numeric'}" placeholder="–" value="${esc(s[k])}" autocomplete="off">`).join('')}
    <button type="button" data-minus="${i}" aria-label="Remove set ${i+1}" ${ex.sets.length===1?'disabled':''}>${icon('minus',17)}</button></div>`
  }).join('')
  tables.set(ex,table)
  return table
 }
 editor.innerHTML=`<div id="session">
  <div class="sheetbar"><button type="button" id="back">Close</button><b id="sheetTitle">${esc(workout.name||labels[type])}</b><button type="button" id="finish">Finish</button></div>
  <div class="dots"></div>
  <div class="caption"><span id="position"></span><span id="autosave" role="status"></span></div>
  <div class="exerciseTitle">
   <button type="button" id="picker" aria-label="Choose exercise"><span id="currentName"></span>${icon('down',19)}</button>
   <button type="button" id="more" aria-label="More options"><span>•••</span></button>
  </div>
  <div class="group sets">
   <div class="set head"><span>Set</span><span>Previous</span><span>Lb</span><span>Reps</span></div>
   <div id="setRows"></div>
   <button type="button" id="addSet">${icon('plus',18)}Add set</button>
  </div>
  <div class="controls"><button type="button" id="previous">Previous</button><button type="button" class="primary" id="forward">Next exercise</button></div>
  <div class="liftActions">
   <button type="button" id="addExercise">${icon('plus',18)}Add exercise</button>
   <button type="button" id="openNotes"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="16" height="16" rx="3"/><path d="M5 6h10M5 10h10M5 14h6"/></svg>Notes</button>
  </div>
 </div><div id="panel" hidden></div>`
 const session=$('#session'),panel=$('#panel'),dots=$('.dots'),position=$('#position')
 const nameLabel=$('#currentName'),previous=$('#previous'),forward=$('#forward'),setRows=$('#setRows')
 const noteButton=$('#openNotes')
 const updateNotes=()=>noteButton.classList.toggle('hasNotes',!!workout.notes?.trim())
 let origin,mode='',selectedDot
 function buildDots(){
  dots.innerHTML=workout.exercises.map((e,i)=>`<button type="button" data-index="${i}" aria-label="${esc(e.name)}" aria-pressed="false"><span class="${e.sets.some(s=>s.reps)?'filled':''}"></span></button>`).join('')
  selectedDot=null
 }
 function paint(){
  const ex=workout.exercises[index]
  if(selectedDot)selectedDot.setAttribute('aria-pressed','false')
  selectedDot=dots.children[index]
  selectedDot.setAttribute('aria-pressed','true')
  position.textContent='Exercise '+(index+1)+' of '+workout.exercises.length
  nameLabel.textContent=ex.name
  previous.disabled=index===0
  const label=index===workout.exercises.length-1?'Finish workout':'Next exercise'
  if(forward.textContent!==label)forward.textContent=label
  const table=tableFor(ex)
  if(table!==setRows.firstChild)setRows.replaceChildren(table)
 }
 function dismissPanel(){
  mode=''
  panel.hidden=true
  panel.replaceChildren()
  session.hidden=false
  glide(session,-1)
  dialog.setAttribute('aria-labelledby','sheetTitle')
  updateNotes()
  origin?.focus({preventScroll:true})
 }
 function openPanel(id){
  panel.style.minHeight=session.offsetHeight+'px'
  origin=document.getElementById(id)
  mode=id
  const ex=workout.exercises[index]
  let title,body,done='Done'
  if(id==='picker'){
   title='Exercises'
   body=`<div class="group">${workout.exercises.map((e,i)=>{
    const count=e.sets.filter(s=>s.reps>0).length
    return `<button type="button" data-index="${i}" class="row" aria-current="${index===i}"><span class="number">${i+1}</span><span class="grow">${esc(e.name)}<small>${count} of ${e.sets.length} sets</small></span>${index===i?icon('check',19):''}</button>`
   }).join('')}</div>`
  }else if(id==='addExercise'){
   title='Add exercise'
   done='Cancel'
   const available=options.filter(n=>!workout.exercises.some(e=>e.name===n))
   body=`<div class="group custom"><input id="custom" placeholder="Custom exercise name" aria-label="Custom exercise name" maxlength="80" autocomplete="off"><button type="button" id="create" disabled>Add</button></div>
    ${available.length?'<h3>Suggested</h3><div class="group">'+available.map(n=>`<button type="button" class="row" data-add="${n}"><span class="grow">${n}</span>${icon('plus',19)}</button>`).join('')+'</div>':''}`
  }else if(id==='openNotes'){
   title='Workout notes'
   body=`<textarea aria-label="Workout notes" id="notes" placeholder="Add a note about this workout…" rows="6">${esc(workout.notes)}</textarea>`
  }else{
   title='Workout options'
   body=`<h3>Current exercise</h3><div class="group custom"><input id="rename" aria-label="Exercise name" maxlength="80" value="${esc(ex.name)}"><button type="button" id="apply" disabled>Rename</button></div>
    ${workout.exercises.length>1?'<button class="danger" type="button" id="drop">Remove exercise</button>':''}
    <button class="danger" type="button" id="discard">Delete workout</button>`
  }
  panel.innerHTML=`<div class="sheetbar"><b id="panelTitle">${title}</b><button type="button" id="return">${done}</button></div>${body}`
  dialog.setAttribute('aria-labelledby','panelTitle')
  panel.hidden=false
  glide(panel)
  session.hidden=true
  dialog.scrollTop=0
  $(id==='openNotes'?'#notes':'#return').focus({preventScroll:true})
 }
 function jump(to){
  if(mode)dismissPanel()
  if(index===to)return
  const direction=to>index?1:-1
  index=to
  paint()
  glide(setRows,direction)
  // Remember navigation locally without creating another workout revision.
  if(last||pending||workout.sessionId){
   try{localStorage.setItem(positionKey,JSON.stringify({id:workout.sessionId||workout.id,index}))}catch{}
  }
 }
 swipe(session,dir=>{
  if(!mode&&index+dir>=0&&index+dir<workout.exercises.length)jump(index+dir)
 })
 dialog.oncancel=ev=>{ev.preventDefault();if(mode)dismissPanel();else leave()}
 editor.oninput=ev=>{
  const el=ev.target,ex=workout.exercises[index]
  if(el.id==='custom'){$('#create').disabled=!el.value.trim();return}
  if(el.id==='rename'){$('#apply').disabled=!el.value.trim()||el.value.trim()===ex.name;return}
  if(el.id==='notes')workout.notes=el.value
  else if(el.dataset.key){
   const k=el.dataset.key,s=ex.sets[el.dataset.set]
   const value=el.value.trim().replace(',','.')
   if(!(k==='weight'?/^\d{0,5}(?:\.\d{0,3})?$/:/^\d{0,4}$/).test(value)){
    el.value=s[k]??''
    return
   }
   s[k]=value===''||value==='.'?null:Number(value)
   if(k==='reps')selectedDot.firstChild.classList.toggle('filled',ex.sets.some(v=>v.reps))
  }else return
  change()
 }
 editor.onkeydown=ev=>{
  if(ev.key!=='Enter'||ev.isComposing)return
  if(ev.target.id==='custom'||ev.target.id==='rename'){
   ev.preventDefault()
   $(ev.target.id==='custom'?'#create':'#apply').click()
  }else if(ev.target.dataset.key){
   ev.preventDefault()
   const fields=[...setRows.querySelectorAll('[data-set]')]
   const next=fields[fields.indexOf(ev.target)+1]
   if(next)next.focus()
   else ev.target.blur()
  }
 }
 editor.onclick=async ev=>{
  const b=ev.target.closest('button')
  if(!b||b.disabled)return
  const ex=workout.exercises[index],data=b.dataset
  if(b.id==='back')return leave()
  if(b.id==='finish'||(b.id==='forward'&&index===workout.exercises.length-1))return leave(true)
  if(b.id==='forward')return jump(index+1)
  if(b.id==='previous')return jump(index-1)
  if(data.index!=null)return jump(Number(data.index))
  if(['picker','more','openNotes','addExercise'].includes(b.id))return openPanel(b.id)
  if(b.id==='return')return dismissPanel()
  if(b.id==='discard'){
   if(!await ask('Delete workout?','All exercises, sets and notes in this workout will be removed.'))return
   await flush()
   if(error)return notice('Could not save changes.')
   if(last)await save([remove(last)])
   dialog.close()
   render()
   return
  }
  if(b.id==='addSet')ex.sets.push({})
  else if(data.minus!=null){
   const s=ex.sets[data.minus]
   if((s.reps||s.weight)&&!await ask('Remove set?',ex.name+' · Set '+(Number(data.minus)+1),'Remove'))return
   ex.sets.splice(Number(data.minus),1)
  }else if(b.id==='drop'){
   if(!await ask('Remove exercise?',ex.name+' and its sets will be removed from this workout.','Remove'))return
   workout.exercises.splice(index,1)
   index=Math.min(index,workout.exercises.length-1)
  }else if(b.id==='apply'){
   ex.name=$('#rename').value.trim()
  }else if(data.add||b.id==='create'){
   const name=data.add||$('#custom').value.trim()
   if(!name)return
   const match=workout.exercises.findIndex(e=>e.name.trim().toLowerCase()===name.toLowerCase())
   if(match>=0)return jump(match)
   workout.exercises.push(exercise(name,data.add&&(name==='Machine Crunch'||type==='liftA')?2:3))
   index=workout.exercises.length-1
  }else return
  if(mode)dismissPanel()
  tables.delete(ex)
  buildDots()
  paint()
  change()
  if(b.id==='addSet')setRows.lastElementChild.lastElementChild.querySelector('input').focus()
 }
 buildDots()
 updateNotes()
 state()
 paint()
 dialog.showModal()
}

function runForm(x){
 const clock=(key,label)=>`<div class="runClock" data-clock="${key}">
  <b>${label}</b>
  <input type="number" inputmode="numeric" min="0" step="1" placeholder="0" aria-label="${label} minutes">
  <span>:</span>
  <input type="number" inputmode="numeric" min="0" max="59" step="1" placeholder="00" aria-label="${label} seconds">
 </div>`
 return field('miles','Distance (mi)',x.miles)+`<div id="runTimes">
  <div class="runClock units" aria-hidden="true"><span></span><span>min</span><span></span><span>sec</span></div>
  ${clock('total','Total time')}${clock('pace','Pace / mi')}
  <small>Enter either time or pace. The other updates automatically.</small>
 </div>`
}
function bindRun(x){
 const distance=editor.elements.miles
 const fields=key=>editor.querySelectorAll('[data-clock="'+key+'"] input')
 const values={total:fields('total'),pace:fields('pace')}
 let source='total',original=true
 function display(key,seconds){
  const [m,s]=values[key]
  const [minutes,remainder]=seconds>0?runClock(seconds).split(':'):['','']
  m.value=minutes
  s.value=remainder
 }
 function calculate(){
  const miles=distance.valueAsNumber
  if(original)return {total:x.minutes*60,pace:miles>0?x.minutes*60/miles:null}
  const [m,s]=values[source]
  return runTimes(miles,source,m.value,s.value)
 }
 function update(){
  const other=source==='total'?'pace':'total'
  const times=calculate()
  display(other,times?.[other])
  distance.setCustomValidity(source==='pace'&&times?.pace>0&&!(distance.valueAsNumber>0)?'Enter the distance to calculate total time.':'')
 }
 display('total',x.minutes*60)
 update()
 for(const key of ['total','pace'])for(const input of values[key]){
  input.oninput=()=>{original=false;source=key;update()}
  input.onfocus=()=>{if(root.dataset.input!=='touch')input.select()}
 }
 distance.oninput=update
 return ()=>{
  const times=calculate()
  if(!times)throw Error('Use whole minutes and seconds from 0 to 59.')
  if(!times.total&&!(distance.valueAsNumber>0)&&!x.legacy)throw Error('Enter a distance or total time.')
  return times.total>0?times.total/60:null
 }
}

function edit(type,x={},onReturn){
 let readRun
 if(templates[type])return startLift(type,x)
 const isMeal=['saved','meal'].includes(type),isGoal=type==='goals'
 let html=''
 if(isMeal)html+=field('name','Meal name',x.name,'text','required maxlength="140"')
 if(isMeal||isGoal)html+='<div class="split">'+field('calories','Calories (kcal)',x.calories)+field('protein','Protein (g)',x.protein)+'</div>'
 if(type==='meal')html+='<label class="favoriteToggle">Save for next time<input type="checkbox" role="switch" name="favorite"></label>'
 if(isGoal)html+=`<fieldset class="goalMode"><legend>Calorie goal</legend>
  <div><label><input type="radio" name="calorieMode" value="min" ${x.calorieMode!=='max'?'checked':''}><span>Bulk<small>Target or higher</small></span></label>
  <label><input type="radio" name="calorieMode" value="max" ${x.calorieMode==='max'?'checked':''}><span>Cut<small>Target or lower</small></span></label></div></fieldset>
  <p class="hint">Protein is always a minimum. The purple dot means you met every target you set for that day.</p>`
 if(type==='weight')html+=field('lb','Weight (lb)',x.lb,'number','required')
 if(type==='run')html+=runForm(x)
 if(!isGoal)html+=field('notes','Notes',x.notes,'text')
 if(x.id)html+='<button class="danger" type="button" id="delete">Delete</button>'
 show(labels[type],html,async f=>{
  const r={...x,...base(type),day:x.day||selectedDay},changes=x.id?[remove(x)]:[]
  for(const [k,v] of f){
   if(k==='notes'||k==='name'||k==='calorieMode')r[k]=v.trim()
   else if(!k.startsWith('set')&&k!=='favorite')r[k]=v===''?null:Number(v)
  }
  if(readRun)r.minutes=readRun()
  if(type==='saved'||f.has('favorite')){
   if(!mealKey(r.name)||r.calories==null||r.protein==null)throw Error('Enter name, calories and protein to save a shortcut.')
   if(favorites().some(y=>y.id!==x.id&&mealKey(y.name)===mealKey(r.name)))throw Error('Already saved. Edit this shortcut in settings.')
   if(type==='meal')changes.push({...r,...base('saved')})
  }
  await save([...changes,r])
 },'Save',onReturn)
 if(type==='run')readRun=bindRun(x)
 if(x.id)$('#delete').onclick=async()=>{await deleteEntry(x,onReturn||(()=>dialog.close()))}
}
let logging=false
async function log(x){
 if(logging)return
 logging=true
 try{
  await save([{...x,...base('meal')}])
  say('Logged '+x.name+' · '+detail(x))
 }catch(err){notice(err.message)}finally{logging=false}
}
document.onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const {edit:id,log:entry,new:type}=b.dataset
 if(b.dataset.select){
  selectedLift=b.dataset.select
  dialog.close()
  render()
  return
 }
 if(type)edit(type)
 if(id){const x=indexLog.byId.get(id);if(x)edit(x.type,x)}
 if(entry){if(dialog.open)dialog.close();log(indexLog.byId.get(entry))}
}
async function testPush(button,action,endpoint){
 const feedback=button.nextElementSibling
 feedback.textContent='Sending test…'
 button.disabled=true
 let received,receipt
 const display=()=>{
  if(!receipt)return
  feedback.textContent=received===receipt.id?'Received on this device. Check Notification Center.':
   receipt.provider+' accepted the test ('+receipt.status+'). Check Notification Center.'
 }
 const listener=event=>{
  if(event.data?.type==='testDisplayed'){received=event.data.id;display()}
 }
 navigator.serviceWorker?.addEventListener('message',listener)
 try{
  const response=await fetch('/api/notification-settings',{method:'POST',headers:{...accountHeaders,'Content-Type':'application/json'},
   body:JSON.stringify({action,endpoint,zone:Intl.DateTimeFormat().resolvedOptions().timeZone}),signal:AbortSignal.timeout(20000)})
  const result=await response.json().catch(()=>({}))
  if(!response.ok||!result.id)throw Error(result.error||(response.status===401?'Sign in to test notifications.':'Test failed ('+response.status+').'))
  receipt=result
  display()
 }catch(error){feedback.textContent=error.message}
 finally{
  button.disabled=false
  setTimeout(()=>navigator.serviceWorker?.removeEventListener('message',listener),30000)
 }
}
async function phoneReminders(){
 const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone
 const remoteTest=standalone?'':'<div class="prefGroup"><button type="button" id="testApple">Send test to Apple device</button><p class="hint" role="status"></p></div>'
 function reminderPage(content){
  settingsPage('Reminders',content+remoteTest)
  if($('#testApple'))$('#testApple').onclick=e=>testPush(e.currentTarget,'testApple')
 }
 const supported='serviceWorker' in navigator&&'Notification' in window&&'PushManager' in window
 if(!supported||(!standalone&&/iPhone|iPad|iPod/.test(navigator.userAgent))){
  reminderPage('<p class="hint">On iPhone, add Stride to your Home Screen from Safari and open it there. Push requires iOS 16.4 or later.</p>')
  return
 }
 reminderPage(`<p class="hint">One nutrition reminder a day at most, plus one training reminder Friday through Sunday if you’re behind on lifts or runs. Checks use synced entries.</p>
 <div id="phoneSetup" class="phoneSetup"></div><p id="phoneStatus" class="hint" role="status">Checking this device…</p>`)
 const panel=$('#phoneSetup'),status=$('#phoneStatus')
 let reg,sub,info
 async function request(action){
  const response=await fetch('/api/notification-settings',{method:'POST',headers:{...accountHeaders,'Content-Type':'application/json'},
   body:JSON.stringify({action,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,endpoint:sub?.endpoint,subscription:action==='enable'?sub:undefined})})
  if(!response.ok)throw Error(response.status===401?'Sign in again to manage reminders.':'Could not update reminders. Reopen Settings and try again.')
  return response.json()
 }
 function bind(id,action){
  panel.querySelector('#'+id).onclick=async e=>{
   const b=e.currentTarget
   b.disabled=true
   try{await action()}catch(err){status.textContent=err.message}finally{b.disabled=false}
  }
 }
 async function renderPhone(){
  reg=await navigator.serviceWorker.ready
  sub=await reg.pushManager.getSubscription()
  info=await request('status')
  status.textContent=''
  if(!info.enabled){
   panel.innerHTML='<p class="hint">Stride sends the notifications. You’ll also need the free iPhone Shortcut below to trigger checks.</p><div class="buttons"><button type="button" id="allowPush" class="primary">Enable notifications</button></div>'
   bind('allowPush',async()=>{
    if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications for Stride in iPhone Settings.')
    const raw=atob(info.publicKey.replaceAll('-','+').replaceAll('_','/')+'=')
    const key=Uint8Array.from(raw,x=>x.charCodeAt(0))
    sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
    await request('enable')
    await renderPhone()
   })
   return
  }
  panel.innerHTML=`<h2>Delivery</h2><button type="button" id="pushTest">Send test notification</button><p class="hint" role="status"></p>
  <details class="scheduleGuide" ${info.paired?'':'open'}><summary>Connect Shortcuts</summary>
  <p class="hint">Copy a private key, then open the Shortcut and paste it when asked. Never share your configured Shortcut.</p>
  <button type="button" id="pairPhone">${info.paired?'Replace key':'Create key'}</button>
  <button hidden type="button" id="copyPhone">Copy private key</button>
  <a class="shortcutLink" href="/Stride-Random.shortcut" target="_blank" rel="noopener">Download Stride Random</a>
  <p class="hint">Run it once in Shortcuts and allow access to stride.ankitpoudyal.com. If the installer skips the question, paste the key into the first Text action.</p></details>
  <details class="scheduleGuide"><summary>Schedule checks</summary>
  <p class="hint">In Shortcuts → Automation → + → Time of Day, choose Daily and run Stride Random. Turn off Notify When Run.</p>
  <p class="hint">Set up six times: 1 PM, 2 PM, 3:30 PM, 6 PM, 7 PM and 8:30 PM. One afternoon and one evening time are picked at random. Goal details may appear on your Lock Screen.</p></details>
  <p class="hint" id="checked"></p>
  <button type="button" id="refreshPhone">Refresh status</button>
  <div><button type="button" class="danger" id="stopPhone">Turn off reminders</button></div>`
  panel.querySelector('#checked').textContent=info.checked?(info.random?'Random schedule · Last check: ':'Last check: ')+new Date(info.checked).toLocaleString():'No Shortcut check received yet.'
  bind('refreshPhone',renderPhone)
  panel.querySelector('#pushTest').onclick=e=>testPush(e.currentTarget,'test',sub.endpoint)
  bind('pairPhone',async()=>{
   if(info.paired&&!await ask('Replace the key?','Your previous Shortcut will stop working until you update it.','Replace'))return
   const {token}=await request('pair')
   info.paired=true
   panel.querySelector('#pairPhone').hidden=true
   const copy=panel.querySelector('#copyPhone')
   copy.hidden=false
   bind('copyPhone',async()=>{await navigator.clipboard.writeText(token);copy.textContent='Copied · Tap to copy again'})
  })
  bind('stopPhone',async()=>{
   await request('disable')
   await sub.unsubscribe().catch(()=>{})
   await renderPhone()
  })
 }
 try{await renderPhone()}catch(err){status.textContent=err.message}
}

function settingsPage(title,html,accessory=''){
 if(title==='Settings'){
  if(dialog.open)dialog.close()
  const entering=settingsPageRoot.hidden
  tab('settings')
  settingsPageRoot.innerHTML='<header><h1>Settings</h1></header><div class="prefs">'+html+'</div>'
  if(entering){glide(settingsPageRoot);window.scrollTo(0,0)}
  return
 }
 const back=`<button type="button" id="prefsBack">${icon('prev',18)}Settings</button>`
 const right=accessory||'<button type="button" id="prefsDone">Done</button>'
 editor.innerHTML=`<div class="prefs">
  <div class="prefsBar">${back}<h2 id="sheetTitle">${title}</h2>${right}</div>
  ${html}</div>`
 editor.onsubmit=e=>e.preventDefault()
 if($('#prefsDone'))$('#prefsDone').onclick=()=>dialog.close()
 $('#prefsBack').onclick=openSettings
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
 glide(editor,1)
 $('#sheetTitle').tabIndex=-1
 $('#sheetTitle').focus({preventScroll:true})
}
function preference(id,label,symbol,value='',note=''){
 return `<button class="prefRow" type="button" id="${id}">
  <span class="prefGlyph ${symbol}">${icon(symbol,19)}</span>
  <span class="prefLabel"><span class="grow">${label}${note?'<small>'+esc(note)+'</small>':''}</span>
  ${value!==''?'<span class="prefValue">'+esc(value)+'</span>':''}${icon('next',15)}</span></button>`
}
function iconOptions(){
 settingsPage('App Icon',`<div class="prefGroup iconChoice"><img src="/apple-touch-icon.png" width="72" height="72" alt="Blue Stride icon"><div class="grow">Original Blue<small>Stride’s default icon</small></div></div>
 <p class="prefFooter">iOS controls Home Screen colors. To keep icons light while your phone is in Dark Mode, touch and hold the Home Screen, then choose Edit → Customize → Default or Light. This affects all icons.</p>
 <h3>Custom Shortcut</h3>
 <div class="prefGroup"><button type="button" id="saveBlue">Save Blue Icon</button></div>
 <p class="prefFooter">For a separate launcher, use Open URLs in Shortcuts with https://stride.ankitpoudyal.com. Choose Add to Home Screen, tap the icon and choose the saved image. This may open Safari. Keep Stride installed for reminders.</p>
 <p class="prefFooter" role="status" id="iconResult"></p>`)
 const save=$('#saveBlue'),result=$('#iconResult')
 const file=fetch('/icon-512.png').then(r=>r.ok?r.blob():null).then(b=>b&&new File([b],'Stride.png',{type:'image/png'})).catch(()=>null)
 save.onclick=async()=>{
  const png=await file
  if(!png){result.textContent='Connect to the internet and try again.';return}
  try{
   if(navigator.canShare?.({files:[png]}))await navigator.share({files:[png]})
   else{
    const link=document.createElement('a')
    link.download='Stride.png'
    link.href=URL.createObjectURL(png)
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
   }
  }catch(err){if(err.name!=='AbortError')result.textContent='Unable to save the icon.'}
 }
}

function deleteAccountPage(){
 settingsPage('Delete Account',`
  <div class="prefGroup removal">
   <p>Deleting your Stride account permanently removes your workouts, meals, weight history, goals and reminders.</p>
   <p>You’ll be signed out everywhere. This browser’s offline data, including unsynced edits, will be erased. Clear offline copies and downloaded backups on other devices separately.</p>
   <p>Your Google account stays intact.</p>
  </div>
  <div class="prefGroup"><button type="button" id="keepBackup">Export Data</button></div>
  <p class="prefFooter">Save a copy of the log on this device before continuing.</p>
  <div class="prefGroup"><button type="button" id="verifyRemoval">Verify with Google</button></div>
  <p class="prefFooter">Choose the same Google account. You’ll confirm deletion after verification.</p>`)
 $('#keepBackup').onclick=exportData
 $('#verifyRemoval').onclick=()=>{
  if(!navigator.onLine)return notice('Connect to the internet to verify your account.')
  location.assign('/auth/verify-delete')
 }
}
async function finishDeletion(){
 openSettings()
 if(launchParams.has('delete-failed')){
  await notice('Verification failed. No data was deleted. Try again with the same Google account.')
  return
 }
 if(!await ask('Delete Stride account?','Your log and settings will be permanently deleted. This cannot be undone.','Delete')){
  await fetch('/auth/delete',{method:'POST',headers:{...accountHeaders,'X-Stride-Confirm':'CANCEL'},signal:AbortSignal.timeout(4000)}).catch(()=>{})
  return
 }
 leaving=true
 document.body.inert=true
 const response=await fetch('/auth/delete',{method:'POST',headers:{...accountHeaders,'X-Stride-Confirm':'DELETE'},signal:AbortSignal.timeout(20000)}).catch(()=>null)
 document.body.inert=false
 if(response?.status===204)return clearLocalAccount(true)
 leaving=false
 if(response?.status===403)return notice('Verification expired. Verify your Google account again to delete Stride.')
 await notice('Couldn’t confirm deletion. Reconnect and reopen Stride to check your account.')
}
function openSettings(){
 const goal=goals(),weekly=currentTargets()
 const targets=weekly?[weekly.lifts&&weekly.lifts+(weekly.lifts===1?' lift':' lifts'),weekly.runs&&weekly.runs+(weekly.runs===1?' run':' runs')].filter(Boolean).join(' · ')||'Off':'Set lifting and running goals'
 settingsPage('Settings',`
  <div class="prefGroup">
   ${preference('goals','Daily Goals','goals','',[goal.calories>0&&fmt(goal.calories)+' kcal',goal.protein>0&&fmt(goal.protein)+' g protein'].filter(Boolean).join(' · ')||'Set calories and protein')}
   ${preference('weeklyGoals','Weekly Goals','run','',targets)}
   ${preference('workouts','My Workouts','liftA',workoutPlans(indexLog).length)}
   ${preference('manageMeals','Saved Meals','meal',favorites().length)}
   ${hosted?preference('phoneReminders','Reminders','bell'):''}
  </div>
  <div class="prefGroup">
   ${preference('iconOptions','App Icon','pulse','Blue')}
   ${preference('openData','Data &amp; Backups','archive')}
  </div>
  ${canOpen?'<p class="prefFooter">Available offline on this device</p>':''}
  ${hosted?'<div class="prefGroup"><button type="button" id="signOut">Sign Out</button><button type="button" class="danger" id="deleteAccount">Delete Account</button></div><p class="prefFooter support"><a href="/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="mailto:stride@ankitpoudyal.com">Contact Support</a></p>':''}`)
 if(hosted){
  $('#signOut').onclick=signOut
  $('#deleteAccount').onclick=deleteAccountPage
  $('#phoneReminders').onclick=phoneReminders
 }
 $('#goals').onclick=()=>{
  const {calories,protein,calorieMode}=goal
  edit('goals',{calories,protein,calorieMode},openSettings)
 }
 $('#weeklyGoals').onclick=()=>weeklyEditor(openSettings)
 $('#workouts').onclick=()=>!weekly&&!workoutPlans(indexLog).length?weeklyEditor(openSettings):manageWorkouts(openSettings)
 $('#manageMeals').onclick=()=>manageMeals()
 $('#openData').onclick=openData
 $('#iconOptions').onclick=iconOptions
}
$('#settings').onclick=openSettings
function manageMeals(search='',position=0){
 const meals=favorites().sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}))
 settingsPage('Saved Meals',`
  ${meals.length>5?'<input type="search" id="mealSearch" aria-label="Search saved meals" placeholder="Search meals" autocomplete="off">':''}
  <div class="group mealLibrary" id="library"></div>`,
  '<button type="button" id="newFavorite" aria-label="Add saved meal">'+icon('plus',23)+'</button>')
 const list=$('#library')
 if($('#mealSearch'))$('#mealSearch').value=search
 function returnToList(){
  const query=$('#mealSearch')?.value||''
  const scroll=dialog.scrollTop
  return ()=>manageMeals(query,scroll)
 }
 function filter(){
  closeReveal()
  const query=$('#mealSearch')?.value.trim().toLowerCase()||''
  list.innerHTML=meals.filter(m=>m.name.toLowerCase().includes(query)).map(m=>
   `<button type="button" class="row" data-manage="${esc(m.id)}"><span class="grow">${esc(m.name)}<small>${esc(detail(m))}</small></span>${icon('next',15)}</button>`
  ).join('')||'<p class="empty">'+(query?'No matching meals':'Tap + to save your first meal.')+'</p>'
 }
 if($('#mealSearch'))$('#mealSearch').oninput=filter
 list.onclick=e=>{
  const meal=indexLog.byId.get(e.target.closest('button')?.dataset.manage)
  if(meal)edit('saved',meal,returnToList())
 }
 $('#newFavorite').onclick=()=>edit('saved',{},manageMeals)
 filter()
 dialog.scrollTop=position
}
async function exportData(){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify({entries:await read('entries')})],{type:'application/json'}))
  link.download='stride-'+localDay()+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
function openData(){
 settingsPage('Data &amp; Backups',`
  <div class="prefGroup">
   ${preference('backup','Export Data','exportFile')}
   ${preference('chooseImport','Import Data','importFile')}
  </div>
  <input type="file" accept=".json,application/json" hidden id="file">
  <p class="prefFooter">Export your full log as JSON, including edit and deletion history. Import a Stride backup to add missing entries.</p>
  <h3>Storage</h3>
  <p class="prefFooter">${onMac?'Entries save in this browser and copy to this Mac while your local server runs.':'Your log stays on this device for offline use and syncs with your account. Sign out to remove the local copy.'}</p>`)
 $('#chooseImport').onclick=()=>$('#file').click()
 $('#backup').onclick=exportData
 $('#file').onchange=async e=>{
  try{
   const known=new Set((await read('entries')).map(r=>r.id))
   const items=migrate(JSON.parse(await e.target.files[0].text())).filter(x=>!known.has(x.id))
   if(!items.length)return notice('No new entries.')
   if(await ask('Import entries?',items.length+' new entries will be added.','Import')){await save(items);dialog.close();say('Imported '+items.length)}
  }catch(err){notice('Import failed. '+err.message)}
 }
}
async function restoreDraft(){
 try{
  const draft=JSON.parse(localStorage.getItem(draftKey)||'null')
  if(!draft)return
  const all=await read('entries')
  if(!all.some(r=>r.revision===draft.revision)){
   const last=active(all).find(r=>r.type===draft.type&&((draft.sessionId&&r.sessionId===draft.sessionId)||r.id===draft.previous||r.id===draft.sessionId))
   const record={...draft,id:uid()}
   if(!valid(record))throw Error()
   await write(last?[remove(last),record]:[record])
  }
  localStorage.removeItem(draftKey)
 }catch{say('Unable to restore workout draft. Check device storage.')}
}
await restoreDraft()
{
 const initial=await read('entries')
 if(initial.some(r=>r.type==='dotSet')){
  indexLog.add(initial.filter(r=>r.type!=='dotSet'))
  indexLog.add(initial.filter(r=>r.type==='dotSet').sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id)))
 }else indexLog.add(initial)
}
render()
if(hosted&&(launchParams.has('confirm-delete')||launchParams.has('delete-failed')))await finishDeletion()
if(!leaving)sync()
addEventListener('online',sync)
function refresh(){
 if(document.hidden)return
 const today=localDay()
 if(!dialog.open&&currentDay!==today){
  if(selectedDay===currentDay)selectedDay=today
  currentDay=today
  render()
 }
 sync()
}
document.addEventListener('visibilitychange',refresh)
setInterval(refresh,30000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(()=>canOpen=true).catch(()=>say('Offline launch unavailable'))
