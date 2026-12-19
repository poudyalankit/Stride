import {$,ask} from '../components/ui.js'

export function createReminders({accountHeaders,settingsPage}){
 async function testPush(button,action,endpoint){
  const feedback=button.nextElementSibling
  feedback.textContent='Sending test…'
  button.disabled=true
  let received,receipt
  const display=()=>{
   if(!receipt)return
   feedback.textContent=received===receipt.id?'Received on this device. Check Notification Center.':
    receipt.provider+' accepted the test ('+receipt.status+'). Check Notification Center.'
  }
  const listener=event=>{
   if(event.data?.type==='testDisplayed'){received=event.data.id;display()}
  }
  navigator.serviceWorker?.addEventListener('message',listener)
  try{
   const response=await fetch('/api/notification-settings',{method:'POST',headers:{...accountHeaders,'Content-Type':'application/json'},
    body:JSON.stringify({action,endpoint,zone:Intl.DateTimeFormat().resolvedOptions().timeZone}),signal:AbortSignal.timeout(20000)})
   const result=await response.json().catch(()=>({}))
   if(!response.ok||!result.id)throw Error(result.error||(response.status===401?'Sign in to test notifications.':'Test failed ('+response.status+').'))
   receipt=result
   display()
  }catch(error){feedback.textContent=error.message}
  finally{
   button.disabled=false
   setTimeout(()=>navigator.serviceWorker?.removeEventListener('message',listener),30000)
  }
 }
 async function phoneReminders(){
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone
  const remoteTest=standalone?'':'<div class="prefGroup"><button type="button" id="testApple">Send test to Apple device</button><p class="hint" role="status"></p></div>'
  function reminderPage(content){
   settingsPage('Reminders',content+remoteTest)
   if($('#testApple'))$('#testApple').onclick=e=>testPush(e.currentTarget,'testApple')
  }
  const supported='serviceWorker' in navigator&&'Notification' in window&&'PushManager' in window
  if(!supported||(!standalone&&/iPhone|iPad|iPod/.test(navigator.userAgent))){
   reminderPage('<p class="hint">On iPhone, add Stride to your Home Screen from Safari and open it there. Push requires iOS 16.4 or later.</p>')
   return
  }
  reminderPage(`<p class="hint">One nutrition reminder a day at most, plus one training reminder Friday through Sunday if you’re behind on lifts or runs. Checks use synced entries.</p>
  <div id="phoneSetup" class="phoneSetup"></div><p id="phoneStatus" class="hint" role="status">Checking this device…</p>`)
  const panel=$('#phoneSetup'),status=$('#phoneStatus')
  let reg,sub,info
  async function request(action){
   const response=await fetch('/api/notification-settings',{method:'POST',headers:{...accountHeaders,'Content-Type':'application/json'},
    body:JSON.stringify({action,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,endpoint:sub?.endpoint,subscription:action==='enable'?sub:undefined})})
   if(!response.ok)throw Error(response.status===401?'Sign in again to manage reminders.':'Could not update reminders. Reopen Settings and try again.')
   return response.json()
  }
  function bind(id,action){
   panel.querySelector('#'+id).onclick=async e=>{
    const b=e.currentTarget
    b.disabled=true
    try{await action()}catch(err){status.textContent=err.message}finally{b.disabled=false}
   }
  }
  async function renderPhone(){
   reg=await navigator.serviceWorker.ready
   sub=await reg.pushManager.getSubscription()
   info=await request('status')
   status.textContent=''
   if(!info.enabled){
    panel.innerHTML='<p class="hint">Stride sends the notifications. You’ll also need the free iPhone Shortcut below to trigger checks.</p><div class="buttons"><button type="button" id="allowPush" class="primary">Enable notifications</button></div>'
    bind('allowPush',async()=>{
     if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications for Stride in iPhone Settings.')
     const raw=atob(info.publicKey.replaceAll('-','+').replaceAll('_','/')+'=')
     const key=Uint8Array.from(raw,x=>x.charCodeAt(0))
     sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
     await request('enable')
     await renderPhone()
    })
    return
   }
   panel.innerHTML=`<h2>Delivery</h2><button type="button" id="pushTest">Send test notification</button><p class="hint" role="status"></p>
   <details class="scheduleGuide" ${info.paired?'':'open'}><summary>Connect Shortcuts</summary>
   <p class="hint">Copy a private key, then open the Shortcut and paste it when asked. Never share your configured Shortcut.</p>
   <button type="button" id="pairPhone">${info.paired?'Replace key':'Create key'}</button>
   <button hidden type="button" id="copyPhone">Copy private key</button>
   <a class="shortcutLink" href="/Stride-Random.shortcut" target="_blank" rel="noopener">Download Stride Random</a>
   <p class="hint">Run it once in Shortcuts and allow access to stride.ankitpoudyal.com. If the installer skips the question, paste the key into the first Text action.</p></details>
   <details class="scheduleGuide"><summary>Schedule checks</summary>
   <p class="hint">In Shortcuts → Automation → + → Time of Day, choose Daily and run Stride Random. Turn off Notify When Run.</p>
   <p class="hint">Set up six times: 1 PM, 2 PM, 3:30 PM, 6 PM, 7 PM and 8:30 PM. One afternoon and one evening time are picked at random. Goal details may appear on your Lock Screen.</p></details>
   <p class="hint" id="checked"></p>
   <button type="button" id="refreshPhone">Refresh status</button>
   <div><button type="button" class="danger" id="stopPhone">Turn off reminders</button></div>`
   panel.querySelector('#checked').textContent=info.checked?(info.random?'Random schedule · Last check: ':'Last check: ')+new Date(info.checked).toLocaleString():'No Shortcut check received yet.'
   bind('refreshPhone',renderPhone)
   panel.querySelector('#pushTest').onclick=e=>testPush(e.currentTarget,'test',sub.endpoint)
   bind('pairPhone',async()=>{
    if(info.paired&&!await ask('Replace the key?','Your previous Shortcut will stop working until you update it.','Replace'))return
    const {token}=await request('pair')
    info.paired=true
    panel.querySelector('#pairPhone').hidden=true
    const copy=panel.querySelector('#copyPhone')
    copy.hidden=false
    bind('copyPhone',async()=>{await navigator.clipboard.writeText(token);copy.textContent='Copied · Tap to copy again'})
   })
   bind('stopPhone',async()=>{
    await request('disable')
    await sub.unsubscribe().catch(()=>{})
    await renderPhone()
   })
  }
  try{await renderPhone()}catch(err){status.textContent=err.message}
 }

 return {phoneReminders}
}
