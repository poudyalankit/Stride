import {createRemoteJWKSet,jwtVerify} from 'jose'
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

export {origin,keys,lifetime,respond,id,cookie,sessionCookie,redirect,digest,signIn}
