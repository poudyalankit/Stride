import {$,dialog,setText} from './ui.js'
import {icon} from './icons.js'
import {indexLog,item,templates,labels,detail} from '../log.js'

export function createDailyLog({deleteEntry,manageMeals,settingsPageRoot,openSettings}){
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
 return {renderLog,closeReveal}
}
