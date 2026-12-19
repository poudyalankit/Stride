import {workoutPlans,weekStart,localDay} from '../../shared/common.js'
import {$,editor,dialog,esc,uid,field,notice,ask,glide} from '../components/ui.js'
import {icon} from '../components/icons.js'
import {show} from '../components/sheets.js'
import {indexLog,selection,templates,base} from '../log.js'

export function createPlans({save,render}){
 function chooseWorkout(){
  const routines=workoutPlans(indexLog)
  const ongoing=indexLog.day(selection.day).filter(x=>x.inProgress&&templates[x.type])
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
   selection.lift=key
   render()
  },'Save',back)
  const moves=$('#moves')
  $('.newPlan').onclick=()=>{
   editor.dirty=true
   moves.insertAdjacentHTML('beforeend',row())
   moves.lastElementChild.firstElementChild.focus()
  }
  moves.onclick=e=>{
   const button=e.target.closest('button')
   if(!button)return
   const r=button.parentElement
   editor.dirty=true
   if(button.hasAttribute('data-up')&&r.previousElementSibling){moves.insertBefore(r,r.previousElementSibling);glide(r)}
   if(button.hasAttribute('data-remove')&&moves.children.length>1)r.remove()
  }
  if(plan)$('#delete').onclick=async()=>{
   if(!await ask('Delete workout template?',plan.name+' will leave your rotation. Logged workouts will stay.'))return
   try{
    await save([{...base('routine'),key,archived:true}])
    selection.lift=null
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
 return {manageWorkouts,planEditor,weeklyEditor,currentTargets}
}
