import {$,editor,dialog,esc,uid,notice,ask,glide,swipe} from '../components/ui.js'
import {icon} from '../components/icons.js'
import {indexLog,selection,base,remove,labels,setCount} from '../log.js'

export function createLiftEditor({save,render,draftKey,positionKey}){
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
   selection.lift=null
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

 return {startLift}
}
