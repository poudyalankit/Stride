import {$,dialog,editor,ask,notice,glide,say,reduceMotion} from './ui.js'
// Drag only from the sheet grip or title bar so vertical scrolling and
// text editing elsewhere keep the browser's native gesture handling.
let pull=null
editor.addEventListener('input',()=>{editor.dirty=true})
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
dialog.addEventListener('close',()=>{pull=null;dialog.style.translate='';editor.dirty=false})
dialog.addEventListener('click',e=>{
 if(e.target!==dialog)return
 const r=dialog.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismissSheet()
})
function show(title,html,submit,button='Save',onReturn){
 const leave=onReturn||(()=>dialog.close())
 editor.innerHTML=`<div class="entry">
  <div class="entryBar"><button type="button" id="close">${submit?'Cancel':'Done'}</button>
   <h2 id="sheetTitle">${title}</h2>${submit?'<button type="submit">'+button+'</button>':'<span></span>'}</div>
  ${html}</div>`
 editor.dirty=false
 $('#close').onclick=async()=>{
  if(editor.busy)return
  if(editor.dirty&&submit&&!await ask('Discard changes?','Your edits haven’t been saved.','Discard'))return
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

export {show}
