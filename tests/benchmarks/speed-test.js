import {LogIndex,historyDays} from '../../src/shared/common.js'
import assert from 'node:assert/strict'
const days=Array.from({length:1825},(_,i)=>new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10))
const rows=days.flatMap((day,i)=>['meal','meal','meal','weight',i%2?'liftA':'liftB'].map((type,k)=>({id:String(i*5+k),day,time:i*5+k,type,calories:500,protein:20})))
rows.push({id:'goal',type:'goals',day:days[0],time:1})
const current=new LogIndex()
current.add(rows)
const dayLoad=i=>{
 const date=days[1400+i%90]
 return [current.latest('goals',date),current.latest('liftA',date),current.latest('liftB',date),...days.slice(1400+i%90,1407+i%90).map(d=>current.day(d))]
}
function median(fn,n){
 const runs=[]
 for(let k=0;k<10;k++){
  let sum=0
  const start=performance.now()
  for(let i=0;i<n;i++)sum+=fn(i).length
  runs.push((performance.now()-start)/n)
  assert(sum>0)
 }
 return runs.slice(1).sort((a,b)=>a-b)[4]
}
const page=i=>historyDays(current,['nutrition','weight','workouts'][i%3],20).days
console.log(rows.length,'entries. Median microseconds per repeated lookup', {dashboard:1000*median(dayLoad,1000),history:1000*median(page,150)})
let prior=rows.at(-5).id,seq=rows.length
function editHistory(){
 const id='edit-'+(++seq),day=days.at(-1)
 current.add([{type:'remove',target:prior,id:'delete-'+seq,day,time:seq},{type:'meal',day,id,time:seq,calories:seq,protein:10}])
 prior=id
 const result=historyDays(current,'nutrition',20).days
 assert.equal(result[0].totals.calories,1000+seq)
 return result
}
console.log('Median microseconds per meal edit and history lookup',1000*median(editHistory,100))
