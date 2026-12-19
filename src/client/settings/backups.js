import {localDay,migrate} from '../../shared/common.js'
import {$,notice,ask,dialog,say} from '../components/ui.js'

export function createBackups({read,save,settingsPage,preference,onMac}){
 async function exportData(){
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify({entries:await read('entries')})],{type:'application/json'}))
   link.download='stride-'+localDay()+'.json'
   link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  }
 function openData(){
  settingsPage('Data &amp; Backups',`
   <div class="prefGroup">
    ${preference('backup','Export Data','exportFile')}
    ${preference('chooseImport','Import Data','importFile')}
   </div>
   <input type="file" accept=".json,application/json" hidden id="file">
   <p class="prefFooter">Export your full log as JSON, including edit and deletion history. Import a Stride backup to add missing entries.</p>
   <h3>Storage</h3>
   <p class="prefFooter">${onMac?'Entries save in this browser and copy to this Mac while your local server runs.':'Your log stays on this device for offline use and syncs with your account. Sign out to remove the local copy.'}</p>`)
  $('#chooseImport').onclick=()=>$('#file').click()
  $('#backup').onclick=exportData
  $('#file').onchange=async e=>{
   try{
    const known=new Set((await read('entries')).map(r=>r.id))
    const items=migrate(JSON.parse(await e.target.files[0].text())).filter(x=>!known.has(x.id))
    if(!items.length)return notice('No new entries.')
    if(await ask('Import entries?',items.length+' new entries will be added.','Import')){await save(items);dialog.close();say('Imported '+items.length)}
   }catch(err){notice('Import failed. '+err.message)}
  }
 }
 return {openData,exportData}
}
