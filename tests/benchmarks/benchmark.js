import {active, LogIndex} from '../../src/shared/common.js'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'

// The same daily, weekly, goal and favorites data used by the original dashboard.
const dates=Array.from({length:1825},(_,i)=>new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10))
const data=dates.flatMap((day,i)=>['meal','meal','meal','weight',i%2?'liftA':'run'].map((type,k)=>({id:String(i*5+k),day,time:i*5+k,type})))
data.push({id:'goal',day:dates[0],type:'goals',time:0},{id:'favorite',type:'saved',day:dates[0],time:1})
const rows=active(data),index=new LogIndex()
index.add(rows)
function previous(i){
 const date=dates[i],start=dates[i-i%7],end=dates[i-i%7+7]
 return [rows.filter(x=>x.day===date&&x.type!=='saved'),rows.filter(x=>x.day>=start&&x.day<end),
  rows.filter(x=>x.type==='goals'&&x.day<=date).sort((a,b)=>b.day.localeCompare(a.day))[0],rows.filter(x=>x.type==='saved')]
}
function current(i){
 const date=dates[i],week=[]
 for(let j=i-i%7;j<i-i%7+7;j++)week.push(...index.day(dates[j]))
 return [index.day(date),week.sort((a,b)=>b.time-a.time),index.latest('goals',date),index.group('saved')]
}
for(let i=1400;i<1490;i++)assert.deepEqual(current(i),previous(i))
function run(fn,n){
 const start=performance.now()
 for(let i=0;i<n;i++)fn(1400+i%90)
 return (performance.now()-start)/n
}
function median(fn,n){
 return Array.from({length:9},()=>run(fn,n)).sort((a,b)=>a-b)[4]
}
const before=median(previous,100),after=median(current,100)
console.log(data.length,'events. Median ms per dashboard data selection', {before,after,speedup:before/after})
function full(i){return active([...data,{id:'new'+i,type:'weight',time:10000+i,day:dates.at(-1)}])}
function incremental(i){index.add([{id:'new'+i,type:'weight',time:10000+i,day:dates.at(-1)}])}
const oldTime=median(full,30)
let count=0
const newTime=median(()=>incremental(count++),30)
console.log('Median ms updating in-memory history after adding a log',{oldTime,newTime,speedup:oldTime/newTime})
