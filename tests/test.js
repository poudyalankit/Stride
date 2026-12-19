import assert from 'node:assert/strict'
import {local} from '../scripts/local.js'
import worker from '../src/server/sync.js'
import {mealKey,active,migrate} from '../src/shared/common.js'
const db=local()
const call=(path,data,user='one')=>worker.fetch(new Request('https://example.org/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),{...db,user})
const pull=async(rows=[],user,cursor=0)=>(await call('sync',{rows,cursor},user)).json()
const day='2026-12-18', name='Chipotle bowl'
assert.equal(mealKey('I just had my normal Chipotle bowl.'),mealKey(name))
assert.notEqual(mealKey('I did not eat my Chipotle bowl'),mealKey(name))
assert.equal((await call('sync',{},'')).status,401)
const saved={type:'saved',name,day,id:'bowl',time:1,calories:750,protein:50}
await pull([saved])
assert.equal((await pull([saved])).rows.length,1)
assert.equal((await pull([],'two')).rows.length,0)
const meal={...saved,type:'meal',id:'first'}
await pull([meal])
await pull([meal])
assert.equal((await pull()).rows.length,2)
assert.equal((await pull([],undefined,1)).rows[0].protein,50)
assert.equal(active((await pull([{type:'remove',id:'del',time:3,day,target:'first'}])).rows).length,1)
assert.equal(migrate({workouts:[],foodLogs:[{date:0,id:'x',title:name}]})[0].time,978307200000)
console.log('Sync, isolation, migration, and saved meal checks passed')

const {LogIndex}=await import('../src/shared/common.js')
const index=new LogIndex()
const entry={id:'w',type:'liftA',day,time:5}
assert(index.add([entry]))
assert(!index.add([entry]))
assert.deepEqual(index.day(day),[entry])
assert(index.add([{type:'remove',target:'w'}]))
assert(!index.add([entry]))
assert.equal(index.latest('liftA',day),undefined)
assert.deepEqual(index.day(day),[])
assert.deepEqual(index.group('liftA'),[])
index.add([{type:'remove',target:'hidden'},{...entry,id:'hidden'}])
assert.deepEqual(index.day(day),[])
console.log('Incremental history checks passed')

const {monthDays,monthActivity}=await import('../src/shared/common.js')
assert.equal(monthDays('2024-02').days.length,29)
assert.equal(monthDays('2025-02').days.length,28)
assert.equal(monthDays('2026-12').offset,1)
assert.equal(monthDays('2026-12').days.at(-1),'2026-12-31')
const history=new LogIndex()
const event=(id,type,day,fields={})=>({id,type,day:'2026-12-'+day,time:1,...fields})
history.add([
 {id:'prev',type:'goals',day:'2026-11-25',time:0,protein:30,calories:800},
 event('m','meal','01',{protein:30,calories:800}),
 event('l','liftA','01',{exercises:[{sets:[{reps:5}]}]}),
 event('r','run','01'),
 event('empty','liftB','02',{exercises:[{sets:[{}]}]}),
 event('over','meal','03',{protein:40,calories:801}),
 event('missing','meal','04',{calories:700}),
 event('g','goals','05',{protein:50}),
 event('below','meal','05',{protein:35}),
 event('protein','meal','06',{protein:50}),
 event('cap','goals','07',{calories:800,calorieMode:'max'}),
 event('underCap','meal','07',{calories:799}),
 event('overCap','meal','08',{calories:801}),
 event('equalCap','meal','09',{calories:800}),
 event('under','meal','02',{calories:799,protein:30}),
])
const {cells}=monthActivity(history,'2026-12')
assert.deepEqual(cells[0],{date:'2026-12-01',lift:true,run:true,nutrition:true})
assert.equal(cells[1].lift,false)
assert.deepEqual(cells.slice(0,9).map(x=>x.nutrition),[true,false,true,false,false,true,true,false,true])
history.add([{type:'remove',target:'r'},{type:'remove',target:'m'}])
assert.deepEqual(monthActivity(history,'2026-12').cells[0],{date:'2026-12-01',lift:true,run:false,nutrition:false})
console.log('Calendar and historical goal checks passed')

import {historyDays} from '../src/shared/common.js'
const archive=new LogIndex()
archive.add([
 {id:'lift',type:'liftA',day:'2026-11-01',time:100},
 {id:'run',type:'run',day:'2026-12-01',time:2},
 {id:'old',type:'meal',day:'2026-12-01',time:1,calories:50},
 {id:'gone',type:'remove',target:'old'},
 {id:'meal1',type:'meal',day:'2026-12-01',time:3,calories:450,protein:20},
 {id:'meal2',type:'meal',day:'2026-12-01',time:4,calories:100,protein:5},
 {id:'meal3',type:'meal',day:'2026-11-30',time:5,calories:100},
 {id:'shortcut',type:'saved',day:'2026-11-30',time:6,calories:50}
])
assert.deepEqual(historyDays(archive,'workouts',20).days.map(d=>d.day),['2026-12-01','2026-11-01'])
assert.equal(historyDays(archive,'workouts',1).more,true)
const nutrition=historyDays(archive,'nutrition',20)
assert.deepEqual(nutrition.days.map(d=>d.totals),[{calories:550,protein:25},{calories:100,protein:null,partial:true}])
assert.deepEqual(nutrition.days[0].rows.map(x=>x.id),['meal2','meal1'])
console.log('History filters, calendar order, paging and totals passed')
import {runTimes,runClock,runDetail} from '../src/shared/common.js'
archive.add([{id:'w1',type:'weight',lb:165,day:'2026-11-01',time:3},{id:'w2',type:'weight',lb:163,day:'2026-12-02',time:1}])
assert.deepEqual(historyDays(archive,'weight',20).days.map(d=>d.rows[0].lb),[163,165])
assert.deepEqual(runTimes(2,'pace',8,15),{total:990,pace:495})
assert.deepEqual(runTimes(2,'total',16,30),{total:990,pace:495})
assert.equal(runTimes(2,'total',16,60),null)
assert.equal(runTimes(2,'pace',8.5,0),null)
assert.equal(runClock(539.8),'9:00')
assert.equal(runDetail({miles:2,minutes:16.5}),'2 mi · 16:30 · 8:15 /mi')
assert.equal(runDetail({minutes:61.25}),'61:15')
assert.equal(runDetail({miles:3.1}),'3.1 mi')
console.log('Weight history and run timing passed')
const updated=new LogIndex()
updated.add([{id:'first',day:'2026-12-10',type:'meal',calories:350,time:1}])
const beforeMeal=historyDays(updated,'nutrition',20)
assert.equal(updated.day('2026-12-10').length,1)
assert.equal(updated.latest('meal','2026-12-09'),undefined)
assert.equal(updated.latest('meal','2026-12-11').id,'first')
updated.add([{id:'new',day:'2026-12-10',type:'meal',calories:600,time:2},{type:'remove',target:'first'}])
assert.equal(updated.latest('meal','2026-12-10').id,'new')
assert.equal(updated.day('2026-12-10')[0].calories,600)
assert.notEqual(historyDays(updated,'nutrition',20),beforeMeal)
assert.equal(historyDays(updated,'nutrition',20).days[0].totals.calories,600)
updated.add([{type:'remove',target:'new'}])
assert.equal(updated.latest('meal','2026-12-10'),undefined)
assert.equal(historyDays(updated,'nutrition',20).days.length,0)
console.log('Cache invalidation for day, latest entry and history passed')

const {workoutPlans,valid}=await import('../src/shared/common.js')
const library=new LogIndex()
assert.deepEqual(workoutPlans(library),[])
const custom={type:'routine',key:'liftA',name:'Upper',order:0,moves:[{name:'Press',count:4}],day,time:1,id:'custom'}
assert(valid(custom))
assert(!valid({...custom,moves:[{name:'Press',count:0}]}))
const firstSession={type:'liftA',routineId:'liftA',day,time:2,id:'first-session',name:'Upper',exercises:[{name:'Press',sets:[{reps:5}]}]}
library.add([custom,firstSession])
library.add([{...custom,name:'Push',id:'rename',time:3}])
assert.equal(workoutPlans(library)[0].name,'Push')
assert.deepEqual(library.day(day),[firstSession])
library.add([{...custom,archived:true,id:'archive',time:4}])
assert.deepEqual(workoutPlans(library),[])
assert.deepEqual(library.day(day),[firstSession])
console.log('Template rotation, validation, archive and past workout preservation passed')

const bulk=Array.from({length:405},(_,i)=>({...saved,id:'bulk-'+i}))
for(let i=0;i<bulk.length;i+=40)await pull(bulk.slice(i,i+40),'bulk')
const firstPage=await pull([],'bulk')
assert.equal(firstPage.more,true)
const secondPage=await pull([],'bulk',firstPage.cursor)
assert.equal(secondPage.more,false)
assert.deepEqual(firstPage.rows.concat(secondPage.rows),bulk)
archive.add([{id:'move',type:'remove',target:'meal3'},{id:'moved',type:'meal',day:'2026-12-05',time:20,calories:120}])
assert.deepEqual(historyDays(archive,'nutrition',1).days.map(x=>x.day),['2026-12-05'])
assert.deepEqual(historyDays(archive,'nutrition',20).days.map(x=>x.day),['2026-12-05','2026-12-01'])
console.log('Multi-page sync and moved history entries passed')

const {weekStart}=await import('../src/shared/common.js')
assert.equal(weekStart('2027-01-03'),'2026-12-28')
assert.equal(weekStart('2027-01-04'),'2027-01-04')
const weekly={type:'weekly',id:'weekly',day:'2026-12-14',time:12,lifts:4,runs:2}
const weeklyLog=new LogIndex()
assert.equal(weeklyLog.latest('weekly',day),undefined)
assert(valid(weekly))
assert(valid({...weekly,lifts:0,runs:0}))
for(const lifts of [-1,2.5,100,'1',undefined])assert(!valid({...weekly,lifts}))
const synced=await pull([weekly,custom],'new-user')
weeklyLog.add(synced.rows)
assert.equal(workoutPlans(weeklyLog).length,1)
assert.deepEqual(weeklyLog.day(weekly.day),[])
assert.deepEqual(weeklyLog.latest('weekly',day),weekly)
weeklyLog.add([{...weekly,id:'changed',time:14,runs:1},{...weekly,id:'next',day:'2026-12-21',time:15,runs:3}])
assert.equal(weeklyLog.latest('weekly',day).runs,1)
assert.equal(weeklyLog.latest('weekly','2026-12-22').runs,3)
assert.equal((await pull([],'different-user')).rows.length,0)
console.log('Personal training setup, validation, weekly targets and sync isolation passed')
