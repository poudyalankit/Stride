import {readFileSync as read, mkdirSync, writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {basename} from 'node:path'
import {build} from 'esbuild'

const cloud=process.argv.includes('--cloud')
const assets={}
for(const name of ['Stride Random','Stride Check']){
 assets[name.replace(' ','-')+'.shortcut']=read('public/shortcuts/'+name+'.shortcut','base64')
}
for(const icon of ['apple-touch-icon.png','icon-192.png','icon-512.png','icon.svg']){
 assets[icon]=read('public/icons/'+icon,icon.endsWith('.png')?'base64':'utf8')
}
for(const file of ['index.html','manifest.webmanifest'])assets[file]=read('public/'+file,'utf8')

// Retain the existing URLs for installed apps, including older versions that import common.js.
const entries=['client/app.js','client/sw.js','shared/common.js','styles/style.css','styles/welcome.css']
const {outputFiles}=await build({
 entryPoints:entries.map(file=>'src/'+file),bundle:true,write:false,outdir:'dist/client',
 entryNames:'[name]',format:'esm',platform:'browser',target:['safari16','es2022'],minify:cloud
})
for(const file of outputFiles)assets[basename(file.path)]=file.text
const version=createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,12)
assets['sw.js']=assets['sw.js'].replace('BUILD_ID',version)
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/assets.js','export default '+JSON.stringify(assets)+';\n')
if(cloud){
 await build({entryPoints:['src/server/cloud.js'],outfile:'dist/pages/_worker.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true})
 writeFileSync('dist/pages/_routes.json',JSON.stringify({version:1,include:['/*'],exclude:[]}))
}
