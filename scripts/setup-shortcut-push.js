// First install only. Replacing these keys invalidates existing subscriptions.
import {spawnSync} from 'node:child_process'
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')
const {d:privateKey}=await crypto.subtle.exportKey('jwk',pair.privateKey)
const input=JSON.stringify({publicKey,privateKey,subject:'https://stride.ankitpoudyal.com'})
const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','pages','secret','put','STRIDE_PUSH','--project-name','stride-ankitpoudyal'],{input,stdio:['pipe','inherit','inherit']})
if(result.status!==0)throw Error('Could not store the Cloudflare secret')
