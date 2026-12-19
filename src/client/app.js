import {createCalendar} from './components/calendar.js'
import {createDailyLog} from './components/daily-log.js'
import {weekStart,isLift,workoutPlans,mealKey,localDay,valid,active,meetsGoal} from '../shared/common.js'
import {$,editor,dialog,esc,uid,say,setText,ask,notice,field,glide,paintHTML} from './components/ui.js'
import {icon} from './components/icons.js'
import {show} from './components/sheets.js'
import {selection,indexLog,labels,templates,base,remove,favorites,goals,fmt,detail} from './log.js'
import {openStorage} from './storage.js'
import {createPlans} from './workouts/plans.js'
import {createLiftEditor} from './workouts/session.js'
import {runForm,bindRun} from './workouts/run.js'
import {createHistory} from './history/view.js'
import {createMeals} from './nutrition/meals.js'
import {createReminders} from './settings/reminders.js'
import {createBackups} from './settings/backups.js'
import {createIconOptions} from './settings/icon.js'

const onMac=location.hostname==='127.0.0.1'
const hosted=location.hostname==='stride.ankitpoudyal.com'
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
let syncAgain=false,syncing=false,canOpen=false
let currentDay=localDay()
const {db,read,write}=await openStorage(storageName)
const {startLift}=createLiftEditor({save,render,draftKey,positionKey})
const {manageWorkouts,planEditor,weeklyEditor,currentTargets}=createPlans({save,render})
const {openData,exportData}=createBackups({read,save,settingsPage,preference,onMac})
const {phoneReminders}=createReminders({accountHeaders,settingsPage})
const {iconOptions}=createIconOptions(settingsPage)
const {historyPage,renderHistory,closeHistory}=createHistory({tab,render,visitDay:day=>visitDay(day)})
const {renderCalendar,collapseMonth,visitDay}=createCalendar({render,historyPage})
const settingsPageRoot=$('#settingsPage')
const {renderLog,closeReveal}=createDailyLog({deleteEntry,manageMeals:(...args)=>manageMeals(...args),settingsPageRoot,openSettings})
const {manageMeals,log}=createMeals({save,settingsPage,closeReveal,edit})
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
for(const key of ['prev','next'])$('#'+key).innerHTML=icon(key,18)
for(const b of document.querySelectorAll('#dock button'))b.insertAdjacentHTML('afterbegin',icon(b.id==='homeLink'?'pulse':b.id,23))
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
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||$('dialog[open]')||e.key!=='Escape')return
 if(!historyPage.hidden||!settingsPageRoot.hidden)closeHistory()
 else collapseMonth()
})
async function deleteEntry(x,done){
 const saved=x.type==='saved'
 const title=saved?'Delete saved meal?':templates[x.type]?'Delete workout?':'Delete '+labels[x.type].toLowerCase()+'?'
 const context=saved?x.name+' will be removed from Saved Meals. Your past logs will stay.':
  (x.name||labels[x.type])+' · '+detail(x)+' · '+new Intl.DateTimeFormat("en-US",{dateStyle:"full"}).format(new Date(x.day+'T12:00'))
 if(!await ask(title,context))return
 try{
  if(indexLog.byId.has(x.id))await save([remove(x)])
  done?.()
 }catch{say('Couldn’t delete entry. Try again.')}
}

function render(){
 if(dialog.open&&dialog.classList.contains('lift'))return
 if(!historyPage.hidden){renderHistory();return}
 if(!settingsPageRoot.hidden&&!dialog.open)openSettings()
 renderCalendar()
 const today=indexLog.day(selection.day)
 const meal=today.filter(x=>x.type==='meal'),goal=goals()
 const monday=weekStart(selection.day)
 const d=new Date(monday+'T12:00')
 let lifts=0,runs=0
 for(let i=0;i<7;i++){
  for(const row of indexLog.dates.get(localDay(d))||[]){
   if(isLift(row))lifts++
   if(row.type==='run')runs++
  }
  d.setDate(d.getDate()+1)
 }
 const latest=['liftA','liftB'].map(t=>indexLog.latest(t,selection.day)).filter(Boolean).sort((a,b)=>b.day.localeCompare(a.day)||b.time-a.time)[0]
 const ongoing=today.find(x=>templates[x.type]&&x.inProgress)
 const plans=workoutPlans(indexLog)
 const last=plans.findIndex(p=>p.key===(latest?.routineId||latest?.type))
 const plan=plans.find(p=>p.key===(selection.lift||ongoing?.routineId||ongoing?.type))||(plans.length?plans[(last+1)%plans.length]:null)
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
function setGoals(){
 const {calories,protein,calorieMode}=goals()
 edit('goals',{calories,protein,calorieMode})
}
$('#targets').onclick=setGoals
$('#status').onclick=()=>sessionExpired?location.assign('/signin'):sync()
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
  const r={...x,...base(type),day:x.day||selection.day},changes=x.id?[remove(x)]:[]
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
document.onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const {edit:id,log:entry,new:type}=b.dataset
 if(b.dataset.select){
  selection.lift=b.dataset.select
  dialog.close()
  render()
  return
 }
 if(type)edit(type)
 if(id){const x=indexLog.byId.get(id);if(x)edit(x.type,x)}
 if(entry){if(dialog.open)dialog.close();log(indexLog.byId.get(entry))}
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
  if(selection.day===currentDay)selection.day=today
  currentDay=today
  render()
 }
 sync()
}
document.addEventListener('visibilitychange',refresh)
setInterval(refresh,30000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(()=>canOpen=true).catch(()=>say('Offline launch unavailable'))
