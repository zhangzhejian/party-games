import {fresh,move} from '../public/strategy.js'
import {computer} from '../opponents.js'
import {actor,score} from '../public/voyage.js'
import assert from 'node:assert/strict'
let max=0, steps=0
const lengths=[]
for(let seed=1;seed<=600;seed++){
 let current=seed
 Math.random=()=>((current=Math.imul(1664525,current)+1013904223>>>0)/4294967296)
 const n=2+seed%3
 const g=fresh(Array.from({length:n},(_,i)=>({name:'seat'+i,id:i})))
 g.first=g.turn=Math.floor(seed/3)%n
 while(g.phase!=='done'&&g.serial<2000){
   const action=computer(g)
   assert.equal(move(g,actor(g),action),undefined,JSON.stringify({seed,serial:g.serial,action}))
   for(const p of g.seats)assert(p.hand.every(x=>Number.isInteger(x)&&x>=0))
   steps++
 }
 assert.equal(g.phase,'done','seed '+seed)
 assert.equal(g.winners[0],g.turn)
 assert(score(g,g.seats[g.turn]).total>=10)
 max=Math.max(max,g.serial)
 lengths.push(g.serial)
}
console.log({max,steps,matches:lengths.length,over500:lengths.filter(x=>x>500).length})
