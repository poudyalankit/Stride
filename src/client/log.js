import {LogIndex,localDay,runDetail} from '../shared/common.js'
import {uid,esc} from './components/ui.js'
import {icon} from './components/icons.js'

const selection={day:localDay(),lift:null}
const labels={meal:'Meal',weight:'Weight',liftA:'Workout A',liftB:'Workout B',run:'Run',goals:'Goals',saved:'Saved meal'}
const templates=Object.assign(Object.create(null),{liftA:true,liftB:true})
const indexLog=new LogIndex()
const favorites=()=>indexLog.group('saved')
const goals=()=>indexLog.latest('goals',selection.day)||{}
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
const base=type=>({type,day:selection.day,time:Date.now(),id:uid()})
const remove=x=>({...base('remove'),target:x.id})

export {selection,indexLog,labels,templates,base,remove,favorites,goals,fmt,setCount,detail,item}
