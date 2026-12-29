import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const types={js:'text/javascript',html:'text/html',css:'text/css'}
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0].slice(1)||'index.html'
 if(!['index.html','style.css','main.js','game.js','characters.js','tavern.js','scene.js','device.js','node_modules/three/build/three.module.js','node_modules/three/build/three.core.js'].includes(path)){
  res.writeHead(404).end();return
 }
 try{
 const body=await readFile(new URL(path,import.meta.url))
 res.setHeader('Content-Type',types[path.split('.').pop()]+'; charset=utf-8')
 res.end(body)
 }catch{res.writeHead(404).end()}
}).listen(Number(process.env.PORT||4178),process.env.HOST||'127.0.0.1',function(){console.log(this.address())})

// Presence only. No hands or game actions are shared.
import {WebSocketServer} from 'ws'
const presence=new WebSocketServer({server,path:'/',maxPayload:128})
presence.on('connection',socket=>socket.on('error',()=>socket.terminate()))
