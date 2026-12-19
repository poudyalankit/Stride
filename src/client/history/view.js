import {historyDays} from '../../shared/common.js'
import {$,esc,glide} from '../components/ui.js'
import {icon} from '../components/icons.js'
import {indexLog,labels,detail,fmt,templates,item} from '../log.js'

export function createHistory({tab,render,visitDay}){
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
 $('#historyLink').onclick=()=>showHistory(historyMode)
 $('#homeLink').onclick=closeHistory
 $('#historyTabs').onclick=e=>{
  const mode=e.target.closest('button')?.dataset.history
  if(mode&&mode!==historyMode)showHistory(mode)
 }
 $('#records').onclick=e=>{
  const day=e.target.closest('button')?.dataset.visit
  if(day){visitDay(day);closeHistory()}
 }
 $('#older').onclick=()=>{historyLimit+=20;renderHistory()}
 return {historyPage,renderHistory,closeHistory}
}
