process.env.STRIDE_MINIFY='1'
await import('./build.js')
import {build} from 'esbuild'
import {writeFileSync} from 'node:fs'
await build({entryPoints:['cloud.js'],outfile:'dist/pages/_worker.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true})
writeFileSync('dist/pages/_routes.json',JSON.stringify({version:1,include:['/*'],exclude:[]}))
