import {$} from '../components/ui.js'

export function createIconOptions(settingsPage){
 function iconOptions(){
  settingsPage('App Icon',`<div class="prefGroup iconChoice"><img src="/apple-touch-icon.png" width="72" height="72" alt="Blue Stride icon"><div class="grow">Original Blue<small>Stride’s default icon</small></div></div>
  <p class="prefFooter">iOS controls Home Screen colors. To keep icons light while your phone is in Dark Mode, touch and hold the Home Screen, then choose Edit → Customize → Default or Light. This affects all icons.</p>
  <h3>Custom Shortcut</h3>
  <div class="prefGroup"><button type="button" id="saveBlue">Save Blue Icon</button></div>
  <p class="prefFooter">For a separate launcher, use Open URLs in Shortcuts with https://stride.ankitpoudyal.com. Choose Add to Home Screen, tap the icon and choose the saved image. This may open Safari. Keep Stride installed for reminders.</p>
  <p class="prefFooter" role="status" id="iconResult"></p>`)
  const save=$('#saveBlue'),result=$('#iconResult')
  const file=fetch('/icon-512.png').then(r=>r.ok?r.blob():null).then(b=>b&&new File([b],'Stride.png',{type:'image/png'})).catch(()=>null)
  save.onclick=async()=>{
   const png=await file
   if(!png){result.textContent='Connect to the internet and try again.';return}
   try{
    if(navigator.canShare?.({files:[png]}))await navigator.share({files:[png]})
    else{
     const link=document.createElement('a')
     link.download='Stride.png'
     link.href=URL.createObjectURL(png)
     link.click()
     setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    }
   }catch(err){if(err.name!=='AbortError')result.textContent='Unable to save the icon.'}
  }
 }

 return {iconOptions}
}
