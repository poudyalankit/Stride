import {readFileSync as read, mkdirSync, writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const assets = {'Stride-Random.shortcut':read('Stride Random.shortcut','base64'),'Stride-Check.shortcut':read('Stride Check.shortcut','base64')}
for(const file of ['apple-touch-icon.png','icon-192.png','icon-512.png']){
 assets[file]=read(file,'base64')
}
for(const file of ['index.html','app.js','style.css','welcome.css','manifest.webmanifest','icon.svg','common.js','sw.js']){
  assets[file]=(file.endsWith('.css')?read('base.css','utf8'):'')+read(file,'utf8')
}
if(process.env.STRIDE_MINIFY==='1'){
 const {transformSync}=await import('esbuild')
 for(const file of ['app.js','common.js','sw.js','style.css','welcome.css']){
  const loader=file.endsWith('.css')?'css':'js'
  assets[file]=transformSync(assets[file],{loader,target:['safari16','es2022'],minify:true}).code
 }
}
assets['sw.js']=assets['sw.js'].replace('BUILD_ID',createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,12))
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js','const assets='+JSON.stringify(assets)+';\n'+read('common.js','utf8')+'\n'+read('server.js','utf8'))
