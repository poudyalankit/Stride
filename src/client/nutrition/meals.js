import {$,dialog,esc,notice,say} from '../components/ui.js'
import {icon} from '../components/icons.js'
import {show} from '../components/sheets.js'
import {base,detail,favorites,indexLog,item} from '../log.js'

export function createMeals({save,settingsPage,closeReveal,edit}){
 $('#meals').onclick=()=>{
  show('Saved Meals','<div class="group">'+(favorites().map(x=>item(x,'log')).join('')||'<p class="empty">No saved meals yet</p>')+'</div><div class="buttons"><button type="button" data-new="saved">Save a meal</button></div>')
 }
 let logging=false
 async function log(x){
  if(logging)return
  logging=true
  try{
   await save([{...x,...base('meal')}])
   say('Logged '+x.name+' · '+detail(x))
  }catch(err){notice(err.message)}finally{logging=false}
 }
 function manageMeals(search='',position=0){
  const meals=favorites().sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}))
  settingsPage('Saved Meals',`
   ${meals.length>5?'<input type="search" id="mealSearch" aria-label="Search saved meals" placeholder="Search meals" autocomplete="off">':''}
   <div class="group mealLibrary" id="library"></div>`,
   '<button type="button" id="newFavorite" aria-label="Add saved meal">'+icon('plus',23)+'</button>')
  const list=$('#library')
  if($('#mealSearch'))$('#mealSearch').value=search
  function returnToList(){
   const query=$('#mealSearch')?.value||''
   const scroll=dialog.scrollTop
   return ()=>manageMeals(query,scroll)
  }
  function filter(){
   closeReveal()
   const query=$('#mealSearch')?.value.trim().toLowerCase()||''
   list.innerHTML=meals.filter(m=>m.name.toLowerCase().includes(query)).map(m=>
    `<button type="button" class="row" data-manage="${esc(m.id)}"><span class="grow">${esc(m.name)}<small>${esc(detail(m))}</small></span>${icon('next',15)}</button>`
   ).join('')||'<p class="empty">'+(query?'No matching meals':'Tap + to save your first meal.')+'</p>'
  }
  if($('#mealSearch'))$('#mealSearch').oninput=filter
  list.onclick=e=>{
   const meal=indexLog.byId.get(e.target.closest('button')?.dataset.manage)
   if(meal)edit('saved',meal,returnToList())
  }
  $('#newFavorite').onclick=()=>edit('saved',{},manageMeals)
  filter()
  dialog.scrollTop=position
 }
 return {manageMeals,log}
}
