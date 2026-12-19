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

const $=s=>document.querySelector(s), editor=$('#editor'), dialog=$('dialog')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const uid=()=>crypto.randomUUID()
let timer
function say(s){
 clearTimeout(timer)
 $('output').textContent=s
 $('output').hidden=false
 timer=setTimeout(()=>$('output').hidden=true,3800)
}
function setText(el,text){
 if(el.textContent!==text)el.textContent=text
}
// Keep the underlying editor and its unsaved values mounted while confirming.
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
function field(key,title,value='',type='number',extra=''){
 return `<label>${title}<input type="${type}" name="${key}" value="${esc(value)}" ${type==='number'?'min="0" step="any" inputmode="decimal"':''} ${extra}></label>`
}

export {$,editor,dialog,esc,uid,say,setText,ask,notice,field,glide,paintHTML,swipe,reduceMotion,root}
