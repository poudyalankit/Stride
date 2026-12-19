import {preferences,trigger} from './push-api.js'
import {createRemoteJWKSet,jwtVerify} from 'jose'
import stride from './dist/server/index.js'

const origin='https://stride.ankitpoudyal.com'
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const lifetime=30*86400
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'strict-origin-when-cross-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}
const respond=(body,status,extra={})=>new Response(body,{status,headers:{...headers,...extra}})
const id=()=>crypto.randomUUID()+crypto.randomUUID()
const cookie=(req,name)=>req.headers.get('cookie')?.split(/; */).find(x=>x.startsWith(name+'='))?.slice(name.length+1)
const sessionCookie=(value,age=lifetime)=>`__Host-stride=${value}; Max-Age=${age}; Secure; HttpOnly; Path=/; SameSite=Lax`
const redirect=(location,extra={})=>respond(null,303,{Location:location,...extra})
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
function privacyPage(){
 const body=`<a href="/">‹ Stride Fitness</a>
  <h1>Privacy</h1><small>Updated December 19, 2026</small>
  <h2>Signing in</h2>
  <p>Stride Fitness uses Google to verify your identity. Stride checks your verified email and uses your Google account identifier to keep your log separate from other accounts. A cookie keeps this browser signed in.</p>
  <h2>Your log</h2>
  <p>Stride stores the information you enter, including workouts, meals, body weight, goals and notes. It saves a copy on this device so you can log offline and syncs it to a database hosted by Cloudflare. Other Stride users cannot browse your log. The service operator has administrative access to the database. Your log is not end-to-end encrypted.</p>
  <p>Only use Stride on a trusted device. Anyone using your signed-in browser can see its log. Sign out from Settings while online to remove the offline copy from this browser. Keep downloaded backups private.</p>
  <h2>Optional reminders</h2>
  <p>If enabled, Stride stores a push subscription, time zone and reminder check times. The paired Shortcut sends a private key and random timing choices. Stride checks your synced log and sends encrypted notifications through your browser’s push service. Your progress may appear on the Lock Screen. You can turn reminders off in Settings.</p>
  <h2>Export and deletion</h2>
  <p>Use Settings → Data &amp; Backups to export your data. Deleting an entry removes it from the visible log. The sync history retains previous versions and deletion records, which are included in exports. Signing out does not delete your cloud log.</p>
  <p>To delete your account, open Settings → Delete Account. Verify the same Google account and confirm. This permanently removes your Stride log, edit history, workout templates, reminder settings and sessions from the active database and clears this browser’s copy. Signing up again starts a new log. Downloaded backups and offline copies on other devices must be cleared separately. This does not delete your Google account.</p>
  <p>For help with deletion or privacy, contact <a href="mailto:stride@ankitpoudyal.com">stride@ankitpoudyal.com</a>. Do not send your password, private reminder key or fitness log.</p>`
 return respond(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Privacy · Stride Fitness</title><link rel="stylesheet" href="/welcome.css"><link rel="icon" href="/icon.svg"></head>
 <body class="login info"><article>${body}</article></body></html>`,200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"})
}
function loginPage(client,failed,nonce=id(),deleted=false){
 const verifying=nonce.startsWith('delete-')
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in to Stride</title>
 <link rel="stylesheet" href="/welcome.css"><link rel="icon" href="/icon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
 <script src="https://accounts.google.com/gsi/client" async defer></script></head>
 <body class="login"><main class="group"><img src="/icon.svg" alt="" width="62" height="62"><h1>${deleted?'Account deleted':verifying?'Verify your account':'Stride'}</h1>
 <p>${deleted?'Your Stride account was deleted. Signing in again creates an empty log.':verifying?'Choose the Google account you use for Stride. You’ll confirm deletion in the next step.':failed?'Sign-in failed. Try again with a verified Google account.':'Track workouts, meals, and weight in one place. Sync across your devices.'}</p>
 <div id="g_id_onload" data-client_id="${client}" data-ux_mode="redirect" data-login_uri="${origin}/auth/google" data-auto_prompt="false" data-nonce="${nonce}"></div>
 <div class="g_id_signin" data-type="standard" data-theme="filled_blue" data-shape="pill" data-size="large"></div>
 ${verifying?'<a href="/">Cancel</a>':'<small>Use a trusted device. Your log stays available offline until you sign out.</small>'}<small><a href="/privacy">Privacy</a> · <a href="mailto:stride@ankitpoudyal.com">Support</a></small></main></body></html>`
 return respond(html,200,{'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; object-src 'none'; base-uri 'none'",
  'Set-Cookie':`__Host-nonce=${nonce}; Secure; HttpOnly; SameSite=None; Path=/; Max-Age=600`})
}
async function signIn(req,db,client,verifyKeys,allowNew){
 const nonce=cookie(req,'__Host-nonce')
 const verifying=nonce?.startsWith('delete-')
 const fail=()=>redirect(verifying?'/?delete-failed=1':'/signin?failed')
 if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail()
 const form=await req.formData().catch(()=>null)
 if(!form)return fail()
 const csrf=cookie(req,'g_csrf_token')
 if(!csrf||csrf!==form.get('g_csrf_token')||!/^(delete-)?[a-f0-9-]{72}$/.test(nonce||''))return fail()
 let claims
 try{
  const result=await jwtVerify(form.get('credential'),verifyKeys,{
   issuer:['https://accounts.google.com','accounts.google.com'],audience:client,
   algorithms:['RS256'],requiredClaims:['sub','exp','iat','email','nonce'],maxTokenAge:'10m'
  })
  claims=result.payload
 }catch{return fail()}
 if(claims.nonce!==nonce||claims.email_verified!==true||typeof claims.email!=='string'||
    typeof claims.sub!=='string'||!/^[-a-zA-Z0-9_]{1,255}$/.test(claims.sub))return fail()
 if(verifying){
  // A Google redirect may omit the Lax session cookie. Bind the nonce to the
  // original signed-in session and require that cookie on the final POST.
  const now=Date.now()
  const result=await db.prepare(`UPDATE deletion_checks SET verified=1,expires=?
    WHERE challenge=? AND verified=0 AND expires>? AND session IN
    (SELECT digest FROM sessions WHERE subject=? AND expires>?)`)
    .bind(now+300000,await digest(nonce),now,claims.sub,now).run()
  if(!result.meta.changes)return fail()
  return redirect('/?confirm-delete=1',{'Set-Cookie':'__Host-nonce=; Max-Age=0; Secure; HttpOnly; Path=/; SameSite=None'})
 }
 if(!allowNew&&!await db.prepare('SELECT 1 FROM owner_identity WHERE singleton=1 AND subject=?').bind(claims.sub).first())return fail()
 // A shared browser must finish signing out before changing identities.
 const current=cookie(req,'__Host-stride')
 if(current){
  const prior=await db.prepare('SELECT subject FROM sessions WHERE digest=? AND expires>?').bind(await digest(current),Date.now()).first()
  if(prior&&prior.subject!==claims.sub)return respond('This browser is already signed in. Sign out of Stride before switching accounts.',409)
  if(prior)return redirect('/?login=1')
 }
 const token=id(),now=Date.now()
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO account_profiles(subject,profile) VALUES(?,?)').bind(claims.sub,id().replaceAll('-','')),
  db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
  db.prepare('INSERT INTO sessions(digest,subject,expires) VALUES(?,?,?)').bind(await digest(token),claims.sub,now+lifetime*1000)
 ])
 const response=redirect('/?login=1',{'Set-Cookie':sessionCookie(token)})
 response.headers.append('Set-Cookie','__Host-nonce=; Max-Age=0; Secure; HttpOnly; Path=/; SameSite=None')
 return response
}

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
 if(path==='/app.js'&&url.searchParams.has('login')){
  asset=respond((await asset.text()).replace('./common.js','./common.js?login=1'),200,{'Content-Type':'text/javascript; charset=utf-8'})
 }
 asset.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'")
 asset.headers.set('X-Frame-Options','DENY')
 return asset
}
export default {fetch:(req,env)=>handle(req,env)}
