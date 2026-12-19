import {preferences,trigger} from './push-api.js'
import stride from './sync.js'
import {origin,keys,lifetime,respond,id,cookie,sessionCookie,redirect,digest,signIn} from './auth.js'
import {privacyPage,loginPage} from './pages.js'

export async function handle(req,env,verifyKeys=keys){
 const url=new URL(req.url),path=url.pathname
 if(url.origin!==origin)return respond('Use stride.ankitpoudyal.com',404)
 const db=env.DB,client=env.GOOGLE_CLIENT_ID
 if(!db||!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(client||''))return respond('Stride sign-in is being set up.',503)
 if(path==='/privacy'&&req.method==='GET')return privacyPage()
 if(req.method==='GET'&&(path==='/about'||(path==='/'&&!cookie(req,'__Host-stride'))))return loginPage(client,false)
 if(path==='/signin'&&req.method==='GET')return loginPage(client,url.searchParams.has('failed'),undefined,url.searchParams.has('deleted'))
 if(path==='/auth/google'&&req.method==='POST')return signIn(req,db,client,verifyKeys,env.STRIDE_SIGNUPS==='open')
 if(path==='/api/reminders'&&req.method==='POST')return trigger(req,env)
 if(path==='/auth/verify-delete'&&req.method==='GET'){
  const hash=await digest(cookie(req,'__Host-stride')||'')
  const nonce='delete-'+id(),now=Date.now()
  const result=await db.prepare(`INSERT OR REPLACE INTO deletion_checks(session,challenge,expires)
   SELECT digest,?,? FROM sessions WHERE digest=? AND expires>?`).bind(await digest(nonce),now+600000,hash,now).run()
  return result.meta.changes?loginPage(client,false,nonce):redirect('/signin')
 }
 if(path==='/auth/delete'||path==='/api/notification-settings'||path==='/sync'||path==='/auth/session'||path==='/auth/logout'){
  if(req.method!=='POST'||req.headers.get('origin')!==origin)return respond(null,403)
  const token=cookie(req,'__Host-stride')
  if(!/^[a-f0-9-]{72}$/.test(token||''))return respond(null,401)
  const hash=await digest(token)
  const session=await db.prepare('SELECT s.subject,s.expires,p.profile FROM sessions s LEFT JOIN account_profiles p ON p.subject=s.subject WHERE s.digest=? AND s.expires>?').bind(hash,Date.now()).first()
  if(!session)return respond(null,401)
  const profile=session.profile||await digest('stride-profile:'+session.subject)
  if(path!=='/auth/session'&&req.headers.get('X-Stride-Profile')!==profile)return respond(null,409)
  if(path==='/auth/delete'){
   if(req.headers.get('X-Stride-Confirm')==='CANCEL'){
    await db.prepare('DELETE FROM deletion_checks WHERE session=?').bind(hash).run()
    return respond(null,204)
   }
   if(req.headers.get('X-Stride-Confirm')!=='DELETE')return respond(null,400)
   // Recheck the proof inside the same transaction as every delete. Dropping
   // sessions last cascades to reminders, Shortcut credentials and proofs.
   const now=Date.now()
   const target=`(SELECT s.subject FROM sessions s JOIN deletion_checks d ON d.session=s.digest
     WHERE s.digest=? AND s.expires>? AND d.verified=1 AND d.expires>?)`
   const erase=sql=>db.prepare(sql+target).bind(hash,now,now)
   const results=await db.batch([
    erase('DELETE FROM entries WHERE owner='),
    erase('DELETE FROM owner_identity WHERE subject='),
    erase('DELETE FROM account_profiles WHERE subject='),
    erase('DELETE FROM sessions WHERE subject=')
   ])
   if(!results[3].meta.changes)return respond(null,403)
   return respond(null,204,{'Set-Cookie':sessionCookie('',0)})
  }
  if(path==='/auth/logout'){
   await db.prepare('DELETE FROM sessions WHERE digest=?').bind(hash).run()
   return respond(null,204,{'Set-Cookie':sessionCookie('',0)})
  }
  // Only the previously pinned account may reuse this device's original datastore.
  const legacy=path==='/auth/session'&&await db.prepare('SELECT 1 FROM owner_identity WHERE singleton=1 AND subject=?').bind(session.subject).first()
  const response=path==='/api/notification-settings'?await preferences(req,env,hash):path==='/auth/session'?respond(null,204,{'X-Stride-Profile':profile,'X-Stride-Legacy':legacy?'yes':'no'}):await stride.fetch(req,{DB:db,sessionHash:hash,user:session.subject})
  if(session.expires-Date.now()<lifetime*500){
   await db.prepare('UPDATE sessions SET expires=? WHERE digest=?').bind(Date.now()+lifetime*1000,hash).run()
   response.headers.set('Set-Cookie',sessionCookie(token))
  }
  return response
 }
 if(req.method!=='GET'||!['/Stride-Check.shortcut','/Stride-Random.shortcut','/','/index.html','/app.js','/style.css','/welcome.css','/manifest.webmanifest','/common.js','/sw.js','/icon.svg','/apple-touch-icon.png','/icon-192.png','/icon-512.png'].includes(path))return respond(null,404)
 let asset=await stride.fetch(req,env)
 // Bypass pre-account offline shells immediately after a new login.
 if(path==='/'&&url.searchParams.has('login')){
  asset=respond((await asset.text()).replaceAll('/app.js','/app.js?login=1').replaceAll('/style.css','/style.css?login=1'),200,{'Content-Type':'text/html; charset=utf-8'})
 }
 asset.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'")
 asset.headers.set('X-Frame-Options','DENY')
 return asset
}
export default {fetch:(req,env)=>handle(req,env)}
