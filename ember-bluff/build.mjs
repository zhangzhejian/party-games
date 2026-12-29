import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
const source=async path=>readFile(path,'utf8')
const js=await build({entryPoints:['main.js'],bundle:true,write:false,minify:true,legalComments:'inline'})
const html=(await source('index.html'))
 .replace(/<link rel="stylesheet".*?>/, '<style>'+await source('style.css')+'</style>')
 .replace(/<script type="importmap".*?<\/script>/,'')
 .replace(/<script type="module".*?<\/script>/,()=>'<script>'+js.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
await writeFile('余烬酒馆.html',html+'\n<!--\n'+await source('node_modules/three/LICENSE')+'\n-->')
