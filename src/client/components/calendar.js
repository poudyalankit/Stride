import {localDay,monthActivity} from '../../shared/common.js'
import {$,root,reduceMotion,glide,swipe} from './ui.js'
import {icon} from './icons.js'
import {selection,indexLog} from '../log.js'

export function createCalendar({render,historyPage}){
 const weekdayLabel=new Intl.DateTimeFormat('en-US',{weekday:'long'})
 const dateLabels=[false,true].map(year=>new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',...(year?{year:'numeric'}:{})}))
 const dateFull=new Intl.DateTimeFormat('en-US',{dateStyle:'full'})
 const dateShort=new Intl.DateTimeFormat('en-US',{weekday:'short'})
 const monthLabel=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'})
 let month=null
 const calendar=$('#calendar'),grid=$('#days'),toggle=$('#dateLabel')
 function renderCalendar(){
  const now=localDay()
  const key=selection.day+now+(month||'')
  if(!month&&grid.dataset.selection===key)return
  grid.dataset.selection=key
  const d=new Date(selection.day+'T12:00')
  const expanded=!!month
  $('#today').hidden=selection.day===now&&(!month||month===now.slice(0,7))
  $('#title').textContent=selection.day===now?'Today':weekdayLabel.format(d)
  toggle.innerHTML=dateLabels[Number(d.getFullYear()!==new Date().getFullYear())].format(d)+icon('down',16)
  toggle.setAttribute('aria-expanded',expanded)
  toggle.setAttribute('aria-label',dateFull.format(d)+(expanded?', show week':', show month'))
  calendar.classList.toggle('expanded',expanded)
  calendar.setAttribute('aria-label',expanded?'Month':'Week')
  $('#prev').setAttribute('aria-label',expanded?'Previous month':'Previous week')
  $('#next').setAttribute('aria-label',expanded?'Next month':'Next week')
  function button(date,extra='',marks='',description=''){
   const when=new Date(date+'T12:00')
   return `<button data-day="${date}" aria-label="${dateFull.format(when)}${description}" aria-pressed="${date===selection.day}" class="${date===now?'current':''}">${extra}<span>${when.getDate()}</span>${marks}</button>`
  }
  if(!expanded){
   d.setDate(d.getDate()-(d.getDay()+6)%7)
   const existing=grid.querySelector('[data-day="'+selection.day+'"]')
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
  month=month?null:selection.day.slice(0,7)
  renderCalendar()
 })
 function dateChange(date){
  const collapse=!!month
  month=null
  selection.lift=null
  const last=selection.day
  selection.day=date||localDay()
  render()
  if(!collapse&&last!==selection.day&&historyPage.hidden)glide($('#dashboard main'),last<selection.day?1:-1)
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
  const d=new Date(selection.day+'T12:00')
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

 function collapseMonth(){
  if(month){toggle.click();toggle.focus()}
 }
 function visitDay(day){
  selection.day=day
  selection.lift=null
  month=null
 }
 return {renderCalendar,collapseMonth,visitDay}
}
