import {runTimes,runClock} from '../../shared/common.js'
import {editor,field,root} from '../components/ui.js'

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


export {runForm,bindRun}
