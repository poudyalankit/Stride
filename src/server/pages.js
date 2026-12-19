import {origin,respond,id} from './auth.js'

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

export {privacyPage,loginPage}
